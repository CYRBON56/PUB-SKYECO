// /api/_lib/map-mail.js — outils communs à la boîte mail des artisans (Skyeco l’assistant pro)
import crypto from 'crypto';
import { ImapFlow } from 'imapflow';

// Serveurs IMAP connus (connexion par code d'application)
export const FOURNISSEURS = {
  Gmail: { hote: 'imap.gmail.com', aide: 'https://myaccount.google.com/apppasswords' },
  IONOS: { hote: 'imap.ionos.fr', aide: '' },
  Orange: { hote: 'imap.orange.fr', aide: '' },
  Free: { hote: 'imap.free.fr', aide: '' },
  SFR: { hote: 'imap.sfr.fr', aide: '' },
  Yahoo: { hote: 'imap.mail.yahoo.com', aide: 'https://login.yahoo.com/account/security' },
  'iCloud': { hote: 'imap.mail.me.com', aide: 'https://account.apple.com' },
};

// Clé de chiffrement : MAP_MAIL_KEY si définie, sinon dérivée de la clé serveur Supabase
// (jamais exposée au navigateur), pour fonctionner sans réglage supplémentaire.
const cle = () => crypto.createHash('sha256').update('map-mail:' + (process.env.MAP_MAIL_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '')).digest();
export function chiffrer(texte) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', cle(), iv);
  const enc = Buffer.concat([c.update(String(texte), 'utf8'), c.final()]);
  return [iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
}
export function dechiffrer(paquet) {
  const [iv, tag, enc] = String(paquet).split('.').map((x) => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', cle(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

export function client({ hote, port = 993, utilisateur, mdp }) {
  return new ImapFlow({ host: hote, port, secure: true, auth: { user: utilisateur, pass: mdp }, logger: false, socketTimeout: 30000, greetingTimeout: 15000 });
}

export async function tester(params) {
  const c = client(params);
  try { await c.connect(); await c.logout(); return { ok: true }; }
  catch (e) {
    const m = String(e.responseText || e.message || '');
    if (/auth|login|credential|password|invalid/i.test(m)) return { ok: false, erreur: "La messagerie refuse ce code. Vérifiez l'adresse mail et le code d'application (pas votre mot de passe habituel)." };
    return { ok: false, erreur: "Impossible de joindre la messagerie (" + m.slice(0, 80) + ")." };
  } finally { try { c.close(); } catch { /* déjà fermé */ } }
}

export const SB = () => process.env.SUPABASE_URL + '/rest/v1/';
export async function sb(p, init = {}) {
  const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(SB() + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', Prefer: init.prefer || 'return=representation', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
