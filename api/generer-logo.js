// api/generer-logo.js (08/12/2026)
// Générateur de logo pour les artisans (Skyeco l'Assistant Pro, inclus dès la formule Starter 89 €).
// POST { entreprise, metier, style, couleurs } → { logos: [svg, svg, svg, svg] }
// Logos dessinés en SVG par Claude (texte net, vectoriel), nettoyés avant envoi au navigateur.
import { verifierLimite, ipDepuisRequete } from "./_lib/rate-limit.js";

const MODELE_CLAUDE = "claude-sonnet-4-6";
export const config = { maxDuration: 120 };

// Sécurité (09/12/2026) : endpoint coûteux (API Claude, 8000 tokens de sortie),
// réservé aux comptes existants plutôt qu'ouvert à tout Internet — la limite
// par IP seule (ci-dessous) ne protège pas contre un abus réparti sur
// plusieurs adresses.
const SB = process.env.SUPABASE_URL + "/rest/v1/";
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
async function compteExiste(cle) {
  if (!/^[A-Za-z0-9_-]{10,}$/.test(cle || "") || !process.env.SUPABASE_URL || !K) return false;
  const r = await fetch(`${SB}map_comptes?cle=eq.${encodeURIComponent(cle)}&select=cle`, {
    headers: { apikey: K, Authorization: `Bearer ${K}` },
  });
  if (!r.ok) return false;
  const j = await r.json().catch(() => []);
  return Array.isArray(j) && j.length > 0;
}

function nettoyerSvg(svg) {
  let s = String(svg || "").trim();
  const d = s.indexOf("<svg"), f = s.lastIndexOf("</svg>");
  if (d < 0 || f < 0) return null;
  s = s.slice(d, f + 6);
  s = s.replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, "")
    .replace(/(href|xlink:href)\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, "")
    .replace(/@import[^;]*;/gi, "")
    .replace(/url\(\s*['"]?(?!#)[^)]*\)/gi, "none");
  if (!/viewBox/i.test(s)) s = s.replace("<svg", '<svg viewBox="0 0 400 160"');
  return s.length < 30000 ? s : null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erreur: "POST uniquement" });
  const ip = ipDepuisRequete(req);
  if (!(await verifierLimite(`logo:${ip}`, 8, 3600))) return res.status(429).json({ erreur: "Trop de créations : réessayez dans une heure." });

  const b = req.body || {};
  if (!(await compteExiste(b.cle))) return res.status(403).json({ erreur: "Créez d'abord votre compte Skyeco l'assistant pro." });
  const entreprise = String(b.entreprise || "").slice(0, 60).trim();
  if (!entreprise) return res.status(400).json({ erreur: "Indiquez le nom de l'entreprise." });
  const metier = String(b.metier || "artisan du bâtiment").slice(0, 80);
  const style = String(b.style || "moderne").slice(0, 40);
  const couleurs = String(b.couleurs || "au choix, adaptées au métier").slice(0, 80);

  const consigne = `Tu es un graphiste. Crée 4 logos DIFFÉRENTS pour une entreprise artisanale française.
Entreprise : « ${entreprise} »
Métier : ${metier}
Style souhaité : ${style}
Couleurs : ${couleurs}

Règles :
- Chaque logo est un SVG autonome, viewBox="0 0 400 160", fond blanc ou transparent, lisible en petit sur un devis.
- Un pictogramme simple et soigné lié au métier (formes géométriques propres, pas de détails fins) + le nom de l'entreprise écrit EXACTEMENT « ${entreprise} » (accents compris), éventuellement une courte ligne de métier en dessous.
- Polices uniquement parmi : Arial, Helvetica, Verdana, Georgia, Trebuchet MS, Impact (font-family avec repli sans-serif ou serif). Le texte doit tenir dans la largeur (ajuste font-size).
- 4 approches variées : pictogramme à gauche + texte ; emblème/badge ; monogramme (initiales) + texte ; typographique épuré.
- Interdits : <script>, <image>, <foreignObject>, liens externes, polices externes.
Réponds UNIQUEMENT en JSON : {"logos":["<svg ...>...</svg>","...","...","..."]}`;

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODELE_CLAUDE, max_tokens: 8000, messages: [{ role: "user", content: consigne }] }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error?.message || `Claude ${r.status}`);
    const texte = (data.content || []).map((c) => c.text || "").join("");
    let logos = [];
    try { logos = JSON.parse(texte.slice(texte.indexOf("{"), texte.lastIndexOf("}") + 1)).logos || []; }
    catch { logos = texte.match(/<svg[\s\S]*?<\/svg>/gi) || []; }
    logos = logos.map(nettoyerSvg).filter(Boolean).slice(0, 4);
    if (!logos.length) throw new Error("aucun logo exploitable");
    return res.status(200).json({ logos });
  } catch (e) {
    console.error("generer-logo:", e.message);
    return res.status(500).json({ erreur: "Création impossible pour le moment, réessayez." });
  }
}
