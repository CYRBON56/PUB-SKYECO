// /api/demander-avis-lead.js
// 09/12/2026 : ce endpoint était appelé depuis mon-dashboard.html (bouton
// "⭐ Demander un avis", visible sur un devis signé) mais n'existait pas du
// tout — repéré lors d'un audit fonctionnel. L'artisan cliquait et obtenait
// systématiquement "Impossible d'envoyer le SMS pour le moment." sans
// jamais rien recevoir côté client.
//
// Envoie au client un SMS avec le lien vers lequel laisser un avis (Google,
// Pages Jaunes…), configuré par l'artisan sur "Construire ma vitrine"
// (champ lien_avis_client, voir construire-ma-vitrine.html). Même schéma de
// sécurité que api/envoyer-devis.js : jeton de session vérifié contre le
// VRAI draft_id du lead (relu en base), jamais celui que le client fournirait.
// Contrairement à envoyer-devis.js, le numéro de téléphone saisi par
// l'artisan à l'écran (pas forcément celui déjà enregistré) est accepté :
// au moment de demander un avis, le chantier est terminé et l'artisan peut
// avoir un numéro plus à jour que celui du formulaire initial — mais l'accès
// reste verrouillé par le jeton de session, donc toujours réservé à
// l'artisan propriétaire de CE lead.
//
// Variables d'environnement requises :
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DASHBOARD_SESSION_SECRET
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER
import crypto from 'crypto';

async function verifierToken(token, draftIdAttendu) {
  try {
    const decode = Buffer.from(token, 'base64url').toString('utf8');
    const parties = decode.split('.');
    if (parties.length !== 4) return false;
    const [sujet, role, expStr, sig] = parties;
    const exp = parseInt(expStr, 10);
    if (!exp || Date.now() / 1000 > exp) return false;
    const payload = `${sujet}.${role}.${expStr}`;
    const attendu = crypto.createHmac('sha256', process.env.DASHBOARD_SESSION_SECRET).update(payload).digest('hex');
    const sigBuf = Buffer.from(sig, 'hex');
    const attenduBuf = Buffer.from(attendu, 'hex');
    if (sigBuf.length !== attenduBuf.length || !crypto.timingSafeEqual(sigBuf, attenduBuf)) return false;
    if (role === 'admin') return sujet === draftIdAttendu;
    if (role === 'artisan') {
      let email;
      try { email = Buffer.from(sujet, 'base64url').toString('utf8'); } catch (e) { return false; }
      if (!email) return false;
      const resp = await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftIdAttendu}&select=email`,
        { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` } }
      );
      const rows = await resp.json();
      const draft = rows[0];
      return !!(draft && draft.email && draft.email.toLowerCase() === email.toLowerCase());
    }
    return false;
  } catch (e) { return false; }
}

function toE164(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('33') && digits.length === 11) return '+' + digits;
  if (digits.startsWith('0') && digits.length === 10) return '+33' + digits.slice(1);
  return rawPhone;
}

async function envoyerSMS(to, body, fromOverride) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = fromOverride || process.env.TWILIO_FROM_NUMBER;
  const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: toE164(to), From: from, Body: body }),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Twilio a refusé l'envoi du SMS : ${detail}`);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }

  const { leadId, telephone, token } = req.body || {};
  if (!leadId || !telephone || !token) {
    return res.status(400).json({ success: false, error: 'Paramètres manquants' });
  }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supaHeaders = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };

  try {
    const leadResp = await fetch(
      `${SUPABASE_URL}/rest/v1/skyeco_pro_leads?id=eq.${leadId}&select=id,prenom,draft_id`,
      { headers: supaHeaders }
    );
    if (!leadResp.ok) throw new Error('Lecture Supabase impossible : ' + (await leadResp.text()));
    const leadRows = await leadResp.json();
    const lead = leadRows[0];
    if (!lead) return res.status(404).json({ success: false, error: `Demande introuvable (id ${leadId}).` });

    if (!(await verifierToken(token, lead.draft_id))) {
      return res.status(401).json({ success: false, error: 'session_invalide' });
    }

    const draftResp = await fetch(
      `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${lead.draft_id}&select=entreprise,twilio_phone_number,lien_avis_client`,
      { headers: supaHeaders }
    );
    if (!draftResp.ok) throw new Error('Lecture Supabase impossible : ' + (await draftResp.text()));
    const draftRows = await draftResp.json();
    const draft = draftRows[0] || {};
    if (!draft.lien_avis_client) {
      return res.status(400).json({ success: false, error: "Aucun lien d'avis n'est configuré. Renseignez-le d'abord dans « Construire ma vitrine »." });
    }

    const nomEntreprise = draft.entreprise || 'Votre artisan';
    const prenomLead = (lead.prenom || '').trim();
    const texte = `Bonjour${prenomLead ? ' ' + prenomLead : ''}, merci d'avoir fait confiance à ${nomEntreprise} ! Si vous êtes satisfait, un petit avis nous ferait très plaisir : ${draft.lien_avis_client}`;
    await envoyerSMS(telephone, texte, draft.twilio_phone_number);

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('Erreur demander-avis-lead :', err);
    return res.status(500).json({ success: false, error: err.message || "Le SMS n'a pas pu être envoyé." });
  }
}
