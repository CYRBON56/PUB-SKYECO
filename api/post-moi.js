// GET → état du compte connecté ; POST {action:'deconnexion'} → efface le cookie.
import { emailDeSession, compte, etat, cookieEfface } from './_lib/posts-auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'POST' && req.body?.action === 'deconnexion') { res.setHeader('Set-Cookie', cookieEfface); return res.status(200).json({ ok: true }); }
  const email = emailDeSession(req);
  if (!email) return res.status(401).json({ error: 'Non connecté' });
  try {
    const c = await compte(email);
    if (!c) return res.status(401).json({ error: 'Non connecté' });
    return res.status(200).json(etat(c));
  } catch (e) { return res.status(500).json({ error: 'Erreur, réessayez.' }); }
}
