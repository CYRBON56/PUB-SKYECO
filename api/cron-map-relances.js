// /api/cron-map-relances.js — relances des devis non signés (Skyeco l'assistant pro)
//
// « Prêt à brancher » : ne fait RIEN pour un artisan tant qu'il n'a pas activé
// les relances dans son compte (map_comptes.etat.relances.actif === true).
// Une fois activé (par lui-même dans l'appli, ou par Skyeco), chaque jour :
//  - devis du logiciel intégré (map_devis) envoyé, pas signé, ni refusé ;
//  - 1re relance 7 jours après l'envoi, 2e relance 7 jours plus tard, puis plus rien ;
//  - envoyée AU NOM DE L'ARTISAN au client : par mail si on a son adresse, sinon par SMS ;
//  - l'artisan reçoit un mail récapitulatif des relances parties (pas de SMS : économie).
// Réglages possibles dans etat.relances : { actif, delai_jours (défaut 7), max (défaut 2, plafonné à 3) }.
// Les impayés (factures) suivront le même principe quand les factures seront dans map_ (ou via Pennylane).
// Test manuel : GET avec Authorization: Bearer CRON_SECRET (&cle=… pour un seul compte, &dry=1 pour simuler).
import { smsCourt } from './_lib/sms-court.js';

export const config = { maxDuration: 120 };
const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SITE = 'https://www.skyeco.fr';
const ABONNE = ['active', 'trialing', 'past_due'];
const JOUR = 86400000;

const sb = async (p, init = {}) => {
  const r = await fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', Prefer: init.prefer || 'return=representation', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};
const echap = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toE164 = (t) => { const d = String(t || '').replace(/\D/g, ''); if (d.startsWith('33')) return '+' + d; if (d.startsWith('0') && d.length === 10) return '+33' + d.slice(1); return null; };
const eur = (n) => (Math.round(Number(n || 0) * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const dateFr = (d) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });

async function mail({ to, sujet, html, fromNom, replyTo }) {
  if (!process.env.RESEND_API_KEY || !to) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `${String(fromNom || 'Skyeco').replace(/[<>"]/g, '')} <notifications@ecoskybyrms.fr>`, to: [to], subject: sujet, html, reply_to: replyTo || undefined }),
  }).catch(() => null);
  return !!(r && r.ok);
}
async function sms(to, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !tok || !to) return false;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM_NUMBER || 'SKYECO', Body: body }),
  }).catch(() => null);
  return !!(r && r.ok);
}

function texteRelance(d, artisan, n) {
  const lien = `${SITE}/mon-assistant-pro/devis.html?t=${d.token}`;
  const intro = n === 1
    ? `je me permets de revenir vers vous au sujet du devis n° ${d.numero} du ${dateFr(d.envoye_le)} (${eur(d.total_ttc)} TTC).`
    : `je reviens une dernière fois vers vous au sujet du devis n° ${d.numero} du ${dateFr(d.envoye_le)} (${eur(d.total_ttc)} TTC).`;
  const html = `<p>Bonjour ${echap(d.client_nom || '')},</p>
<p>${echap(intro)}</p>
<p>Avez-vous pu en prendre connaissance ? Si le devis vous convient, vous pouvez le signer en ligne en un clic :</p>
<p><a href="${lien}" style="display:inline-block;background:#F5B700;color:#14213D;font-weight:bold;padding:12px 20px;border-radius:10px;text-decoration:none">Voir et signer le devis</a></p>
<p>Une question ou une modification ? Répondez simplement à ce mail.</p>
<p>Bien cordialement,<br>${echap(artisan)}</p>`;
  const court = smsCourt(`Bonjour, ${artisan} : avez-vous pu voir le devis ${d.numero} (${eur(d.total_ttc)} TTC) ? Pour le signer : ${lien}`, 2);
  return { html, court, sujet: n === 1 ? `Votre devis n° ${d.numero}` : `Votre devis n° ${d.numero} : dernière relance` };
}

async function traiterCompte(c, dry) {
  const r = c.etat?.relances || {};
  const delai = Math.max(3, Math.min(30, Number(r.delai_jours) || 7));
  const max = Math.max(1, Math.min(3, Number(r.max) || 2));
  const artisan = c.etat?.factu?.raison || c.nom || 'Votre artisan';
  const emailArtisan = c.etat?.co?.email || c.email;
  const devis = await sb(`map_devis?compte_cle=eq.${encodeURIComponent(c.cle)}&signe_le=is.null&envoye_le=not.is.null&statut=not.in.(signe,refuse,echec_envoi,annule)&nb_relances=lt.${max}&select=*&order=envoye_le.asc&limit=50`);
  const faits = [];
  for (const d of devis) {
    const ref = new Date(d.derniere_relance || d.envoye_le).getTime();
    if (Date.now() - ref < delai * JOUR) continue;
    const n = (d.nb_relances || 0) + 1;
    const t = texteRelance(d, artisan, n);
    let canal = null;
    if (dry) canal = d.client_email ? 'mail (simulation)' : (toE164(d.client_telephone) ? 'sms (simulation)' : null);
    else if (d.client_email && await mail({ to: d.client_email, sujet: t.sujet, html: t.html, fromNom: artisan, replyTo: emailArtisan })) canal = 'mail';
    else if (toE164(d.client_telephone) && await sms(toE164(d.client_telephone), t.court)) canal = 'sms';
    if (!canal) continue;
    if (!dry) await sb(`map_devis?id=eq.${d.id}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ nb_relances: n, derniere_relance: new Date().toISOString() }) });
    faits.push({ numero: d.numero, client: d.client_nom, total: d.total_ttc, relance: n, canal });
  }
  if (faits.length && !dry && emailArtisan) {
    const lignes = faits.map((f) => `<li>Devis ${echap(f.numero)} — ${echap(f.client)} (${eur(f.total)} TTC) : relance n° ${f.relance} par ${f.canal}</li>`).join('');
    await mail({ to: emailArtisan, fromNom: 'Skyeco l\'assistant pro', sujet: `${faits.length} relance(s) de devis envoyée(s)`, html: `<p>Bonjour,</p><p>J'ai relancé pour vous aujourd'hui :</p><ul>${lignes}</ul><p>Pour arrêter les relances, désactivez-les dans votre appli Skyeco.</p>` });
  }
  return { relances: faits };
}

export default async function handler(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ erreur: 'Non autorisé' });
  const dry = req.query?.dry === '1';
  const filtre = req.query?.cle ? `&cle=eq.${encodeURIComponent(req.query.cle)}` : '';
  const comptes = await sb(`map_comptes?etat->relances->>actif=eq.true${filtre}&select=cle,nom,email,cree_le,essai_fin,offert,abonnement_statut,etat`);
  const resultats = [];
  for (const c of comptes) {
    try {
      const enEssai = Date.now() < (c.essai_fin ? new Date(c.essai_fin).getTime() : new Date(c.cree_le).getTime() + 7 * JOUR);
      if (!c.offert && !ABONNE.includes(c.abonnement_statut) && !enEssai) { resultats.push({ cle: c.cle, ignore: 'pas abonné' }); continue; }
      resultats.push({ cle: c.cle, ...(await traiterCompte(c, dry)) });
    } catch (e) {
      console.error('cron-map-relances', c.cle, e.message);
      resultats.push({ cle: c.cle, erreur: String(e.message).slice(0, 300) });
    }
  }
  return res.status(200).json({ ok: true, dry, comptes: comptes.length, resultats });
}
