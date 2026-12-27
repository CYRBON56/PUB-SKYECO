// /api/social-callback.js
// Reçoit le retour du flux "Instagram Login" (voir social-connect-start.js).
// Contrairement au flux via Page Facebook, ce flux donne directement un
// compte Instagram Business/Creator — pas de Page à chercher.
//
// Variables d'environnement requises :
//   INSTAGRAM_APP_ID
//   INSTAGRAM_APP_SECRET     - "Clé secrète Instagram" (même écran que l'App ID)
//   INSTAGRAM_REDIRECT_URI   - identique à celle de social-connect-start.js
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
//
// Table Supabase attendue (identique à avant, mais page_id devient optionnel) :
//   create table skyeco_pro_social_connections (
//     id uuid primary key default gen_random_uuid(),
//     draft_id uuid not null references skyeco_pro_vitrine_drafts(id),
//     page_id text,                        -- non utilisé avec ce flux, peut rester vide
//     ig_business_account_id text not null,  -- ici : le user_id Instagram retourné
//     ig_username text,
//     access_token text not null,           -- long-lived Instagram User token
//     expires_at timestamptz,
//     created_at timestamptz default now(),
//     unique(draft_id)
//   );

import { verifierEtatOAuth } from "./_lib/oauth-state.js";
import { estArtisan, artisanAuRetour, enregistrerReseau, retourAppli } from "./_lib/artisan-reseaux.js";

export default async function handler(req, res) {
  const { code, state, error: oauthError } = req.query;

  // 27/12/2026 : onglet « Mes réseaux » de l'application artisan (state signé « artisan:<id> »)
  const etatSigne = state ? verifierEtatOAuth(state) : null;
  const pourArtisan = !!etatSigne && estArtisan(etatSigne.draftId);
  let artisanId = null;
  if (pourArtisan) {
    if (oauthError || !code) return retourAppli(res, "instagram_refuse");
    artisanId = await artisanAuRetour(req, etatSigne.draftId);
    if (!artisanId) return retourAppli(res, "expire");
  }

  if (oauthError) {
    const draftId = decodeState(state)?.draftId;
    redirectToDashboard(res, draftId, "refuse");
    return;
  }

  const decoded = pourArtisan ? { draftId: null } : decodeState(state);
  if (!decoded || (!pourArtisan && !decoded.draftId)) {
    res.status(400).send("État OAuth invalide.");
    return;
  }
  const { draftId } = decoded;

  // Meta ajoute un suffixe "#_" à la fin du code renvoyé par le flux
  // "Instagram API with Instagram Login" — ça ne fait pas partie du vrai
  // code et il faut le retirer avant l'échange, sinon Meta répond
  // "Error validating verification code" à chaque tentative, même avec un
  // redirect_uri par ailleurs strictement identique (bug identifié le 13/09,
  // confirmé par la doc officielle Meta : "The #_ appended to the end of
  // the redirect URI is not part of the code itself, so strip it out.").
  const codeNettoye = typeof code === "string" ? code.replace(/#_$/, "") : code;

  const INSTAGRAM_APP_ID = process.env.INSTAGRAM_APP_ID;
  const INSTAGRAM_APP_SECRET = process.env.INSTAGRAM_APP_SECRET;
  const INSTAGRAM_REDIRECT_URI = process.env.INSTAGRAM_REDIRECT_URI;
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    // 1. Échanger le code contre un token courte durée (Instagram Login,
    // et non graph.facebook.com — endpoint différent du flux Page Facebook).
    const params = new URLSearchParams({
      client_id: INSTAGRAM_APP_ID,
      client_secret: INSTAGRAM_APP_SECRET,
      grant_type: "authorization_code",
      redirect_uri: INSTAGRAM_REDIRECT_URI,
      code: codeNettoye,
    });
    const shortRes = await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params,
    });
    // Important : on lit le corps en texte brut avant de le parser en JSON.
    // Meta renvoie "user_id" comme un NOMBRE JSON (pas une chaîne) sur cet
    // endpoint, or ces identifiants font 17 chiffres — au-delà de la limite
    // de précision exacte des nombres JavaScript (Number.MAX_SAFE_INTEGER,
    // ~16 chiffres). JSON.parse() arrondirait alors silencieusement le
    // dernier chiffre à la valeur "double" représentable la plus proche,
    // ce qui corrompt l'identifiant (constaté le 16/09 : ...105331 devenait
    // ...105332, un compte Instagram différent/inexistant pour l'app → toute
    // publication échouait avec "Object with ID ... does not exist"). On
    // extrait donc user_id directement depuis le texte brut, comme chaîne.
    const shortText = await shortRes.text();
    let shortData;
    try {
      shortData = JSON.parse(shortText);
    } catch (e) {
      throw new Error("Réponse OAuth illisible : " + shortText.slice(0, 500));
    }
    if (!shortData.access_token) {
      throw new Error("Échange du code OAuth échoué : " + JSON.stringify(shortData));
    }
    const userIdMatch = shortText.match(/"user_id"\s*:\s*"?(\d+)"?/);
    const igUserId = userIdMatch ? userIdMatch[1] : String(shortData.user_id);

    // 2. Échanger contre un token longue durée (~60 jours).
    const longRes = await fetch(
      `https://graph.instagram.com/access_token` +
        `?grant_type=ig_exchange_token` +
        `&client_secret=${encodeURIComponent(INSTAGRAM_APP_SECRET)}` +
        `&access_token=${encodeURIComponent(shortData.access_token)}`
    );
    const longData = await longRes.json();
    const accessToken = longData.access_token || shortData.access_token;
    const expiresInSec = longData.expires_in || 60 * 24 * 60 * 60; // repli 60 jours

    // 3. Récupérer le nom d'utilisateur pour l'affichage.
    const meRes = await fetch(
      `https://graph.instagram.com/v21.0/me?fields=username&access_token=${encodeURIComponent(accessToken)}`
    );
    const meData = await meRes.json();

    // 4. Enregistrer la connexion (upsert sur draft_id).
    const expiresAt = new Date(Date.now() + (expiresInSec - 5 * 24 * 60 * 60) * 1000).toISOString(); // marge de 5 jours
    if (pourArtisan) {
      await enregistrerReseau(artisanId, { ig_user_id: igUserId, ig_username: meData.username || null, ig_token: accessToken, ig_expire_le: expiresAt });
      return retourAppli(res, "instagram_succes");
    }
    const upsertRes = await fetch(
      `${SUPABASE_URL}/rest/v1/skyeco_pro_social_connections?on_conflict=draft_id`,
      {
        method: "POST",
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates",
        },
        body: JSON.stringify({
          draft_id: draftId,
          page_id: null,
          ig_business_account_id: igUserId,
          ig_username: meData.username || null,
          access_token: accessToken,
          expires_at: expiresAt,
        }),
      }
    );
    if (!upsertRes.ok) {
      throw new Error("Échec de l'enregistrement Supabase : " + (await upsertRes.text()));
    }

    redirectToDashboard(res, draftId, "succes");
  } catch (e) {
    console.error("Erreur social-callback:", e);
    if (pourArtisan) return retourAppli(res, "instagram_erreur");
    redirectToDashboard(res, draftId, "erreur");
  }
}

function decodeState(state) {
  try {
    return JSON.parse(Buffer.from(state, "base64url").toString("utf-8"));
  } catch (e) {
    return null;
  }
}

function redirectToDashboard(res, draftId, statut) {
  const url = `/mon-dashboard.html?id=${encodeURIComponent(draftId || "")}&social=${statut}#reseaux`;
  res.writeHead(302, { Location: url });
  res.end();
}
