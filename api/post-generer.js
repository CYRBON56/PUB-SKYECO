// POST { url?, description?, deja? } → écrit un carrousel TikTok de 5 diapos (Haiku).
// Compte le carrousel dans le quota (essai : 3, abonné : 40/mois) ; rembourse si l'IA échoue.
import { emailDeSession, compte, etat, sbPosts } from './_lib/posts-auth.js';
import { urlEstAutorisee } from './_lib/ssrf-guard.js';
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';

const MODELE = 'claude-haiku-5-5';

function texteDePage(html) {
  return String(html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim().slice(0, 9000);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST uniquement' });
  const email = emailDeSession(req);
  if (!email) return res.status(401).json({ error: 'Session expirée : reconnectez-vous.' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: 'Service indisponible.' });
  if (!(await verifierLimite('posts-gen:' + email, 12, 600)) || !(await verifierLimite('posts-gen-ip:' + ipDepuisRequete(req), 30, 600)))
    return res.status(429).json({ error: 'Doucement : réessayez dans quelques minutes.' });

  const urlBrute = String(req.body?.url || '').trim().slice(0, 300);
  const desc = String(req.body?.description || '').trim().slice(0, 1500);
  const deja = Array.isArray(req.body?.deja) ? req.body.deja.slice(-10).map((x) => String(x).slice(0, 120)) : [];
  if (!urlBrute && desc.length < 15) return res.status(400).json({ error: "Collez l'adresse d'une page, ou décrivez votre activité en une ou deux phrases." });

  let x = null, page = '', nom = '';
  if (urlBrute) {
    try { x = new URL(/^https?:\/\//i.test(urlBrute) ? urlBrute : 'https://' + urlBrute); } catch (e) { return res.status(400).json({ error: 'Adresse invalide.' }); }
    if (!(await urlEstAutorisee(x.href))) return res.status(400).json({ error: 'Cette adresse ne peut pas être lue. Décrivez plutôt votre activité.' });
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(x.href, { headers: { 'User-Agent': 'SkyecoPosts/1.0' }, signal: ctl.signal, redirect: 'follow' });
      clearTimeout(to);
      const html = (await r.text()).slice(0, 400000);
      const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      nom = t ? t[1].replace(/\s+/g, ' ').trim().split(/\s[|\-–—·]\s/)[0].slice(0, 60) : '';
      page = texteDePage(html);
    } catch (e) { if (desc.length < 15) return res.status(502).json({ error: 'Page illisible. Décrivez votre activité en une ou deux phrases.' }); }
  }
  if (desc) page = (desc + ' ' + page).slice(0, 9000);
  if (page.length < 60) return res.status(400).json({ error: 'Pas assez de texte sur cette page. Ajoutez une description de votre activité.' });
  const lien = x ? (x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname.replace(/\/$/, '') : '')).slice(0, 40) : '';
  nom = nom || (x ? x.hostname.replace(/^www\./, '') : 'votre entreprise');

  // Quota : on compte avant l'appel IA (atomique), on rembourse si ça échoue.
  let q;
  try {
    const r = await sbPosts('rpc/posts_consommer', { method: 'POST', body: JSON.stringify({ p_email: email }) });
    q = r;
  } catch (e) { return res.status(500).json({ error: 'Erreur, réessayez.' }); }
  if (!q || !q.autorise) {
    return res.status(402).json({ error: q?.raison === 'quota_mois' ? 'Vous avez utilisé vos 40 carrousels de ce mois. Ils reviennent le 1er du mois prochain.' : q?.raison === 'essai_fini' ? 'Vos 3 carrousels gratuits sont utilisés. Abonnez-vous pour continuer.' : 'Compte introuvable.', raison: q?.raison || 'compte' });
  }

  const finLien = lien ? ` et le lien ${lien}` : '';
  const consignes = `Tu écris un carrousel TikTok de 5 diapos, en français, pour présenter « ${nom} » aux clients habituels de cette entreprise (particuliers ou professionnels).

Accroches déjà utilisées, à ne pas reprendre : ${deja.length ? deja.map((s) => `« ${s} »`).join(', ') : 'aucune'}. Choisis un angle différent à chaque fois.

Contenu de la page ou description (seule source autorisée pour les faits, prix et chiffres) :
"""${page}"""

Règles :
- Diapo 1 : une accroche qui arrête le pouce, 9 mots maximum, qui parle d'une douleur ou d'un désir concret du client. Pas de nom d'entreprise sur cette diapo.
- Diapo 2 : le problème, vécu, concret.
- Diapo 3 : la solution : ce que propose ${nom}, en clair.
- Diapo 4 : une preuve ou un chiffre tiré UNIQUEMENT de la source (prix, délai, réalisation…). N'invente rien : aucun témoignage, aucun chiffre client, aucune garantie non écrite.
- Ne présente JAMAIS comme disponible une fonction que la source marque « bientôt » ou « à venir ».
- Diapo 5 : l'appel à l'action : « Contactez-nous »${finLien}.
- Chaque diapo : un "titre" de 9 mots maximum et un "texte" de 25 mots maximum (peut être vide sur la diapo 1). Vouvoiement. Ton direct, sans jargon marketing ni anglicismes. Pas d'emoji dans les titres ; 1 emoji maximum dans un texte.
- "legende" : la légende TikTok, 2 à 3 phrases${lien ? `, qui finit par le lien ${lien}` : ''}.
- "hashtags" : 5 à 7 hashtags français pertinents, sans le #.

Réponds UNIQUEMENT avec ce JSON, sans rien autour :
{"slides":[{"titre":"…","texte":"…"},{"titre":"…","texte":"…"},{"titre":"…","texte":"…"},{"titre":"…","texte":"…"},{"titre":"…","texte":"…"}],"legende":"…","hashtags":["…"]}`;

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODELE, max_tokens: 1200, messages: [{ role: 'user', content: consignes }] }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error('IA ' + r.status);
    const brut = (j.content || []).map((c) => c.text || '').join('');
    const m = brut.match(/\{[\s\S]*\}/);
    const data = JSON.parse(m ? m[0] : brut);
    if (!Array.isArray(data.slides) || data.slides.length !== 5) throw new Error('format');
    const c = await compte(email);
    return res.status(200).json({ nom, lien, slides: data.slides.map((s) => ({ titre: String(s.titre || ''), texte: String(s.texte || '') })), legende: String(data.legende || ''), hashtags: Array.isArray(data.hashtags) ? data.hashtags : [], compte: etat(c) });
  } catch (e) {
    console.error('post-generer :', e.message);
    await sbPosts('rpc/posts_rembourser', { method: 'POST', body: JSON.stringify({ p_email: email }) }).catch(() => {});
    return res.status(502).json({ error: "Le carrousel n'a pas pu être écrit. Il n'est pas décompté, réessayez." });
  }
}
