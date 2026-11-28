// Événements Stripe de Mon Assistant Pro (metadata.service = 'mon-assistant-pro'),
// appelé depuis api/stripe-webhook.js avant le switch général.
// Met à jour map_comptes et enregistre les commissions du freelance qui a apporté le client.
import { enregistrerCommissionsPaiement, MISE_EN_SERVICE_HT, TVA } from './commissions-freelance.js';

const SERVICE = 'mon-assistant-pro';

export async function traiterMonAssistantPro(event, stripe) {
  const SB = process.env.SUPABASE_URL + '/rest/v1/';
  const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const sbFetch = (p, init = {}) => fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const compteDe = async (cle) => (cle ? (await sbFetch(`map_comptes?cle=eq.${encodeURIComponent(cle)}&select=cle,nom,freelance_id,mise_en_service_payee`).then((r) => r.json()))[0] : null);
  const maj = (cle, champs) => sbFetch(`map_comptes?cle=eq.${encodeURIComponent(cle)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(champs) });
  const o = event.data.object;

  // 1) Fin du paiement Checkout
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    if (o.metadata?.service !== SERVICE || !o.metadata?.cle) return false;
    const cle = o.metadata.cle;
    if (o.mode === 'subscription') {
      await maj(cle, { stripe_customer: o.customer || null, stripe_subscription: o.subscription || null, forfait: o.metadata.forfait || null, abonnement_statut: 'active', abonne_le: new Date().toISOString() });
    } else if (o.mode === 'payment' && o.metadata.type === 'mise_en_service' && o.payment_status === 'paid') {
      await maj(cle, { stripe_customer: o.customer || null, mise_en_service_payee: true });
      const compte = await compteDe(cle);
      await enregistrerCommissionsPaiement({ sbFetch, compte, invoiceId: o.invoice || o.id, lignes: [{ montantTTCcentimes: o.amount_total || 0, recurrente: false }], date: new Date() });
    }
    return true;
  }

  // 2) Paiement d'une facture d'abonnement (1re facture puis chaque mois)
  if (event.type === 'invoice.payment_succeeded') {
    const subId = o.subscription || o.parent?.subscription_details?.subscription;
    if (!subId || !(o.amount_paid > 0)) return false;
    const sub = await stripe.subscriptions.retrieve(typeof subId === 'string' ? subId : subId.id);
    if (sub.metadata?.service !== SERVICE || !sub.metadata?.cle) return false;
    const cle = sub.metadata.cle;
    const inv = await stripe.invoices.retrieve(o.id, { expand: ['lines'] });
    const lignes = (inv.lines?.data || []).map((l) => ({ montantTTCcentimes: l.amount || 0, recurrente: !!(l.price?.recurring || l.type === 'subscription' || l.parent?.type === 'subscription_item_details') }));
    const champs = { abonnement_statut: 'active', stripe_subscription: sub.id, stripe_customer: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id };
    const unique = lignes.filter((l) => !l.recurrente).reduce((s, l) => s + l.montantTTCcentimes, 0) / 100 / (1 + TVA);
    if (unique >= MISE_EN_SERVICE_HT - 0.05) champs.mise_en_service_payee = true;
    const compte = await compteDe(cle);
    await maj(cle, champs);
    await enregistrerCommissionsPaiement({ sbFetch, compte, invoiceId: o.id, lignes, date: new Date((o.status_transitions?.paid_at || o.created) * 1000) });
    return true;
  }

  // 3) Statut de l'abonnement (impayé, résilié…)
  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    if (o.metadata?.service !== SERVICE || !o.metadata?.cle) return false;
    await maj(o.metadata.cle, { abonnement_statut: event.type === 'customer.subscription.deleted' ? 'canceled' : o.status });
    return true;
  }
  return false;
}
