// /api/envoyer-sms-photos.js
// Appelé (1) depuis apercu.html (bouton "Envoyer mes photos par SMS" affiché
// après l'enregistrement d'une demande), et (2) depuis mon-dashboard.html
// (bouton "📷 Demander photos/coordonnées" — ajouté le 08/09/2026, utile
// quand Cyrille a créé lui-même une demande avec son propre numéro pour la
// vérification SMS et n'a donc pas les vraies coordonnées du client) :
// génère un jeton à usage unique, l'attache au lead concerné, et envoie un
// SMS avec un lien vers public/envoyer-photos.html — une page pensée pour
// être ouverte directement depuis le téléphone du CLIENT (accès à
// l'appareil photo), où il peut renseigner nom/prénom/adresse et envoyer ses
// photos ; tout se rattache automatiquement à sa demande.
//
// Colonnes Supabase requises sur skyeco_pro_leads (à créer si absentes) :
//   photos          jsonb   (tableau d'URLs, défaut '[]')
//   photos_token    text
//
// Sécurité (09/12/2026, audit) : cet endpoint ne vérifiait ni qui l'appelle
// ni que le numéro fourni correspondait au prospect concerné — n'importe
// qui connaissant un leadId pouvait faire envoyer un SMS (coût Twilio, nom
// de l'artisan) vers n'importe quel numéro de son choix. Deux appelants
// légitimes, deux règles désormais :
//  - apercu.html (le prospect lui-même, AVANT toute connexion artisan) ne
//    peut envoyer le SMS qu'au numéro déjà enregistré sur SA PROPRE
//    demande (state.telephone == lead.telephone) — jamais un autre numéro.
//  - mon-dashboard.html (l'artisan, déjà connecté) fournit son jeton de
//    session et peut alors renseigner un numéro différent (cas réel :
//    l'artisan a corrigé un numéro erroné avec le client de vive voix).
//
// Variables d'environnement requises :
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DASHBOARD_SESSION_SECRET
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER

import crypto from 'crypto';
import { sujetAdminValide } from './_lib/admin-token.js';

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
  } catch (e) { return false; }
}

function toE164(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('33') && digits.length === 11) return '+' + digits;
  if (digits.startsWith('0') && digits.length === 10) return '+33' + digits.slice(1);
  return rawPhone;
}

function chiffresSeuls(rawPhone) {
  return String(rawPhone || '').replace(/\D/g, '').replace(/^33/, '0');
}

async function envoyerSMS(to, body, fromOverride) {
  if (!to) throw new Error('Numéro manquant');
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = fromOverride || process.env.TWILIO_FROM_NUMBER;
  const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: toE164(to), From: from, Body: body }),
  });
  if (!resp.ok) throw new Error(`Twilio a répondu ${resp.status} : ${await resp.text()}`);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }

  const { leadId, telephone, token: tokenSession } = req.body || {};
  if (!leadId || !telephone) {
    return res.status(400).json({ success: false, error: 'leadId et telephone requis.' });
  }

  const supaHeaders = {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  };

  try {
    const token = crypto.randomBytes(20).toString('hex');

    // Numéro dédié de l'artisan si disponible (via son brouillon), sinon
    // numéro Skyeco Pro partagé — récupéré via le lead pour ne pas avoir à
    // le redemander à apercu.html.
    const leadResp = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_leads?id=eq.${leadId}&select=draft_id,telephone`,
      { headers: supaHeaders }
    );
    const leadRows = await leadResp.json();
    const leadTrouve = leadRows[0];
    if (!leadTrouve) {
      return res.status(404).json({ success: false, error: 'Demande introuvable.' });
    }
    const draftId = leadTrouve.draft_id;

    if (tokenSession) {
      // Appel depuis le dashboard : un artisan déjà connecté peut renseigner
      // un numéro différent de celui du formulaire.
      if (!(await verifierToken(tokenSession, draftId))) {
        return res.status(401).json({ success: false, error: 'session_invalide' });
      }
    } else {
      // Appel public (apercu.html, avant toute connexion) : le SMS ne peut
      // partir que vers le numéro déjà enregistré sur CETTE demande — jamais
      // un numéro arbitraire choisi par l'appelant.
      if (chiffresSeuls(telephone) !== chiffresSeuls(leadTrouve.telephone)) {
        return res.status(403).json({ success: false, error: 'Numéro non autorisé pour cette demande.' });
      }
    }

    let numeroExpediteur = null;
    if (draftId) {
      const draftResp = await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=twilio_phone_number`,
        { headers: supaHeaders }
      );
      const draftRows = await draftResp.json();
      numeroExpediteur = draftRows[0]?.twilio_phone_number || null;
    }

    const patchResp = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_leads?id=eq.${leadId}`,
      {
        method: 'PATCH',
        headers: { ...supaHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({ photos_token: token }),
      }
    );
    if (!patchResp.ok) throw new Error(await patchResp.text());

    const lien = `https://www.skyeco.fr/envoyer-photos.html?lead=${leadId}&token=${token}`;
    await envoyerSMS(
      telephone,
      `Merci de nous transmettre vos coordonnées et quelques photos de votre projet, directement depuis votre téléphone : ${lien}`,
      numeroExpediteur
    );

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('Erreur envoyer-sms-photos :', err);
    return res.status(500).json({ success: false, error: "Le SMS n'a pas pu être envoyé." });
  }
}
