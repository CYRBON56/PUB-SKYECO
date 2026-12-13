// /api/map-notifier-inscription.js
//
// Webhook appelé directement depuis Postgres (fonction map_compte_creer, via
// l'extension pg_net) à chaque tentative de création de compte sur
// "Skyeco l'assistant pro" (/mon-assistant-pro/inscription/, table
// map_comptes). Envoie un SMS à Cyrille (ADMIN_PHONE) pour :
//   - "succes"  : une vraie inscription a été créée
//   - "existe"  : quelqu'un a retenté avec un e-mail/SIRET déjà inscrit
//   - "invalide": e-mail mal formé renseigné
//   - "limite"  : quota de 15 inscriptions/heure atteint (anti-abus)
//
// Authentifié par un secret partagé (MAP_NOTIF_SECRET) envoyé dans l'en-tête
// x-map-notif-secret, embarqué tel quel dans la fonction SQL (même principe
// que CRON_SECRET pour les crons Vercel). Pas d'autre vérification : c'est un
// webhook interne, jamais exposé publiquement ailleurs que dans cette fonction.
//
// Appelé via pg_net (asynchrone, fire-and-forget côté Postgres) : cet
// endpoint doit répondre vite et ne jamais faire planter l'appelant — toute
// erreur ici est loggée et avalée, jamais renvoyée en échec bloquant pour
// l'inscription elle-même (qui a déjà eu lieu en base avant l'appel).

function toE164(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('33') && digits.length === 11) return '+' + digits;
  if (digits.startsWith('0') && digits.length === 10) return '+33' + digits.slice(1);
  return rawPhone;
}

async function smsAdmin(texte) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const tok = process.env.TWILIO_AUTH_TOKEN;
  const admin = process.env.ADMIN_PHONE;
  if (!sid || !tok || !admin) return { skipped: true };
  const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      To: toE164(admin),
      From: process.env.TWILIO_FROM_NUMBER || '+15715873896',
      Body: texte,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    console.error('map-notifier-inscription : échec SMS Twilio', JSON.stringify(data));
    return { success: false };
  }
  return { success: true, sid: data.sid };
}

function tronquer(texte, max = 60) {
  const s = String(texte || '').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function construireMessage(corps) {
  const { evenement, nom, email, siret } = corps || {};
  const nomAffiche = nom ? tronquer(nom) : '(sans nom)';
  const emailAffiche = email ? tronquer(email) : '(sans email)';
  switch (evenement) {
    case 'succes':
      return `✅ Nouvelle inscription Assistant Pro : ${nomAffiche} — ${emailAffiche}${siret ? ' — SIRET ' + siret : ''}`;
    case 'existe':
      return `🔁 Tentative d'inscription Assistant Pro refusée (compte déjà existant) : ${emailAffiche}${siret ? ' — SIRET ' + siret : ''}`;
    case 'invalide':
      return `⚠️ Tentative d'inscription Assistant Pro avec un e-mail invalide : ${emailAffiche}`;
    case 'limite':
      return `🚨 Quota d'inscriptions Assistant Pro atteint (≥15/heure) — vérifier un possible abus/bot.`;
    default:
      return `Événement d'inscription Assistant Pro non reconnu : ${tronquer(JSON.stringify(corps), 120)}`;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false });
    return;
  }
  try {
    const secretAttendu = process.env.MAP_NOTIF_SECRET;
    const secretRecu = req.headers['x-map-notif-secret'];
    if (!secretAttendu || secretRecu !== secretAttendu) {
      res.status(401).json({ ok: false });
      return;
    }
    const texte = construireMessage(req.body);
    const resultat = await smsAdmin(texte);
    res.status(200).json({ ok: true, resultat });
  } catch (e) {
    console.error('map-notifier-inscription : erreur', e.message);
    // On répond 200 quand même : appelé par pg_net en fire-and-forget, un
    // échec ici ne doit jamais remonter comme une panne de l'inscription.
    res.status(200).json({ ok: false, erreur: e.message });
  }
}
