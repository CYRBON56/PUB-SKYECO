// /api/social-connect-start.js
// Démarre le flux "Instagram API avec connexion Instagram" (Instagram Login
// direct) — pas besoin de Page Facebook liée avec cette approche.
//
// Sécurité (09/12/2026, audit) : ce endpoint acceptait un "token" mais ne le
// vérifiait jamais — n'importe qui connaissant le draftId (public) d'un
// artisan pouvait connecter SON PROPRE compte Instagram à la place de celui
// de la victime, prenant le contrôle de ses futures publications (voir
// social-callback.js, qui fait confiance à ce "state"). Ajout du même
// contrôle de jeton que facebook-connect-start.js / pinterest-connect-start.js.
//
// Variables d'environnement requises :
//   INSTAGRAM_APP_ID        - "ID d'app Instagram" (Configuration de l'API avec
//                              la connexion Instagram), ex: 212266338148870
//   INSTAGRAM_REDIRECT_URI  - ex: https://skyeco.fr/api/social-callback
//   DASHBOARD_SESSION_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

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
  } catch (e) {
    return false;
  }
}

export default async function handler(req, res) {
  const { id: draftId, token } = req.query;

  if (!draftId || !token || !(await verifierToken(token, draftId))) {
    res.status(401).send('Session invalide — retournez sur votre dashboard et réessayez.');
    return;
  }

  const INSTAGRAM_APP_ID = process.env.INSTAGRAM_APP_ID;
  const INSTAGRAM_REDIRECT_URI = process.env.INSTAGRAM_REDIRECT_URI;

  if (!INSTAGRAM_APP_ID || !INSTAGRAM_REDIRECT_URI) {
    res.status(500).send("Configuration Instagram manquante côté serveur (INSTAGRAM_APP_ID / INSTAGRAM_REDIRECT_URI).");
    return;
  }

  const state = Buffer.from(JSON.stringify({ draftId, token })).toString("base64url");

  // Scopes du flux "Instagram Login" (différents de ceux du flux Facebook Login) :
  const scopes = [
    "instagram_business_basic",
    "instagram_business_content_publish",
    "instagram_business_manage_comments",
    "instagram_business_manage_messages",
  ].join(",");

  const authUrl =
    `https://www.instagram.com/oauth/authorize` +
    `?client_id=${encodeURIComponent(INSTAGRAM_APP_ID)}` +
    `&redirect_uri=${encodeURIComponent(INSTAGRAM_REDIRECT_URI)}` +
    `&response_type=code` +
    `&state=${encodeURIComponent(state)}` +
    `&scope=${encodeURIComponent(scopes)}`;

  res.writeHead(302, { Location: authUrl });
  res.end();
}
