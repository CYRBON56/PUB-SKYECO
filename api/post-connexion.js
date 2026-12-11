// POST { email } → envoie le lien de connexion Skyeco Posts.
import { signer } from './_lib/posts-auth.js';
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée' });
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: 'Adresse e-mail invalide.' });
  if (!(await verifierLimite('posts-co-ip:' + ipDepuisRequete(req), 8, 900)) || !(await verifierLimite('posts-co:' + email, 4, 900)))
    return res.status(429).json({ error: 'Trop de demandes. Réessayez dans quelques minutes.' });
  const lien = 'https://www.skyeco.fr/api/post-session?t=' + encodeURIComponent(signer('m', email, 20 * 60));
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Skyeco Posts <chantiers@ecoskybyrms.fr>', to: [email], subject: 'Votre lien de connexion Skyeco Posts',
        html: `<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;color:#14213D">
<h2 style="margin:0 0 12px">Skyeco Posts</h2>
<p>Touchez le bouton pour ouvrir votre espace. Ce lien est valable 20 minutes.</p>
<p><a href="${lien}" style="display:inline-block;background:#F5B700;color:#14213D;font-weight:700;padding:14px 22px;border-radius:12px;text-decoration:none">Ouvrir Skyeco Posts</a></p>
<p style="font-size:13px;color:#5B6476">Vous n'avez rien demandé ? Ignorez ce message, personne ne peut se connecter sans ce lien.</p></div>`,
      }),
    });
    if (!r.ok) throw new Error('Resend ' + r.status);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('post-connexion :', e.message);
    return res.status(500).json({ error: "Le mail n'a pas pu partir. Réessayez dans un instant." });
  }
}
