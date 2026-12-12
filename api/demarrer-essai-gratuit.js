// /api/demarrer-essai-gratuit.js — VERSION COMPLÈTE DE REMPLACEMENT
//
// Changement du 07/09 : dans le nouveau parcours, l'essai gratuit démarre
// juste après l'inscription (depuis mon-dashboard-demo.html), AVANT même
// que la vitrine existe. On retire donc la vérification site_valide (il est
// impossible de valider un site qui n'a pas encore été rempli) — la
// vérification manuelle de Cyrille (vitrine + annonce + mots-clés) se fait
// désormais plus tard, au moment où l'artisan veut réellement lancer sa
// campagne Google Ads (nouveau contrôle à ajouter côté
// api/confirm-ad-payment.js).
//
// Ajout d'une protection idempotente : si l'essai a déjà été démarré pour
// ce brouillon (essai_gratuit_fin déjà posé), on ne réinitialise pas le
// compteur de 30 jours à chaque nouveau clic — on renvoie simplement la
// date de fin déjà existante.
//
// Colonnes Supabase requises sur skyeco_pro_vitrine_drafts (inchangées) :
//   essai_gratuit_debut   timestamptz
//   essai_gratuit_fin     timestamptz
//   essai_rappel_sms_envoye boolean default false
//   forfait_choisi        int
//
// Variables d'environnement requises : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
//   DASHBOARD_SESSION_SECRET
//
// 17/09/2026 (soir) : depuis que mon-dashboard-demo.html ne demande plus
// aucune coordonnée (ni téléphone, ni email) avant de démarrer l'essai, un
// artisan qui arrivait directement sur mon-dashboard.html juste après ce
// clic se faisait immédiatement rediriger vers acces-dashboard.html, qui
// LUI DEMANDAIT UN EMAIL pour créer un compte — exactement la barrière que
// Cyrille voulait supprimer, simplement déplacée d'un écran. On renvoie
// donc ici un jeton de session signé (même format que
// dashboard-admin-token.js : rôle "admin", scopé à ce seul draftId — pas
// besoin d'email ni de mot de passe), que mon-dashboard-demo.html stocke
// avant de rediriger. Longue durée (90 jours, largement au-delà des 30
// jours d'essai) pour que l'artisan puisse revenir sur son tableau de bord
// depuis le même navigateur sans qu'on lui redemande quoi que ce soit tant
// qu'il n'a pas lui-même choisi de "Mettre en ligne" (où un vrai compte —
// email + mot de passe — est alors créé, voir dashboard-set-password.js).
import crypto from 'crypto';
import { sujetAdminPour } from './_lib/admin-token.js';

// Sécurité (09/12/2026, audit) : le "sujet" du jeton n'est plus le draftId
// seul (public, visible dans les URLs Google Ads et les SMS de relance) mais
// `${draftId}:${session_secret}` — voir api/_lib/admin-token.js. Renvoie
// null si le brouillon est introuvable (ne devrait pas arriver ici, le
// brouillon vient d'être lu/modifié juste avant).
async function signerTokenAutoConnexion(draftId, dureeSecondes = 60 * 60 * 24 * 90) {
  const sujet = await sujetAdminPour(draftId);
  if (!sujet) return null;
  const exp = Math.floor(Date.now() / 1000) + dureeSecondes;
  const payload = `${sujet}.admin.${exp}`;
  const sig = crypto.createHmac('sha256', process.env.DASHBOARD_SESSION_SECRET).update(payload).digest('hex');
  return Buffer.from(`${payload}.${sig}`).toString('base64url');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }

  const { draftId, plan } = req.body || {};
  if (!draftId) {
    return res.status(400).json({ success: false, error: 'draftId manquant' });
  }

  const supaHeaders = {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  };

  try {
    // Idempotence : si l'essai a déjà été démarré, on ne le réinitialise pas.
    const draftResp = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=essai_gratuit_fin`,
      { headers: supaHeaders }
    );
    const draftRows = await draftResp.json();
    const draft = draftRows[0];
    if (!draft) {
      return res.status(404).json({ success: false, error: 'Brouillon introuvable' });
    }
    if (draft.essai_gratuit_fin) {
      // 09/12/2026 (audit sécurité) : CE endpoint ne vérifie aucune session —
      // c'est voulu pour le tout premier appel (l'artisan n'a encore ni mot
      // de passe ni e-mail à ce stade). Mais ça voulait aussi dire que
      // n'importe qui connaissant un draftId (visible dans l'URL du
      // dashboard et dans le SMS de relance avant expiration de l'essai —
      // voir api/verifier-essais-a-programmer.js, qui n'envoie qu'un lien
      // nu, sans jeton) pouvait rappeler cet endpoint à tout moment et
      // recevoir un jeton admin flambant neuf — jusqu'ici valable 90 jours,
      // soit prise de contrôle complète et durable du compte. On ne peut
      // pas supprimer ce jeton (choisir-forfait.html doit pouvoir en
      // obtenir un pour appeler api/definir-mode-vitrine, et le lien SMS de
      // relance n'a pas d'autre moyen de fournir un jeton), mais on réduit
      // sa durée de vie à 15 minutes sur CETTE branche au lieu de 90 jours
      // — largement suffisant pour choisir un forfait et payer dans la
      // foulée, et ça réduit la fenêtre d'exploitation d'un draftId qui
      // aurait fuité de 90 jours à 15 minutes. Seul le tout premier
      // démarrage (branche ci-dessous, où l'artisan est par construction le
      // seul à avoir jamais vu ce draftId) garde un jeton longue durée.
      const dureeCourte = 60 * 15; // 15 minutes
      return res.status(200).json({ success: true, essaiFin: draft.essai_gratuit_fin, dejaDemarre: true, token: await signerTokenAutoConnexion(draftId, dureeCourte) });
    }

    const maintenant = new Date();
    const finEssai = new Date(maintenant.getTime() + 30 * 24 * 60 * 60 * 1000);

    const resp = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}`,
      {
        method: 'PATCH',
        headers: { ...supaHeaders, Prefer: 'return=representation' },
        body: JSON.stringify({
          status: 'essai',
          forfait_choisi: plan || 3,
          essai_gratuit_debut: maintenant.toISOString(),
          essai_gratuit_fin: finEssai.toISOString(),
          essai_rappel_sms_envoye: false,
        }),
      }
    );

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(errText);
    }

    const rows = await resp.json();
    if (!rows.length) {
      return res.status(404).json({ success: false, error: 'Brouillon introuvable' });
    }

    return res.status(200).json({ success: true, essaiFin: finEssai.toISOString(), token: await signerTokenAutoConnexion(draftId) });
  } catch (err) {
    console.error('Erreur demarrer-essai-gratuit :', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}
