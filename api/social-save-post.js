// /api/social-save-post.js
// Crée ou met à jour un post dans skyeco_pro_social_posts.
//
// Table Supabase attendue (à créer si absente) :
//   create table skyeco_pro_social_posts (
//     id uuid primary key default gen_random_uuid(),
//     draft_id uuid not null references skyeco_pro_vitrine_drafts(id),
//     photo_url text,
//     video_url text,
//     legende text,
//     hashtags text[],
//     statut text not null default 'brouillon',  -- brouillon | planifie | publie | echec
//     scheduled_at timestamptz,
//     published_at timestamptz,
//     ig_media_id text,
//     erreur text,
//     created_at timestamptz default now()
//   );
//
// Sécurité (09/12/2026, audit) : ce endpoint n'exigeait aucune session —
// n'importe qui connaissant un draftId (public) pouvait créer un post
// "planifié" avec un contenu arbitraire ; api/social-cron-publish.js le
// publie ensuite tel quel sur les comptes réseaux sociaux déjà connectés de
// la victime (défacement/détournement de son image de marque). Ajout du
// même contrôle de jeton que social-basculer-agent.js.
//
// Variables d'environnement requises :
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY   (écriture -> service_role obligatoire)
//   DASHBOARD_SESSION_SECRET
//
// Entrée (POST JSON) :
//   { postId?, draftId, token, photoUrl?, videoUrl?, legende, hashtags, statut, scheduledAt? }
//   - postId absent => création ; présent => mise à jour de ce post.
//   - statut : 'brouillon' | 'planifie' (scheduledAt requis si 'planifie')

import crypto from 'crypto';
import { sujetAdminValide } from './_lib/admin-token.js';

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

  const { postId, draftId, token, photoUrl, videoUrl, legende, hashtags, statut, scheduledAt } = req.body || {};
  if (!draftId || !token) {
    res.status(401).json({ success: false, error: "non_authentifie" });
    return;
  }
  if (!(await verifierToken(token, draftId))) {
    res.status(401).json({ success: false, error: "session_invalide" });
    return;
  }
  if (!photoUrl && !videoUrl) {
    res.status(400).json({ success: false, error: "Il faut au moins une photo ou une vidéo." });
    return;
  }
  if (statut === "planifie" && !scheduledAt) {
    res.status(400).json({ success: false, error: "Une date de planification est requise." });
    return;
  }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const payload = {
    draft_id: draftId,
    photo_url: photoUrl || null,
    video_url: videoUrl || null,
    legende: legende || "",
    hashtags: Array.isArray(hashtags) ? hashtags : [],
    statut: statut || "brouillon",
    scheduled_at: statut === "planifie" ? scheduledAt : null,
  };
  if (postId) payload.id = postId;

  try {
    // Sur une mise à jour, le filtre inclut aussi draft_id=eq. : même avec un
    // jeton valide pour SON PROPRE draftId, impossible de modifier un post
    // appartenant à un autre site (la requête ne matcherait alors aucune ligne).
    const url = postId
      ? `${SUPABASE_URL}/rest/v1/skyeco_pro_social_posts?id=eq.${postId}&draft_id=eq.${draftId}`
      : `${SUPABASE_URL}/rest/v1/skyeco_pro_social_posts`;
    const method = postId ? "PATCH" : "POST";

    const resp = await fetch(url, {
      method,
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) throw new Error(await resp.text());
    const data = await resp.json();
    res.status(200).json({ success: true, post: Array.isArray(data) ? data[0] : data });
  } catch (e) {
    console.error("Erreur social-save-post:", e);
    res.status(500).json({ success: false, error: "Impossible d'enregistrer le post pour le moment." });
  }
}
