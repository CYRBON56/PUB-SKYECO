// /api/post-social-publier.js
// POST { images: ["data:image/jpeg;base64,…", …] (≤5), legende, hashtags?, reseaux? }
// → téléverse les images (déjà dessinées côté navigateur par app.html, donc
// identiques à ce que "Enregistrer les 5 images" produit), puis publie sur
// chaque réseau connecté et demandé (Instagram en vrai carrousel, Facebook
// en photo, TikTok en diaporama). Authentifié par le cookie de session
// Skyeco Posts (posts-auth.js).
import { emailDeSession, compte } from './_lib/posts-auth.js';
import { connexionPosts, uploaderImagePosts, enregistrerPostPosts } from './_lib/posts-social.js';
import { publierFacebook, publierInstagramCarrousel, publierTikTokPhotos } from './_lib/posts-publish.js';
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

const RESEAUX_VALIDES = ['facebook', 'instagram', 'tiktok'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST uniquement' });

  const email = emailDeSession(req);
  if (!email) return res.status(401).json({ error: 'non_authentifie' });
  if (!(await verifierLimite('post-publier:' + email, 20, 3600)) || !(await verifierLimite('post-publier-ip:' + ipDepuisRequete(req), 40, 3600))) {
    return res.status(429).json({ error: 'Trop de publications, réessayez plus tard.' });
  }

  const c = await compte(email);
  if (!c) return res.status(401).json({ error: 'compte_introuvable' });

  const images = Array.isArray(req.body?.images) ? req.body.images.slice(0, 5) : [];
  const legende = String(req.body?.legende || '').slice(0, 2200);
  const hashtags = Array.isArray(req.body?.hashtags) ? req.body.hashtags.slice(0, 10).map((h) => String(h).slice(0, 40)) : [];
  const reseauxDemandes = Array.isArray(req.body?.reseaux) && req.body.reseaux.length
    ? req.body.reseaux.filter((r) => RESEAUX_VALIDES.includes(r))
    : RESEAUX_VALIDES;

  if (!images.length) return res.status(400).json({ error: 'Aucune image à publier.' });
  if (!legende.trim()) return res.status(400).json({ error: 'Légende manquante.' });

  const connexion = await connexionPosts(c.id);
  if (!connexion) return res.status(400).json({ error: 'Connectez au moins un réseau avant de publier.', raison: 'non_connecte' });

  let urls;
  try {
    urls = await Promise.all(images.map((img, i) => uploaderImagePosts(c.id, img, i)));
  } catch (e) {
    return res.status(400).json({ error: e.message || 'Image invalide.' });
  }

  const resultats = {};
  if (reseauxDemandes.includes('instagram') && connexion.ig_business_account_id) {
    try { resultats.instagram = { id: await publierInstagramCarrousel(connexion, { legende, urls }) }; }
    catch (e) { resultats.instagram = { erreur: (e.message || String(e)).slice(0, 500) }; }
  }
  if (reseauxDemandes.includes('facebook') && connexion.facebook_page_id) {
    try { resultats.facebook = { id: await publierFacebook(connexion, { legende, photoUrl: urls[0] }) }; }
    catch (e) { resultats.facebook = { erreur: (e.message || String(e)).slice(0, 500) }; }
  }
  if (reseauxDemandes.includes('tiktok') && connexion.tiktok_open_id) {
    try {
      const r = await publierTikTokPhotos(connexion, { legende, urls });
      resultats.tiktok = { id: r.id, privacy: r.privacy };
    } catch (e) { resultats.tiktok = { erreur: (e.message || String(e)).slice(0, 500) }; }
  }

  if (!Object.keys(resultats).length) {
    return res.status(400).json({ error: 'Aucun réseau connecté parmi ceux demandés.', raison: 'non_connecte' });
  }

  await enregistrerPostPosts(c.id, { image_urls: urls, legende, hashtags, reseaux_cibles: reseauxDemandes, resultats }).catch(() => {});

  res.status(200).json({ success: true, resultats });
}
