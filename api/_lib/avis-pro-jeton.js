// api/_lib/avis-pro-jeton.js
// Sécurité (09/12/2026, audit) : le "jeton" anti-IDOR d'avis-pro-checkout.js
// était `${siret}-${timestamp de création}`, non signé. Le SIRET d'une
// entreprise est une donnée PUBLIQUE (consultable sur pappers.fr,
// annuaire-entreprises.data.gouv.fr, etc.) ; seul le timestamp de création
// (en millisecondes) n'était pas public, ce qui rendait la protection fragile
// en théorie (un timestamp approximatif suffirait à réduire énormément
// l'espace de recherche si jamais il fuitait par un autre biais). Remplacé
// par un jeton signé HMAC, cohérent avec le reste du projet (voir
// verifierToken dans gerer-lead.js et consorts).
//
// Variable d'environnement requise : DASHBOARD_SESSION_SECRET (déjà utilisée
// partout ailleurs pour signer les jetons de session).

import crypto from 'crypto';

export function signerJetonAvisPro(inscriptionId, siret) {
  const payload = `${inscriptionId}.${siret}`;
  const sig = crypto.createHmac('sha256', process.env.DASHBOARD_SESSION_SECRET).update(payload).digest('hex');
  return sig;
}

export function verifierJetonAvisPro(inscriptionId, siret, jetonFourni) {
  if (!jetonFourni) return false;
  const attendu = signerJetonAvisPro(inscriptionId, siret);
  const bufA = Buffer.from(String(jetonFourni));
  const bufB = Buffer.from(attendu);
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufB, bufB);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}
