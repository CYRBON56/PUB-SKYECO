// /api/cron-map-numeros.js — tous les jours (vercel.json)
// Gère la réserve de numéros de la secrétaire téléphonique de Skyeco l’assistant pro :
//  1) essai terminé (7 jours + 2 jours de grâce) sans abonnement → le numéro est repris ;
//  2) abonnement résilié ou impayé définitif → le numéro est repris ;
//  3) client qui s'abonne pendant l'essai → le numéro passe en « abonne » (il le garde) ;
//  5) rappels SMS de fin d'essai à J5 et J7 (voir plus bas) ;
//  4) un numéro repris reste 14 jours en quarantaine avant de redevenir libre, le temps
//     que l'ancien client coupe son renvoi d'appel (on lui envoie le code ##61# par SMS) :
//     ainsi ses appels n'arrivent jamais chez le client suivant.
// SMS récapitulatif à Cyrille s'il s'est passé quelque chose, et alerte si la réserve baisse.
// Test manuel : GET avec Authorization: Bearer CRON_SECRET (?simulation=1 pour ne rien modifier).
import { smsAdmin } from './map-numero.js';
import { smsCourt } from './_lib/sms-court.js';

const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const sb = (p, init = {}) => fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
const JOUR = 86400000;
const ESSAI_JOURS = 7, GRACE_JOURS = 2, QUARANTAINE_JOURS = 14;
const ABONNE = ['active', 'trialing', 'past_due'];
const affiche = (n) => String(n || '').replace(/^\+33/, '0').replace(/(\d{2})(?=\d)/g, '$1 ').trim();

async function smsClient(tel, texte) {
  const t = String(tel || '').replace(/[^\d+]/g, '');
  const e164 = /^0[67]\d{8}$/.test(t) ? '+33' + t.slice(1) : t;
  if (!/^\+33[67]\d{8}$/.test(e164)) return false;
  const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: e164, From: process.env.TWILIO_FROM_NUMBER || '+15715873896', Body: smsCourt(texte, 2) }),
  }).catch(() => null);
  return !!(r && r.ok);
}

export default async function handler(req, res) {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ erreur: 'Non autorisé' });
  const simu = req.query?.simulation === '1';
  const maintenant = Date.now(), iso = new Date().toISOString();
  const journal = [];
  try {
    const numeros = await sb('map_numeros?select=*').then((r) => r.json());
    const cles = numeros.map((n) => n.compte_cle).filter(Boolean);
    const comptes = cles.length ? await sb(`map_comptes?cle=in.(${cles.map(encodeURIComponent).join(',')})&select=cle,nom,cree_le,essai_fin,offert,abonnement_statut,etat`).then((r) => r.json()) : [];
    const parCle = Object.fromEntries(comptes.map((c) => [c.cle, c]));
    const maj = (numero, champs) => (simu ? null : sb(`map_numeros?numero=eq.${encodeURIComponent(numero)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(champs) }));

    for (const n of numeros) {
      if (n.statut === 'quarantaine') {
        if (maintenant - new Date(n.libere_le || 0).getTime() > QUARANTAINE_JOURS * JOUR) {
          await maj(n.numero, { statut: 'libre' });
          journal.push(`${affiche(n.numero)} de nouveau libre`);
        }
        continue;
      }
      if (n.statut !== 'essai' && n.statut !== 'abonne') continue;
      const c = parCle[n.compte_cle];
      const reprendre = async (raison) => {
        await maj(n.numero, { statut: 'quarantaine', compte_cle: null, ancien_compte_cle: n.compte_cle, libere_le: iso, note: raison });
        const tel = c?.etat?.co?.tel;
        const envoye = !simu && tel && (await smsClient(tel, `Skyeco l’assistant pro : votre secrétaire téléphonique est désactivée (${raison}). Pensez à couper le renvoi d'appel : tapez ##61# sur votre portable puis appuyez sur Appeler. Pour la réactiver, abonnez-vous sur skyeco.fr/mon-assistant-pro/inscription/`));
        journal.push(`${affiche(n.numero)} repris à ${c?.nom || 'compte supprimé'} (${raison})${envoye ? ', SMS ##61# envoyé' : ''}`);
      };
      if (!c) { await reprendre('compte supprimé'); continue; }
      if (c.offert || ABONNE.includes(c.abonnement_statut)) {
        if (n.statut !== 'abonne') { await maj(n.numero, { statut: 'abonne' }); journal.push(`${affiche(n.numero)} gardé par ${c.nom} (abonné)`); }
        continue;
      }
      if (n.statut === 'abonne') { await reprendre('abonnement arrêté'); continue; }
      if (maintenant > (c.essai_fin ? new Date(c.essai_fin).getTime() : new Date(c.cree_le).getTime() + ESSAI_JOURS * JOUR) + GRACE_JOURS * JOUR) await reprendre('essai gratuit terminé');
    }

    // Rappels de fin d'essai par SMS : J5 (« plus que 2 jours ») et J7 (« dernier jour »).
    // Le cron passe une fois par jour : chaque fenêtre d'un jour n'est atteinte qu'une fois.
    const rappels = [];
    const recents = await sb(`map_comptes?cree_le=gte.${new Date(maintenant - 10 * JOUR).toISOString()}&offert=not.is.true&test_freelance_id=is.null&select=cle,nom,cree_le,essai_fin,abonnement_statut,etat`).then((r) => r.json()).catch(() => []);
    for (const c of Array.isArray(recents) ? recents : []) {
      if (ABONNE.includes(c.abonnement_statut)) continue;
      const reste = ((c.essai_fin ? new Date(c.essai_fin).getTime() : new Date(c.cree_le).getTime() + ESSAI_JOURS * JOUR) - maintenant) / JOUR;
      const quand = reste > 1 && reste <= 2 ? 'j5' : reste > 0 && reste <= 1 ? 'j7' : null;
      const tel = c.etat?.co?.tel;
      if (!quand || !tel) continue;
      const appels = await sb(`map_appels?compte_cle=eq.${encodeURIComponent(c.cle)}&or=(fiche->>type.is.null,fiche->>type.neq.d%C3%A9marcheur)&select=id`, { headers: { Prefer: 'count=exact', Range: '0-0' } })
        .then((r) => Number((r.headers.get('content-range') || '').split('/')[1]) || 0).catch(() => 0);
      const bilan = appels ? ` Elle a déjà pris ${appels} appel${appels > 1 ? 's' : ''} pour vous.` : '';
      const lien = 'skyeco.fr/mon-assistant-pro/inscription/';
      const texte = quand === 'j5'
        ? `Skyeco l’assistant pro : plus que 2 jours d'essai gratuit.${bilan} Pour la garder, choisissez votre formule (sans engagement) : ${lien}`
        : `Skyeco l’assistant pro : dernier jour d'essai gratuit.${bilan} Sans abonnement, elle s'arrête demain ; vos réglages restent gardés 30 jours. Activez-la ici : ${lien}`;
      const envoye = !simu && (await smsClient(tel, texte));
      rappels.push(`${c.nom || c.cle} : rappel ${quand.toUpperCase()}${envoye ? ' envoyé' : simu ? ' (simulation)' : ' non envoyé'}`);
    }
    if (rappels.length) journal.push(...rappels);

    const libres = numeros.filter((n) => n.statut === 'libre').length + journal.filter((j) => j.includes('de nouveau libre')).length;
    if (journal.length && !simu) await smsAdmin(`Skyeco — réserve de numéros Skyeco l’assistant pro :\n${journal.join('\n')}\nNuméros libres : ${libres}.`);
    return res.status(200).json({ ok: true, simulation: simu, journal, libres });
  } catch (e) {
    console.error('cron-map-numeros :', e.message);
    return res.status(500).json({ erreur: e.message });
  }
}
