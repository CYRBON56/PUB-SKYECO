// api/skyeco-rdv.js (15/12/2026)
// Prise de RDV téléphonique avec Cyrille (Skyeco l'assistant pro) — page skyeco.fr/rdv/
// Sans Calendly ni Google Agenda : créneaux de 30 min, du lundi au vendredi de 18h à 20h,
// et le samedi de 9h à 12h (heure de Paris) — rien le dimanche ni les jours fériés —
// sur les 3 prochaines semaines, au moins 3h à l'avance. (Horaires choisis par Cyrille le 15/12/2026.)
// Les RDV sont dans la table skyeco_rdv (statut confirme / annule / bloque).
// Pour bloquer un créneau (absence) : insérer une ligne statut='bloque' à cette heure.
//
// GET  /api/skyeco-rdv?l=<lead_id>   -> { prenom, jours:[{date, libelle, creneaux:[{iso, heure}]}] }
// POST /api/skyeco-rdv  { iso, l?, nom, telephone, metier?, message? }
//   -> réserve (index unique anti double réservation), met leads.rdv_date à jour,
//      SMS à Cyrille (ADMIN_PHONE) + SMS de confirmation au prospect.
//
// Env : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN,
//       TWILIO_FROM_NUMBER, ADMIN_PHONE

// Plages par jour (0 = dimanche … 6 = samedi) : [heure de début, heure de fin]
const PLAGES = { 1: [18, 20], 2: [18, 20], 3: [18, 20], 4: [18, 20], 5: [18, 20], 6: [9, 12] };
const PAS_MIN = 30;
const NB_JOURS = 21;
const DELAI_MIN_MS = 3 * 3600000;
// Jours fériés (pas de RDV) : fixes + lundis de Pâques / Pentecôte
const FERIES_FIXES = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'];
const FERIES_MOBILES = ['2027-03-29', '2027-05-17', '2028-04-17', '2028-06-05'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function sb(path, options = {}) {
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: options.prefer || 'return=representation',
    },
  });
  const t = await r.text();
  if (!r.ok) { const e = new Error(`Supabase ${r.status}: ${t}`); e.status = r.status; e.body = t; throw e; }
  return t ? JSON.parse(t) : null;
}

function toE164(n) {
  const d = String(n || '').replace(/\D/g, '');
  if (d.startsWith('33') && d.length === 11) return '+' + d;
  if (d.startsWith('0') && d.length === 10) return '+33' + d.slice(1);
  return null;
}

async function sms(to, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID, tok = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !tok || !to) return false;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM_NUMBER || '+15715873896', Body: body }),
  });
  if (!r.ok) console.error('skyeco-rdv sms:', await r.text());
  return r.ok;
}

// Instant UTC pour y-m-d h:mi à Paris
function paris(y, m0, d, h, mi) {
  const guess = Date.UTC(y, m0, d, h, mi);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - guess;
  return new Date(guess - off);
}
const fmtJour = (t) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' }).format(t);
const fmtHeure = (t) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(t).replace(':', 'h');

function creneauxTheoriques() {
  const now = Date.now();
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const out = [];
  for (let k = 0; k < NB_JOURS; k++) {
    const base = new Date(Date.UTC(+p.year, +p.month - 1, +p.day + k));
    const plage = PLAGES[base.getUTCDay()];
    if (!plage) continue;
    const ymd = base.toISOString().slice(0, 10);
    if (FERIES_FIXES.includes(ymd.slice(5)) || FERIES_MOBILES.includes(ymd)) continue;
    for (let m = plage[0] * 60; m < plage[1] * 60; m += PAS_MIN) {
      const t = paris(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), Math.floor(m / 60), m % 60);
      if (t.getTime() - now < DELAI_MIN_MS) continue;
      out.push(t);
    }
  }
  return out;
}

async function libres() {
  const th = creneauxTheoriques();
  if (!th.length) return [];
  const pris = await sb(`skyeco_rdv?select=debut&statut=neq.annule&debut=gte.${th[0].toISOString()}&debut=lte.${th[th.length - 1].toISOString()}`);
  const set = new Set((pris || []).map((r) => new Date(r.debut).getTime()));
  return th.filter((t) => !set.has(t.getTime()));
}

async function lead(id) {
  if (!id || !UUID.test(id)) return null;
  const r = await sb(`leads?id=eq.${id}&select=id,prenom,nom,telephone,email`);
  return (r && r[0]) || null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const l = await lead(req.query.l);
      const parJour = new Map();
      for (const t of await libres()) {
        const cle = fmtJour(t);
        if (!parJour.has(cle)) parJour.set(cle, []);
        parJour.get(cle).push({ iso: t.toISOString(), heure: fmtHeure(t) });
      }
      return res.status(200).json({
        prenom: l ? String(l.prenom || l.nom || '').trim().split(/\s+/)[0] : '',
        nom: l ? [l.prenom, l.nom].filter(Boolean).join(' ') : '',
        telephone: l ? l.telephone || '' : '',
        jours: [...parJour].map(([libelle, creneaux]) => ({ libelle, creneaux })),
      });
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false });

    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (b.site) return res.status(200).json({ ok: true }); // pot de miel anti-robot
    const nom = String(b.nom || '').trim().slice(0, 120);
    const tel = toE164(b.telephone);
    const metier = String(b.metier || '').trim().slice(0, 120);
    const message = String(b.message || '').trim().slice(0, 600);
    if (!nom || !tel) return res.status(400).json({ ok: false, erreur: 'Indiquez votre nom et un numéro de téléphone valide.' });

    const t = new Date(b.iso);
    if (isNaN(t) || !(await libres()).some((x) => x.getTime() === t.getTime()))
      return res.status(409).json({ ok: false, erreur: 'Ce créneau n’est plus disponible, choisissez-en un autre.' });

    const l = await lead(b.l);
    try {
      await sb('skyeco_rdv', { method: 'POST', body: JSON.stringify({ lead_id: l ? l.id : null, debut: t.toISOString(), nom, telephone: tel, metier, message, statut: 'confirme' }) });
    } catch (e) {
      if (e.status === 409) return res.status(409).json({ ok: false, erreur: 'Ce créneau vient d’être pris, choisissez-en un autre.' });
      throw e;
    }
    if (l) await sb(`leads?id=eq.${l.id}`, { method: 'PATCH', prefer: 'return=minimal', body: JSON.stringify({ rdv_date: t.toISOString(), rdv_sms_statut: 'rdv pris' }) }).catch(() => {});

    const quand = `${fmtJour(t)} à ${fmtHeure(t)}`;
    await sms(toE164(process.env.ADMIN_PHONE) || process.env.ADMIN_PHONE,
      `📅 RDV Skyeco pris : ${nom}${metier ? ' (' + metier + ')' : ''} — ${quand}. Tél : ${tel}${message ? '\nMessage : ' + message : ''}`);
    await sms(tel, `Bonjour ${nom.split(/\s+/)[0]}, votre rendez-vous téléphonique avec Skyeco est confirmé : ${quand}. Cyrille vous appellera sur ce numéro. Pour décaler : 06 45 68 83 94.\nSkyeco, l'assistant pro`);

    return res.status(200).json({ ok: true, quand });
  } catch (e) {
    console.error('skyeco-rdv:', e);
    return res.status(500).json({ ok: false, erreur: 'Petit souci technique, réessayez dans un instant.' });
  }
}
