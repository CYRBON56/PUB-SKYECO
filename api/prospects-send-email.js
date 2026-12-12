// api/prospects-send-email.js
// Envoie un email de prospection au nom du site (draft_id) demandé.
//
// Requête attendue : POST  Body: { draft_id, token, ids: [...] }
//
// Variables d'environnement requises (en plus de RESEND_API_KEY) :
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DASHBOARD_SESSION_SECRET

import crypto from 'crypto';
import { verifierLimite } from './_lib/rate-limit.js';
import { sujetAdminValide } from './_lib/admin-token.js';

const BASE_URL = "https://app.skyeco.fr";
const TAILLE_LOT = 100;

// Sécurité (06/09/2026) : voir api/bloquer-creneau.js — ce endpoint permettait
// d'envoyer des emails de prospection AU NOM de n'importe quelle entreprise
// (usurpation), à sa propre liste de prospects, sur simple présentation d'un
// draft_id, sans aucune vérification.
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

function decouperEnLots(t, taille = TAILLE_LOT) { const l = []; for (let i=0;i<t.length;i+=taille) l.push(t.slice(i,i+taille)); return l; }
function dormir(ms) { return new Promise((r) => setTimeout(r, ms)); }
function genererToken() { const b = Array.from({length:6}, () => Math.floor(Math.random()*256)); return Buffer.from(b).toString("base64url").slice(0,8); }
function escapeHtml(s){ return String(s||"").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }

function emailHtml(entreprise, nom, token) {
  const lien = `${BASE_URL}/apercu.html?id=${entreprise.draftId}`;
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#f4f4f4;">
<table width="100%" bgcolor="#f4f4f4"><tr><td align="center" style="padding:24px 16px;">
<table width="560" bgcolor="#ffffff" style="max-width:560px;border-radius:8px;overflow:hidden;">
<tr><td style="background:#14312a;padding:24px 32px;"><span style="font-family:Arial,sans-serif;font-size:17px;font-weight:800;color:#fff;">${escapeHtml(entreprise.nom)}</span></td></tr>
<tr><td style="padding:32px;font-family:Arial,sans-serif;">
<p style="font-size:15px;line-height:23px;color:#1a1a1a;margin:0 0 16px 0;">Bonjour${nom?" "+escapeHtml(nom):""},</p>
<p style="font-size:15px;line-height:23px;color:#1a1a1a;margin:0 0 20px 0;">${escapeHtml(entreprise.nom)} vous propose une estimation rapide et sans engagement pour votre projet.</p>
<table><tr><td bgcolor="#1e6f4c" style="border-radius:6px;"><a href="${lien}" style="display:block;padding:14px 28px;font-size:15px;font-weight:700;color:#fff;text-decoration:none;">Voir mon estimation</a></td></tr></table>
</td></tr>
<tr><td style="padding:16px 32px;border-top:1px solid #eee;font-family:Arial,sans-serif;">
<p style="font-size:11px;color:#888;margin:0;">Vous recevez cet email de la part de ${escapeHtml(entreprise.nom)}. <a href="${BASE_URL}/d?p=${token}" style="color:#888;">Se désabonner</a></p>
</td></tr></table>
<img src="${BASE_URL}/o?p=${token}" width="1" height="1" alt="" style="display:block;border:0;" />
</td></tr></table></body></html>`;
}

class QuotaJournalierAtteint extends Error {}

async function envoyerViaResend(to, entreprise, nom, token) {
  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `${entreprise.nom} via Skyeco Pro <contact@ecoskybyrms.fr>`,
      reply_to: entreprise.email || undefined,
      to: [to],
      subject: `${entreprise.nom} — Votre estimation gratuite`,
      html: emailHtml(entreprise, nom, token),
      headers: { "List-Unsubscribe": `<${BASE_URL}/d?p=${token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    }),
  });
  if (!resp.ok) { const detail = await resp.text(); const err = new Error(detail); err.status = resp.status; throw err; }
  return resp.json();
}

async function envoyerAvecRetry(to, entreprise, nom, token, tentativesMax = 4) {
  for (let t = 1; t <= tentativesMax; t++) {
    try { return await envoyerViaResend(to, entreprise, nom, token); }
    catch (err) {
      if (/daily_quota_exceeded/i.test(err.message || "")) throw new QuotaJournalierAtteint(err.message);
      const estRateLimit = err.status === 429 || /rate.?limit/i.test(err.message || "");
      if (estRateLimit && t < tentativesMax) { await dormir(800 * t); continue; }
      throw err;
    }
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ success: false, error: "Méthode non autorisée." });

  const { draft_id, token, ids } = req.body || {};
  if (!draft_id || !token) {
    return res.status(401).json({ success: false, error: "non_authentifie" });
  }
  if (!(await verifierToken(token, draft_id))) {
    return res.status(401).json({ success: false, error: "session_invalide" });
  }
  if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ success: false, error: "Aucun prospect sélectionné." });
  // Sécurité (09/12/2026) : un compte artisan authentifié restait un vecteur
  // d'envoi en masse sans aucune limite (volume par appel ni fréquence) —
  // on plafonne les deux pour éviter un abus de l'infrastructure d'envoi.
  if (ids.length > 300) return res.status(400).json({ success: false, error: "300 prospects maximum par envoi." });
  if (!(await verifierLimite('prospects-send-email:' + draft_id, 20, 3600))) {
    return res.status(429).json({ success: false, error: "Trop d'envois. Réessayez dans un instant." });
  }

  const supaHeaders = { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json" };

  try {
    const draftResp = await fetch(`${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draft_id}&select=id,entreprise,email`, { headers: supaHeaders });
    const draftRows = draftResp.ok ? await draftResp.json() : [];
    const draft = draftRows[0];
    if (!draft) return res.status(404).json({ success: false, error: "Site introuvable." });
    const entreprise = { nom: draft.entreprise, email: draft.email, draftId: draft.id };

    let tousLesProspects = [];
    for (const lot of decouperEnLots(ids)) {
      const idsFilter = lot.map((id) => `"${id}"`).join(",");
      const resp = await fetch(`${process.env.SUPABASE_URL}/rest/v1/prospects_vitrine?id=in.(${idsFilter})&draft_id=eq.${draft_id}&select=id,nom,email,opt_out,clic_token`, { headers: supaHeaders });
      if (!resp.ok) throw new Error("Lecture Supabase impossible : " + (await resp.text()));
      tousLesProspects = tousLesProspects.concat(await resp.json());
    }

    const sansEmail = tousLesProspects.filter((p) => !p.email).map((p) => p.id);
    const prospects = tousLesProspects.filter((p) => p.email && !p.opt_out);
    const ignoresOptOut = tousLesProspects.filter((p) => p.email && p.opt_out).map((p) => p.id);

    for (const p of prospects) {
      if (!p.clic_token) {
        p.clic_token = genererToken();
        await fetch(`${process.env.SUPABASE_URL}/rest/v1/prospects_vitrine?id=eq.${encodeURIComponent(p.id)}`, {
          method: "PATCH", headers: { ...supaHeaders, Prefer: "return=minimal" }, body: JSON.stringify({ clic_token: p.clic_token }),
        });
      }
    }

    const results = [];
    let quotaAtteint = false;
    for (const p of prospects) {
      if (quotaAtteint) { results.push({ id: p.id, success: false, error: "Non tenté : quota journalier atteint." }); continue; }
      try {
        await envoyerAvecRetry(p.email, entreprise, p.nom, p.clic_token);
        await fetch(`${process.env.SUPABASE_URL}/rest/v1/prospects_vitrine?id=eq.${encodeURIComponent(p.id)}`, {
          method: "PATCH", headers: { ...supaHeaders, Prefer: "return=minimal" }, body: JSON.stringify({ email_envoye: true, date_envoi_email: new Date().toISOString() }),
        });
        results.push({ id: p.id, success: true });
      } catch (err) {
        if (err instanceof QuotaJournalierAtteint) { quotaAtteint = true; results.push({ id: p.id, success: false, error: "Quota journalier atteint." }); continue; }
        results.push({ id: p.id, success: false, error: err.message });
      }
      await dormir(350);
    }

    return res.status(200).json({
      success: true,
      envoyes: results.filter((r) => r.success).length,
      echoues: results.filter((r) => !r.success).length,
      ignoresOptOut: ignoresOptOut.length,
      ignoresSansEmail: sansEmail.length,
      quotaAtteint,
      details: results,
    });
  } catch (err) {
    console.error("prospects-send-email error:", err);
    return res.status(500).json({ success: false, error: "Envoi impossible : " + err.message });
  }
}
