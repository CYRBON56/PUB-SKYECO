// /api/verify-internal-password.js
// Vérifie le mot de passe d'accès à la page de prospection interne.
// Variable d'environnement requise : INTERNAL_ACCESS_PASSWORD
//
// Sécurité (09/12/2026, audit) : comparaison désormais en temps constant et
// limitée en tentatives par IP (voir _lib/internal-auth.js) — avant, une
// simple comparaison `===` sans aucune limite de débit permettait un
// brute-force illimité du mot de passe interne.

import { verifierMotDePasseInterne } from './_lib/internal-auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false });
  }
  const { password } = req.body || {};
  const verif = await verifierMotDePasseInterne(req, password);
  if (!verif.ok) {
    return res.status(verif.status).json({ success: false, error: verif.error });
  }
  return res.status(200).json({ success: true });
}
