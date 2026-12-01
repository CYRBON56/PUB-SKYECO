// /api/map-test-freelance.js
// Compte TEST gratuit de Skyeco l’assistant pro pour un commercial freelance (30 jours, toutes
// les fonctions), pour qu'il l'essaie sur sa propre entreprise avant de le vendre.
// Le freelance obtient un jeton depuis son espace (api/standard-freelance?action=compte_test),
// s'inscrit normalement, puis l'inscription appelle :
//   POST { cle, jeton } → transforme le compte qu'il vient de créer en compte test.
// Aucune commission sur ce compte ; un seul compte test par freelance.
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const sb = async (p, init = {}) => {
  const r = await fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', Prefer: init.prefer || 'return=representation', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};
export const JOURS_TEST = 30;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ erreur: 'Méthode non autorisée' });
  if (!(await verifierLimite('map-test:' + ipDepuisRequete(req), 10, 3600))) return res.status(429).json({ erreur: 'Trop de tentatives.' });
  const cle = String(req.body?.cle || ''), jeton = String(req.body?.jeton || '');
  if (!/^[a-f0-9]{20,}$/.test(cle) || !/^[a-f0-9]{32,}$/.test(jeton)) return res.status(400).json({ erreur: 'Lien de test invalide.' });
  try {
    const f = (await sb(`freelances?test_jeton=eq.${jeton}&select=id,prenom,test_jeton_exp,actif`))[0];
    if (!f || f.actif === false || new Date(f.test_jeton_exp) < new Date()) return res.status(403).json({ erreur: 'Lien de test expiré : redemandez-le depuis votre espace freelance.' });
    const deja = (await sb(`map_comptes?test_freelance_id=eq.${f.id}&select=cle`))[0];
    if (deja && deja.cle !== cle) return res.status(409).json({ erreur: 'Vous avez déjà un compte test.' });
    const c = (await sb(`map_comptes?cle=eq.${cle}&select=cle,cree_le,abonnement_statut`))[0];
    if (!c || c.abonnement_statut) return res.status(404).json({ erreur: 'Compte introuvable.' });
    if (Date.now() - new Date(c.cree_le).getTime() > 2 * 3600000) return res.status(403).json({ erreur: 'Ce compte ne vient pas d\'être créé.' });
    const essai_fin = new Date(Date.now() + JOURS_TEST * 86400000).toISOString();
    await sb(`map_comptes?cle=eq.${cle}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ test_freelance_id: f.id, freelance_id: null, essai_fin }) });
    await sb(`freelances?id=eq.${f.id}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ test_jeton: null, test_jeton_exp: null }) });
    return res.status(200).json({ ok: true, essai_fin });
  } catch (e) {
    console.error('map-test-freelance :', e.message);
    return res.status(500).json({ erreur: 'Souci technique, réessayez.' });
  }
}
