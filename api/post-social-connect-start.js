// /api/post-social-connect-start.js
// GET ?reseau=facebook|tiktok — démarre la connexion d'un réseau social pour
// un abonné Skyeco Posts (auto-publication), authentifié par son cookie de
// session (posts-auth.js), pas par un jeton de dashboard.
//
// Réutilise exactement les mêmes apps Meta / TikTok et les mêmes URI de
// redirection que Mon Assistant Pro (facebook-callback.js / tiktok-callback.js) :
// le "state" signé porte un sujet préfixé "posts:<compte_id>" que ces
// callbacks savent reconnaître pour écrire dans posts_social_connections au
// lieu de skyeco_pro_social_connections. Aucune configuration supplémentaire
// à faire côté Meta/TikTok for Developers.
import { TIKTOK_RETOUR } from './_lib/tiktok-retour.js';
import { emailDeSession, compte } from './_lib/posts-auth.js';
import { creerEtatOAuth } from './_lib/oauth-state.js';

const SITE_BASE_URL = 'https://www.skyeco.fr';

// Permissions minimales utiles à Skyeco Posts (pas de boîte de réception :
// pas de scopes commentaires/messages ici, contrairement à Mon Assistant Pro).
const SCOPES_FACEBOOK = [
  'pages_show_list',
  'pages_manage_posts',
  'pages_read_engagement',
  'instagram_basic',
  'instagram_content_publish',
  'business_management',
].join(',');

export default async function handler(req, res) {
  const email = emailDeSession(req);
  if (!email) return res.status(401).send('Session expirée — retournez sur votre espace et reconnectez-vous.');
  const c = await compte(email);
  if (!c) return res.status(401).send('Compte introuvable.');

  const reseau = String(req.query?.reseau || '');
  const state = creerEtatOAuth(`posts:${c.id}`);

  if (reseau === 'facebook') {
    if (!process.env.META_APP_ID) return res.status(500).send('Configuration serveur incomplète (META_APP_ID manquant).');
    const url = new URL('https://www.facebook.com/v21.0/dialog/oauth');
    url.searchParams.set('client_id', process.env.META_APP_ID);
    url.searchParams.set('redirect_uri', `${SITE_BASE_URL}/api/facebook-callback`);
    url.searchParams.set('state', state);
    url.searchParams.set('scope', SCOPES_FACEBOOK);
    url.searchParams.set('response_type', 'code');
    res.writeHead(302, { Location: url.toString() });
    return res.end();
  }

  if (reseau === 'tiktok') {
    if (!process.env.TIKTOK_CLIENT_KEY) return res.status(500).send('Configuration serveur incomplète (TIKTOK_CLIENT_KEY manquant).');
    const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
    url.searchParams.set('client_key', process.env.TIKTOK_CLIENT_KEY);
    url.searchParams.set('redirect_uri', TIKTOK_RETOUR);
    url.searchParams.set('state', state);
    url.searchParams.set('scope', 'user.info.basic,video.publish');
    url.searchParams.set('response_type', 'code');
    res.writeHead(302, { Location: url.toString() });
    return res.end();
  }

  return res.status(400).send('Réseau inconnu.');
}
