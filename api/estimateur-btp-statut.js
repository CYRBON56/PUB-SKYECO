// /api/estimateur-btp-statut.js
// Revérifie l'état d'accès (essai en cours / expiré / acheté) d'un email
// pour l'Estimateur BTP — utilisé en tâche de fond par estimateur-btp.html
// quand une connexion réseau est disponible (l'appli reste utilisable hors
// ligne entre deux vérifications, avec le dernier état connu), et juste
// après un retour de paiement Stripe pour confirmer l'achat sans attendre le
// webhook.
//
// Sécurité (09/12/2026, audit) : l'email seul ne prouvait pas la possession
// du compte (fuite de l'état d'abonnement/réglages à qui connaît l'email) —
// on exige désormais en plus un jeton obtenu après vérification de l'email
// (voir api/estimateur-btp-verifier-email.js).
//
// Variables d'environnement requises : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DASHBOARD_SESSION_SECRET, STRIPE_SECRET_KEY

import Stripe from 'stripe';
import { signerTokenEmail, tokenEmailValide } from './_lib/estimateur-btp-auth.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Preuve alternative juste après un paiement Stripe réussi (retour de
// estimateur-btp-checkout.js) : pas besoin de repasser par le code de
// vérification email si on peut prouver, en revérifiant directement auprès
// de Stripe, qu'UN paiement vient d'être validé pour CET email précis.
async function sessionStripePayeePourEmail(sessionId, emailAttendu) {
  if (!sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    return !!(
      session &&
      session.payment_status === 'paid' &&
      session.metadata?.product === 'estimateur-btp' &&
      String(session.metadata?.email || '').toLowerCase() === emailAttendu
    );
  } catch (e) {
    return false;
  }
}

async function supabaseRequest(path) {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase error ${res.status}: ${text}`);
  }
  return res.json();
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }

  const email = String(req.query?.email || '').trim().toLowerCase();
  const token = String(req.query?.token || '');
  const sessionId = String(req.query?.session_id || '');
  if (!email) {
    return res.status(400).json({ success: false, error: 'Email manquant' });
  }
  const viaPaiement = sessionId && (await sessionStripePayeePourEmail(sessionId, email));
  if (!viaPaiement && !tokenEmailValide(token, email)) {
    return res.status(401).json({ success: false, error: 'non_authentifie' });
  }

  try {
    const rows = await supabaseRequest(
      `estimateur_btp_acces?email=eq.${encodeURIComponent(email)}&select=email,essai_fin,abonnement_actif,source,reglages,overrides,postesPerso:postes_perso,postesMasques:postes_masques&limit=1`
    );
    if (!rows.length) {
      return res.status(404).json({ success: false, error: 'Aucun essai trouvé pour cet email' });
    }
    return res.status(200).json({ success: true, ...rows[0], token: signerTokenEmail(email) });
  } catch (err) {
    console.error('estimateur-btp-statut error:', err.message);
    return res.status(500).json({ success: false, error: 'Erreur serveur' });
  }
}
