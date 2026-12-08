// /api/map-numero.js
// Réserve de numéros de la secrétaire téléphonique de Skyeco l’assistant pro.
// POST { cle } → attribue au compte un numéro LIBRE de la réserve (table map_numeros),
// ou renvoie celui qu'il a déjà. Aucun numéro n'est acheté ici : on ne puise que dans
// la réserve achetée à l'avance par Skyeco. Le coût des essais (gratuits et sans carte)
// ne peut donc jamais dépasser la taille de la réserve.
// Les numéros des essais non transformés sont rendus à la réserve par
// /api/cron-map-numeros (quarantaine de 14 jours avant réutilisation).
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const sb = (p, init = {}) => fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
const ESSAI_JOURS = 7;
const SEUIL_ALERTE = 2; // SMS à Cyrille quand il reste moins de 2 numéros libres

export async function smsAdmin(texte) {
  try {
    const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !tok) return;
    await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: process.env.ADMIN_PHONE || '+33645688394', From: process.env.TWILIO_FROM_NUMBER || '+15715873896', Body: texte }),
    });
  } catch (e) { console.error('SMS admin :', e.message); }
}

// Branche le numéro Twilio sur la secrétaire (api/map-voix), pour ne rien régler à la main dans Twilio.
export async function brancherSurSecretaire(numero) {
  try {
    const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN;
    if (!sid || !tok) return false;
    const auth = { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64') };
    const base = `https://api.twilio.com/2010-04-01/Accounts/${sid}/IncomingPhoneNumbers`;
    const liste = await fetch(`${base}.json?PhoneNumber=${encodeURIComponent(numero)}`, { headers: auth }).then((r) => r.json());
    const pn = liste?.incoming_phone_numbers?.[0];
    if (!pn) return false;
    const url = 'https://www.skyeco.fr/api/map-voix';
    if (pn.voice_url === url && pn.status_callback === url + '?etape=fin') return true;
    const r = await fetch(`${base}/${pn.sid}.json`, {
      method: 'POST', headers: { ...auth, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ VoiceUrl: url, VoiceMethod: 'POST', StatusCallback: url + '?etape=fin', StatusCallbackMethod: 'POST' }),
    });
    return r.ok;
  } catch (e) { console.error('brancherSurSecretaire :', e.message); return false; }
}

// SMS à l'artisan (08/12/2026) : dès que son numéro est attribué, il reçoit le numéro
// et le code de renvoi, pour les avoir sous la main même s'il ferme l'appli.
const versE164 = (t) => { const d = String(t || '').replace(/[^\d+]/g, ''); if (/^0[67]\d{8}$/.test(d)) return '+33' + d.slice(1); if (/^\+33[67]\d{8}$/.test(d)) return d; return null; };
async function smsArtisan(tel, numero) {
  try {
    const to = versE164(tel), sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN, from = process.env.TWILIO_FROM_NUMBER;
    if (!to || !sid || !tok || !from) return;
    const brut = String(numero).replace(/^\+33/, '0');
    const texte = `Skyeco l'assistant pro : le numéro de votre secrétaire est le ${affiche(numero)}.\nPour qu'elle réponde quand vous ne pouvez pas décrocher, tapez sur le clavier de votre portable : **004*${brut}# puis Appeler.\nPour couper : ##004# puis Appeler.`;
    await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: from, Body: texte }),
    });
  } catch (e) { console.error('SMS artisan :', e.message); }
}
const affiche = (n) => String(n || '').replace(/^\+33/, '0').replace(/(\d{2})(?=\d)/g, '$1 ').trim();
const abonne = (c) => !!c.offert || ['active', 'trialing', 'past_due'].includes(c.abonnement_statut);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ erreur: 'Méthode non autorisée' });
  if (!(await verifierLimite('map-num:' + ipDepuisRequete(req), 6, 3600))) return res.status(429).json({ erreur: 'Trop de demandes, réessayez plus tard.' });
  const cle = String(req.body?.cle || '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(cle)) return res.status(400).json({ erreur: 'Compte introuvable.' });
  try {
    const c = (await sb(`map_comptes?cle=eq.${encodeURIComponent(cle)}&select=cle,nom,cree_le,essai_fin,offert,abonnement_statut,etat`).then((r) => r.json()))[0];
    if (!c) return res.status(404).json({ erreur: 'Compte introuvable.' });

    // Déjà un numéro ?
    const deja = (await sb(`map_numeros?compte_cle=eq.${encodeURIComponent(cle)}&select=numero`).then((r) => r.json()))[0];
    if (deja) return res.status(200).json({ ok: true, numero: deja.numero, affiche: affiche(deja.numero) });

    // Essai terminé sans abonnement : pas de nouveau numéro
    const finEssai = c.essai_fin ? new Date(c.essai_fin).getTime() : new Date(c.cree_le).getTime() + ESSAI_JOURS * 86400000;
    if (!abonne(c) && Date.now() > finEssai) return res.status(403).json({ erreur: "Votre essai gratuit est terminé : abonnez-vous pour activer votre secrétaire téléphonique." });

    // Prendre un numéro libre (le plus anciennement libéré d'abord), sans conflit entre deux demandes simultanées
    for (let essai = 0; essai < 3; essai++) {
      const libre = (await sb('map_numeros?statut=eq.libre&compte_cle=is.null&select=numero&order=libere_le.asc.nullsfirst&limit=1').then((r) => r.json()))[0];
      if (!libre) {
        await smsAdmin(`Skyeco : la réserve de numéros Skyeco l’assistant pro est VIDE. ${c.nom || 'Un client'} attend son numéro de secrétaire. Achetez un numéro Twilio et ajoutez-le dans map_numeros.`);
        return res.status(200).json({ ok: false, attente: true, message: "Votre numéro est en cours de préparation : vous le recevrez par SMS et par mail dans la journée." });
      }
      const pris = await sb(`map_numeros?numero=eq.${encodeURIComponent(libre.numero)}&statut=eq.libre&compte_cle=is.null`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ statut: abonne(c) ? 'abonne' : 'essai', compte_cle: cle, attribue_le: new Date().toISOString() }),
      }).then((r) => r.json());
      if (Array.isArray(pris) && pris.length) {
        if (!(await brancherSurSecretaire(libre.numero))) await smsAdmin(`Skyeco : le numéro ${affiche(libre.numero)} (attribué à ${c.nom || 'un client'}) n'a pas pu être branché automatiquement sur la secrétaire. Dans Twilio, mettez « A call comes in » sur https://www.skyeco.fr/api/map-voix`);
        const restants = await sb('map_numeros?statut=eq.libre&select=numero', { headers: { Prefer: 'count=exact', Range: '0-0' } });
        const total = Number((restants.headers.get('content-range') || '').split('/')[1] || 0);
        if (total < SEUIL_ALERTE) await smsAdmin(`Skyeco : plus que ${total} numéro(s) libre(s) dans la réserve Skyeco l’assistant pro. Pensez à en racheter un chez Twilio.`);
        await smsArtisan(c.etat?.co?.tel, libre.numero);
        return res.status(200).json({ ok: true, numero: libre.numero, affiche: affiche(libre.numero) });
      }
    }
    return res.status(409).json({ erreur: 'Réessayez dans un instant.' });
  } catch (e) {
    console.error('map-numero :', e.message);
    return res.status(500).json({ erreur: 'Numéro indisponible pour le moment. Réessayez dans un instant.' });
  }
}
