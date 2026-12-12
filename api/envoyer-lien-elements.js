// /api/envoyer-lien-elements.js
// Envoie par SMS le lien personnalisé vers construire-ma-vitrine.html à l'artisan
// concerné, pour qu'il puisse déposer ses vrais éléments (logo, photos,
// légal, chiffrage). Outil admin de mes-artisans.html.
//
// Sécurité (09/12/2026, audit) : ce endpoint ne demandait aucun mot de
// passe — contrairement à ce que dit le commentaire historique
// ("la page elle-même n'étant accessible qu'à qui en connaît l'URL"),
// mes-artisans.js (qui alimente cette page) est maintenant protégé par
// INTERNAL_ACCESS_PASSWORD ; ce endpoint restait donc la seule porte
// ouverte, exploitable directement (SMS-bombing d'un artisan tiers via son
// draftId public, aux frais du compte Twilio). Aligné sur le reste de
// mes-artisans.html.
//
// Variables d'environnement requises :
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER
//   INTERNAL_ACCESS_PASSWORD

import { verifierMotDePasseInterne } from './_lib/internal-auth.js';

const SITE_BASE_URL = 'https://app.skyeco.fr';

// Twilio exige un numero au format E.164 (+33...) pour le parametre "To" des
// SMS envoyes via l'API Messages (contrairement a Twilio Verify, deja converti
// ailleurs). Les numeros stockes en base viennent du formulaire d'inscription
// au format national francais ("06 12 34 56 78"), jamais convertis avant ces
// envois -> Twilio les rejetait silencieusement (erreur 21211, capturee par le
// try/catch), d'ou les echecs d'envoi. Idempotent : ne change rien a un numero
// deja au format E.164.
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
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.message || 'Échec envoi SMS');
  return data;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }

  const { draftId, motDePasseInterne } = req.body || {};
  const verif = await verifierMotDePasseInterne(req, motDePasseInterne);
  if (!verif.ok) return res.status(verif.status).json({ success: false, error: verif.error });

  if (!draftId) {
    return res.status(400).json({ success: false, error: 'draftId manquant' });
  }

  const supaHeaders = {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
  };

  try {
    const resp = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=telephone,entreprise,twilio_phone_number`,
      { headers: supaHeaders }
    );
    const rows = await resp.json();
    const draft = rows[0];

    if (!draft) return res.status(404).json({ success: false, error: 'Site introuvable.' });
    if (!draft.telephone) return res.status(400).json({ success: false, error: "Aucun téléphone enregistré pour ce site." });

    const lien = `${SITE_BASE_URL}/construire-ma-vitrine.html?id=${draftId}`;
    const texte = `Bonjour, suite à notre échange, voici le lien pour nous transmettre vos éléments (logo, photos, coordonnées) et construire votre vraie vitrine : ${lien}`;

    await envoyerSMS(draft.telephone, texte, draft.twilio_phone_number);

    return res.status(200).json({ success: true, lien });
  } catch (err) {
    console.error('Erreur envoyer-lien-elements :', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}
