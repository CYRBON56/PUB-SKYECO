import { ipDepuisRequete, verifierLimite } from './_lib/rate-limit.js';
// api/generer-image-gamma.js
//
// Deux actions selon le body :
//   { action: "start", prompt, draftId }              -> lance une génération d'image chez Gamma
//   { action: "status", generationId, draftId }        -> vérifie l'avancement ; une fois prête,
//                                                          télécharge l'image et la ré-uploade dans
//                                                          Supabase Storage (URL permanente, jamais
//                                                          l'URL Gamma qui expire au bout de quelques jours)
//
// Variable d'environnement requise sur Vercel : GAMMA_API_KEY
//
// Endpoints vérifiés le 07/09/2026 sur https://developers.gamma.app :
//   POST /v1.0/images       -> lance la génération, renvoie { imageGenerationId }
//   GET  /v1.0/images/{id}  -> statut ; une fois "completed", renvoie image.url

const GAMMA_API_BASE = 'https://public-api.gamma.app/v1.0';

// UUID public du brouillon : on ne l'utilise jamais comme preuve d'identité
// (n'importe qui ayant vu un lien de devis le connaît), mais on vérifie au
// moins qu'une génération "status" porte sur le MÊME draftId que celui déclaré
// au "start" qui l'a créée — sinon un appelant pourrait lancer sa propre
// génération puis la faire enregistrer dans le dossier de stockage d'un autre
// draftId (le sien ou celui, deviné/observé, d'un tiers). Correctif 09/12/2026.
const DRAFT_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;
const generationsParDraft = new Map(); // generationId -> { draftId, resetAt }
function purgerGenerations(maintenant) {
  for (const [id, v] of generationsParDraft) if (v.resetAt <= maintenant) generationsParDraft.delete(id);
}

const SB_ADMIN = process.env.SUPABASE_URL + '/rest/v1/';
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
async function compteExiste(cle) {
  if (!/^[A-Za-z0-9_-]{10,}$/.test(cle || '') || !process.env.SUPABASE_URL || !SB_KEY) return false;
  const r = await fetch(`${SB_ADMIN}map_comptes?cle=eq.${encodeURIComponent(cle)}&select=cle`, {
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
  });
  if (!r.ok) return false;
  const j = await r.json().catch(() => []);
  return Array.isArray(j) && j.length > 0;
}

const SUPABASE_URL = 'https://wklddwumirkdjkbxvzyj.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndrbGRkd3VtaXJrZGprYnh2enlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMyMTMzNDksImV4cCI6MjA5ODc4OTM0OX0._2cVv3rmhHb-7VLTCqiMRq0F2S30NMnD8qRhTiBM7nc';
const BUCKET = 'skyeco-pro-media';

async function demarrerGeneration(prompt) {
  const resp = await fetch(`${GAMMA_API_BASE}/images`, {
    method: 'POST',
    headers: {
      'X-API-KEY': process.env.GAMMA_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt,
      sizePreset: 'banner', // format large, adapté à un carrousel de vitrine
      type: 'photo',
    }),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Gamma a refusé la demande (${resp.status}) : ${detail}`);
  }
  return resp.json(); // attendu : { imageGenerationId, status }
}

async function verifierStatut(generationId) {
  const resp = await fetch(`${GAMMA_API_BASE}/images/${generationId}`, {
    headers: { 'X-API-KEY': process.env.GAMMA_API_KEY },
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Impossible de vérifier le statut (${resp.status}) : ${detail}`);
  }
  return resp.json(); // attendu : { status: "pending"|"completed"|"failed", url? }
}

// Télécharge l'image générée chez Gamma et la ré-uploade dans le stockage
// Supabase du site — même logique que uploaderFichier() côté front, pour que
// l'image survive même si Gamma supprime les fichiers temporaires plus tard.
async function copierVersSupabase(urlImageGamma, draftId) {
  const imgResp = await fetch(urlImageGamma);
  if (!imgResp.ok) throw new Error("Impossible de récupérer l'image générée");
  const buffer = Buffer.from(await imgResp.arrayBuffer());
  const contentType = imgResp.headers.get('content-type') || 'image/png';
  const ext = contentType.includes('png') ? 'png' : 'jpg';
  const nomFichier = `elements-artisan/${draftId}/photo-ia-${Date.now()}.${ext}`;

  const upResp = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${nomFichier}?apikey=${encodeURIComponent(SUPABASE_ANON_KEY)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': contentType,
      },
      body: buffer,
    }
  );
  if (!upResp.ok) {
    const detail = await upResp.text().catch(() => '');
    throw new Error("Échec de l'enregistrement de l'image dans le stockage : " + detail);
  }
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${nomFichier}`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }
  if (!process.env.GAMMA_API_KEY) {
    return res.status(500).json({ success: false, error: 'GAMMA_API_KEY manquante côté serveur' });
  }

  try {
    const { action, prompt, generationId, draftId, cle } = req.body || {};

    if (action === 'start') {
      // Sécurité (08/12/2026, renforcé 09/12/2026) : limite par adresse IP et
      // réservé aux comptes existants, pour éviter qu'on vide les crédits
      // Gamma depuis un point d'accès ouvert à tout Internet.
      if (!(await verifierLimite(`gamma:ip:${ipDepuisRequete(req)}`, 8, 60 * 60))) {
        return res.status(429).json({ success: false, error: "Trop d'images demandées. Réessayez dans une heure." });
      }
      if (!(await compteExiste(cle))) {
        return res.status(403).json({ success: false, error: "Créez d'abord votre compte Skyeco l'assistant pro." });
      }
      if (String(prompt || '').length > 2000) {
        return res.status(400).json({ success: false, error: 'Description trop longue' });
      }
      if (!prompt || !prompt.trim()) {
        return res.status(400).json({ success: false, error: 'Prompt vide' });
      }
      if (!DRAFT_ID_RE.test(String(draftId || ''))) {
        return res.status(400).json({ success: false, error: 'draftId manquant ou invalide' });
      }
      const result = await demarrerGeneration(prompt.trim());
      if (generationsParDraft.size > 2000) purgerGenerations(Date.now());
      generationsParDraft.set(result.imageGenerationId, { draftId: String(draftId), resetAt: Date.now() + 60 * 60 * 1000 });
      return res.status(200).json({ success: true, generationId: result.imageGenerationId });
    }

    if (action === 'status') {
      if (!(await verifierLimite(`gamma-status:ip:${ipDepuisRequete(req)}`, 60, 60 * 60))) {
        return res.status(429).json({ success: false, error: 'Trop de requêtes. Réessayez plus tard.' });
      }
      if (!generationId) {
        return res.status(400).json({ success: false, error: 'generationId manquant' });
      }
      const result = await verifierStatut(generationId);

      if (result.status === 'completed' && result.image && result.image.url) {
        const assoc = generationsParDraft.get(String(generationId));
        if (!assoc || assoc.draftId !== String(draftId || '')) {
          return res.status(403).json({ success: false, error: 'Ce brouillon ne correspond pas à cette génération.' });
        }
        const urlPermanente = await copierVersSupabase(result.image.url, assoc.draftId);
        return res.status(200).json({ success: true, status: 'completed', url: urlPermanente });
      }
      if (result.status === 'failed') {
        return res.status(200).json({ success: true, status: 'failed', error: result.error || 'Génération échouée' });
      }
      return res.status(200).json({ success: true, status: 'pending' });
    }

    return res.status(400).json({ success: false, error: 'Action inconnue' });
  } catch (e) {
    console.error('Erreur generer-image-gamma :', e);
    return res.status(500).json({ success: false, error: e.message });
  }
}
