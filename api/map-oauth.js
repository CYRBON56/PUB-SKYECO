// /api/map-oauth.js — connexions « Autoriser » en un clic de Skyeco l’assistant pro
// L'artisan, déjà connecté à ses comptes dans son navigateur, n'a qu'à cliquer « Autoriser ».
//   GET  ?p=google|facebook|dropbox&cle=CLE  → envoie vers l'écran d'autorisation du service
//   GET  ?code=…&state=…  (retour du service)   → enregistre la connexion (jetons chiffrés), ferme l'onglet
//   POST { action:'etat', cle }                → services connectés { google:{email}, … }
// Adresse de retour à déclarer UNE FOIS dans chaque console (Google Cloud, Meta, Dropbox) :
//   https://www.skyeco.fr/api/map-oauth
// Variables : GOOGLE_BUSINESS_OAUTH_CLIENT_ID/SECRET, META_APP_ID/SECRET, DROPBOX_APP_KEY/SECRET.
import crypto from 'crypto';
import { chiffrer } from './_lib/map-mail.js';
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

const RETOUR = 'https://www.skyeco.fr/api/map-oauth';
const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const sb = async (p, init = {}) => {
  const r = await fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', Prefer: init.prefer || 'return=representation', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};

const F = {
  google: {
    nom: 'Google (Drive et Agenda)',
    auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
    id: () => process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_ID, secret: () => process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_SECRET,
    extra: { scope: 'openid email https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/calendar.events', access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' },
  },
  facebook: {
    nom: 'Facebook et Instagram',
    auth: 'https://www.facebook.com/v21.0/dialog/oauth', token: 'https://graph.facebook.com/v21.0/oauth/access_token',
    id: () => process.env.META_APP_ID, secret: () => process.env.META_APP_SECRET,
    extra: { scope: 'pages_show_list,pages_manage_posts,pages_read_engagement,pages_messaging,instagram_basic,instagram_content_publish,instagram_manage_comments,business_management' },
  },
  dropbox: {
    nom: 'Dropbox',
    auth: 'https://www.dropbox.com/oauth2/authorize', token: 'https://api.dropboxapi.com/oauth2/token',
    id: () => process.env.DROPBOX_APP_KEY, secret: () => process.env.DROPBOX_APP_SECRET,
    extra: { token_access_type: 'offline' },
  },
};

const secretEtat = () => crypto.createHash('sha256').update('map-oauth:' + (process.env.DASHBOARD_SESSION_SECRET || K || '')).digest();
const signer = (s) => crypto.createHmac('sha256', secretEtat()).update(s).digest('hex');
function creerEtat(cle, p) { const exp = Math.floor(Date.now() / 1000) + 900; const s = `${cle}.${p}.${exp}`; return Buffer.from(`${s}.${signer(s)}`).toString('base64url'); }
function lireEtat(state) {
  try {
    const [cle, p, exp, sig] = Buffer.from(String(state), 'base64url').toString().split('.');
    if (!cle || !F[p] || Date.now() / 1000 > +exp) return null;
    const ok = crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(signer(`${cle}.${p}.${exp}`), 'hex'));
    return ok ? { cle, p } : null;
  } catch { return null; }
}

function page(res, titre, texte, p, ok) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return res.status(200).send(`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titre)}</title>
<body style="font-family:system-ui,sans-serif;background:#F6F7FB;display:grid;place-items:center;min-height:100vh;margin:0"><div style="background:#fff;border-radius:16px;padding:28px;max-width:420px;text-align:center;border:1px solid #E3E6EE">
<div style="font-size:42px">${ok ? '✅' : '⚠️'}</div><h2 style="color:#14213D">${esc(titre)}</h2><p style="color:#5B6476">${esc(texte)}</p>
<button onclick="window.close()" style="background:#14213D;color:#fff;border:0;border-radius:12px;padding:12px 18px;font-size:16px;font-weight:700">Fermer et revenir à Skyeco l’assistant pro</button></div>
<script>try{window.opener&&window.opener.postMessage({map_oauth:${JSON.stringify(p || '')},ok:${ok ? 'true' : 'false'}},'https://www.skyeco.fr')}catch(e){}${ok ? 'setTimeout(function(){window.close()},1500)' : ''}</script></body></html>`);
}

export default async function handler(req, res) {
  try {
    const ip = ipDepuisRequete(req);
    if (req.method === 'POST') {
      const cle = String(req.body?.cle || '');
      if (req.body?.action !== 'etat' || !/^[a-f0-9]{20,}$/.test(cle)) return res.status(400).json({ erreur: 'Requête invalide.' });
      if (!(await verifierLimite('map-oauth-etat:' + ip, 20, 600))) return res.status(429).json({ erreur: 'Trop de tentatives, réessayez plus tard.' });
      const l = await sb(`map_oauth?compte_cle=eq.${cle}&select=fournisseur,compte_email,maj`);
      return res.status(200).json(Object.fromEntries((l || []).map((x) => [x.fournisseur, { email: x.compte_email, le: x.maj }])));
    }
    const q = req.query || {};
    // 1) Départ vers le service
    if (q.p) {
      const p = String(q.p), cle = String(q.cle || '');
      if (!F[p] || !/^[a-f0-9]{20,}$/.test(cle)) return page(res, 'Lien invalide', 'Ce lien de connexion est incomplet.', p, false);
      if (!F[p].id()) return page(res, 'Bientôt disponible', `La connexion ${F[p].nom} n'est pas encore activée chez Skyeco.`, p, false);
      if (!(await verifierLimite('map-oauth-depart:' + ip, 20, 600))) return page(res, 'Lien invalide', 'Reconnectez-vous à Skyeco l’assistant pro puis réessayez.', p, false);
      const c = (await sb(`map_comptes?cle=eq.${cle}&select=cle`))[0];
      if (!c) return page(res, 'Lien invalide', 'Ce lien de connexion est incomplet.', p, false);
      const u = new URL(F[p].auth);
      u.searchParams.set('client_id', F[p].id());
      u.searchParams.set('redirect_uri', RETOUR);
      u.searchParams.set('response_type', 'code');
      u.searchParams.set('state', creerEtat(cle, p));
      for (const [k, v] of Object.entries(F[p].extra)) u.searchParams.set(k, v);
      res.setHeader('Location', u.toString());
      return res.status(302).end();
    }
    // 2) Retour du service
    const etat = lireEtat(q.state);
    if (!etat) return page(res, 'Lien expiré', 'Recommencez la connexion depuis Skyeco l’assistant pro.', '', false);
    if (q.error || !q.code) return page(res, 'Connexion annulée', "Vous n'avez pas autorisé l'accès. Vous pourrez recommencer quand vous voulez.", etat.p, false);
    const f = F[etat.p];
    const r = await fetch(f.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: String(q.code), grant_type: 'authorization_code', redirect_uri: RETOUR, client_id: f.id(), client_secret: f.secret() }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) { console.error('map-oauth', etat.p, JSON.stringify(j).slice(0, 300)); return page(res, 'Connexion impossible', `${f.nom} a refusé la connexion. Réessayez dans un instant.`, etat.p, false); }
    let email = null;
    try {
      if (etat.p === 'google' && j.id_token) email = JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url').toString()).email || null;
      if (etat.p === 'facebook') email = (await fetch(`https://graph.facebook.com/v21.0/me?fields=name&access_token=${encodeURIComponent(j.access_token)}`).then((x) => x.json())).name || null;
      if (etat.p === 'dropbox') email = (await fetch('https://api.dropboxapi.com/2/users/get_current_account', { method: 'POST', headers: { Authorization: `Bearer ${j.access_token}` } }).then((x) => x.json())).email || null;
    } catch { /* l'adresse est juste informative */ }
    await sb('map_oauth?on_conflict=compte_cle,fournisseur', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
      body: JSON.stringify({ compte_cle: etat.cle, fournisseur: etat.p, jetons_chiffres: chiffrer(JSON.stringify({ access_token: j.access_token, refresh_token: j.refresh_token || null })), compte_email: email, expire_le: j.expires_in ? new Date(Date.now() + j.expires_in * 1000).toISOString() : null, maj: new Date().toISOString() }) });
    return page(res, `${f.nom} connecté`, 'C\'est fait ! Cet onglet va se fermer, revenez sur Skyeco l’assistant pro pour la suite.', etat.p, true);
  } catch (e) {
    console.error('map-oauth :', e.message);
    return page(res, 'Souci technique', 'Réessayez dans un instant.', '', false);
  }
}
