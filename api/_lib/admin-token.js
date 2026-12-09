// api/_lib/admin-token.js
//
// Audit sécurité (09/12/2026) : le jeton de session "admin" émis sans mot
// de passe ni email (démarrage de l'essai gratuit, voir
// demarrer-essai-gratuit.js) ne prouvait jusqu'ici que la connaissance du
// draftId — or le draftId N'EST PAS SECRET : il apparaît dans les URLs
// Google Ads, les SMS de relance d'essai, et les liens de dashboard. Ce
// jeton "admin" était accepté tel quel par des dizaines d'endpoints
// (pause/annulation d'abonnement, lecture des leads, envoi de devis,
// modification de la vitrine...), ce qui permettait à quiconque connaissant
// un draftId public de se faire passer pour le propriétaire du site.
//
// Correctif : chaque brouillon (skyeco_pro_vitrine_drafts) a désormais une
// colonne `session_secret`, un aléa généré automatiquement en base
// (jamais exposé dans une URL ni un message). Le "sujet" d'un jeton admin
// n'est plus le draftId seul mais `${draftId}:${session_secret}` — un
// jeton ne peut donc être fabriqué ou validé qu'en connaissant déjà ce
// secret, obtenu uniquement via un endpoint qui vient de le lire en base
// pour CE compte précis (demarrer-essai-gratuit.js au tout premier essai,
// ou dashboard-admin-token.js protégé par le mot de passe interne).
//
// Un ancien jeton (sujet = draftId seul, sans ":secret") est désormais
// systématiquement refusé — les artisans déjà connectés obtiendront un
// jeton neuf au prochain appel d'un endpoint qui en mint un (ce qui arrive
// naturellement au prochain chargement du dashboard).
//
// Variables d'environnement requises : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import crypto from 'crypto';

async function lireSecretDraft(draftId) {
  try {
    const resp = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=session_secret`,
      { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` } }
    );
    if (!resp.ok) return null;
    const rows = await resp.json();
    return rows[0]?.session_secret || null;
  } catch (e) {
    return null;
  }
}

/**
 * Vérifie qu'un "sujet" de jeton admin (format `${draftId}:${secret}`)
 * correspond bien au draftId attendu ET au secret réellement stocké pour ce
 * brouillon. Remplace l'ancienne comparaison `sujet === draftIdAttendu`.
 * @returns {Promise<boolean>}
 */
export async function sujetAdminValide(sujet, draftIdAttendu) {
  if (typeof sujet !== 'string' || typeof draftIdAttendu !== 'string') return false;
  const i = sujet.indexOf(':');
  if (i < 0) return false; // ancien format (draftId seul, sans secret) : refusé
  const draftId = sujet.slice(0, i);
  const secretFourni = sujet.slice(i + 1);
  if (!draftId || !secretFourni || draftId !== draftIdAttendu) return false;

  const secretAttendu = await lireSecretDraft(draftId);
  if (!secretAttendu) return false;

  const a = Buffer.from(secretFourni);
  const b = Buffer.from(secretAttendu);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Construit le "sujet" (`${draftId}:${secret}`) à signer dans un nouveau
 * jeton admin. Renvoie null si le brouillon ou son secret est introuvable.
 * @returns {Promise<string|null>}
 */
export async function sujetAdminPour(draftId) {
  const secret = await lireSecretDraft(draftId);
  return secret ? `${draftId}:${secret}` : null;
}
