// Commissions des freelances Skyeco l’assistant pro (contrat freelance, nov. 2026).
//  - Prime de signature : 30 € HT, une fois, au 1er mois payé.
//  - Mise en service : 30 % de 290 € HT = 87 € HT, une fois, quand le client la paie.
//  - Récurrente : 15 % / 20 % / 25 % / 30 % du HT de l'abonnement selon le nombre
//    de clients du freelance abonnés et à jour (1-100 / 101-500 / 501-1000 / 1001+),
//    appliqué à TOUS ses clients. Le taux définitif est fixé au relevé mensuel
//    (api/cron-commissions-freelance.js) ; à l'encaissement on note le taux du moment.
// Les montants Stripe sont TTC (TVA 20 % incluse) : on repasse en HT.

export const PRIME_SIGNATURE = 30;
export const MISE_EN_SERVICE_HT = 290;
export const TAUX_MES = 0.30;
export const TVA = 0.20;

export function tauxPourNombre(n) {
  if (n >= 1001) return 30;
  if (n >= 501) return 25;
  if (n >= 101) return 20;
  return 15;
}

const r2 = (x) => Math.round(x * 100) / 100;

// lignes : [{ montantTTCcentimes, recurrente: bool }]
// deja : { prime: bool, mes: bool } — ce qui a déjà été commissionné pour ce client
// Retourne les lignes de commission à enregistrer.
export function calculerCommissions({ lignes, deja = {}, taux }) {
  const out = [];
  const htRec = r2(lignes.filter((l) => l.recurrente).reduce((s, l) => s + l.montantTTCcentimes, 0) / 100 / (1 + TVA));
  const htUnique = r2(lignes.filter((l) => !l.recurrente).reduce((s, l) => s + l.montantTTCcentimes, 0) / 100 / (1 + TVA));
  if (htRec > 0) {
    out.push({ type: 'recurrente', base_ht: htRec, taux, montant: r2(htRec * taux / 100) });
    if (!deja.prime) out.push({ type: 'prime', base_ht: 0, taux: null, montant: PRIME_SIGNATURE });
  }
  // Mise en service : ligne unique d'au moins 290 € HT (tolérance d'arrondi)
  if (!deja.mes && htUnique >= MISE_EN_SERVICE_HT - 0.05) {
    out.push({ type: 'mise_en_service', base_ht: MISE_EN_SERVICE_HT, taux: 30, montant: r2(MISE_EN_SERVICE_HT * TAUX_MES) });
  }
  return out;
}

export const moisDe = (d = new Date()) => {
  const p = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' }).format(d);
  return p.slice(0, 7);
};

// Enregistre les commissions d'un paiement Stripe pour un compte Skyeco l’assistant pro.
// sbFetch(path, init) : fetch vers Supabase REST avec la clé service.
export async function enregistrerCommissionsPaiement({ sbFetch, compte, invoiceId, lignes, date }) {
  if (!compte?.freelance_id) return [];
  const exist = await sbFetch(`freelance_commissions?compte_cle=eq.${encodeURIComponent(compte.cle)}&type=in.(prime,mise_en_service)&select=type`).then((r) => r.json());
  const deja = { prime: exist.some((e) => e.type === 'prime'), mes: exist.some((e) => e.type === 'mise_en_service') };
  const t = await sbFetch('rpc/freelance_taux', { method: 'POST', body: JSON.stringify({ p_freelance: compte.freelance_id }) }).then((r) => r.json());
  const taux = Number(t) || 15;
  const lignesC = calculerCommissions({ lignes, deja, taux });
  if (!lignesC.length) return [];
  const mois = moisDe(date);
  const rows = lignesC.map((l) => ({ ...l, freelance_id: compte.freelance_id, compte_cle: compte.cle, entreprise: compte.nom || null, stripe_invoice: invoiceId, mois }));
  // Une ligne à la fois : un doublon (webhook rejoué) n'empêche pas les autres.
  for (const row of rows) {
    await sbFetch('freelance_commissions?on_conflict=stripe_invoice,type', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(row),
    }).catch(() => {});
  }
  return rows;
}
