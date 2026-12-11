// POST → crée la session Stripe d'abonnement Skyeco Posts : 9 € HT/mois (10,80 € TTC), sans engagement.
import Stripe from 'stripe';
import { emailDeSession, compte } from './_lib/posts-auth.js';
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
export const CENTIMES_HT = 900;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée' });
  const email = emailDeSession(req);
  if (!email) return res.status(401).json({ error: 'Session expirée : reconnectez-vous.' });
  if (!(await verifierLimite('posts-pay:' + ipDepuisRequete(req), 10, 600))) return res.status(429).json({ error: 'Trop de tentatives, patientez quelques minutes.' });
  try {
    const c = await compte(email);
    if (!c) return res.status(401).json({ error: 'Session expirée.' });
    if (c.abonne) return res.status(400).json({ error: 'Vous êtes déjà abonné.' });
    const meta = { service: 'posts', email };
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription', payment_method_types: ['card'], locale: 'fr', customer_email: email,
      line_items: [{ price_data: { currency: 'eur', unit_amount: Math.round(CENTIMES_HT * 1.2), recurring: { interval: 'month' },
        product_data: { name: 'Skyeco Posts : 40 carrousels TikTok par mois', description: '9 € HT / mois, soit 10,80 € TTC (TVA 20 % incluse). Sans engagement, résiliable à tout moment.' } }, quantity: 1 }],
      metadata: meta, subscription_data: { metadata: meta },
      success_url: 'https://www.skyeco.fr/post/app.html?paiement=ok', cancel_url: 'https://www.skyeco.fr/post/app.html?paiement=annule',
    });
    return res.status(200).json({ url: session.url });
  } catch (e) {
    console.error('post-abonner :', e.message);
    return res.status(500).json({ error: "Le paiement n'a pas pu être préparé. Réessayez dans un instant." });
  }
}
