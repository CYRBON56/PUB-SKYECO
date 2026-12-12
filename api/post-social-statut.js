// /api/post-social-statut.js — GET : quels réseaux sont connectés pour cet abonné.
import { emailDeSession, compte } from './_lib/posts-auth.js';
import { connexionPosts } from './_lib/posts-social.js';

export default async function handler(req, res) {
  const email = emailDeSession(req);
  if (!email) return res.status(401).json({ error: 'non_authentifie' });
  const c = await compte(email);
  if (!c) return res.status(401).json({ error: 'compte_introuvable' });
  const cx = await connexionPosts(c.id);
  res.status(200).json({
    facebook: !!(cx && cx.facebook_page_id && cx.facebook_access_token),
    facebook_nom: cx?.facebook_page_name || null,
    instagram: !!(cx && cx.ig_business_account_id && cx.access_token),
    instagram_nom: cx?.ig_username || null,
    tiktok: !!(cx && cx.tiktok_open_id && cx.tiktok_access_token),
    tiktok_nom: cx?.tiktok_username || null,
  });
}
