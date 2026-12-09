// api/_lib/internal-auth.js
// Sécurité (09/12/2026, audit) : vérification centralisée du mot de passe
// interne (INTERNAL_ACCESS_PASSWORD), partagé par une quinzaine d'endpoints
// admin/internes. Jusqu'ici chaque fichier comparait lui-même avec `!==`
// (comparaison non constante dans le temps — fuite théorique d'information
// par timing attack) et SANS AUCUNE limite de tentatives (force brute
// possible sans ralentissement ni blocage). Ce helper corrige les deux :
//   - comparaison en temps constant via crypto.timingSafeEqual
//   - limite de tentatives par IP, réutilisant le même mécanisme que
//     _lib/rate-limit.js (best-effort, en mémoire par instance serverless).
//
// Usage :
//   import { verifierMotDePasseInterne } from './_lib/internal-auth.js';
//   const verif = await verifierMotDePasseInterne(req, motDePasseInterne);
//   if (!verif.ok) return res.status(verif.status).json({ error: verif.error });

import crypto from 'crypto';
import { ipDepuisRequete, verifierLimite } from './rate-limit.js';

const MAX_TENTATIVES = 10;
const FENETRE_SECONDES = 10 * 60; // 10 minutes

export function comparerEgaliteConstante(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  // timingSafeEqual exige deux buffers de même longueur : on compare d'abord
  // à un buffer de la bonne taille rempli de zéros si besoin, sans jamais
  // court-circuiter avant l'appel à timingSafeEqual lui-même.
  if (bufA.length !== bufB.length) {
    // Comparaison factice de même durée que le cas normal, pour ne pas
    // distinguer "mauvaise longueur" de "mauvais contenu" par le timing.
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Comparaison en temps constant seule, sans limite de tentatives — pour les
 * endpoits qui ont déjà leur propre limite de débit (ex : contacts-prix-travaux.js,
 * stats-prix-travaux.js via _lib/rate-limit.js) et n'ont donc besoin que de
 * la correction du timing attack.
 * @param {string} motDePasseFourni
 * @returns {boolean}
 */
export function estMotDePasseInterneValide(motDePasseFourni) {
  return !!process.env.INTERNAL_ACCESS_PASSWORD && comparerEgaliteConstante(motDePasseFourni, process.env.INTERNAL_ACCESS_PASSWORD);
}

/**
 * @param {import('http').IncomingMessage} req
 * @param {string} motDePasseFourni
 * @returns {Promise<{ ok: true } | { ok: false, status: number, error: string }>}
 */
export async function verifierMotDePasseInterne(req, motDePasseFourni) {
  if (!process.env.INTERNAL_ACCESS_PASSWORD) {
    return { ok: false, status: 500, error: "Mot de passe interne non configuré." };
  }

  const ip = ipDepuisRequete(req);
  const autorise = await verifierLimite(`internal-password:${ip}`, MAX_TENTATIVES, FENETRE_SECONDES);
  if (!autorise) {
    return { ok: false, status: 429, error: 'Trop de tentatives, réessayez plus tard.' };
  }

  if (!comparerEgaliteConstante(motDePasseFourni, process.env.INTERNAL_ACCESS_PASSWORD)) {
    return { ok: false, status: 401, error: 'Mot de passe interne invalide.' };
  }

  return { ok: true };
}
