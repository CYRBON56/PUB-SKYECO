// /api/social-generate-caption.js
// Génère une légende Instagram + hashtags à partir de photo(s) et/ou d'une
// courte note fournie par l'artisan sur un chantier. Utilise l'API Anthropic
// (vision) pour "voir" la photo si fournie.
//
// Sécurité (09/12/2026, audit) : ce endpoint n'exigeait aucune session
// (appel payant à l'API Anthropic ouvert à quiconque connaît un draftId),
// et allait chercher n'importe quelle URL fournie dans photoUrls sans
// filtrage des adresses privées/locales — un vecteur SSRF potentiel côté
// serveur (voir api/suggerer-mots-cles.js pour le même correctif). Ajout du
// contrôle de jeton et du filtrage d'hôte.
//
// Variables d'environnement requises :
//   ANTHROPIC_API_KEY
//   SUPABASE_URL
//   SUPABASE_ANON_KEY (lecture seule, suffisant ici)
//   SUPABASE_SERVICE_ROLE_KEY (pour vérifier le jeton de session)
//   DASHBOARD_SESSION_SECRET
//
// Entrée (POST JSON) :
//   { draftId, token, photoUrls: string[], note?: string }
// Sortie :
//   { success: true, legende: string, hashtags: string[] }

import crypto from 'crypto';
import { sujetAdminValide } from './_lib/admin-token.js';

import dns from 'dns/promises';
import net from 'net';

async function verifierToken(token, draftIdAttendu) {
  try {
    const decode = Buffer.from(token, 'base64url').toString('utf8');
    const parties = decode.split('.');
    if (parties.length !== 4) return false;
    const [sujet, role, expStr, sig] = parties;
    const exp = parseInt(expStr, 10);
    if (!exp || Date.now() / 1000 > exp) return false;
    const payload = `${sujet}.${role}.${expStr}`;
    const attendu = crypto.createHmac('sha256', process.env.DASHBOARD_SESSION_SECRET).update(payload).digest('hex');
    const sigBuf = Buffer.from(sig, 'hex');
    const attenduBuf = Buffer.from(attendu, 'hex');
    if (sigBuf.length !== attenduBuf.length || !crypto.timingSafeEqual(sigBuf, attenduBuf)) return false;
    if (role === 'admin') return await sujetAdminValide(sujet, draftIdAttendu);
    if (role === 'artisan') {
      let email;
      try { email = Buffer.from(sujet, 'base64url').toString('utf8'); } catch (e) { return false; }
      if (!email) return false;
      const resp = await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftIdAttendu}&select=email`,
        { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` } }
      );
      const rows = await resp.json();
      const draft = rows[0];
      return !!(draft && draft.email && draft.email.toLowerCase() === email.toLowerCase());
    }
    return false;
  } catch (e) {
    return false;
  }
}

// Blocs d'adresses IPv4/IPv6 privées/réservées/locales — voir
// api/suggerer-mots-cles.js pour l'explication complète du risque SSRF.
function estIpPrivee(ip) {
  if (net.isIP(ip) === 0) return true;
  const parties = ip.split('.').map(Number);
  if (parties.length === 4) {
    const [a, b] = parties;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 0) return true;
  } else {
    const norm = ip.toLowerCase();
    if (norm === '::1') return true;
    if (norm.startsWith('fe80:')) return true;
    if (norm.startsWith('fc') || norm.startsWith('fd')) return true;
  }
  return false;
}

async function urlEstAutorisee(urlBrute) {
  try {
    const url = new URL(urlBrute);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    const adresses = await dns.lookup(url.hostname, { all: true });
    if (!adresses.length) return false;
    return !adresses.some((a) => estIpPrivee(a.address));
  } catch (e) {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ success: false, error: "Méthode non autorisée." });
    return;
  }

  const { draftId, token, photoUrls, note } = req.body || {};
  if (!draftId || !token) {
    res.status(401).json({ success: false, error: "non_authentifie" });
    return;
  }
  if (!(await verifierToken(token, draftId))) {
    res.status(401).json({ success: false, error: "session_invalide" });
    return;
  }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

  try {
    // Contexte entreprise (nom, zone, métier) pour une légende plus pertinente.
    const draftResp = await fetch(
      `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=entreprise,zone,metier`,
      { headers: { apikey: SUPABASE_ANON_KEY, 'x-fiche': draftId } }
    );
    const draftRows = await draftResp.json();
    const entreprise = draftRows[0]?.entreprise || "";
    const zone = draftRows[0]?.zone || "";
    const metier = draftRows[0]?.metier || "artisan BTP";

    // Préparer jusqu'à 3 images en base64 pour l'appel vision (limite
    // raisonnable de taille/coût — au-delà, l'IA se base surtout sur la note).
    const imagesAEnvoyer = (Array.isArray(photoUrls) ? photoUrls : []).slice(0, 3);
    const imageBlocks = [];
    for (const url of imagesAEnvoyer) {
      try {
        if (!(await urlEstAutorisee(url))) continue;
        const imgResp = await fetch(url);
        if (!imgResp.ok) continue;
        const contentType = imgResp.headers.get("content-type") || "image/jpeg";
        const buffer = Buffer.from(await imgResp.arrayBuffer());
        imageBlocks.push({
          type: "image",
          source: { type: "base64", media_type: contentType, data: buffer.toString("base64") },
        });
      } catch (e) {
        // Une photo inaccessible n'empêche pas de continuer avec les autres.
      }
    }

    const promptTexte =
      `Tu rédiges une légende Instagram en français pour ${entreprise || "un artisan"} ` +
      `(${metier}${zone ? `, secteur ${zone}` : ""}). ` +
      (note ? `Note de l'artisan sur ce chantier : "${note}". ` : "") +
      `Regarde la ou les photos jointes du chantier. Écris une légende courte (2-3 phrases), ` +
      `chaleureuse et concrète (mentionne le type de travaux si visible), sans emoji excessif ` +
      `(1-2 maximum). Termine par une liste de 8 à 12 hashtags pertinents (métier, matériaux, ` +
      `ville/région si connue, style de vie). ` +
      `Réponds UNIQUEMENT en JSON strict, sans texte autour, au format : ` +
      `{"legende": "...", "hashtags": ["#exemple1", "#exemple2"]}`;

    const messages = [
      {
        role: "user",
        content: [...imageBlocks, { type: "text", text: promptTexte }],
      },
    ];

    const claudeRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 500,
        messages,
      }),
    });
    const claudeData = await claudeRes.json();
    const texteBrut = claudeData?.content?.find((c) => c.type === "text")?.text || "";

    let parsed;
    try {
      // Retire d'éventuels ```json autour si le modèle en ajoute malgré la consigne.
      const nettoye = texteBrut.replace(/```json|```/g, "").trim();
      parsed = JSON.parse(nettoye);
    } catch (e) {
      throw new Error("Réponse de l'IA illisible : " + texteBrut.slice(0, 200));
    }

    res.status(200).json({
      success: true,
      legende: parsed.legende || "",
      hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags : [],
    });
  } catch (e) {
    console.error("Erreur social-generate-caption:", e);
    res.status(500).json({ success: false, error: "Impossible de générer la légende pour le moment." });
  }
}
