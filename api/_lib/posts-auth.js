// api/_lib/posts-auth.js — Skyeco Posts (skyeco.fr/post)
// Connexion sans mot de passe : lien envoyé par mail (valable 20 min), puis
// cookie de session signé (30 jours). Jetons HMAC, rien à stocker.
import crypto from 'crypto';

const SECRET = () => process.env.DASHBOARD_SESSION_SECRET;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

export function signer(type, email, dureeSec) {
  const corps = b64({ t: type, e: email, x: Math.floor(Date.now() / 1000) + dureeSec });
  const sig = crypto.createHmac('sha256', SECRET()).update(corps).digest('base64url');
  return corps + '.' + sig;
}

export function verifier(type, jeton) {
  try {
    const [corps, sig] = String(jeton || '').split('.');
    if (!corps || !sig || !SECRET()) return null;
    const attendu = crypto.createHmac('sha256', SECRET()).update(corps).digest('base64url');
    const a = Buffer.from(sig), b = Buffer.from(attendu);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const d = JSON.parse(Buffer.from(corps, 'base64url').toString());
    if (d.t !== type || !d.e || d.x < Date.now() / 1000) return null;
    return d.e;
  } catch (e) { return null; }
}

export const COOKIE = 'posts_session';
export function cookieSession(email) {
  return `${COOKIE}=${signer('s', email, 30 * 86400)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 86400}`;
}
export const cookieEfface = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export function emailDeSession(req) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|; )' + COOKIE + '=([^;]+)'));
  return m ? verifier('s', m[1]) : null;
}

const SB = () => process.env.SUPABASE_URL;
const H = () => ({ apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' });

export async function sbPosts(chemin, opts = {}) {
  const r = await fetch(`${SB()}/rest/v1/${chemin}`, { ...opts, headers: { ...H(), ...(opts.headers || {}) } });
  if (!r.ok) throw new Error(`Supabase ${chemin} : ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

export async function compte(email) {
  const l = await sbPosts(`posts_comptes?email=eq.${encodeURIComponent(email)}&select=*`);
  return l && l[0] || null;
}

export function etat(c) {
  const mois = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
  const abonne = !!c.abonne;
  const restant = abonne ? Math.max(0, 40 - (c.mois === mois ? c.nb_mois : 0)) : Math.max(0, 3 - c.essais_utilises);
  return { email: c.email, abonne, restant, quota: abonne ? 40 : 3, resilie_en_fin_periode: !!c.resilie_en_fin_periode, fin_periode: c.fin_periode || null };
}
