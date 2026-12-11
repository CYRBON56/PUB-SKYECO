// /api/map-reseaux.js (11/12/2026) — Réseaux sociaux de Skyeco l'assistant pro.
// L'artisan choisit un sujet (et peut joindre une photo de chantier) ; l'IA
// (Haiku, peu coûteux) écrit un carrousel de 5 diapos + la légende et les
// hashtags, adaptés à SON entreprise (nom, métier, commune, téléphone lus en
// base, jamais envoyés par le navigateur). Les images sont dessinées dans
// l'onglet Marketing de /mon-assistant-pro/inscription/ ; l'artisan les
// télécharge et publie lui-même (la publication automatique attend la
// validation des applis Meta / TikTok).
//
// POST { cle, sujet, note?, photo? (data:image/jpeg;base64,… réduite côté navigateur) }
// → { slides:[{titre,texte}×5], legende, hashtags[], cta }
//
// Variables d'environnement : ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

const MODELE = 'claude-haiku-5-5';
const SB = process.env.SUPABASE_URL + '/rest/v1/';
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const propre = (s, n = 300) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

export const SUJETS = {
  chantier: "un chantier terminé que l'artisan veut montrer (avant / après, résultat)",
  conseil: 'un conseil de saison utile aux particuliers, lié au métier',
  erreurs: 'les erreurs courantes à éviter avant de lancer ce type de travaux',
  pro: "pourquoi passer par un professionnel plutôt que de faire soi-même ou de choisir le moins cher",
  questions: 'les questions que les clients posent le plus souvent, avec des réponses claires',
  libre: "le sujet décrit par l'artisan dans sa note",
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ erreur: 'POST uniquement' });
  const b = req.body || {};
  const cle = String(b.cle || '');
  if (!/^[A-Za-z0-9_-]{10,}$/.test(cle)) return res.status(400).json({ erreur: 'Compte introuvable.' });
  if (!(await verifierLimite('map-reseaux-ip:' + ipDepuisRequete(req), 20, 600))) return res.status(429).json({ erreur: 'Trop de demandes, réessayez dans quelques minutes.' });
  if (!(await verifierLimite('map-reseaux:' + cle, 15, 86400))) return res.status(429).json({ erreur: "Limite de 15 carrousels par jour atteinte. Revenez demain !" });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ erreur: 'IA indisponible.' });

  let c;
  try {
    const r = await fetch(`${SB}map_comptes?cle=eq.${encodeURIComponent(cle)}&select=nom,etat,arrete`, { headers: { apikey: K, Authorization: `Bearer ${K}` } });
    c = (await r.json())[0];
  } catch (e) { return res.status(502).json({ erreur: 'Compte illisible, réessayez.' }); }
  if (!c || c.arrete) return res.status(403).json({ erreur: 'Compte introuvable.' });

  const e = c.etat || {}, co = e.co || {}, bot = e.bot || {};
  const nom = propre(co.name || c.nom, 80) || 'notre entreprise';
  const metier = propre(bot.job || e.metier, 80) || 'artisan du bâtiment';
  const adresse = propre(co.addr, 160);
  const commune = (adresse.match(/\d{5}\s+(.+)$/) || [])[1] || '';
  const tel = propre(co.tel, 20);
  const sujet = SUJETS[b.sujet] ? b.sujet : 'chantier';
  const note = propre(b.note, 400);
  if (sujet === 'libre' && !note) return res.status(400).json({ erreur: 'Décrivez votre sujet en quelques mots.' });

  const photo = typeof b.photo === 'string' ? b.photo.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/) : null;
  if (photo && photo[2].length > 1_500_000) return res.status(413).json({ erreur: 'Photo trop lourde.' });
  const cta = tel ? `Devis gratuit · ${tel}` : 'Devis gratuit en message privé';

  const consignes = `Tu écris un carrousel de 5 diapos (TikTok, Instagram, Facebook), en français, pour l'entreprise « ${nom} » (${metier}${commune ? `, ${commune}` : ''}). Le public : des particuliers du coin qui pourraient devenir clients.

Sujet : ${SUJETS[sujet]}.
${note ? `Ce que l'artisan précise (à respecter, c'est la source des faits) : """${note}"""` : ''}
${photo ? "Une photo du chantier est jointe : décris ce qu'on y voit vraiment, sans inventer de détails (surface, prix, délai) qui n'y sont pas." : ''}

Règles :
- Diapo 1 : une accroche qui arrête le pouce, 9 mots maximum, qui parle au particulier (son projet, sa maison, son souci). Texte vide.
- Diapos 2 à 4 : le contenu (problème, explication, conseil ou résultat), concret et utile.
- Diapo 5 : l'appel à l'action, qui invite à demander un devis à ${nom}.
- Chaque diapo : un "titre" de 9 mots maximum et un "texte" de 25 mots maximum. Vouvoiement. Ton simple et chaleureux d'artisan, sans jargon marketing ni anglicismes. Pas d'emoji dans les titres ; 1 emoji maximum dans un texte.
- N'invente JAMAIS de chiffres, prix, avis clients, labels, garanties ou années d'expérience : seulement ce qui vient de la note de l'artisan ou de la photo.
- "legende" : 2 à 3 phrases pour accompagner la publication, qui finissent par « ${cta} ».
- "hashtags" : 5 à 7 hashtags français pertinents (métier, travaux${commune ? ', commune' : ''}), sans le #.

Réponds UNIQUEMENT avec ce JSON, sans rien autour :
{"slides":[{"titre":"…","texte":""},{"titre":"…","texte":"…"},{"titre":"…","texte":"…"},{"titre":"…","texte":"…"},{"titre":"…","texte":"…"}],"legende":"…","hashtags":["…"]}`;

  const content = photo
    ? [{ type: 'image', source: { type: 'base64', media_type: 'image/' + photo[1], data: photo[2] } }, { type: 'text', text: consignes }]
    : consignes;

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODELE, max_tokens: 1200, messages: [{ role: 'user', content }] }),
    });
    const j = await r.json();
    if (!r.ok) return res.status(502).json({ erreur: "L'IA n'a pas répondu, réessayez." });
    const brut = (j.content || []).map((x) => x.text || '').join('');
    const m = brut.match(/\{[\s\S]*\}/);
    const d = JSON.parse(m ? m[0] : brut);
    if (!Array.isArray(d.slides) || d.slides.length !== 5) throw new Error('format');
    const slides = d.slides.map((s) => ({ titre: propre(s.titre, 90), texte: propre(s.texte, 220) }));
    const hashtags = (Array.isArray(d.hashtags) ? d.hashtags : []).slice(0, 8).map((h) => propre(h, 40).replace(/^#/, '').replace(/\s+/g, '')).filter(Boolean);
    return res.status(200).json({ slides, legende: propre(d.legende, 600), hashtags, cta, nom });
  } catch (err) {
    return res.status(502).json({ erreur: "Le carrousel n'a pas pu être écrit, réessayez." });
  }
}
