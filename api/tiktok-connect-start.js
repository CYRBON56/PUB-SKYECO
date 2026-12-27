// /api/tiktok-connect-start.js
// Démarre le flux OAuth TikTok for Developers (Content Posting API,
// 27/09/2026) pour que l'agent IA puisse publier automatiquement les
// vidéos/photos de chantier de l'artisan sur son compte TikTok.
//
// GET ?id=<draftId>&token=<jeton de session dashboard>
//   -> redirige vers la boîte de dialogue d'autorisation TikTok.
//
// Variables d'environnement requises :
//   TIKTOK_CLIENT_KEY, DASHBOARD_SESSION_SECRET, SUPABASE_URL,
//   SUPABASE_SERVICE_ROLE_KEY
//
// Pré-requis côté TikTok (à faire une fois, dans developers.tiktok.com) :
//   - Une app TikTok avec le produit "Content Posting API" ajouté, en
//     "Audited"/"Live" (sinon seuls les comptes testeurs déclarés dans l'app
//     peuvent se connecter) — l'audit TikTok est un vrai passage obligé,
//     à lancer tôt.
//   - URI de redirection autorisée : https://www.skyeco.fr/api/tiktok-callback
//   - Scopes activés sur l'app : user.info.basic, video.publish.

import { TIKTOK_RETOUR } from './_lib/tiktok-retour.js';
import crypto from 'crypto';
import { sujetAdminValide } from './_lib/admin-token.js';

import { creerEtatOAuth } from './_lib/oauth-state.js';

// Sécurité (09/12/2026, audit) : pour le rôle "artisan", cette fonction ne
// vérifiait que la signature du jeton, jamais que l'email qu'il contient
// possède bien le draftId visé — un artisan connecté à SON PROPRE compte
// pouvait donc fournir le draftId d'un AUTRE artisan et réussir ce contrôle
// (contrairement à prospects-update.js, social-basculer-agent.js, etc. qui
// font la vérification complète). Ajout du lookup Supabase manquant.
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

const SITE_BASE_URL = 'https://www.skyeco.fr';

export default async function handler(req, res) {
  const draftId = req.query?.id;
  const token = req.query?.token;
  if (!draftId || !token || !(await verifierToken(token, draftId))) {
    return res.status(401).send('Session invalide — retournez sur votre dashboard et réessayez.');
  }
  if (!process.env.TIKTOK_CLIENT_KEY) {
    return res.status(500).send('Configuration serveur incomplète (TIKTOK_CLIENT_KEY manquant) — contactez le support.');
  }

  const state = creerEtatOAuth(draftId);
  const redirectUri = TIKTOK_RETOUR;
  const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
  url.searchParams.set('client_key', process.env.TIKTOK_CLIENT_KEY);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('scope', 'user.info.basic,video.publish');
  url.searchParams.set('response_type', 'code');

  res.writeHead(302, { Location: url.toString() });
  res.end();
}
