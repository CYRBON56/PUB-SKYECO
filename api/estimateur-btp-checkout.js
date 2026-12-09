// /api/estimateur-btp-checkout.js
// Crée une session Stripe pour ACHETER l'Estimateur BTP — 29,90€ HT, achat
// UNIQUE et FIXE, pas d'abonnement (revu deux fois le 25/09/2026, tranché
// définitivement par Cyrille : l'essai gratuit de 2 jours reste bien présent
// — voir api/estimateur-btp-essai.js — mais ce qui suit n'est plus un
// abonnement mensuel qui se renouvelle tout seul : un seul paiement de
// 29,90€ HT, jamais reprélevé). Appelé soit à la fin de l'essai gratuit
// (paywall), soit plus tôt si la personne choisit de payer avant la fin de
// l'essai.
//
// Même principe que create-checkout-session.js (Skyeco Pro) pour la TVA :
// elle est directement incluse dans unit_amount (prix TTC), pas de calcul de
// taxe Stripe séparé. mode: 'payment' (paiement unique) — voir
// api/stripe-webhook.js pour la livraison de l'accès une fois ce paiement
// confirmé.
//
// Variable d'environnement requise : STRIPE_SECRET_KEY

import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const TAUX_TVA = 0.20;
const PRIX_CENTIMES_HT = 2990; // 29,90€ HT, achat unique

function emailValide(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Méthode non autorisée' });
  }

  const email = (req.body?.email || '').trim().toLowerCase();
  if (!emailValide(email)) {
    return res.status(400).json({ error: 'Email invalide' });
  }

  // 28/09/2026 : infos entreprise demandées au moment de l'achat (plus au
  // démarrage de l'essai) — conservées dans les métadonnées Stripe.
  const nettoyer = (v, max) => String(v || '').replace(/[\r\n]/g, ' ').trim().slice(0, max);
  const siret = nettoyer(req.body?.siret, 20).replace(/\s/g, '');
  const telephone = nettoyer(req.body?.telephone, 30);
  const entreprise = nettoyer(req.body?.entreprise, 200);

  const origin = req.headers.origin || `https://${req.headers.host}`;
  const centimesTTC = Math.round(PRIX_CENTIMES_HT * (1 + TAUX_TVA));

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      locale: 'fr',
      customer_email: email,
      line_items: [
        {
          price_data: {
            currency: 'eur',
            unit_amount: centimesTTC,
            product_data: {
              name: 'Estimateur BTP — accès à vie',
              description: `Achat unique, ${(PRIX_CENTIMES_HT / 100).toFixed(2)} € HT — TVA 20% incluse, aucun abonnement ni prélèvement ultérieur. Calculateur de devis chantier, catalogue de prix BTP, utilisable hors connexion.`,
            },
          },
          quantity: 1,
        },
      ],
      metadata: { product: 'estimateur-btp', email, siret, telephone, entreprise },
      // session_id (09/12/2026) : preuve de paiement vérifiable côté serveur
      // au retour, pour obtenir un jeton d'accès sans repasser par le code
      // de vérification email — voir api/estimateur-btp-statut.js.
      success_url: `${origin}/estimateur-btp.html?paiement=ok&email=${encodeURIComponent(email)}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/estimateur-btp.html?paiement=annule`,
    });

    return res.status(200).json({ url: session.url });
  } catch (err) {
    console.error('estimateur-btp-checkout error:', err.message);
    return res.status(500).json({ error: err.message });
  }
}
