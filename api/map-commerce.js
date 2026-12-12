// /api/map-commerce.js — Skyeco l'assistant pro – Commerce (10/12/2026)
//
// POST {action:'sms_groupe', cle, texte, essai?}  → envoie un SMS à tous les clients du commerce
//      (fichier map_clients_commerce, hors désinscrits). Règles de la prospection commerciale par SMS :
//      du lundi au samedi, 8 h - 20 h, jamais un dimanche ni un jour férié, avec un lien de désinscription.
//      essai:true → envoie seulement au portable du commerçant, pour voir le rendu.
// POST {action:'sms_un', cle, id, texte}          → SMS à une seule personne (ex. « votre commande est prête »).
// GET  (cron Vercel, Authorization: Bearer CRON_SECRET) → rappel SMS la veille du retrait des précommandes.
import { smsCourt } from './_lib/sms-court.js';
// Expéditeur des SMS aux clients des commerçants : SMS_COMMERCE_FROM (numéro français Twilio), sinon le numéro par défaut.

export const config = { maxDuration: 120 };
const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TWILIO_SID = process.env.TWILIO_ACCOUNT_SID;
const TWILIO_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const SITE = 'https://www.skyeco.fr';
const ABONNE = ['active', 'trialing', 'past_due'];
const MAX_ENVOI = 500;      // clients par envoi groupé
const MAX_ESSAI = 50;       // SMS groupés pendant l'essai gratuit

const sb = async (p, init = {}) => {
  const r = await fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', Prefer: init.prefer || 'return=representation', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};
const toE164 = (t) => { const d = String(t || '').replace(/\D/g, ''); if (d.startsWith('33') && d.length === 11) return '+' + d; if (d.startsWith('0') && d.length === 10) return '+33' + d.slice(1); return null; };

async function sms(to, body) {
  if (!TWILIO_SID || !TWILIO_TOKEN || !to) return false;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${TWILIO_SID}:${TWILIO_TOKEN}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: process.env.SMS_COMMERCE_FROM || process.env.TWILIO_FROM_NUMBER || '+15715873896', Body: body }),
  }).catch(() => null);
  return !!(r && r.ok);
}

// Jours fériés fixes + lundi de Pâques / Ascension / Pentecôte (calcul de Pâques)
function feries(an) {
  const a = an % 19, b = Math.floor(an / 100), c = an % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  const paques = Date.UTC(an, mois - 1, jour), j = (n) => new Date(paques + n * 86400000).toISOString().slice(5, 10);
  return ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25', j(1), j(39), j(50)];
}
function horaireAutorise() {
  const p = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
  const md = String(p.getMonth() + 1).padStart(2, '0') + '-' + String(p.getDate()).padStart(2, '0');
  if (p.getDay() === 0) return "Les SMS commerciaux ne peuvent pas partir le dimanche. Réessayez lundi à partir de 8 h.";
  if (feries(p.getFullYear()).includes(md)) return "Les SMS commerciaux ne peuvent pas partir un jour férié. Réessayez demain à partir de 8 h.";
  if (p.getHours() < 8 || p.getHours() >= 20) return 'Les SMS commerciaux partent entre 8 h et 20 h. Réessayez dans ce créneau.';
  return null;
}

async function compte(cle) {
  if (!cle) return null;
  const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(cle)}&select=cle,nom,etat,offert,abonnement_statut,arrete`))[0];
  if (!c || c.arrete) return null;
  return { ...c, abonne: !!c.offert || ABONNE.includes(c.abonnement_statut), boutique: c.etat?.co?.name || c.nom || 'votre commerce', tel: toE164(c.etat?.co?.tel) };
}

async function rappelsVeille(res) {
  const demain = new Date(Date.now() + 86400000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const liste = await sb(`map_precommandes?retrait=eq.${demain}&rappel_envoye=eq.false&statut=in.(a_preparer,pret)&client_tel=not.is.null&select=id,compte_cle,client_nom,client_tel,contenu,heure`);
  const noms = {};
  let n = 0;
  for (const p of liste || []) {
    if (!(p.compte_cle in noms)) { const c = await compte(p.compte_cle).catch(() => null); noms[p.compte_cle] = c ? c.boutique : null; }
    if (!noms[p.compte_cle]) continue;
    const texte = smsCourt(`Bonjour${p.client_nom ? ' ' + p.client_nom : ''}, petit rappel : votre commande chez ${noms[p.compte_cle]} est a retirer demain${p.heure ? ' (' + p.heure + ')' : ''} : ${p.contenu}. A demain !`, 2);
    if (await sms(p.client_tel, texte)) { n++; await sb(`map_precommandes?id=eq.${p.id}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ rappel_envoye: true }) }); }
  }
  return res.status(200).json({ ok: true, demain, rappels: n });
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ erreur: 'non autorisé' });
      return await rappelsVeille(res);
    }
    if (req.method !== 'POST') return res.status(405).json({ erreur: 'Méthode non autorisée' });
    const { action, cle, texte, essai, id } = req.body || {};
    const c = await compte(cle);
    if (!c) return res.status(404).json({ ok: false, erreur: 'Compte introuvable' });
    const t = String(texte || '').trim();
    if (t.length < 5) return res.status(400).json({ ok: false, erreur: 'Écrivez votre message.' });

    if (action === 'sms_un') {
      const cl = (await sb(`map_precommandes?id=eq.${encodeURIComponent(id)}&compte_cle=eq.${encodeURIComponent(cle)}&select=client_tel`))[0];
      if (!cl || !cl.client_tel) return res.status(400).json({ ok: false, erreur: 'Pas de portable pour ce client.' });
      const ok = await sms(cl.client_tel, smsCourt(`${c.boutique} : ${t}`, 2));
      return res.status(ok ? 200 : 502).json(ok ? { ok: true } : { ok: false, erreur: "Le SMS n'est pas parti, réessayez." });
    }

    if (action === 'sms_groupe') {
      const stop = `${SITE}/c/?k=${c.cle}&stop=1`;
      const corps = smsCourt(`${c.boutique} : ${t}`, 3);
      const final = `${corps}\nStop SMS : ${stop}`;
      if (essai) {
        if (!c.tel) return res.status(400).json({ ok: false, erreur: 'Ajoutez votre portable dans votre fiche pour recevoir le test.' });
        const ok = await sms(c.tel, final);
        return res.status(ok ? 200 : 502).json(ok ? { ok: true, essai: true } : { ok: false, erreur: "Le SMS de test n'est pas parti." });
      }
      const interdit = horaireAutorise();
      if (interdit) return res.status(400).json({ ok: false, erreur: interdit });
      const clients = await sb(`map_clients_commerce?compte_cle=eq.${encodeURIComponent(cle)}&desinscrit=eq.false&select=tel&limit=${MAX_ENVOI}`);
      if (!clients?.length) return res.status(400).json({ ok: false, erreur: "Votre fichier clients est vide : ajoutez des clients d'abord." });
      if (!c.abonne) {
        const dejas = await sb(`map_envois_sms?compte_cle=eq.${encodeURIComponent(cle)}&select=nb`);
        const total = (dejas || []).reduce((s, e) => s + (e.nb || 0), 0);
        if (total + clients.length > MAX_ESSAI) return res.status(402).json({ ok: false, erreur: `Pendant l'essai gratuit, ${MAX_ESSAI} SMS groupés au total (déjà ${total}). Abonnez-vous pour envoyer à tous vos clients.` });
      }
      let n = 0;
      for (const cl of clients) { if (await sms(cl.tel, final)) n++; }
      await sb('map_envois_sms', { method: 'POST', prefer: 'return=minimal', body: JSON.stringify({ compte_cle: cle, texte: corps, nb: n }) });
      return res.status(200).json({ ok: true, envoyes: n, total: clients.length });
    }
    return res.status(400).json({ ok: false, erreur: 'Action inconnue' });
  } catch (e) {
    console.error('map-commerce :', e.message);
    return res.status(500).json({ ok: false, erreur: 'Petit souci technique, réessayez dans un instant.' });
  }
}
