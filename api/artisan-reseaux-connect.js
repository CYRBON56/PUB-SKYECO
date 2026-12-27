// /api/artisan-reseaux-connect.js — 27/12/2026
// GET ?reseau=instagram|tiktok : l'artisan (reconnu par le cookie posé par son
// application) est envoyé sur la page d'autorisation du réseau.
// Permissions limitées au strict nécessaire : se connecter et publier.
import { TIKTOK_RETOUR } from './_lib/tiktok-retour.js';
import { creerEtatOAuth } from './_lib/oauth-state.js';
import { artisanDuCookie, sujetArtisan, retourAppli } from './_lib/artisan-reseaux.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const reseau = String(req.query?.reseau || '');
  if (!['instagram', 'tiktok'].includes(reseau)) return res.status(400).send('Réseau inconnu.');
  const id = await artisanDuCookie(req);
  if (!id) return retourAppli(res, 'expire');
  const state = creerEtatOAuth(sujetArtisan(id));
  let url;
  if (reseau === 'instagram') {
    if (!process.env.INSTAGRAM_APP_ID || !process.env.INSTAGRAM_REDIRECT_URI) return retourAppli(res, 'config');
    url = new URL('https://www.instagram.com/oauth/authorize');
    url.searchParams.set('client_id', process.env.INSTAGRAM_APP_ID);
    url.searchParams.set('redirect_uri', process.env.INSTAGRAM_REDIRECT_URI);
    url.searchParams.set('scope', 'instagram_business_basic,instagram_business_content_publish');
  } else {
    if (!process.env.TIKTOK_CLIENT_KEY) return retourAppli(res, 'config');
    url = new URL('https://www.tiktok.com/v2/auth/authorize/');
    url.searchParams.set('client_key', process.env.TIKTOK_CLIENT_KEY);
    url.searchParams.set('redirect_uri', TIKTOK_RETOUR);
    url.searchParams.set('scope', 'user.info.basic,video.publish');
  }
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);
  res.writeHead(302, { Location: url.toString() });
  res.end();
}
