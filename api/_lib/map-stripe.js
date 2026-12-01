// Événements Stripe de Skyeco l’assistant pro (metadata.service = 'mon-assistant-pro'),
// appelé depuis api/stripe-webhook.js avant le switch général.
// Met à jour map_comptes et enregistre les commissions du freelance qui a apporté le client.
import { enregistrerCommissionsPaiement, MISE_EN_SERVICE_HT, TVA } from './commissions-freelance.js';

const SERVICE = 'mon-assistant-pro';

async function alerterAdmin(texte) {
  try {
    const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !tok) return;
    await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: process.env.ADMIN_PHONE || '+33645688394', From: process.env.TWILIO_FROM_NUMBER || '+15715873896', Body: texte }),
    });
  } catch (e) { console.error('SMS admin :', e.message); }
}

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

  // 3) Remboursement total ou litige (opposition bancaire) : les commissions de ce paiement sont annulées.
  //    Non encore versées -> supprimées ; déjà versées -> ligne de régularisation négative (déduite du mois suivant).
  if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
    const charge = event.type === 'charge.refunded' ? o : await stripe.charges.retrieve(typeof o.charge === 'string' ? o.charge : o.charge?.id);
    if (!charge) return false;
    // Identifiants sous lesquels les commissions ont pu être enregistrées
    const ids = [];
    const inv = charge.invoice ? (typeof charge.invoice === 'string' ? charge.invoice : charge.invoice.id) : null;
    if (inv) ids.push(inv);
    if (charge.payment_intent) {
      const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent.id;
      const ss = await stripe.checkout.sessions.list({ payment_intent: pi, limit: 1 }).catch(() => ({ data: [] }));
      for (const x of ss.data || []) { if (x.invoice) ids.push(typeof x.invoice === 'string' ? x.invoice : x.invoice.id); ids.push(x.id); }
    }
    if (!ids.length) return false;
    const lignes = await sbFetch(`freelance_commissions?stripe_invoice=in.(${ids.map(encodeURIComponent).join(',')})&type=neq.regularisation&annulee=eq.false&select=*`).then((r) => r.json());
    if (!Array.isArray(lignes) || !lignes.length) return false;
    if (event.type === 'charge.refunded' && !charge.refunded) {
      await alerterAdmin(`Skyeco : remboursement PARTIEL de ${(charge.amount_refunded / 100).toFixed(2)} € chez ${lignes[0].entreprise || 'un client'} (Skyeco l’assistant pro). Commission freelance à ajuster à la main si besoin.`);
      return true;
    }
    const motif = event.type === 'charge.refunded' ? 'remboursement' : 'litige bancaire';
    const mois = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
    let total = 0;
    for (const l of lignes) {
      if (!l.versee_le) {
        await sbFetch(`freelance_commissions?id=eq.${l.id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      } else {
        await sbFetch(`freelance_commissions?id=eq.${l.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ annulee: true, motif }) });
        await sbFetch('freelance_commissions?on_conflict=stripe_invoice,type', {
          method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify({ freelance_id: l.freelance_id, compte_cle: l.compte_cle, entreprise: l.entreprise, type: 'regularisation', stripe_invoice: `reg:${l.stripe_invoice}:${l.type}`, base_ht: 0, montant: -Number(l.montant || 0), mois, motif }),
        });
      }
      total += Number(l.montant || 0);
    }
    await alerterAdmin(`Skyeco : ${motif} sur un client Skyeco l’assistant pro (${lignes[0].entreprise || ''}). Commission freelance annulée : ${total.toFixed(2)} € HT.`);
    return true;
  }

  // 4) Statut de l'abonnement (impayé, résilié…)
  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    if (o.metadata?.service !== SERVICE || !o.metadata?.cle) return false;
    await maj(o.metadata.cle, { abonnement_statut: event.type === 'customer.subscription.deleted' ? 'canceled' : o.status });
    return true;
  }
  return false;
}
