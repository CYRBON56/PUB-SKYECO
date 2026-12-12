// api/prospects-update.js
//
// Variables d'environnement requises :
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DASHBOARD_SESSION_SECRET

import crypto from 'crypto';
import { sujetAdminValide } from './_lib/admin-token.js';

// Sécurité (06/09/2026) : voir api/bloquer-creneau.js — ce endpoint permettait
// de modifier les coordonnées d'un prospect de n'importe quel mini-site sur
// simple présentation d'un draft_id, sans aucune vérification.
async function verifierToken(token, draftIdAttendu) {
  try {
    const decode = Buffer.from(token, 'base64url').toString('utf8');
    const parties = decode.split('.');
    if (parties.length !== 4) return false;
    const [sujet, role, expStr, sig] = parties;
    const exp = parseInt(expStr, 10);
    if (!exp || Date.now() / 1000 > exp) return false;

    const payload = `${sujet}.${role}.${expStr}`;
    const attendu = crypto.createHmac('sha256', process.env.DASHBOARD_SESSION_SECRET).update(payload).digest('hex');
    const sigBuf = Buffer.from(sig, 'hex');
    const attenduBuf = Buffer.from(attendu, 'hex');
    if (sigBuf.length !== attenduBuf.length || !crypto.timingSafeEqual(sigBuf, attenduBuf)) return false;

    if (role === 'admin') return await sujetAdminValide(sujet, draftIdAttendu);
    if (role === 'artisan') {
      let email;
      try { email = Buffer.from(sujet, 'base64url').toString('utf8'); } catch (e) { return false; }
      if (!email) return false;
      const resp = await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftIdAttendu}&select=email`,
        { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` } }
      );
      const rows = await resp.json();
      const draft = rows[0];
      return !!(draft && draft.email && draft.email.toLowerCase() === email.toLowerCase());
    }
    return false;
  } catch (e) {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Méthode non autorisée." });
  }

  const { id, draft_id, token, nom, ville, departement, telephone, adresse, email } = req.body || {};
  if (!id || !draft_id || !token) {
    return res.status(401).json({ success: false, error: "non_authentifie" });
  }
  if (!(await verifierToken(token, draft_id))) {
    return res.status(401).json({ success: false, error: "session_invalide" });
  }

  const digits = String(telephone || "").replace(/[\s.-]/g, "");
  let telephone_e164 = null;
  if (/^0[1-9]\d{8}$/.test(digits)) telephone_e164 = "+33" + digits.slice(1);
  else if (/^\+33[1-9]\d{8}$/.test(digits)) telephone_e164 = digits;
  if (telephone && !telephone_e164) {
    return res.status(400).json({ success: false, error: "Format de numéro invalide." });
  }

  const patch = { nom: nom || "", ville: ville || "", departement: departement || "", adresse: adresse || "", email: email || null };
  if (telephone) { patch.telephone = telephone; patch.telephone_e164 = telephone_e164; }

  try {
    const resp = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/prospects_vitrine?id=eq.${id}&draft_id=eq.${draft_id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
          Prefer: "return=minimal",
        },
        body: JSON.stringify(patch),
      }
    );
    if (!resp.ok) {
      const detail = await resp.text();
      return res.status(500).json({ success: false, error: "Mise à jour impossible : " + detail });
    }
    return res.status(200).json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: "Mise à jour impossible : " + err.message });
  }
}
