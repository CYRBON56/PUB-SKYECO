// /api/map-voix.js
// Secrétaire téléphonique de Skyeco l’assistant pro, UNE PAR CLIENT.
// Tous les numéros de la réserve (table map_numeros) pointent ici dans Twilio :
//   A call comes in  → POST https://www.skyeco.fr/api/map-voix
//   Call status changes (Completed) → POST https://www.skyeco.fr/api/map-voix?etape=fin
// On reconnaît l'artisan grâce au numéro appelé (To), puis l'IA répond en son nom :
// elle prend la demande (nom, téléphone, objet, adresse du chantier, urgence) et envoie
// un SMS de résumé à l'artisan. Même mécanique que les agents de salesflow
// (Twilio Gather + Claude Haiku). Conversation gardée dans map_appels.
// Essai gratuit (sans carte) : plafond d'appels pour borner le coût.
import crypto from 'crypto';
import { creneauxLibres } from './_lib/map-agenda.js';
import { smsCourt } from './_lib/sms-court.js';

const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TWILIO_SID = process.env.TWILIO_ACCOUNT_SID;
const TWILIO_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const MODELE = 'claude-haiku-5-5';
const VOIX = { homme: 'Polly.Remi-Neural', femme: 'Polly.Lea-Neural' }; // choix de l'artisan (etat.bot.voix)
const MAX_TOURS = 14;
const ESSAI_JOURS = 7;
const PLAFOND_ESSAI = 30; // appels pris en charge pendant l'essai gratuit
const ABONNE = ['active', 'trialing', 'past_due'];

const sb = async (p, init = {}) => {
  const r = await fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', Prefer: init.prefer || 'return=representation', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};
const xml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const baseUrl = (req) => `https://${req.headers['x-forwarded-host'] || req.headers.host}`;

function signatureValide(req) {
  const sig = req.headers['x-twilio-signature'];
  if (!TWILIO_TOKEN || !sig) return false;
  const params = req.body && typeof req.body === 'object' ? req.body : {};
  const data = Object.keys(params).sort().reduce((a, k) => a + k + params[k], baseUrl(req) + req.url);
  const attendu = crypto.createHmac('sha1', TWILIO_TOKEN).update(Buffer.from(data, 'utf-8')).digest('base64');
  try { return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(attendu)); } catch { return false; }
}

const toE164 = (t) => { const d = String(t || '').replace(/\D/g, ''); if (d.startsWith('33')) return '+' + d; if (d.startsWith('0') && d.length === 10) return '+33' + d.slice(1); return null; };

async function sms(to, body) {
  if (!TWILIO_SID || !TWILIO_TOKEN || !to) return false;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${TWILIO_SID}:${TWILIO_TOKEN}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM_NUMBER || '+15715873896', Body: body }),
  }).catch(() => null);
  return !!(r && r.ok);
}

// ---------- l'artisan derrière le numéro appelé ----------
async function artisanDuNumero(to) {
  const n = (await sb(`map_numeros?numero=eq.${encodeURIComponent(toE164(to) || to)}&select=numero,statut,compte_cle`))[0];
  if (!n || !n.compte_cle || !['essai', 'abonne'].includes(n.statut)) return null;
  const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(n.compte_cle)}&select=cle,nom,cree_le,essai_fin,offert,abonnement_statut,etat`))[0];
  if (!c) return null;
  const co = c.etat?.co || {}, bot = c.etat?.bot || {};
  return { cle: c.cle, cree_le: c.cree_le, essai_fin: c.essai_fin, abonne: !!c.offert || ABONNE.includes(c.abonnement_statut), entreprise: co.name || c.nom || 'l\'entreprise', prenom: co.first || '', nomArtisan: [co.first, co.last].filter(Boolean).join(' '), tel: toE164(co.tel), metier: bot.job || 'artisan', adresse: co.addr || '', femme: bot.voix === 'femme' };
}

const accueil = (a) => `Bonjour, vous êtes bien chez ${a.entreprise}. ${a.prenom || 'L\'artisan'} est sur un chantier et ne peut pas décrocher. Je prends votre message et il vous rappelle. C'est à quel sujet ?`;

const consignes = (a, creneaux = []) => `Tu es la secrétaire téléphonique de « ${a.entreprise} », ${a.metier}${a.adresse ? ' (' + a.adresse + ')' : ''}. Le patron s'appelle ${a.nomArtisan || 'le gérant'}. Il est sur un chantier ; tu réponds à sa place. Tu es ${a.femme ? 'une femme, chaleureuse, polie, efficace (accorde tes phrases au féminin)' : 'un homme, chaleureux, poli, efficace'}. Français simple, 1 ou 2 phrases courtes par réponse, pas de listes. Tu ne dis jamais que tu es virtuel ; si on te demande franchement si tu es une IA, réponds honnêtement que oui, tu es l'assistant de ${a.entreprise}.

TON BUT : prendre un message complet pour que ${a.prenom || 'l\'artisan'} puisse rappeler.
1. Comprends l'objet : nouveau projet / demande de devis, devis ou chantier en cours, urgence (fuite, panne…), fournisseur, proche (famille, ami), démarcheur.
2. Demande naturellement, une chose à la fois : le nom, un numéro pour rappeler (si c'est le même que celui qui appelle, inutile de le redemander, demande juste confirmation), et selon l'objet : la commune ou l'adresse du chantier, une courte description, le délai souhaité, le meilleur moment pour rappeler.
3. Proche (famille, ami) : prends juste le message, sans questions commerciales.
4. Démarcheur qui se présente clairement comme vendeur dès le début : remercie poliment, dis que tu transmets, et termine.
5. Tu ne donnes JAMAIS de prix, de date d'intervention ni d'engagement : tu dis que ${a.prenom || 'l\'artisan'} rappellera pour en parler.
6. Urgence : rassure, prends l'adresse et le numéro, dis que tu le préviens tout de suite.
7. Quand tu as l'essentiel, résume en une phrase, dis que ${a.prenom || 'l\'artisan'} rappelle au plus vite, dis au revoir et mets "termine": true.
${creneaux.length ? `CRÉNEAUX DE RAPPEL : l'agenda de ${a.prenom || "l'artisan"} est libre ${creneaux.join(', ')}. Pour un client, propose un de ces créneaux pour qu'il soit rappelé (sans promettre : ${a.prenom || "l'artisan"} confirmera) et note celui choisi dans "quand_rappeler". Pour un proche, contente-toi de demander quand rappeler.\n` : ''}BRUIT : si une phrase n'a aucun rapport (télé, radio), dis « Pardon, je n'ai pas bien entendu » et repose ta question. Une réponse incompréhensible est sûrement une erreur de reconnaissance vocale : fais répéter ou épeler.

RÉPONDS UNIQUEMENT avec un objet JSON valide :
{"reponse": "ce que tu dis à voix haute", "termine": true ou false,
 "fiche": {"nom": "", "telephone": "", "objet": "", "type": "", "commune": "", "description": "", "delai": "", "urgent": "", "quand_rappeler": ""}}
"type" vaut "nouveau projet", "en cours", "urgence", "fournisseur", "proche", "démarcheur" ou "autre". "urgent" vaut "oui" ou "non". Remets à chaque fois TOUT ce que tu sais déjà dans "fiche".`;

async function claude(a, creneaux, historique) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODELE, max_tokens: 800, system: consignes(a, creneaux), messages: historique }),
  });
  if (!r.ok) throw new Error(`Claude ${r.status}: ${await r.text()}`);
  const texte = ((await r.json()).content || []).map((c) => c.text || '').join('');
  try { return JSON.parse(texte.slice(texte.indexOf('{'), texte.lastIndexOf('}') + 1)); } catch (e) {
    const m = texte.match(/"reponse"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (!m) throw e;
    return { reponse: m[1].replace(/\\n/g, ' ').replace(/\\"/g, '"'), termine: false, fiche: {} };
  }
}

const ecoute = (req, texte, a) => `<?xml version="1.0" encoding="UTF-8"?><Response><Gather input="speech" language="fr-FR" profanityFilter="false" speechTimeout="auto" timeout="8" action="${xml(baseUrl(req) + '/api/map-voix?etape=tour')}" method="POST"><Say voice="${a?.femme ? VOIX.femme : VOIX.homme}" language="fr-FR">${xml(texte)}</Say></Gather><Redirect method="POST">${xml(baseUrl(req) + '/api/map-voix?etape=tour')}</Redirect></Response>`;
const fin = (texte, a) => `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="${a?.femme ? VOIX.femme : VOIX.homme}" language="fr-FR">${xml(texte)}</Say><Hangup/></Response>`;

const lire = async (sid) => (await sb(`map_appels?call_sid=eq.${encodeURIComponent(sid)}&select=*`))[0];
const sauver = (appel) => sb('map_appels?on_conflict=call_sid', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify({ ...appel, updated_at: new Date().toISOString() }) });

async function cloturer(appel) {
  if (appel.notifie) return;
  appel.notifie = true; appel.termine = true;
  await sauver(appel);
  const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(appel.compte_cle)}&select=etat`))[0];
  const dest = toE164(c?.etat?.co?.tel);
  if (!dest) return;
  const f = appel.fiche || {};
  if (f.type === 'démarcheur') return; // démarcheur : on ne dérange pas l'artisan
  const aParle = (appel.historique || []).some((m) => m.role === 'user');
  const tel = toE164(f.telephone) || appel.appelant || '?';
  const texte = aParle
    ? [`${f.urgent === 'oui' ? 'URGENT - ' : ''}Appel manqué : ${f.nom || 'inconnu'}`, f.type && `(${f.type})`, `Tél : ${tel}`, f.objet, f.commune, f.description, f.delai && `Délai : ${f.delai}`, f.quand_rappeler && `Rappeler : ${f.quand_rappeler}${f._creneaux?.length ? ' (créneau proposé, à confirmer)' : ''}`].filter(Boolean).join(' · ')
    : `Appel manqué de ${appel.appelant || 'numéro masqué'}, sans message.`;
  await sms(dest, smsCourt('Skyeco: ' + texte, 2));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).send('Méthode non autorisée');
  if (!signatureValide(req)) return res.status(403).send('Signature invalide');
  res.setHeader('Content-Type', 'text/xml; charset=utf-8');
  const etape = req.query?.etape || 'debut';
  const p = req.body || {};
  try {
    if (etape === 'fin') {
      const appel = await lire(p.CallSid);
      if (appel) await cloturer(appel);
      return res.status(200).send('<Response/>');
    }
    if (etape === 'debut') {
      const a = await artisanDuNumero(p.To);
      if (!a) return res.status(200).send(fin("Bonjour, ce numéro n'est plus attribué. Merci de rappeler la personne directement sur son numéro habituel. Au revoir."));
      // Numéro déjà reconnu comme démarcheur chez cet artisan : bloqué d'office, sans SMS.
      if (p.From) {
        const deja = await sb(`map_appels?compte_cle=eq.${encodeURIComponent(a.cle)}&appelant=eq.${encodeURIComponent(p.From)}&fiche->>type=eq.${encodeURIComponent('démarcheur')}&select=call_sid&limit=1`).catch(() => []);
        if (deja?.length) {
          await sauver({ call_sid: p.CallSid, compte_cle: a.cle, numero_appele: p.To || null, appelant: p.From, historique: [], fiche: { type: 'démarcheur', bloque: true }, termine: true, notifie: true }).catch(() => {});
          return res.status(200).send(fin(`Bonjour. ${a.entreprise} ne donne pas suite aux sollicitations commerciales. Merci, au revoir.`, a));
        }
      }
      if (!a.abonne) {
        const finEssai = a.essai_fin ? new Date(a.essai_fin).getTime() : new Date(a.cree_le).getTime() + ESSAI_JOURS * 86400000;
        const nb = await fetch(SB + `map_appels?compte_cle=eq.${encodeURIComponent(a.cle)}&select=call_sid`, { headers: { apikey: K, Authorization: `Bearer ${K}`, Prefer: 'count=exact', Range: '0-0' } });
        const total = Number((nb.headers.get('content-range') || '').split('/')[1] || 0);
        if (Date.now() > finEssai || total >= PLAFOND_ESSAI) return res.status(200).send(fin(`Bonjour, vous êtes bien chez ${a.entreprise}. Personne ne peut vous répondre pour le moment, merci de rappeler un peu plus tard. Au revoir.`));
      }
      const texte = accueil(a);
      // Créneaux libres de l'agenda Google (si connecté), sans retarder l'accueil plus de 3 s
      const creneaux = await Promise.race([creneauxLibres(a.cle).catch(() => []), new Promise((r) => setTimeout(() => r([]), 3000))]);
      await sauver({ call_sid: p.CallSid, compte_cle: a.cle, numero_appele: p.To || null, appelant: p.From || null, historique: [{ role: 'assistant', content: JSON.stringify({ reponse: texte, termine: false, fiche: {} }) }], fiche: creneaux.length ? { _creneaux: creneaux } : {} });
      return res.status(200).send(ecoute(req, texte, a));
    }

    const appel = await lire(p.CallSid);
    if (!appel) return res.status(200).send(fin('Merci de votre appel, au revoir.'));
    const a = await artisanDuNumero(appel.numero_appele);
    if (!a) return res.status(200).send(fin('Merci de votre appel, au revoir.'));
    const parole = String(p.SpeechResult || '').trim();
    if (!parole) {
      appel.silences = (appel.silences || 0) + 1;
      await sauver(appel);
      if (appel.silences >= 2) { await cloturer(appel); return res.status(200).send(fin(`Je ne vous entends plus. ${a.prenom || 'On'} vous rappelle dès que possible. Au revoir.`, a)); }
      return res.status(200).send(ecoute(req, 'Pardon, je ne vous ai pas entendu. Vous pouvez répéter ?', a));
    }
    appel.historique = [...(appel.historique || []), { role: 'user', content: parole }];
    let ia;
    try {
      ia = await claude(a, appel.fiche?._creneaux || [], [{ role: 'user', content: "[l'appel commence]" }, ...appel.historique]);
    } catch (e) {
      console.error('map-voix Claude :', e.message);
      ia = { reponse: `C'est noté, ${a.prenom || 'on'} vous rappelle au plus vite. Au revoir !`, termine: true, fiche: {} };
    }
    appel.fiche = { ...(appel.fiche || {}), ...Object.fromEntries(Object.entries(ia.fiche || {}).filter(([, v]) => v !== '' && v != null)) };
    appel.historique.push({ role: 'assistant', content: JSON.stringify(ia) });
    const tours = appel.historique.filter((m) => m.role === 'user').length;
    await sauver(appel);
    if (ia.termine || tours >= MAX_TOURS) { await cloturer(appel); return res.status(200).send(fin(ia.reponse || 'Merci, au revoir !', a)); }
    return res.status(200).send(ecoute(req, ia.reponse, a));
  } catch (e) {
    console.error('map-voix :', e.message);
    return res.status(200).send(fin("Désolé, un petit souci technique. Merci de rappeler un peu plus tard. Au revoir."));
  }
}
