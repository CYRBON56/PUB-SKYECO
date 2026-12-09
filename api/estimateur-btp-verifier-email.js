// /api/estimateur-btp-verifier-email.js
// Vérifie la possession d'un email pour l'Estimateur BTP, via Twilio Verify
// (canal email — aucun stockage de code côté serveur nécessaire).
//
//   POST { etape:'envoyer', email }          -> envoie un code par email
//   POST { etape:'verifier', email, code }   -> { success, verified, token? }
//
// Le token renvoyé (60 jours) prouve ensuite la possession de cet email
// auprès de api/estimateur-btp-devis.js, -reglages.js et -statut.js — voir
// api/_lib/estimateur-btp-auth.js pour le détail du correctif de sécurité.
//
// Variables d'environnement requises :
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID
//   DASHBOARD_SESSION_SECRET

import twilio from 'twilio';
import { verifierLimite, ipDepuisRequete } from './_lib/rate-limit.js';
import { signerTokenEmail } from './_lib/estimateur-btp-auth.js';

function emailValide(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }

  const { etape, email, code } = req.body || {};
  const emailPropre = String(email || '').trim().toLowerCase();
  if (!emailValide(emailPropre)) {
    return res.status(400).json({ success: false, error: 'Email invalide.' });
  }

  const ip = ipDepuisRequete(req);
  const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

  if (etape === 'envoyer') {
    const [autoriseParEmail, autoriseParIp] = await Promise.all([
      verifierLimite(`estimateur-btp-verif:email:${emailPropre}`, 3, 15 * 60),
      verifierLimite(`estimateur-btp-verif:ip:${ip}`, 10, 15 * 60),
    ]);
    if (!autoriseParEmail || !autoriseParIp) {
      return res.status(429).json({ success: false, error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
    }
    try {
      await client.verify.v2
        .services(process.env.TWILIO_VERIFY_SERVICE_SID)
        .verifications.create({ to: emailPropre, channel: 'email' });
      return res.status(200).json({ success: true });
    } catch (err) {
      console.error('estimateur-btp-verifier-email envoyer:', err.message);
      return res.status(500).json({ success: false, error: "Impossible d'envoyer le code. Réessayez." });
    }
  }

  if (etape === 'verifier') {
    if (!code) return res.status(400).json({ success: false, error: 'Code manquant.' });
    if (!(await verifierLimite(`estimateur-btp-verif-check:${emailPropre}`, 10, 10 * 60))) {
      return res.status(429).json({ success: false, error: 'Trop de tentatives. Patientez quelques minutes.' });
    }
    try {
      const check = await client.verify.v2
        .services(process.env.TWILIO_VERIFY_SERVICE_SID)
        .verificationChecks.create({ to: emailPropre, code });
      if (check.status !== 'approved') {
        return res.status(200).json({ success: true, verified: false, error: 'Code incorrect.' });
      }
      return res.status(200).json({ success: true, verified: true, token: signerTokenEmail(emailPropre) });
    } catch (err) {
      console.error('estimateur-btp-verifier-email verifier:', err.message);
      return res.status(500).json({ success: false, error: 'Impossible de vérifier le code. Réessayez.' });
    }
  }

  return res.status(400).json({ success: false, error: 'Étape inconnue.' });
}
