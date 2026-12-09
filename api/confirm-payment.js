// /api/confirm-payment.js
// Vérifie que l'abonnement Skyeco Pro (apercu.html, retour de
// create-checkout-session.js) a bien été souscrit côté Stripe, et publie le
// site. Appelé juste après la redirection de retour de Stripe Checkout.
//
// Sécurité/fiabilité (09/12/2026, audit) : ce fichier était, par erreur, une
// copie quasi intégrale d'api/confirm-ad-payment.js (recharge de budget
// publicitaire) — il exigeait `session.metadata.type === 'ad_budget'`, une
// metadata que create-checkout-session.js (abonnement Pro) ne pose JAMAIS.
// Conséquence concrète, pour CHAQUE artisan qui souscrivait réellement :
//   1. Ce endpoint renvoyait toujours une erreur 400 juste après le paiement
//      (page apercu.html bloquée sur "Le paiement n'a pas pu être confirmé").
//   2. Plus grave : aucune écriture de `stripe_subscription_id` n'avait
//      jamais lieu sur skyeco_pro_vitrine_drafts pour un abonnement réel
//      (seul confirm-payment.js pouvait le faire — aucun autre endpoint ni
//      le webhook Stripe ne le font). Or cancel-subscription.js,
//      pause-subscription.js, reprendre-subscription.js et
//      confirmer-pause.js traitent tous un `stripe_subscription_id` manquant
//      comme "essai gratuit, rien à résilier côté Stripe" : un artisan
//      cliquant sur "résilier" depuis son dashboard voyait sa vitrine
//      désactivée immédiatement SANS QUE SON ABONNEMENT STRIPE RÉEL NE SOIT
//      JAMAIS ANNULÉ — il continuait donc à être prélevé indéfiniment après
//      avoir cru résilier. Pause/reprise étaient cassées de la même façon.
// Ce fichier revérifie désormais la bonne session (abonnement Pro, pas
// budget pub), publie le site et enregistre stripe_subscription_id.
//
// Variables d'environnement requises :
//   STRIPE_SECRET_KEY
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Méthode non autorisée' });
  }

  const { sessionId, draftId } = req.body || {};
  if (!sessionId || !draftId) {
    return res.status(400).json({ error: 'sessionId ou draftId manquant' });
  }

  const supaHeaders = {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  };

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    // 'paid' : premier prélèvement immédiat (pas d'essai en cours).
    // 'no_payment_required' : abonnement démarré avec un trial_end dans le
    // futur (voir create-checkout-session.js) — aucune carte débitée tout
    // de suite, mais l'abonnement Stripe est bien créé.
    if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') {
      return res.status(402).json({ error: 'Paiement non confirmé.' });
    }
    if (session.mode !== 'subscription' || session.metadata?.draft_id !== draftId) {
      return res.status(400).json({ error: "Cette session ne correspond pas à ce site." });
    }

    // Publie le site et lie l'abonnement Stripe à ce brouillon — sans ce
    // lien, toute la gestion ultérieure de l'abonnement (résiliation, pause,
    // reprise, relance automatique) est impossible (voir note ci-dessus).
    const updateResp = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}`,
      {
        method: 'PATCH',
        headers: { ...supaHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({
          status: 'published',
          stripe_subscription_id: session.subscription || null,
          subscription_status: 'active',
        }),
      }
    );
    if (!updateResp.ok) {
      const errData = await updateResp.json().catch(() => ({}));
      console.error('Erreur publication du site après paiement :', JSON.stringify(errData));
      return res.status(500).json({ error: 'Paiement confirmé mais site non publié — contactez le support.' });
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('Erreur confirm-payment :', err);
    return res.status(500).json({ error: err.message });
  }
}
