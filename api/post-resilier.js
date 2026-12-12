// POST {annuler?:true} → résilie à la fin de la période payée (ou annule la résiliation).
import Stripe from 'stripe';
import { emailDeSession, compte, sbPosts } from './_lib/posts-auth.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée' });
  const email = emailDeSession(req);
  if (!email) return res.status(401).json({ error: 'Session expirée : reconnectez-vous.' });
  try {
    const c = await compte(email);
    if (!c || !c.abonne || !c.stripe_subscription_id) return res.status(400).json({ error: "Aucun abonnement en cours." });
    const annuler = req.body?.annuler_resiliation === true;
    const sub = await stripe.subscriptions.update(c.stripe_subscription_id, { cancel_at_period_end: !annuler });
    await sbPosts(`posts_comptes?email=eq.${encodeURIComponent(email)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ resilie_en_fin_periode: !annuler, fin_periode: new Date(sub.current_period_end * 1000).toISOString() }) });
    return res.status(200).json({ ok: true, resilie_en_fin_periode: !annuler, fin_periode: new Date(sub.current_period_end * 1000).toISOString() });
  } catch (e) {
    console.error('post-resilier :', e.message);
    return res.status(500).json({ error: "Action impossible pour l'instant. Réessayez." });
  }
}
