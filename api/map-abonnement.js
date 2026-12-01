// /api/map-abonnement.js
// Paiement Stripe de Skyeco l’assistant pro, depuis l'espace client (inscription/).
//  - body { cle, forfait: 1|2|3, mise_en_service: bool } → abonnement mensuel
//    (+ mise en service 290 € HT payée une seule fois sur la 1re facture)
//  - body { cle, seulement_mise_en_service: true } → paiement unique de la mise
//    en service pour un client déjà abonné qui la demande plus tard
// Moyens de paiement : ceux activés dans le Dashboard Stripe (carte, SEPA…). Prix TTC (TVA 20 %). Le webhook stripe-webhook.js
// met à jour le compte et calcule les commissions du freelance qui l'a apporté.
import Stripe from 'stripe';
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const TVA = 0.20;
const FORFAITS = { 1: { nom: 'Starter', ht: 89 }, 2: { nom: 'Pro', ht: 159 }, 3: { nom: 'Premium', ht: 279 } };
const MES_HT = 290;
const SB = process.env.SUPABASE_URL;
const H = { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' };
const ttc = (ht) => Math.round(ht * (1 + TVA) * 100);
const RETOUR = 'https://www.skyeco.fr/mon-assistant-pro/inscription/';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ erreur: 'Méthode non autorisée' });
  if (!(await verifierLimite('map-pay:' + ipDepuisRequete(req), 10, 600))) return res.status(429).json({ erreur: 'Trop de tentatives, patientez quelques minutes.' });
  const cle = String(req.body?.cle || '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(cle)) return res.status(400).json({ erreur: 'Compte introuvable.' });
  try {
    const rows = await fetch(`${SB}/rest/v1/map_comptes?cle=eq.${encodeURIComponent(cle)}&select=cle,nom,email,siret,stripe_customer,stripe_subscription,abonnement_statut,mise_en_service_payee`, { headers: H }).then((r) => r.json());
    const c = rows && rows[0];
    if (!c) return res.status(404).json({ erreur: 'Compte introuvable.' });
    const meta = { service: 'mon-assistant-pro', cle: c.cle };
    const mesLigne = { price_data: { currency: 'eur', unit_amount: ttc(MES_HT), product_data: { name: 'Skyeco l’assistant pro — mise en service clé en main', description: 'Paiement unique : branchement de vos mails, logiciel de devis et téléphonie. Prix TTC (TVA 20 % incluse).' } }, quantity: 1 };
    const base = { locale: 'fr', success_url: RETOUR + '?abonnement=ok', cancel_url: RETOUR + '?abonnement=annule' };
    if (c.stripe_customer) base.customer = c.stripe_customer; else if (c.email) base.customer_email = c.email;

    if (req.body?.seulement_mise_en_service) {
      if (c.mise_en_service_payee) return res.status(400).json({ erreur: 'La mise en service est déjà réglée pour ce compte.' });
      const s = await stripe.checkout.sessions.create({ ...base, mode: 'payment', line_items: [mesLigne], metadata: { ...meta, type: 'mise_en_service' }, payment_intent_data: { metadata: { ...meta, type: 'mise_en_service' } }, invoice_creation: { enabled: true, invoice_data: { metadata: { ...meta, type: 'mise_en_service' } } } });
      return res.status(200).json({ url: s.url });
    }

    if (c.stripe_subscription && ['active', 'past_due', 'trialing'].includes(c.abonnement_statut)) return res.status(400).json({ erreur: 'Vous êtes déjà abonné.' });
    const f = FORFAITS[Number(req.body?.forfait)] || FORFAITS[2];
    const items = [{ price_data: { currency: 'eur', unit_amount: ttc(f.ht), recurring: { interval: 'month' }, product_data: { name: `Skyeco l’assistant pro — forfait ${f.nom}`, description: 'Sans engagement, résiliable à tout moment. Prix TTC (TVA 20 % incluse).' } }, quantity: 1 }];
    if (req.body?.mise_en_service && !c.mise_en_service_payee) items.push(mesLigne);
    const m = { ...meta, forfait: f.nom };
    const s = await stripe.checkout.sessions.create({ ...base, mode: 'subscription', line_items: items, metadata: m, subscription_data: { metadata: m } });
    return res.status(200).json({ url: s.url });
  } catch (e) {
    console.error('map-abonnement :', e.message);
    return res.status(500).json({ erreur: "Le paiement n'a pas pu être préparé. Réessayez dans un instant." });
  }
}
