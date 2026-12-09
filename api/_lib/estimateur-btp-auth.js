// api/_lib/estimateur-btp-auth.js
//
// Audit sécurité (09/12/2026) : l'Estimateur BTP identifiait un compte par
// son seul email, sans aucune preuve de possession — un email professionnel
// connu (site vitrine, LinkedIn, SIRET) suffisait à lire/modifier/supprimer
// les devis d'un artisan (coordonnées de ses clients comprises) via
// api/estimateur-btp-devis.js, -reglages.js et -statut.js.
//
// Correctif, SANS migration de base de données (un code de vérification
// Twilio Verify par email ne nécessite aucun stockage côté serveur — Twilio
// gère lui-même l'état du code) : l'artisan vérifie une fois son email par
// un code reçu par email (api/estimateur-btp-verifier-email.js), ce qui lui
// donne un jeton signé (HMAC, sans état) prouvant la possession de CET
// email pour une longue durée (60 jours, pour rester proche de l'esprit
// "sans friction" du produit) — stocké côté client comme le reste de ce
// produit. Les trois endpoints exigent désormais ce jeton en plus de
// l'email.
//
// Variable d'environnement requise : DASHBOARD_SESSION_SECRET (déjà utilisée
// par le reste du tableau de bord Skyeco Pro).

import crypto from 'crypto';

const DUREE_PAR_DEFAUT = 60 * 24 * 60 * 60; // 60 jours

export function signerTokenEmail(email, dureeSecondes = DUREE_PAR_DEFAUT) {
  const exp = Math.floor(Date.now() / 1000) + dureeSecondes;
  const sujet = Buffer.from(String(email).trim().toLowerCase()).toString('base64url');
  const payload = `${sujet}.${exp}`;
  const sig = crypto.createHmac('sha256', process.env.DASHBOARD_SESSION_SECRET).update(payload).digest('hex');
  return Buffer.from(`${payload}.${sig}`).toString('base64url');
}

/**
 * @param {string} token
 * @param {string} emailAttendu
 * @returns {boolean}
 */
export function tokenEmailValide(token, emailAttendu) {
  try {
    const decode = Buffer.from(String(token), 'base64url').toString('utf8');
    const parties = decode.split('.');
    if (parties.length !== 3) return false;
    const [sujet, expStr, sig] = parties;
    const exp = parseInt(expStr, 10);
    if (!exp || Date.now() / 1000 > exp) return false;

    const payload = `${sujet}.${expStr}`;
    const attendu = crypto.createHmac('sha256', process.env.DASHBOARD_SESSION_SECRET).update(payload).digest('hex');
    const sigBuf = Buffer.from(sig, 'hex');
    const attenduBuf = Buffer.from(attendu, 'hex');
    if (sigBuf.length !== attenduBuf.length || !crypto.timingSafeEqual(sigBuf, attenduBuf)) return false;

    let email;
    try { email = Buffer.from(sujet, 'base64url').toString('utf8'); } catch (e) { return false; }
    return !!email && email === String(emailAttendu || '').trim().toLowerCase();
  } catch (e) {
    return false;
  }
}
