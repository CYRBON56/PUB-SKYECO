// /api/lea-fin-appel.js — fin d'appel de Léa (commerciale IA ThunderPhone, agent 1549)
//
// 1) POST (webhook ThunderPhone « telephony.complete ») :
//    si l'appel sortant de Léa est tombé sur un répondeur (end_reason contient
//    « voicemail »), on envoie au numéro appelé un SMS avec le lien de la démo.
//    URL à déclarer dans ThunderPhone : https://www.skyeco.fr/api/lea-fin-appel?cle=<LEA_WEBHOOK_CLE>
// 2) GET ?stop=<numéro sans +> : lien de désinscription du SMS — passe le
//    prospect en opt_out dans prospects_paysagiste (plus d'appels ni de mails).
//
// Variables : TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER (sinon expéditeur « SKYECO »),
//             SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, LEA_WEBHOOK_CLE
import twilio from 'twilio';

const AGENT_LEA = 1549;
const SB = () => process.env.SUPABASE_URL + '/rest/v1/';
const H = () => ({ apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' });

// +33612345678 -> 0612345678
const versNational = (e164) => String(e164 || '').replace(/^\+33/, '0').replace(/\D/g, '');

async function dejaOptOut(tel) {
  const r = await fetch(`${SB()}prospects_paysagiste?telephone=ilike.*${tel.slice(1)}*&opt_out=is.true&select=id&limit=1`, { headers: H() });
  const rows = r.ok ? await r.json() : [];
  return rows.length > 0;
}

function page(res, titre, texte) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titre}</title><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#F6F7FB"><div style="background:#fff;padding:28px;border-radius:16px;max-width:420px;text-align:center"><h2>${titre}</h2><p>${texte}</p></div></body></html>`);
}

export default async function handler(req, res) {
  // Désinscription depuis le lien du SMS
  if (req.method === 'GET' && req.query.stop) {
    const tel = String(req.query.stop).replace(/\D/g, '').replace(/^33/, '0');
    if (!/^0[1-9]\d{8}$/.test(tel)) return page(res, 'Lien invalide', 'Ce lien de désinscription n’est pas valide.');
    await fetch(`${SB()}prospects_paysagiste?telephone=ilike.*${tel.slice(1)}*`, {
      method: 'PATCH', headers: { ...H(), Prefer: 'return=minimal' },
      body: JSON.stringify({ opt_out: true, opt_out_date: new Date().toISOString() }),
    });
    return page(res, 'C’est noté', 'Skyeco ne vous contactera plus. Bonne journée !');
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'POST attendu' });
  if (!process.env.LEA_WEBHOOK_CLE || req.query.cle !== process.env.LEA_WEBHOOK_CLE) return res.status(401).json({ error: 'clé invalide' });

  const evt = req.body || {};
  const d = evt.data || {};
  const repondeur = /voicemail/i.test(String(d.end_reason || ''));
  if (evt.type !== 'telephony.complete' || d.direction !== 'outbound' || Number(d.agent_id) !== AGENT_LEA || !repondeur) {
    return res.status(200).json({ ok: true, action: 'aucune' });
  }

  const to = String(d.to_number || '');
  const tel = versNational(to);
  if (!/^0[67]\d{8}$/.test(tel)) return res.status(200).json({ ok: true, action: 'pas un mobile' });
  if (await dejaOptOut(tel)) return res.status(200).json({ ok: true, action: 'opt_out' });

  const corps = `Bonjour, c'est Léa, l'assistante IA de Skyeco. Je réponds au téléphone des artisans, je fais leurs devis à la voix et je relance leurs clients. `
    + `Démo : rappelez le 02 19 12 16 95, c'est moi qui réponds. Ou : skyeco.fr/mon-assistant-pro `
    + `Ne plus être contacté : skyeco.fr/api/lea-fin-appel?stop=${tel}`;
  try {
    await twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN).messages.create({ to, from: process.env.TWILIO_FROM_NUMBER || 'SKYECO', body: corps });
    return res.status(200).json({ ok: true, action: 'sms_envoye', call_id: d.call_id });
  } catch (e) {
    console.error('lea-fin-appel: échec SMS', e.message);
    return res.status(200).json({ ok: false, action: 'sms_echec', erreur: e.message });
  }
}
