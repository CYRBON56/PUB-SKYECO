// /api/cron-meta-leads-sms.js — 10/12/2026
// Prospects des formulaires Meta (pubs « Skyeco l'assistant pro » / « Mon Assistant Pro ») :
// si le numéro laissé est un portable (06/07), on lui envoie automatiquement un SMS
// qui l'emmène sur skyeco.fr/decouvrir (page « Comment ça marche » + essai gratuit).
// - Un seul SMS par prospect (table Supabase meta_leads_sms, clé = id du prospect Meta).
// - Seulement les prospects arrivés après la mise en service (DEMARRAGE), pour ne pas
//   relancer ceux que Cyrille a déjà contactés à la main.
// - Pas d'envoi la nuit : entre 8 h et 20 h (heure de Paris) ; sinon on attend le passage suivant.
// - Un mail récapitulatif à ADMIN_EMAIL quand des SMS sont partis.
// Jeton : META_LEADS_TOKEN (utilisateur système Meta avec ads_read + leads_retrieval), sinon META_ADS_ACCESS_TOKEN.
// Lancement : Vercel Cron (Authorization: Bearer CRON_SECRET).
// Contrôle sans rien envoyer : GET /api/cron-meta-leads-sms?test=1 → nombres seulement, aucune donnée personnelle.
import { smsCourt } from './_lib/sms-court.js';

const GRAPH = 'https://graph.facebook.com/v21.0';
const DEMARRAGE = Date.parse('2026-12-10T14:15:00Z');
const MOTS_CAMPAGNE = ['assistant pro'];
const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;

const sb = async (p, init = {}) => {
  const r = await fetch(SB + p, { ...init, headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json', Prefer: init.prefer || 'return=representation', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
};

async function graph(path, params = {}) {
  const u = new URL(`${GRAPH}/${path}`);
  for (const [k, v] of Object.entries({ ...params, access_token: process.env.META_LEADS_TOKEN || process.env.META_ADS_ACCESS_TOKEN })) u.searchParams.set(k, v);
  const r = await fetch(u);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`Meta (${path.split('?')[0]}) : ${(j.error && j.error.message) || r.status}`);
  return j;
}

// Portable français uniquement : 06 / 07 (+336 / +337).
function portable(t) {
  let d = String(t || '').replace(/\D/g, '');
  if (d.startsWith('0033')) d = d.slice(2);
  if (d.startsWith('33') && d.length === 11) d = '0' + d.slice(2);
  if (d.length === 10 && /^0[67]/.test(d)) return '+33' + d.slice(1);
  return null;
}

function champ(fd, ...noms) {
  for (const f of fd || []) if (noms.includes(String(f.name || '').toLowerCase())) return (f.values || [])[0] || '';
  return '';
}

function texteSms(prenom) {
  const p = String(prenom || '').trim().split(/\s+/)[0];
  const avec = smsCourt(`Bonjour ${p}, Cyrille de Skyeco suite a votre demande. Voici comment marche l'assistant pro, essai gratuit 7 jours : skyeco.fr/decouvrir`, 1);
  if (p && avec.endsWith('skyeco.fr/decouvrir')) return avec;
  return smsCourt("Bonjour, Cyrille de Skyeco suite a votre demande. Voici comment marche l'assistant pro, essai gratuit 7 jours : skyeco.fr/decouvrir", 1);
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

async function mailRecap(lignes) {
  if (!process.env.RESEND_API_KEY || !process.env.ADMIN_EMAIL || !lignes.length) return;
  const html = `<p>SMS « Comment ça marche » envoyés automatiquement aux prospects Meta :</p><ul>${lignes.map((l) => `<li>${l.replace(/[<>&]/g, '')}</li>`).join('')}</ul><p>Lien envoyé : skyeco.fr/decouvrir</p>`;
  await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Skyeco <notifications@ecoskybyrms.fr>', to: [process.env.ADMIN_EMAIL], subject: `${lignes.length} SMS envoyé(s) aux prospects Meta`, html }),
  }).catch(() => null);
}

function heureParis() {
  return Number(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
}

export default async function handler(req, res) {
  const test = req.query && req.query.test === '1';
  if (!test && (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`)) return res.status(401).json({ erreur: 'Non autorisé' });
  const bilan = { pubs: 0, prospects: 0, nouveaux: 0, portables: 0, envoyes: 0, echecs: 0, pas_portable: 0, attente_nuit: false, erreurs: [] };
  try {
    if (!(process.env.META_LEADS_TOKEN || process.env.META_ADS_ACCESS_TOKEN) || !process.env.META_AD_ACCOUNT_ID) throw new Error('Jeton ou compte publicitaire Meta manquant');
    const compte = String(process.env.META_AD_ACCOUNT_ID).replace(/^act_/, '');
    const ads = await graph(`act_${compte}/ads`, { fields: 'id,name,campaign{name}', limit: '200' });
    const pubs = (ads.data || []).filter((a) => MOTS_CAMPAGNE.some((m) => String((a.campaign && a.campaign.name) || '').toLowerCase().includes(m)));
    bilan.pubs = pubs.length;
    const depuis = Math.floor(Math.max(DEMARRAGE, Date.now() - 3 * 86400000) / 1000);
    const nuit = heureParis() < 8 || heureParis() >= 20;
    bilan.attente_nuit = nuit;
    const recap = [];

    for (const pub of pubs) {
      let leads;
      try {
        leads = await graph(`${pub.id}/leads`, { fields: 'id,created_time,field_data', limit: '100', filtering: JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: depuis }]) });
      } catch (e) { bilan.erreurs.push(e.message); continue; }
      for (const l of leads.data || []) {
        bilan.prospects++;
        if (Date.parse(l.created_time) < DEMARRAGE) continue;
        const deja = await sb(`meta_leads_sms?lead_id=eq.${encodeURIComponent(l.id)}&select=lead_id`, { method: 'GET' });
        if (deja && deja.length) continue;
        bilan.nouveaux++;
        const tel = portable(champ(l.field_data, 'phone_number', 'phone', 'telephone', 'téléphone', 'numéro_de_téléphone'));
        const prenom = champ(l.field_data, 'first_name', 'prénom', 'prenom') || champ(l.field_data, 'full_name', 'nom_complet');
        if (tel) bilan.portables++;
        if (test) continue;
        if (tel && nuit) continue; // on attend 8 h
        // On réserve la ligne AVANT d'envoyer : si deux passages se croisent, un seul SMS part.
        const ligne = await sb('meta_leads_sms?on_conflict=lead_id', {
          method: 'POST', prefer: 'return=representation,resolution=ignore-duplicates',
          body: JSON.stringify({ lead_id: l.id, ad_id: pub.id, campagne: pub.campaign && pub.campaign.name, telephone: tel, prenom, statut: tel ? 'en_cours' : 'pas_portable', cree_meta: l.created_time }),
        });
        if (!ligne || !ligne.length) continue;
        if (!tel) { bilan.pas_portable++; continue; }
        const ok = await sms(tel, texteSms(prenom));
        await sb(`meta_leads_sms?lead_id=eq.${encodeURIComponent(l.id)}`, { method: 'PATCH', body: JSON.stringify({ statut: ok ? 'envoye' : 'echec' }) });
        if (ok) { bilan.envoyes++; recap.push(`${prenom || 'Sans prénom'} – ${tel.replace(/^\+33/, '0')}`); } else bilan.echecs++;
      }
    }
    if (!test) await mailRecap(recap);
  } catch (e) {
    bilan.erreurs.push(e.message);
  }
  return res.status(200).json(bilan);
}
