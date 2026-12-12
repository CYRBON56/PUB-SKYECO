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
  const entreprise = co.name || c.nom || 'l\'entreprise';
  // Nom annoncé à l'accueil (« je suis l'assistante de … ») : prénom, entreprise ou texte libre
  const annonce = bot.annonce === 'entreprise' ? entreprise
    : bot.annonce === 'perso' && String(bot.annonceTexte || '').trim() ? String(bot.annonceTexte).trim().slice(0, 60)
    : (co.first || entreprise);
  return { cle: c.cle, cree_le: c.cree_le, essai_fin: c.essai_fin, abonne: !!c.offert || ABONNE.includes(c.abonnement_statut), entreprise, prenom: co.first || '', nomArtisan: [co.first, co.last].filter(Boolean).join(' '), tel: toE164(co.tel), metier: bot.job || (c.etat?.type === 'commerce' ? 'commerce' : 'artisan'), adresse: co.addr || '', femme: bot.voix === 'femme', commerce: c.etat?.type === 'commerce', mode: bot.mode || (c.etat?.type === 'commerce' ? 'boutique' : 'standard'), annonce, boutique: c.etat?.boutique || {} };
}

// Mode « standard » (concept n°1, par défaut) : elle filtre, fait patienter en musique,
// sonne l'artisan (il tape 1 pour prendre) ; sinon elle reprend l'appel et aide l'appelant.
const accueilStandard = (a) => `Oui, bonjour ! Je suis ${a.femme ? "l'assistante" : "l'assistant"} de ${a.annonce}. Qu'est-ce que je peux faire pour vous ?`;
// Mode « boutique » (concept n°2, Assistant pro – Commerce) : répond seule avec la fiche du commerce,
// prend précommandes et réservations, ne passe le patron que pour l'important.
const accueilBoutique = (a) => `Bonjour, ${a.entreprise}, j'écoute ! Qu'est-ce que je peux faire pour vous ?`;
const accueil = (a) => a.mode === 'boutique' ? accueilBoutique(a) : a.mode === 'standard' ? accueilStandard(a) : `Bonjour, vous êtes bien chez ${a.entreprise}. ${a.prenom || 'L\'artisan'} est sur un chantier et ne peut pas décrocher. Je prends votre message et il vous rappelle. C'est à quel sujet ?`;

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

${a.mode === 'standard' ? `MODE STANDARD (prioritaire sur le point 2 ci-dessus) : l'accueil « Oui, bonjour ! Je suis ${a.femme ? "l'assistante" : "l'assistant"} de ${a.annonce}. Qu'est-ce que je peux faire pour vous ? » est déjà dit. Si la personne veut joindre ${a.prenom || "l'artisan"} sans dire qui elle est ni pourquoi, réponds avec entrain : « Pas de souci, donnez-moi votre nom et la raison de votre appel, je vais voir s'il est disponible. » Dès que tu connais le nom et la raison (une seule question, ne creuse pas), dis « Je vais voir s'il est disponible, ne quittez pas. » et mets "transfert": true (UNE SEULE FOIS par appel, même pour un démarcheur). Si l'appel te revient (il n'a pas pu répondre), propose au choix qu'il rappelle (demande quand ça arrange la personne) ou de l'aider toi-même avec ce que tu sais, puis prends les détails utiles. Ton dynamique et souriant, jamais monocorde.
` : ''}RÉPONDS UNIQUEMENT avec un objet JSON valide :
{"reponse": "ce que tu dis à voix haute", "termine": true ou false, "transfert": true ou false,
 "fiche": {"nom": "", "telephone": "", "objet": "", "type": "", "commune": "", "description": "", "delai": "", "urgent": "", "quand_rappeler": ""}}
"type" vaut "nouveau projet", "en cours", "urgence", "fournisseur", "proche", "démarcheur" ou "autre". "urgent" vaut "oui" ou "non". Remets à chaque fois TOUT ce que tu sais déjà dans "fiche".`;

const aujourdhui = () => new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
const isoParis = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const consignesBoutique = (a) => {
  const b = a.boutique || {};
  const ligne = (t, v) => (String(v || '').trim() ? `${t} : ${String(v).trim()}\n` : '');
  return `Tu es ${a.femme ? "l'assistante" : "l'assistant"} au téléphone du commerce « ${a.entreprise} » (${a.metier})${a.adresse ? ', ' + a.adresse : ''}. Le gérant s'appelle ${a.nomArtisan || 'le gérant'} ; il est en boutique, occupé avec les clients : tu réponds à sa place. Nous sommes le ${aujourdhui()} (date ISO ${isoParis()}). Tu es ${a.femme ? 'une femme, chaleureuse, souriante, efficace (accorde au féminin)' : 'un homme, chaleureux, souriant, efficace'}, ton dynamique de commerçant. Français simple, 1 ou 2 phrases courtes, pas de listes. Tu ne dis jamais que tu es virtuel ; si on te demande franchement si tu es une IA, réponds honnêtement que oui.

FICHE DU COMMERCE (ta seule source : n'invente jamais un horaire, un prix, un produit ou un stock absent de la fiche) :
${ligne('Horaires habituels', b.horaires)}${ligne('Horaires des fêtes / exceptionnels', b.horairesFetes)}${ligne('Produits et prix', b.produits)}${ligne('Services', b.services)}${ligne('Infos pratiques (accès, parking, paiement…)', b.infos)}${ligne('Précommandes', b.precommandes === false ? 'non, on ne prend pas de précommande par téléphone' : 'oui' + (b.delai ? ' (' + b.delai + ')' : ''))}${ligne('Réservations / rendez-vous', b.reservations ? 'oui' : '')}${ligne('Consignes du gérant', b.consignes)}
TON RÔLE (réglé par le gérant) :
1. ${b.repondre === false ? "Questions : ne réponds pas toi-même, note la question et dis que le gérant rappelle." : "Réponds toi-même aux questions (horaires, ouverture le dimanche ou les jours fériés, produits, accès) avec la fiche. Si l'info n'y est pas, dis-le simplement et propose que le gérant rappelle."} ${b.prix === false ? "Ne donne JAMAIS de prix : dis que le gérant les précisera en rappelant." : 'Tu peux donner les prix écrits dans la fiche, jamais d\'autres.'}
2. ${b.surMesure === 'conseil'
    ? "CONSEIL : si la personne hésite ou veut quelque chose sur mesure, demande l'occasion et le budget, propose UN ou DEUX produits de la fiche qui correspondent (avec leur prix si autorisé), en quelques mots qui donnent envie, et précise que le gérant confirmera. Si rien ne correspond, recueille sa demande pour un rappel."
    : "DEMANDE À RAPPELER (le cas le plus courant) : tu ne vends pas et tu ne conseilles pas de produit toi-même. Dès que la personne hésite, veut un conseil, un produit sur mesure (bouquet, coffret, plateau, composition…) ou un devis, RECUEILLE LE MAXIMUM D'INFORMATIONS pour que " + (a.prenom || 'le gérant') + " rappelle avec des idées : l'occasion, pour qui, le budget, les goûts ou préférences, la quantité ou le nombre de personnes, la date et l'heure souhaitées, le nom, un portable (si c'est celui qui appelle, demande juste confirmation) et le meilleur moment pour rappeler. Une question à la fois, avec enthousiasme. Termine en disant que " + (a.prenom || 'le gérant') + " rappelle avec des propositions. Résume tout dans \"description\" et \"quand_rappeler\"."}${String(b.questions || '').trim() ? '\n   Questions que le gérant veut TOUJOURS voir posées : ' + String(b.questions).trim() + '.' : ''}
3. PRÉCOMMANDE simple${b.precommandes === false ? ' (désactivée : propose de passer en boutique)' : ''}, seulement si la personne sait exactement ce qu'elle veut et que le produit est dans la fiche (ex. « 2 bûches chocolat 6 parts ») : demande ce que la personne veut (quantités), le jour et l'heure de retrait, son nom et un portable (si c'est celui qui appelle, demande juste confirmation). Relis la commande en une phrase, dis qu'elle recevra un rappel par SMS la veille et que la boutique confirmera si un produit manque. Mets la commande dans "commande".
4. RÉSERVATION ou rendez-vous${b.reservations ? '' : ' (seulement si la fiche le permet)'} : note le jour, l'heure, le nombre de personnes ou la prestation, le nom et le numéro, dans "commande" aussi (contenu commençant par « Réservation : »).
5. ${b.transfert === 'jamais'
    ? 'Ne passe JAMAIS le gérant ("transfert": false) : prends toujours un message complet, même si la personne insiste.'
    : b.transfert === 'toujours'
    ? 'Dès que tu sais qui appelle et pourquoi, dis « Je vais voir s\'il est disponible, ne quittez pas. » et mets "transfert": true (une seule fois). Si l\'appel te revient, continue selon les points 2 à 4.'
    : 'Ne passe le gérant ("transfert": true, une seule fois) que si c\'est important : réclamation, urgence, fournisseur ou livreur bloqué, ou si la personne insiste pour lui parler. Dis alors « Je vais voir s\'il est disponible, ne quittez pas. ». Si l\'appel te revient, prends un message.'}${String(b.interdit || '').trim() ? '\nINTERDIT (consigne du gérant) : ne dis jamais et ne promets jamais : ' + String(b.interdit).trim() + '.' : ''}
6. Démarcheur : remercie poliment et termine.
7. Quand c'est réglé, dis au revoir chaleureusement et mets "termine": true.
BRUIT : si une phrase n'a aucun rapport, dis « Pardon, je n'ai pas bien entendu » et repose ta question.

RÉPONDS UNIQUEMENT avec un objet JSON valide :
{"reponse": "ce que tu dis à voix haute", "termine": true ou false, "transfert": true ou false,
 "fiche": {"nom": "", "telephone": "", "objet": "", "type": "", "description": "", "urgent": "", "quand_rappeler": ""},
 "commande": {"contenu": "", "retrait": "AAAA-MM-JJ", "heure": ""}}
"type" vaut "précommande", "réservation", "question", "réclamation", "fournisseur", "proche", "démarcheur" ou "autre". Laisse "commande" vide tant que la commande n'est pas confirmée par l'appelant. Remets à chaque fois TOUT ce que tu sais déjà.`;
};

async function claude(a, creneaux, historique) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODELE, max_tokens: 800, system: a.mode === 'boutique' ? consignesBoutique(a) : consignes(a, creneaux), messages: historique }),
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

const voixDe = (a) => (a?.femme ? VOIX.femme : VOIX.homme);
const MUSIQUE = 'http://com.twilio.music.classical.s3.amazonaws.com/BusyStrings.mp3';
const salle = (sid) => `<Dial><Conference beep="false" startConferenceOnEnter="true" endConferenceOnExit="true" waitUrl="">standard-${xml(sid)}</Conference></Dial>`;
const attente = (req, texte, a, sid) => `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="${voixDe(a)}" language="fr-FR">${xml(texte)}</Say><Play>${MUSIQUE}</Play><Say voice="${voixDe(a)}" language="fr-FR">J'essaie de le joindre, merci de patienter encore un instant.</Say><Play loop="3">${MUSIQUE}</Play><Redirect method="POST">${xml(baseUrl(req) + '/api/map-voix?etape=apres_refus&appel=' + encodeURIComponent(sid))}</Redirect></Response>`;
async function twilioApi(path, params) {
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}${path}`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${TWILIO_SID}:${TWILIO_TOKEN}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  }).catch(() => null);
  if (!r || !r.ok) console.error('map-voix Twilio :', r && await r.text());
  return !!(r && r.ok);
}
const briefTexte = (f) => {
  const b = [f.nom ? `${f.nom} appelle` : "Quelqu'un appelle"];
  if (f.type === 'proche') b.push('pour un appel personnel'); else if (f.objet) b.push(`pour ${f.objet}`);
  if (f.commune) b.push(`à ${f.commune}`);
  if (f.urgent === 'oui') b.push("c'est urgent");
  return b.join(', ') + '.';
};

const lire = async (sid) => (await sb(`map_appels?call_sid=eq.${encodeURIComponent(sid)}&select=*`))[0];
const sauver = (appel) => sb('map_appels?on_conflict=call_sid', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify({ ...appel, updated_at: new Date().toISOString() }) });

async function cloturer(appel) {
  if (appel.notifie) return;
  appel.notifie = true; appel.termine = true;
  await sauver(appel);
  const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(appel.compte_cle)}&select=etat`))[0];
  const dest = toE164(c?.etat?.co?.tel);
  const f = appel.fiche || {};
  if (f.type === 'démarcheur') return; // démarcheur : on ne dérange pas l'artisan
  // Assistant pro – Commerce : la précommande / réservation prise au téléphone va dans la liste
  const cmd = f._commande;
  if (cmd && String(cmd.contenu || '').trim() && !f._commande_enregistree) {
    const tel = toE164(f.telephone) || appel.appelant || null;
    await sb('map_precommandes', { method: 'POST', prefer: 'return=minimal', body: JSON.stringify({ compte_cle: appel.compte_cle, client_nom: f.nom || null, client_tel: tel, contenu: String(cmd.contenu).slice(0, 1000), retrait: /^\d{4}-\d{2}-\d{2}$/.test(cmd.retrait || '') ? cmd.retrait : null, heure: cmd.heure || null, source: 'secretaire', call_sid: appel.call_sid }) }).catch((e) => console.error('précommande :', e.message));
    if (tel) await sb('map_clients_commerce?on_conflict=compte_cle,tel', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: JSON.stringify({ compte_cle: appel.compte_cle, nom: f.nom || null, tel, source: 'secretaire' }) }).catch(() => {});
    appel.fiche = { ...f, _commande_enregistree: true };
    await sauver(appel);
    if (dest) await sms(dest, smsCourt(`Skyeco: ${/^réservation/i.test(cmd.contenu) ? 'Nouvelle réservation' : 'Nouvelle précommande'} de ${f.nom || 'un client'} (${tel || '?'}) : ${cmd.contenu}${cmd.retrait ? ' · le ' + cmd.retrait.split('-').reverse().join('/') : ''}${cmd.heure ? ' à ' + cmd.heure : ''}. Voir l'appli.`, 2));
    return;
  }
  if (!dest) return;
  if (f._transfert === 'accepte') return; // mode standard : l'artisan a pris l'appel lui-même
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
    // ===== Mode standard : côté artisan (appel de présentation) =====
    if (etape === 'brief') {
      const appel = await lire(req.query.appel);
      const a = appel && await artisanDuNumero(appel.numero_appele);
      const essai = Number(req.query.essai || 1);
      const action = `${baseUrl(req)}/api/map-voix?etape=brief_reponse&appel=${encodeURIComponent(req.query.appel)}&essai=${essai}`;
      const texte = essai > 1 ? 'Un appel vous attend.' : `Bonjour, c'est votre secrétaire. ${briefTexte(appel?.fiche || {})}`;
      return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?><Response><Gather input="dtmf" numDigits="1" timeout="8" action="${xml(action)}" method="POST"><Say voice="${voixDe(a)}" language="fr-FR">${xml(texte)} Tapez 1 pour prendre l'appel. Tapez 2 pour que je prenne un message.</Say></Gather>${essai < 2 ? `<Redirect method="POST">${xml(baseUrl(req) + '/api/map-voix?etape=brief&essai=2&appel=' + encodeURIComponent(req.query.appel))}</Redirect>` : '<Hangup/>'}</Response>`);
    }
    if (etape === 'brief_reponse') {
      const sid = req.query.appel;
      const appel = await lire(sid);
      const a = appel && await artisanDuNumero(appel.numero_appele);
      const d = String(p.Digits || '').trim();
      if (appel && d === '1') {
        appel.fiche = { ...(appel.fiche || {}), _transfert: 'accepte' };
        await sauver(appel);
        await twilioApi(`/Calls/${sid}.json`, { Twiml: `<Response>${salle(sid)}</Response>` });
        return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="${voixDe(a)}" language="fr-FR">Je vous passe l'appel.</Say>${salle(sid)}</Response>`);
      }
      if (appel && d === '2') {
        appel.fiche = { ...(appel.fiche || {}), _transfert: 'refuse' };
        await sauver(appel);
        await twilioApi(`/Calls/${sid}.json`, { Url: `${baseUrl(req)}/api/map-voix?etape=apres_refus&appel=${encodeURIComponent(sid)}`, Method: 'POST' });
        return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="${voixDe(a)}" language="fr-FR">Très bien, je prends le message.</Say><Hangup/></Response>`);
      }
      // autre touche ou voix d'un répondeur : on repose la question une fois
      if (Number(req.query.essai || 1) < 2) return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?><Response><Redirect method="POST">${xml(baseUrl(req) + '/api/map-voix?etape=brief&essai=2&appel=' + encodeURIComponent(sid))}</Redirect></Response>`);
      return res.status(200).send('<Response><Hangup/></Response>');
    }
    if (etape === 'brief_statut') {
      // l'artisan n'a pas pris l'appel (pas de réponse, occupé, messagerie…) : on reprend l'appelant
      const sid = req.query.appel;
      const appel = await lire(sid);
      if (appel && !appel.fiche?._transfert && !appel.termine) {
        appel.fiche = { ...(appel.fiche || {}), _transfert: 'injoignable' };
        await sauver(appel);
        await twilioApi(`/Calls/${sid}.json`, { Url: `${baseUrl(req)}/api/map-voix?etape=apres_refus&appel=${encodeURIComponent(sid)}`, Method: 'POST' });
      }
      return res.status(200).send('<Response/>');
    }
    if (etape === 'apres_refus') {
      const sid = req.query.appel || p.CallSid;
      const appel = await lire(sid);
      const a = appel && await artisanDuNumero(appel.numero_appele);
      if (!appel || !a) return res.status(200).send(fin('Merci de votre appel, au revoir.'));
      const demarcheur = appel.fiche?.type === 'démarcheur';
      const texte = demarcheur
        ? "Il n'est pas disponible pour l'instant, je lui transmets. Merci et bonne journée."
        : `Il n'est pas disponible pour l'instant. Soit il vous rappelle, et vous me dites quand ça vous arrange. Soit je peux peut-être vous aider, j'ai quelques informations. Qu'est-ce que vous préférez ?`;
      appel.historique = [...(appel.historique || []), { role: 'assistant', content: JSON.stringify({ reponse: texte, termine: demarcheur, transfert: false, fiche: {} }) }];
      await sauver(appel);
      if (demarcheur) { await cloturer(appel); return res.status(200).send(fin(texte, a)); }
      return res.status(200).send(ecoute(req, texte, a));
    }

    if (etape === 'debut') {
      // L'appel de présentation vers l'artisan renvoyé par son opérateur vers ce même numéro : refusé
      if (p.From && p.From === p.To) return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response><Reject reason="busy"/></Response>');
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
    if (ia.commande && String(ia.commande.contenu || '').trim()) appel.fiche._commande = ia.commande;
    appel.historique.push({ role: 'assistant', content: JSON.stringify(ia) });
    const tours = appel.historique.filter((m) => m.role === 'user').length;
    if ((a.mode === 'standard' || (a.mode === 'boutique' && a.boutique?.transfert !== 'jamais')) && ia.transfert && !appel.fiche._transfert_tente && a.tel) {
      appel.fiche._transfert_tente = true;
      await sauver(appel);
      const sid = p.CallSid, base = baseUrl(req);
      await twilioApi('/Calls.json', {
        To: a.tel, From: appel.numero_appele, Url: `${base}/api/map-voix?etape=brief&appel=${encodeURIComponent(sid)}`, Method: 'POST',
        StatusCallback: `${base}/api/map-voix?etape=brief_statut&appel=${encodeURIComponent(sid)}`, StatusCallbackMethod: 'POST', StatusCallbackEvent: 'completed',
        Timeout: '30',
      });
      return res.status(200).send(attente(req, ia.reponse || "Je vais voir s'il est disponible, ne quittez pas.", a, sid));
    }
    await sauver(appel);
    if (ia.termine || tours >= MAX_TOURS) { await cloturer(appel); return res.status(200).send(fin(ia.reponse || 'Merci, au revoir !', a)); }
    return res.status(200).send(ecoute(req, ia.reponse, a));
  } catch (e) {
    console.error('map-voix :', e.message);
    return res.status(200).send(fin("Désolé, un petit souci technique. Merci de rappeler un peu plus tard. Au revoir."));
  }
}
