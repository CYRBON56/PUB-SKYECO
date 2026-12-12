// /api/map-relances.js — activer / couper les relances de devis d'un compte Skyeco l'assistant pro
//  GET  ?cle=…                          → { actif, delai_jours, max, en_attente }
//  POST { cle, actif, delai_jours?, max? } → enregistre dans map_comptes.etat.relances
// La clé de compte (cle) sert d'identifiant, comme pour /api/map-devis.
// Le travail lui-même est fait chaque jour par /api/cron-map-relances.
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const sb = async (p, init = {}) => {
  const r = await fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Supabase ${r.status}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};

export default async function handler(req, res) {
  try {
    if (!(await verifierLimite(`map-relances:${ipDepuisRequete(req)}`, 30, 600))) return res.status(429).json({ erreur: 'Trop de tentatives, réessayez plus tard.' });
  } catch { /* limiteur indisponible : on continue */ }
  const cle = String((req.method === 'POST' ? req.body?.cle : req.query?.cle) || '').trim();
  if (!cle) return res.status(400).json({ erreur: 'Clé de compte manquante' });
  const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(cle)}&select=cle,etat`))[0];
  if (!c) return res.status(404).json({ erreur: 'Compte introuvable' });
  const etat = c.etat || {};
  const r = etat.relances || {};

  if (req.method === 'GET') {
    const enAttente = await sb(`map_devis?compte_cle=eq.${encodeURIComponent(cle)}&signe_le=is.null&envoye_le=not.is.null&statut=not.in.(signe,refuse,echec_envoi,annule)&select=id`);
    return res.status(200).json({ actif: r.actif === true, delai_jours: r.delai_jours || 7, max: r.max || 2, en_attente: enAttente.length });
  }
  if (req.method !== 'POST') return res.status(405).end();
  const b = req.body || {};
  const nouv = {
    actif: b.actif === true,
    delai_jours: Math.max(3, Math.min(30, Number(b.delai_jours) || r.delai_jours || 7)),
    max: Math.max(1, Math.min(3, Number(b.max) || r.max || 2)),
    maj: new Date().toISOString(),
  };
  await sb(`map_comptes?cle=eq.${encodeURIComponent(cle)}`, { method: 'PATCH', body: JSON.stringify({ etat: { ...etat, relances: nouv } }) });
  return res.status(200).json({ ok: true, ...nouv });
}
