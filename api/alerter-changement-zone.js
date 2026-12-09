// /api/alerter-changement-zone.js
// Envoie une alerte SMS + email à Cyrille dès qu'un artisan modifie sa zone
// ou son rayon de ciblage depuis mon-dashboard.html — le connecteur utilisé
// pour Google Ads (Windsor.ai) ne permet pas de poser le ciblage
// géographique automatiquement (voir api/create-google-ads-campaign.js),
// donc Cyrille doit aller le mettre à jour manuellement dans Google Ads à
// chaque changement.
//
// Sécurité (09/12/2026, audit) : ce endpoint ne vérifiait aucune session —
// n'importe qui connaissant un draftId pouvait déclencher à volonté un SMS
// + email vers Cyrille (bruit, coût Twilio/Resend), avec entreprise/zone
// insérés tels quels dans le HTML de l'email. Ajout du même jeton de
// session que le reste du dashboard, et échappement HTML du texte inséré
// dans l'email.
//
// Variables d'environnement requises :
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER
//   RESEND_API_KEY, ADMIN_EMAIL, ADMIN_PHONE
//   DASHBOARD_SESSION_SECRET (03/09 : pour générer un lien d'accès direct —
//   aussi utilisé depuis le 09/12/2026 pour vérifier la session appelante)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (vérification d'un jeton "artisan")

import crypto from 'crypto';
import { sujetAdminValide, sujetAdminPour } from './_lib/admin-token.js';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'infos@ecosky.fr';
const ADMIN_PHONE = process.env.ADMIN_PHONE || '';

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

function echapperHtml(texte) {
  return String(texte || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Même logique que signerToken() dans api/dashboard-admin-token.js : un jeton
// admin court (10 min, largement suffisant pour cliquer le lien depuis le
// SMS/email et arriver sur le dashboard) signé avec le même secret, pour que
// le lien envoyé à Cyrille l'authentifie directement au lieu de le renvoyer
// vers la page de connexion.
async function signerTokenAdmin(draftId) {
  const sujet = await sujetAdminPour(draftId);
  if (!sujet) return null;
  const exp = Math.floor(Date.now() / 1000) + 60 * 10;
  const payload = `${sujet}.admin.${exp}`;
  const sig = crypto.createHmac('sha256', process.env.DASHBOARD_SESSION_SECRET).update(payload).digest('hex');
  return Buffer.from(`${payload}.${sig}`).toString('base64url');
}

function toE164(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('33') && digits.length === 11) return '+' + digits;
  if (digits.startsWith('0') && digits.length === 10) return '+33' + digits.slice(1);
  return rawPhone;
}

async function envoyerSMS(to, body) {
  if (!to) throw new Error('ADMIN_PHONE est vide');
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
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

async function envoyerEmail(sujet, texte) {
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Skyeco Pro <notifications@ecoskybyrms.fr>',
      to: [ADMIN_EMAIL],
      subject: sujet,
      html: `<p>${texte}</p>`,
    }),
  });
  if (!resp.ok) throw new Error(`Resend a répondu ${resp.status} : ${await resp.text()}`);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }

  const { draftId, entreprise, zone, rayon, token } = req.body || {};
  if (!draftId || !token) {
    return res.status(400).json({ success: false, error: 'draftId ou jeton manquant' });
  }
  if (!(await verifierToken(token, draftId))) {
    return res.status(401).json({ success: false, error: 'session_invalide' });
  }

  // Lien direct vers la section "Où voulez-vous être visible ?" du dashboard
  // (id="sectionZoneCiblee" dans mon-dashboard.html, qui scrolle jusque-là et
  // ouvre directement le mode édition quand ce hash est présent). Le jeton
  // admin_token évite un aller-retour par la page de connexion — si le
  // secret n'est pas configuré, on retombe sur le lien générique plutôt que
  // de faire échouer toute l'alerte.
  let lien = `https://app.skyeco.fr/mon-dashboard.html?id=${draftId}#sectionZoneCiblee`;
  if (process.env.DASHBOARD_SESSION_SECRET) {
    try {
      const token = await signerTokenAdmin(draftId);
      if (token) lien = `https://app.skyeco.fr/mon-dashboard.html?id=${draftId}&admin_token=${token}#sectionZoneCiblee`;
    } catch (e) {
      console.error('Échec génération admin_token alerte-zone :', e);
    }
  }
  const precisionRayon = rayon ? ` (rayon ${rayon} km)` : '';
  const texte = `📍 ${entreprise || 'Un artisan'} a changé sa zone de ciblage : "${zone}"${precisionRayon} — pense à mettre à jour le ciblage géographique dans Google Ads. ${lien}`;
  const texteHtml = `📍 ${echapperHtml(entreprise || 'Un artisan')} a changé sa zone de ciblage : "${echapperHtml(zone)}"${echapperHtml(precisionRayon)} — pense à mettre à jour le ciblage géographique dans Google Ads. ${lien}`;

  const resultats = await Promise.allSettled([
    envoyerSMS(ADMIN_PHONE, texte),
    envoyerEmail('📍 Changement de zone à reporter dans Google Ads — ' + (entreprise || 'Artisan'), texteHtml),
  ]);
  const [resultSms, resultEmail] = resultats;
  if (resultSms.status === 'rejected') console.error('Échec envoi SMS alerte-zone :', resultSms.reason);
  if (resultEmail.status === 'rejected') console.error('Échec envoi email alerte-zone :', resultEmail.reason);

  // Toujours 200 : un échec d'envoi de l'alerte ne doit jamais empêcher
  // l'artisan de voir sa propre sauvegarde de zone réussir côté dashboard.
  return res.status(200).json({ success: true });
}
