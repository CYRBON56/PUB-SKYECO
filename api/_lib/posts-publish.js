// api/_lib/posts-publish.js
// Publication (Instagram carrousel, Facebook, TikTok diaporama) pour les
// abonnés Skyeco Posts. Réutilise publierFacebook() de _lib/social-publish.js
// telle quelle (même forme de "connexion"). Instagram et TikTok ont besoin
// de leurs propres variantes ici car Mon Assistant Pro ne publie qu'une
// seule image à la fois, alors qu'un carrousel Skyeco Posts en a jusqu'à 5.
//
// ⚠️ Tant que l'app TikTok n'a pas passé l'audit "Content Posting API",
// TikTok force tous les posts en privé (SELF_ONLY) quel que soit le réglage
// demandé — limitation réelle de la plateforme, pas un bug ici (voir aussi
// tiktok-connect-start.js). Idem côté Meta : l'app doit être en mode "Live"
// avec les permissions instagram_content_publish / pages_manage_posts en
// Accès standard (pas seulement testeurs) pour qu'un abonné autre que
// Cyrille puisse se connecter et publier.
import { publierFacebook } from './social-publish.js';

export { publierFacebook };

async function attendreContainerPret(id, token, maxAttenteSec = 60) {
  const debut = Date.now();
  while ((Date.now() - debut) / 1000 < maxAttenteSec) {
    const r = await fetch(`https://graph.facebook.com/v21.0/${id}?fields=status_code&access_token=${encodeURIComponent(token)}`);
    const d = await r.json();
    if (d.status_code === 'FINISHED') return true;
    if (d.status_code === 'ERROR') return false;
    await new Promise((r2) => setTimeout(r2, 3000));
  }
  return false;
}

export async function publierInstagramCarrousel(connexion, { legende, urls }) {
  if (!connexion.ig_business_account_id || !connexion.access_token) throw new Error('Instagram non connecté.');
  const token = connexion.access_token;
  const igId = connexion.ig_business_account_id;

  if (urls.length === 1) {
    const cr = await fetch(`https://graph.facebook.com/v21.0/${igId}/media`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_url: urls[0], caption: legende, access_token: token }),
    });
    const cd = await cr.json();
    if (!cr.ok || !cd.id) throw new Error('Instagram (création) : ' + JSON.stringify(cd));
    await attendreContainerPret(cd.id, token, 30);
    const pr = await fetch(`https://graph.facebook.com/v21.0/${igId}/media_publish`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ creation_id: cd.id, access_token: token }),
    });
    const pd = await pr.json();
    if (!pr.ok || !pd.id) throw new Error('Instagram (publication) : ' + JSON.stringify(pd));
    return pd.id;
  }

  // Carrousel : un container enfant par image (is_carousel_item), puis un
  // container parent media_type=CAROUSEL qui les référence.
  const enfants = [];
  for (const url of urls.slice(0, 10)) {
    const cr = await fetch(`https://graph.facebook.com/v21.0/${igId}/media`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_url: url, is_carousel_item: true, access_token: token }),
    });
    const cd = await cr.json();
    if (!cr.ok || !cd.id) throw new Error('Instagram (diapo) : ' + JSON.stringify(cd));
    enfants.push(cd.id);
  }
  const parentRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ media_type: 'CAROUSEL', children: enfants, caption: legende, access_token: token }),
  });
  const parentData = await parentRes.json();
  if (!parentRes.ok || !parentData.id) throw new Error('Instagram (carrousel) : ' + JSON.stringify(parentData));
  await attendreContainerPret(parentData.id, token, 60);
  const pubRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media_publish`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ creation_id: parentData.id, access_token: token }),
  });
  const pubData = await pubRes.json();
  if (!pubRes.ok || !pubData.id) throw new Error('Instagram (publication carrousel) : ' + JSON.stringify(pubData));
  return pubData.id;
}

async function rafraichirTikTok(connexion) {
  const bientotExpire = !connexion.tiktok_expires_at || new Date(connexion.tiktok_expires_at).getTime() - Date.now() < 5 * 60 * 1000;
  if (!bientotExpire) return connexion.tiktok_access_token;
  if (!connexion.tiktok_refresh_token || !process.env.TIKTOK_CLIENT_KEY || !process.env.TIKTOK_CLIENT_SECRET) {
    throw new Error('TikTok : jeton expiré, reconnexion nécessaire.');
  }
  const r = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: process.env.TIKTOK_CLIENT_KEY,
      client_secret: process.env.TIKTOK_CLIENT_SECRET,
      grant_type: 'refresh_token',
      refresh_token: connexion.tiktok_refresh_token,
    }),
  });
  const d = await r.json();
  if (!r.ok || !d.access_token) throw new Error('TikTok : échec du rafraîchissement du jeton.');
  const expiresAt = new Date(Date.now() + (d.expires_in - 1800) * 1000).toISOString();
  await fetch(`${process.env.SUPABASE_URL}/rest/v1/posts_social_connections?compte_id=eq.${connexion.compte_id}`, {
    method: 'PATCH',
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ tiktok_access_token: d.access_token, tiktok_refresh_token: d.refresh_token || connexion.tiktok_refresh_token, tiktok_expires_at: expiresAt }),
  });
  return d.access_token;
}

export async function publierTikTokPhotos(connexion, { legende, urls }) {
  if (!connexion.tiktok_open_id) throw new Error('TikTok non connecté.');
  const token = await rafraichirTikTok(connexion);

  const creatorRes = await fetch('https://open.tiktokapis.com/v2/post/publish/creator_info/query/', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
  });
  const creatorData = await creatorRes.json();
  const options = creatorData?.data?.privacy_level_options || [];
  const ordre = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'];
  const privacyLevel = ordre.find((p) => options.includes(p)) || options[0] || 'SELF_ONLY';

  const r = await fetch('https://open.tiktokapis.com/v2/post/publish/content/init/', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      post_info: { title: legende.slice(0, 2200), privacy_level: privacyLevel, disable_comment: false, auto_add_music: true },
      source_info: { source: 'PULL_FROM_URL', photo_images: urls, photo_cover_index: 0 },
      post_mode: 'DIRECT_POST',
      media_type: 'PHOTO',
    }),
  });
  const d = await r.json();
  if (!r.ok || d?.error?.code !== 'ok') throw new Error('TikTok : ' + (d?.error?.message || JSON.stringify(d)));
  return { id: d?.data?.publish_id, privacy: privacyLevel };
}
