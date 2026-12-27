// /api/_lib/artisan-reseaux.js — 27/12/2026
// Rattachement des comptes Instagram / TikTok d'un artisan depuis l'onglet
// « Mes réseaux » de son application (SalesFlow, public/artisan.html).
// L'appli identifie l'artisan puis pose un cookie HttpOnly à durée courte
// (api/artisan-espace.js, action reseaux_lien). Ce cookie est exigé au départ
// ET au retour : un lien d'autorisation envoyé à quelqu'un d'autre ne peut
// donc pas rattacher le compte d'un tiers à l'espace d'un artisan.
import crypto from 'crypto';

const PREFIXE = 'artisan:';
const SB = () => process.env.SUPABASE_URL;
const H = () => ({ apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' });
const hash = (v) => crypto.createHash('sha256').update(v).digest('hex');

export const sujetArtisan = (id) => PREFIXE + id;
export const estArtisan = (sujet) => String(sujet || '').startsWith(PREFIXE);

// Identifiant de l'artisan qui a ouvert la connexion dans CE navigateur, ou null.
export async function artisanDuCookie(req) {
  const m = /(?:^|;\s*)sk_reseaux=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '');
  if (!m) return null;
  const r = await fetch(`${SB()}/rest/v1/artisan_reseaux_liens?jeton_hash=eq.${hash(m[1])}&expire_le=gt.${encodeURIComponent(new Date().toISOString())}&select=artisan_id`, { headers: H() });
  const rows = r.ok ? await r.json() : [];
  return rows[0]?.artisan_id || null;
}

// Au retour du réseau : le sujet signé doit être celui du navigateur.
export async function artisanAuRetour(req, sujet) {
  const id = await artisanDuCookie(req);
  return id && sujet === sujetArtisan(id) ? id : null;
}

export async function enregistrerReseau(artisanId, champs) {
  const r = await fetch(`${SB()}/rest/v1/artisan_reseaux?on_conflict=artisan_id`, {
    method: 'POST', headers: { ...H(), Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ artisan_id: artisanId, maj_le: new Date().toISOString(), ...champs }]),
  });
  if (!r.ok) throw new Error('artisan_reseaux : ' + (await r.text()));
  // Lien à usage unique : on l'efface une fois le compte rattaché
  await fetch(`${SB()}/rest/v1/artisan_reseaux_liens?artisan_id=eq.${artisanId}`, { method: 'DELETE', headers: H() }).catch(() => {});
}

export function retourAppli(res, statut) {
  res.writeHead(302, { Location: `https://www.skyeco.fr/artisan.html?reseaux=${encodeURIComponent(statut)}` });
  res.end();
}
