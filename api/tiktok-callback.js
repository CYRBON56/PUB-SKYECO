// /api/tiktok-callback.js
// Retour du flux OAuth TikTok (voir tiktok-connect-start.js) : échange le
// code contre un jeton d'accès + de rafraîchissement, récupère le nom
// d'utilisateur, et enregistre la connexion.
//
// Variables d'environnement requises :
//   TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET, DASHBOARD_SESSION_SECRET,
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { TIKTOK_RETOUR } from './_lib/tiktok-retour.js';
import { verifierEtatOAuth } from './_lib/oauth-state.js';
import { upsertConnexionPosts } from './_lib/posts-social.js';
import { estArtisan, artisanAuRetour, enregistrerReseau, retourAppli } from './_lib/artisan-reseaux.js';

const SITE_BASE_URL = 'https://www.skyeco.fr';
const DASHBOARD_URL = `${SITE_BASE_URL}/mon-dashboard.html`;

function redirigerDashboard(res, draftId, statut) {
  res.writeHead(302, { Location: `${DASHBOARD_URL}?id=${encodeURIComponent(draftId)}&social=${statut}#reseaux` });
  res.end();
}

// Voir facebook-callback.js : même convention "posts:<compte_id>" pour un
// abonné Skyeco Posts (posts-social-connect-start.js) plutôt qu'une vitrine
// Mon Assistant Pro.
function estPosts(draftId) { return draftId.startsWith('posts:'); }
function compteIdDepuis(draftId) { return draftId.slice('posts:'.length); }
function redirigerPosts(res, statut) {
  res.writeHead(302, { Location: `${SITE_BASE_URL}/post/app.html?social=${statut}` });
  res.end();
}

async function supabaseUpsertConnexion(draftId, champs) {
  const headersLecture = { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` };
  const headersEcriture = { ...headersLecture, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
  const existeResp = await fetch(`${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_social_connections?draft_id=eq.${draftId}&select=id`, { headers: headersLecture });
  const existe = existeResp.ok ? await existeResp.json() : [];
  if (existe.length) {
    await fetch(`${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_social_connections?draft_id=eq.${draftId}`, { method: 'PATCH', headers: headersEcriture, body: JSON.stringify(champs) });
  } else {
    await fetch(`${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_social_connections`, { method: 'POST', headers: headersEcriture, body: JSON.stringify([{ draft_id: draftId, ...champs }]) });
  }
}

export default async function handler(req, res) {
  const { code, state, error: erreurTikTok } = req.query || {};

  const etat = state ? verifierEtatOAuth(state) : null;
  if (!etat) {
    return res.status(400).send('Lien de connexion invalide ou expiré — retournez sur votre dashboard et réessayez.');
  }
  const { draftId } = etat;
  const posts = estPosts(draftId);
  // 27/12/2026 : onglet « Mes réseaux » de l'application artisan
  const pourArtisan = estArtisan(draftId);
  const artisanId = pourArtisan ? await artisanAuRetour(req, draftId) : null;
  if (pourArtisan && !artisanId) return retourAppli(res, 'expire');
  const rediriger = (statut) => (pourArtisan ? retourAppli(res, statut) : posts ? redirigerPosts(res, statut) : redirigerDashboard(res, draftId, statut));

  if (erreurTikTok || !code) {
    return rediriger('tiktok_refuse');
  }

  try {
    const redirectUri = TIKTOK_RETOUR;
    const tokenResp = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
      body: new URLSearchParams({
        client_key: process.env.TIKTOK_CLIENT_KEY,
        client_secret: process.env.TIKTOK_CLIENT_SECRET,
        code,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      }),
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      console.error('tiktok-callback : échec échange code —', JSON.stringify(tokenData));
      return rediriger('tiktok_erreur');
    }

    let username = null;
    try {
      const infoResp = await fetch('https://open.tiktokapis.com/v2/user/info/?fields=username', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const infoData = await infoResp.json();
      username = infoData?.data?.user?.username || null;
    } catch (e) {
      // Pas bloquant : on garde la connexion même sans le nom d'affichage.
    }

    if (pourArtisan) {
      let nom = username;
      if (!nom) {
        const r = await fetch('https://open.tiktokapis.com/v2/user/info/?fields=display_name', { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
        nom = (await r.json().catch(() => ({})))?.data?.user?.display_name || null;
      }
      await enregistrerReseau(artisanId, {
        tiktok_open_id: tokenData.open_id, tiktok_nom: nom, tiktok_token: tokenData.access_token, tiktok_refresh_token: tokenData.refresh_token || null,
        tiktok_expire_le: new Date(Date.now() + (tokenData.expires_in || 86400) * 1000).toISOString(),
      });
      return rediriger('tiktok_succes');
    }

    const champs = {
      tiktok_open_id: tokenData.open_id,
      tiktok_username: username,
      tiktok_access_token: tokenData.access_token,
      tiktok_refresh_token: tokenData.refresh_token || null,
      tiktok_expires_at: new Date(Date.now() + (tokenData.expires_in || 86400) * 1000).toISOString(),
    };
    if (posts) await upsertConnexionPosts(compteIdDepuis(draftId), champs);
    else await supabaseUpsertConnexion(draftId, champs);
    return rediriger('tiktok_succes');
  } catch (err) {
    console.error('Erreur tiktok-callback :', err);
    return rediriger('tiktok_erreur');
  }
}
