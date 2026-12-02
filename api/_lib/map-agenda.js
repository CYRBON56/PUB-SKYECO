// /api/_lib/map-agenda.js — créneaux libres dans l'agenda Google de l'artisan
// (connexion « Autoriser » de map-oauth, droit calendar.events). La secrétaire les propose
// au client pour le rappel ; l'artisan valide ensuite (rien n'est inscrit dans l'agenda).
// map-mail est chargé à la demande (il embarque le client IMAP, inutile pour un appel sans agenda)
const mm = () => import('./map-mail.js');

const HEURES = [9, 10, 11, 14, 15, 16, 17]; // début des créneaux d'une heure
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

// Instant UTC correspondant à y-m-d h:00 heure de Paris
function paris(y, m, d, h) {
  const guess = Date.UTC(y, m, d, h);
  const off = (t) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t;
  };
  return new Date(guess - off(guess));
}
const jourParis = (t) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(t).map((x) => [x.type, x.value]));

async function jeton(cle) {
  const { chiffrer, dechiffrer, sb } = await mm();
  const r = (await sb(`map_oauth?compte_cle=eq.${encodeURIComponent(cle)}&fournisseur=eq.google&select=jetons_chiffres,expire_le`))[0];
  if (!r) return null;
  const j = JSON.parse(dechiffrer(r.jetons_chiffres));
  if (r.expire_le && new Date(r.expire_le).getTime() > Date.now() + 60000) return j.access_token;
  if (!j.refresh_token) return null;
  const t = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_ID, client_secret: process.env.GOOGLE_BUSINESS_OAUTH_CLIENT_SECRET, refresh_token: j.refresh_token, grant_type: 'refresh_token' }) }).then((x) => x.json());
  if (!t.access_token) return null;
  await sb(`map_oauth?compte_cle=eq.${encodeURIComponent(cle)}&fournisseur=eq.google`, { method: 'PATCH', prefer: 'return=minimal',
    body: JSON.stringify({ jetons_chiffres: chiffrer(JSON.stringify({ ...j, access_token: t.access_token })), expire_le: new Date(Date.now() + (t.expires_in || 3600) * 1000).toISOString(), maj: new Date().toISOString() }) });
  return t.access_token;
}

// Renvoie jusqu'à 4 créneaux libres (2 par jour au plus) sur les 5 prochains jours ouvrés, en texte parlé.
export async function creneauxLibres(cle) {
  const tok = await jeton(cle);
  if (!tok) return [];
  const debut = new Date(Date.now() + 2 * 3600000), finP = new Date(Date.now() + 9 * 86400000);
  const ev = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${debut.toISOString()}&timeMax=${finP.toISOString()}&fields=items(start,end,transparency,status)`,
    { headers: { Authorization: `Bearer ${tok}` } }).then((x) => x.json());
  if (!Array.isArray(ev.items)) return [];
  const occupe = ev.items.filter((e) => e.status !== 'cancelled' && e.transparency !== 'transparent').map((e) => [
    new Date(e.start.dateTime || e.start.date + 'T00:00:00').getTime(), new Date(e.end.dateTime || e.end.date + 'T00:00:00').getTime()]);
  const res = [];
  let jours = 0;
  for (let k = 0; k < 10 && jours < 5 && res.length < 4; k++) {
    const jp = jourParis(new Date(Date.now() + k * 86400000));
    if (jp.weekday === 'Sat' || jp.weekday === 'Sun') continue;
    jours++;
    let n = 0;
    for (const h of HEURES) {
      if (n >= 2 || res.length >= 4) break;
      const s = paris(+jp.year, +jp.month - 1, +jp.day, h).getTime(), e = s + 3600000;
      if (s < debut.getTime()) continue;
      if (occupe.some(([a, b]) => a < e && b > s)) continue;
      res.push(`${k === 0 ? "aujourd'hui" : k === 1 ? 'demain' : JOURS[new Date(s).getUTCDay()] + ' ' + jp.day} à ${h} heures`);
      n++;
    }
  }
  return res;
}
