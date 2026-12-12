// /api/social-publish-post.js
// Déclenchement manuel : publie immédiatement un post déjà enregistré
// (bouton "Publier maintenant" ou "Réessayer" dans le dashboard).
//
// Sécurité (09/12/2026, audit) : ce endpoint publiait n'importe quel postId
// fourni, sans vérifier que l'appelant est bien le propriétaire du site
// concerné — un postId est un UUID peu devinable, mais rien n'empêchait un
// appel direct par quelqu'un l'ayant obtenu autrement. Ajout du même
// contrôle de jeton que social-save-post.js, plus une vérification que le
// post appartient bien au draftId fourni.
//
// Entrée (POST JSON) : { postId, draftId, token }
//
// Variables d'environnement requises :
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DASHBOARD_SESSION_SECRET

import crypto from 'crypto';
import { sujetAdminValide } from './_lib/admin-token.js';

import { publierPost } from "./social-publish.js";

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
    res.status(405).json({ success: false, error: "Méthode non autorisée." });
    return;
  }
  const { postId, draftId, token } = req.body || {};
  if (!postId || !draftId || !token) {
    res.status(401).json({ success: false, error: "non_authentifie" });
    return;
  }
  if (!(await verifierToken(token, draftId))) {
    res.status(401).json({ success: false, error: "session_invalide" });
    return;
  }

  // Vérifie que le post appartient bien au site authentifié avant de le publier.
  const verifResp = await fetch(
    `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_social_posts?id=eq.${postId}&select=draft_id`,
    { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` } }
  );
  const verifRows = await verifResp.json();
  if (!verifRows[0] || verifRows[0].draft_id !== draftId) {
    res.status(403).json({ success: false, error: "Ce post n'appartient pas à ce site." });
    return;
  }

  const resultat = await publierPost(postId);
  res.status(resultat.success ? 200 : 500).json(resultat);
}
