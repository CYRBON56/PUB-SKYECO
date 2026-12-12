// api/_lib/posts-social.js
// Connexions réseaux sociaux + historique de publication pour les abonnés
// Skyeco Posts (table posts_comptes, clé bigint) — séparé de
// skyeco_pro_social_connections / skyeco_pro_social_posts (Mon Assistant
// Pro, clé draft_id uuid) : deux produits distincts, aucun lien entre les
// deux jeux de tables.
//
// Mêmes noms de colonnes que skyeco_pro_social_connections pour
// facebook_page_id / facebook_access_token / ig_business_account_id /
// access_token / tiktok_* : ça permet de réutiliser telles quelles les
// fonctions bas niveau de _lib/social-publish.js (publierFacebook...), qui
// ne font aucune hypothèse sur la table d'origine, seulement sur la forme
// de l'objet "connexion" reçu.

const SB = () => process.env.SUPABASE_URL;
const H = () => ({
  apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
  'Content-Type': 'application/json',
});

export async function upsertConnexionPosts(compteId, champs) {
  const r = await fetch(`${SB()}/rest/v1/posts_social_connections?on_conflict=compte_id`, {
    method: 'POST',
    headers: { ...H(), Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ compte_id: compteId, updated_at: new Date().toISOString(), ...champs }]),
  });
  if (!r.ok) throw new Error('posts_social_connections upsert : ' + (await r.text()));
}

export async function connexionPosts(compteId) {
  const r = await fetch(`${SB()}/rest/v1/posts_social_connections?compte_id=eq.${compteId}&select=*`, { headers: H() });
  if (!r.ok) return null;
  const rows = await r.json();
  return rows[0] || null;
}

// Téléverse une image (data URL base64) dans le bucket public existant
// skyeco-pro-media, sous un chemin propre à Skyeco Posts. Renvoie l'URL
// publique à passer aux API Meta/TikTok (qui vont la chercher elles-mêmes
// côté serveur, voir ssrf-guard.js pour la même précaution côté lecture).
export async function uploaderImagePosts(compteId, dataUrl, index) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error(`Image ${index + 1} invalide.`);
  const buffer = Buffer.from(m[2], 'base64');
  // Limite basse : 5 images dans UNE requête doivent rester sous la limite de
  // taille de requête des fonctions serverless Vercel (4.5 Mo, non négociable).
  if (buffer.length > 650_000) throw new Error(`Image ${index + 1} trop lourde.`);
  if (buffer.length < 200) throw new Error(`Image ${index + 1} vide.`);
  const chemin = `posts/${compteId}/${Date.now()}-${index}.${m[1] === 'png' ? 'png' : m[1] === 'webp' ? 'webp' : 'jpg'}`;
  const r = await fetch(`${SB()}/storage/v1/object/skyeco-pro-media/${chemin}`, {
    method: 'POST',
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': `image/${m[1]}`,
      'x-upsert': 'true',
    },
    body: buffer,
  });
  if (!r.ok) throw new Error(`Téléversement de l'image ${index + 1} : ` + (await r.text()));
  return `${SB()}/storage/v1/object/public/skyeco-pro-media/${chemin}`;
}

export async function enregistrerPostPosts(compteId, { image_urls, legende, hashtags, reseaux_cibles, resultats }) {
  const auMoinsUnSucces = Object.values(resultats).some((r) => r && r.id);
  await fetch(`${SB()}/rest/v1/posts_social_posts`, {
    method: 'POST',
    headers: { ...H(), Prefer: 'return=minimal' },
    body: JSON.stringify([{
      compte_id: compteId,
      image_urls,
      legende,
      hashtags,
      reseaux_cibles,
      statut: auMoinsUnSucces ? 'publie' : 'echec',
      ig_media_id: resultats.instagram?.id || null,
      ig_erreur: resultats.instagram?.erreur || null,
      fb_post_id: resultats.facebook?.id || null,
      fb_erreur: resultats.facebook?.erreur || null,
      tiktok_post_id: resultats.tiktok?.id || null,
      tiktok_privacy: resultats.tiktok?.privacy || null,
      tiktok_erreur: resultats.tiktok?.erreur || null,
    }]),
  });
}
