// GET ?t=<jeton> → valide le lien reçu par mail, crée le compte si besoin, pose le cookie.
import { verifier, cookieSession, sbPosts } from './_lib/posts-auth.js';

export default async function handler(req, res) {
  const email = verifier('m', req.query?.t);
  if (!email) { res.statusCode = 302; res.setHeader('Location', '/post/?lien=expire#connexion'); return res.end(); }
  try {
    await sbPosts('posts_comptes?on_conflict=email', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ email, derniere_connexion: new Date().toISOString() }),
    });
  } catch (e) { console.error('post-session :', e.message); res.statusCode = 302; res.setHeader('Location', '/post/?lien=erreur#connexion'); return res.end(); }
  res.setHeader('Set-Cookie', cookieSession(email));
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = 302; res.setHeader('Location', '/post/app.html'); res.end();
}
