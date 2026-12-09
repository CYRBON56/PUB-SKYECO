// /api/devis-gestion.js
//
// Endpoint unique pour le module Devis/Facture natif (10/09/2026), sur le
// meme principe que api/leads-admin.js : toutes les actions passent par ici,
// cote serveur, avec la cle service_role — jamais d'ecriture directe depuis
// le navigateur sur skyeco_pro_produits / skyeco_pro_devis (donnees client).
//
// Requete attendue : POST { action, draftId, token, ...params }
// Reponse : { success: true, ... } ou { success: false, error }
//
// Actions disponibles :
//   'produits_liste'      { draftId, token }
//   'produit_sauver'      { draftId, token, produit: { id?, nom, description?, unite, prixHt, tvaTaux } }
//   'produit_supprimer'   { draftId, token, produitId }
//   'devis_liste'         { draftId, token, leadId? }  -- leadId filtre sur un seul client
//   'devis_get'           { draftId, token, devisId }
//   'devis_sauver'        { draftId, token, devis: { id?, leadId?, clientNom, clientEmail?, clientTelephone?, clientAdresse?, lignes: [...] } }
//   'devis_supprimer'     { draftId, token, devisId }
//   'devis_facturer'      { draftId, token, devisId }
//   'lead_infos'          { draftId, token, leadId }  -- coordonnees d'un lead, pour pre-remplir un nouveau devis
//   'produits_importer_catalogue' { draftId, token, remplacer? }  -- pré-remplit skyeco_pro_produits avec le catalogue BTP (123 refs) ; remplacer:true réimporte en écrasant l'ancien import
//   'devis_envoyer_email' { draftId, token, devisId, pdfBase64 }  -- envoie le PDF (généré côté navigateur) par email au client via Resend
//   'devis_envoyer_sms_signature' { draftId, token, devisId }     -- envoie un SMS avec lien de signature (nécessite sms_signature_actif=true sur le compte)
//   'paiement_parametres_get' / 'paiement_parametres_sauver' { banque, iban, lienPaiement, acomptePourcentage, acompteAuto }  -- moyens de paiement de l'acompte (13/11/2026)
//   'devis_demander_acompte' { draftId, token, devisId }          -- envoie la demande d'acompte par mail (IBAN et/ou lien de paiement)
//   (13/11/2026) devis_envoyer_email ajoute aussi le bouton « Signer mon devis » (même lien que le SMS)
//   'devis_ajouter_media'  { draftId, token, devisId, fichierBase64, contentType, type? } -- ajoute une photo/vidéo de chantier (max ~3,5 Mo, limite Vercel)
//   'devis_supprimer_media' { draftId, token, devisId, url }      -- retire une photo/vidéo de la liste (le fichier reste dans le bucket)
//   (09/12/2026) devis_sauver accepte aussi { categorie } -- tag libre posé depuis
//   l'écran "Nouveau chantier" (public/mon-assistant-pro/nouveau-chantier.html),
//   utilisé uniquement pour pré-filtrer la recherche du catalogue, jamais dans les calculs.
//   'categories_travaux_get'    { draftId, token }                -- catégories de travaux personnalisées de l'artisan (ou défaut si jamais réglées)
//   'categories_travaux_sauver' { draftId, token, categories: [{ label, icone }] } -- 1 à 10 entrées
//
// Important (rappel legal, voir sql-creation-devis.sql) : cet outil ne suit
// JAMAIS le paiement/encaissement d'une facture — uniquement la generation
// du document. Ne pas ajouter de champ "paye" suivi automatiquement sans
// revalider la question de la certification NF525.
//
// Variables d'environnement requises :
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DASHBOARD_SESSION_SECRET
//   (en plus, pour devis_envoyer_email : RESEND_API_KEY)
//   (en plus, pour devis_envoyer_sms_signature : TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER)
//
// 24/09/2026 : ajout de 4 actions pour le devis "sur chantier" (catalogue BTP
// pré-rempli + envoi par email + signature électronique par SMS) — voir
// sql-creation-devis.sql / migration devis_catalogue_btp_et_signature pour
// les colonnes ajoutées (skyeco_pro_produits.code/metier/alias/source,
// skyeco_pro_devis.devis_token/signe_le/ip_signature/envoye_email_le,
// skyeco_pro_vitrine_drafts.sms_signature_actif).

import crypto from 'crypto';
import { sujetAdminValide } from './_lib/admin-token.js';

import { CATALOGUE_BTP } from './_lib/catalogue-btp.js';
import { envoyerDemandeAcompte, lienPaiementValide } from './_lib/acompte.js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SITE_BASE_URL = 'https://www.skyeco.fr';

// Photos/vidéos de chantier attachées à un devis (24/09/2026) — même bucket
// que le reste des médias Skyeco Pro (construire-ma-vitrine.html, etc.).
// IMPORTANT (bug corrigé le 24/09/2026) : par défaut, Vercel n'accepte que
// 1 Mo de corps de requête JSON — un base64 photo dépasse ça immédiatement
// et la requête échoue AVANT même d'atteindre ce code. Il faut relever cette
// limite explicitement (export const config plus bas), sans dépasser le
// plafond réel de la plateforme (~4,5 Mo) — d'où une marge de sécurité.
const MEDIA_BUCKET = 'skyeco-pro-media';
const MEDIA_TAILLE_MAX_OCTETS = 2.5 * 1024 * 1024; // fichier décodé ; ~3,3 Mo une fois en base64 + JSON, sous la limite de 4 Mo ci-dessous

function supaHeaders(extra = {}) {
  return {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

// --- Verification de session : identique a api/mes-leads.js / api/envoyer-devis.js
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
        `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftIdAttendu}&select=email`,
        { headers: supaHeaders() }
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

const UNITES_VALIDES = new Set(['m2', 'ml', 'm3', 'forfait', 'heure', 'unite', 'jour']);

// Catégories par défaut pour l'écran "Nouveau chantier" tant que l'artisan
// n'a pas personnalisé les siennes — dérivées des 7 corps de métier du
// catalogue BTP (voir api/_lib/catalogue-btp.js).
const CATEGORIES_TRAVAUX_DEFAUT = [
  { label: 'Terrassement', icone: '🚜' },
  { label: 'Maçonnerie générale', icone: '🧱' },
  { label: 'VRD (voirie et réseaux divers)', icone: '🛣️' },
  { label: 'Assainissement non collectif', icone: '🚰' },
  { label: 'Clôtures et portails', icone: '🚧' },
  { label: 'Revêtements de sol extérieurs', icone: '🟫' },
  { label: 'Espaces verts / paysagisme', icone: '🌳' },
];

// Lu et appliqué côté serveur (jamais fait confiance au client) : un
// artisan en franchise en base de TVA (auto-entrepreneur) ne doit JAMAIS
// pouvoir se retrouver avec une TVA facturée sur un devis, même si le
// navigateur envoyait par erreur/manipulation une valeur non nulle.
async function estFranchiseTva(draftId) {
  const resp = await fetch(
    `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=franchise_tva`,
    { headers: supaHeaders() }
  );
  const rows = await resp.json();
  return !!(rows[0] && rows[0].franchise_tva);
}

function calculerTotaux(lignes) {
  let totalHt = 0, totalTva = 0;
  for (const l of lignes) {
    const q = Number(l.quantite) || 0;
    const pu = Number(l.prixUnitaireHt ?? l.prix_unitaire_ht) || 0;
    const tva = Number(l.tvaTaux ?? l.tva_taux) || 0;
    const ligneHt = q * pu;
    totalHt += ligneHt;
    totalTva += ligneHt * (tva / 100);
  }
  totalHt = Math.round(totalHt * 100) / 100;
  totalTva = Math.round(totalTva * 100) / 100;
  const totalTtc = Math.round((totalHt + totalTva) * 100) / 100;
  return { totalHt, totalTva, totalTtc };
}

function normaliserLignes(lignesBrutes) {
  if (!Array.isArray(lignesBrutes)) return [];
  return lignesBrutes
    .filter(l => l && typeof l.nom === 'string' && l.nom.trim())
    .slice(0, 100)
    .map(l => ({
      produit_id: l.produitId || l.produit_id || null,
      nom: String(l.nom).trim().substring(0, 120),
      description: l.description ? String(l.description).trim().substring(0, 500) : null,
      quantite: Number(l.quantite) > 0 ? Number(l.quantite) : 1,
      unite: UNITES_VALIDES.has(l.unite) ? l.unite : 'forfait',
      prix_unitaire_ht: Number(l.prixUnitaireHt ?? l.prix_unitaire_ht) || 0,
      tva_taux: [0, 5.5, 10, 20].includes(Number(l.tvaTaux ?? l.tva_taux)) ? Number(l.tvaTaux ?? l.tva_taux) : 20,
    }));
}

// Jour de l'annee (1-366), fuseau Europe/Paris
function jourDeLAnnee(date) {
  const debut = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const diff = date - debut;
  return Math.floor(diff / 86400000) + 1;
}

// Numero devis AAAA-JJJ-NN : NN repart a 00 chaque jour, PAR ARTISAN (draft_id).
async function genererNumeroDevis(draftId) {
  const maintenant = new Date();
  const annee = maintenant.getUTCFullYear();
  const jour = jourDeLAnnee(maintenant);
  const resp = await fetch(
    `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?draft_id=eq.${draftId}&type=eq.devis&jour_annee=eq.${jour}&select=compteur_jour&order=compteur_jour.desc&limit=1`,
    { headers: supaHeaders() }
  );
  const rows = await resp.json();
  const compteur = rows.length ? rows[0].compteur_jour + 1 : 0;
  const numero = `${annee}-${String(jour).padStart(3, '0')}-${String(compteur).padStart(2, '0')}`;
  return { numero, jourAnnee: jour, compteurJour: compteur };
}

// Numero facture : compteur sequentiel continu, sans trou, PAR ARTISAN.
// Obligation legale -> jamais de saut, jamais de reutilisation d'un numero.
async function genererNumeroFacture(draftId) {
  const annee = new Date().getUTCFullYear();
  const resp = await fetch(
    `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?draft_id=eq.${draftId}&type=eq.facture&select=numero&order=created_at.desc&limit=1`,
    { headers: supaHeaders() }
  );
  const rows = await resp.json();
  let prochain = 1;
  if (rows.length) {
    const m = String(rows[0].numero || '').match(/(\d+)$/);
    if (m) prochain = parseInt(m[1], 10) + 1;
  }
  return `F-${annee}-${String(prochain).padStart(4, '0')}`;
}

function genererTokenDevis() {
  return 'd_' + crypto.randomBytes(18).toString('base64url');
}

function toE164(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('33') && digits.length === 11) return '+' + digits;
  if (digits.startsWith('0') && digits.length === 10) return '+33' + digits.slice(1);
  return rawPhone;
}

async function envoyerSMS(to, body, fromOverride) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = fromOverride || process.env.TWILIO_FROM_NUMBER;
  const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${sid}:${authToken}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: toE164(to), From: from, Body: body }),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Twilio a refusé l'envoi du SMS : ${detail}`);
  }
}

function echapperHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function emailDevisHtml({ entrepriseNom, clientNom, numero, type, totalTtc, franchiseTva, lienSignature }) {
  const libelle = type === 'facture' ? 'facture' : 'devis';
  const totalTxt = (Number(totalTtc) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#f4f4f4;">
<table width="100%" bgcolor="#f4f4f4"><tr><td align="center" style="padding:24px 16px;">
<table width="560" bgcolor="#ffffff" style="max-width:560px;border-radius:8px;overflow:hidden;">
<tr><td style="background:#14312a;padding:24px 32px;"><span style="font-family:Arial,sans-serif;font-size:17px;font-weight:800;color:#fff;">${echapperHtml(entrepriseNom)}</span></td></tr>
<tr><td style="padding:32px;font-family:Arial,sans-serif;">
<p style="font-size:15px;line-height:23px;color:#1a1a1a;margin:0 0 16px 0;">Bonjour${clientNom ? ' ' + echapperHtml(clientNom) : ''},</p>
<p style="font-size:15px;line-height:23px;color:#1a1a1a;margin:0 0 16px 0;">Veuillez trouver ci-joint votre ${libelle} n° ${echapperHtml(numero)}${franchiseTva ? '' : ' (Total TTC : ' + totalTxt + ')'} de la part de ${echapperHtml(entrepriseNom)}.</p>
${lienSignature ? `<p style="margin:0 0 20px 0;"><a href="${lienSignature}" style="display:inline-block;background:#F5B700;color:#14213D;font-weight:800;text-decoration:none;padding:14px 22px;border-radius:8px;font-size:15px;">Consulter et signer mon devis</a></p>` : ''}
<p style="font-size:13px;line-height:20px;color:#555;margin:0;">N'hésitez pas à répondre directement à cet email pour toute question.</p>
</td></tr>
<tr><td style="padding:16px 32px;border-top:1px solid #eee;font-family:Arial,sans-serif;">
<p style="font-size:11px;color:#888;margin:0;">Document généré via Skyeco Pro pour le compte de ${echapperHtml(entrepriseNom)}.</p>
</td></tr></table></td></tr></table></body></html>`;
}

async function envoyerEmailAvecPJ({ to, replyTo, entrepriseNom, sujet, html, pdfBase64, nomFichier }) {
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `${entrepriseNom} via Skyeco Pro <contact@ecoskybyrms.fr>`,
      reply_to: replyTo || undefined,
      to: [to],
      subject: sujet,
      html,
      attachments: [{ filename: nomFichier, content: pdfBase64 }],
    }),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Échec de l'envoi de l'email : ${detail}`);
  }
  return resp.json();
}

// Relève la limite par défaut de Vercel (1 Mo) pour accepter les photos/
// vidéos envoyées en base64 par 'devis_ajouter_media' — sans dépasser le
// plafond réel de la plateforme (~4,5 Mo). Voir MEDIA_TAILLE_MAX_OCTETS.
export const config = {
  api: { bodyParser: { sizeLimit: '4mb' } },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Methode non autorisee' });
  }
  if (!SUPABASE_URL || !SERVICE_KEY || !process.env.DASHBOARD_SESSION_SECRET) {
    return res.status(500).json({ success: false, error: 'Configuration serveur incomplete.' });
  }

  const { action, draftId, token } = req.body || {};
  if (!action || !draftId || !token) {
    return res.status(400).json({ success: false, error: 'Parametres manquants.' });
  }
  const autorise = await verifierToken(token, draftId);
  if (!autorise) {
    return res.status(401).json({ success: false, error: 'Session invalide ou expiree.' });
  }

  try {
    switch (action) {

      case 'produits_liste': {
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_produits?draft_id=eq.${draftId}&select=*&order=nom.asc`,
          { headers: supaHeaders() }
        );
        const produits = await resp.json();
        return res.status(200).json({ success: true, produits });
      }

      case 'produit_sauver': {
        const p = req.body.produit || {};
        if (!p.nom || !String(p.nom).trim()) {
          return res.status(400).json({ success: false, error: 'Le nom du produit est requis.' });
        }
        const franchiseProduit = await estFranchiseTva(draftId);
        const donnees = {
          draft_id: draftId,
          nom: String(p.nom).trim().substring(0, 120),
          description: p.description ? String(p.description).trim().substring(0, 500) : null,
          unite: UNITES_VALIDES.has(p.unite) ? p.unite : 'forfait',
          prix_ht: Number(p.prixHt) || 0,
          tva_taux: franchiseProduit ? 0 : ([0, 5.5, 10, 20].includes(Number(p.tvaTaux)) ? Number(p.tvaTaux) : 20),
        };
        let resp;
        if (p.id) {
          resp = await fetch(
            `${SUPABASE_URL}/rest/v1/skyeco_pro_produits?id=eq.${p.id}&draft_id=eq.${draftId}`,
            { method: 'PATCH', headers: supaHeaders({ Prefer: 'return=representation' }), body: JSON.stringify(donnees) }
          );
        } else {
          resp = await fetch(
            `${SUPABASE_URL}/rest/v1/skyeco_pro_produits`,
            { method: 'POST', headers: supaHeaders({ Prefer: 'return=representation' }), body: JSON.stringify(donnees) }
          );
        }
        if (!resp.ok) throw new Error(await resp.text());
        const rows = await resp.json();
        return res.status(200).json({ success: true, produit: rows[0] });
      }

      case 'produit_supprimer': {
        const { produitId } = req.body;
        if (!produitId) return res.status(400).json({ success: false, error: 'produitId manquant.' });
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_produits?id=eq.${produitId}&draft_id=eq.${draftId}`,
          { method: 'DELETE', headers: supaHeaders() }
        );
        if (!resp.ok) throw new Error(await resp.text());
        return res.status(200).json({ success: true });
      }

      case 'devis_liste': {
        const { leadId } = req.body;
        const filtreLead = leadId ? `&lead_id=eq.${leadId}` : '';
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?draft_id=eq.${draftId}${filtreLead}&select=id,type,statut,numero,client_nom,client_email,client_telephone,total_ttc,devis_origine_id,lead_id,created_at,envoye_email_le,signe_le,acompte_demande_le,medias&order=created_at.desc`,
          { headers: supaHeaders() }
        );
        const documents = await resp.json();
        return res.status(200).json({ success: true, documents });
      }

      case 'lead_infos': {
        const { leadId } = req.body;
        if (!leadId) return res.status(400).json({ success: false, error: 'leadId manquant.' });
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_leads?id=eq.${leadId}&draft_id=eq.${draftId}&select=id,prenom,nom,telephone,email,reponses`,
          { headers: supaHeaders() }
        );
        const rows = await resp.json();
        if (!rows.length) return res.status(404).json({ success: false, error: 'Client introuvable.' });
        const l = rows[0];
        const reponses = l.reponses || {};
        const adresse = reponses.adresse
          || Object.entries(reponses).find(([k]) => /adresse|address|localisation|ville/i.test(k))?.[1]
          || null;
        // Pas de prix a recuperer ici : Skyeco Ads n'associe plus de chiffrage
        // automatique aux demandes (moteur retire le 04/09/2026) — seules les
        // reponses brutes du formulaire existent. On les formate en texte
        // lisible pour que l'artisan les ait sous les yeux en creant les
        // lignes du devis lui-meme, sans jamais inventer de prix.
        const contexte = Object.entries(reponses)
          .filter(([k, v]) => v !== null && v !== '' && !/adresse|address|localisation/i.test(k))
          .map(([k, v]) => `${k} : ${v}`)
          .join(' — ');
        return res.status(200).json({
          success: true,
          lead: {
            nomComplet: `${l.prenom || ''} ${l.nom || ''}`.trim(),
            telephone: l.telephone || '',
            email: l.email || '',
            adresse: adresse || '',
            contexte,
          },
        });
      }

      case 'devis_get': {
        const { devisId } = req.body;
        if (!devisId) return res.status(400).json({ success: false, error: 'devisId manquant.' });
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}&draft_id=eq.${draftId}&select=*`,
          { headers: supaHeaders() }
        );
        const rows = await resp.json();
        if (!rows.length) return res.status(404).json({ success: false, error: 'Document introuvable.' });
        return res.status(200).json({ success: true, document: rows[0] });
      }

      case 'devis_sauver': {
        const d = req.body.devis || {};
        if (!d.clientNom || !String(d.clientNom).trim()) {
          return res.status(400).json({ success: false, error: 'Le nom du client est requis.' });
        }
        const franchise = await estFranchiseTva(draftId);
        let lignes = normaliserLignes(d.lignes);
        if (franchise) lignes = lignes.map(l => ({ ...l, tva_taux: 0 }));
        const { totalHt, totalTva, totalTtc } = calculerTotaux(lignes);
        const donneesCommunes = {
          client_nom: String(d.clientNom).trim().substring(0, 120),
          client_email: d.clientEmail ? String(d.clientEmail).trim().substring(0, 160) : null,
          client_telephone: d.clientTelephone ? String(d.clientTelephone).trim().substring(0, 30) : null,
          client_adresse: d.clientAdresse ? String(d.clientAdresse).trim().substring(0, 300) : null,
          categorie: d.categorie ? String(d.categorie).trim().substring(0, 60) : null,
          lignes,
          total_ht: totalHt,
          total_tva: totalTva,
          total_ttc: totalTtc,
          updated_at: new Date().toISOString(),
        };

        if (d.id) {
          // Modification d'un devis existant — on ne touche jamais une facture ici.
          const existant = await fetch(
            `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${d.id}&draft_id=eq.${draftId}&select=type`,
            { headers: supaHeaders() }
          ).then(r => r.json());
          if (!existant.length) return res.status(404).json({ success: false, error: 'Devis introuvable.' });
          if (existant[0].type !== 'devis') {
            return res.status(400).json({ success: false, error: 'Une facture ne peut pas etre modifiee ici.' });
          }
          const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${d.id}&draft_id=eq.${draftId}`,
            { method: 'PATCH', headers: supaHeaders({ Prefer: 'return=representation' }), body: JSON.stringify(donneesCommunes) }
          );
          if (!resp.ok) throw new Error(await resp.text());
          const rows = await resp.json();
          return res.status(200).json({ success: true, document: rows[0] });
        } else {
          const { numero, jourAnnee, compteurJour } = await genererNumeroDevis(draftId);
          const resp = await fetch(
            `${SUPABASE_URL}/rest/v1/skyeco_pro_devis`,
            {
              method: 'POST',
              headers: supaHeaders({ Prefer: 'return=representation' }),
              body: JSON.stringify({
                draft_id: draftId,
                lead_id: d.leadId || null,
                type: 'devis',
                statut: 'brouillon',
                numero,
                jour_annee: jourAnnee,
                compteur_jour: compteurJour,
                ...donneesCommunes,
              }),
            }
          );
          if (!resp.ok) throw new Error(await resp.text());
          const rows = await resp.json();
          return res.status(200).json({ success: true, document: rows[0] });
        }
      }

      case 'devis_supprimer': {
        const { devisId } = req.body;
        if (!devisId) return res.status(400).json({ success: false, error: 'devisId manquant.' });
        const existant = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}&draft_id=eq.${draftId}&select=type`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        if (!existant.length) return res.status(404).json({ success: false, error: 'Document introuvable.' });
        if (existant[0].type === 'facture') {
          return res.status(400).json({ success: false, error: 'Une facture ne peut jamais etre supprimee (obligation legale) — seul un avoir peut la corriger.' });
        }
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}&draft_id=eq.${draftId}`,
          { method: 'DELETE', headers: supaHeaders() }
        );
        if (!resp.ok) throw new Error(await resp.text());
        return res.status(200).json({ success: true });
      }

      case 'devis_facturer': {
        const { devisId } = req.body;
        if (!devisId) return res.status(400).json({ success: false, error: 'devisId manquant.' });
        const rows = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}&draft_id=eq.${draftId}&select=*`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        if (!rows.length) return res.status(404).json({ success: false, error: 'Devis introuvable.' });
        const devisOrigine = rows[0];
        if (devisOrigine.type !== 'devis') {
          return res.status(400).json({ success: false, error: 'Ce document est deja une facture.' });
        }
        const numeroFacture = await genererNumeroFacture(draftId);
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis`,
          {
            method: 'POST',
            headers: supaHeaders({ Prefer: 'return=representation' }),
            body: JSON.stringify({
              draft_id: draftId,
              lead_id: devisOrigine.lead_id || null,
              type: 'facture',
              statut: 'emise',
              numero: numeroFacture,
              devis_origine_id: devisOrigine.id,
              client_nom: devisOrigine.client_nom,
              client_email: devisOrigine.client_email,
              client_telephone: devisOrigine.client_telephone,
              client_adresse: devisOrigine.client_adresse,
              lignes: devisOrigine.lignes,
              total_ht: devisOrigine.total_ht,
              total_tva: devisOrigine.total_tva,
              total_ttc: devisOrigine.total_ttc,
            }),
          }
        );
        if (!resp.ok) throw new Error(await resp.text());
        const factureRows = await resp.json();
        // Marque le devis d'origine comme facture, sans le supprimer (historique conserve).
        await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisOrigine.id}`,
          { method: 'PATCH', headers: supaHeaders(), body: JSON.stringify({ statut: 'facture' }) }
        );
        return res.status(200).json({ success: true, document: factureRows[0] });
      }

      case 'produits_importer_catalogue': {
        const { remplacer } = req.body;
        const existants = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_produits?draft_id=eq.${draftId}&source=eq.catalogue_btp&select=id&limit=1`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        if (existants.length && !remplacer) {
          return res.status(200).json({ success: false, error: 'catalogue_deja_importe' });
        }
        if (existants.length && remplacer) {
          const del = await fetch(
            `${SUPABASE_URL}/rest/v1/skyeco_pro_produits?draft_id=eq.${draftId}&source=eq.catalogue_btp`,
            { method: 'DELETE', headers: supaHeaders() }
          );
          if (!del.ok) throw new Error(await del.text());
        }
        const franchise = await estFranchiseTva(draftId);
        const lignes = CATALOGUE_BTP.map(p => ({
          draft_id: draftId,
          nom: p.nom,
          description: p.description,
          unite: p.unite,
          prix_ht: p.prixHt,
          tva_taux: franchise ? 0 : 20,
          code: p.code,
          metier: p.metier,
          alias: p.alias,
          source: 'catalogue_btp',
        }));
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_produits`,
          { method: 'POST', headers: supaHeaders({ Prefer: 'return=minimal' }), body: JSON.stringify(lignes) }
        );
        if (!resp.ok) throw new Error(await resp.text());
        return res.status(200).json({ success: true, nbImportes: lignes.length });
      }

      // Catégories de travaux (écran "Nouveau chantier", 09/12/2026) ----------
      case 'categories_travaux_get': {
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=categories_travaux`,
          { headers: supaHeaders() }
        );
        const rows = await resp.json();
        const categories = (rows[0] && Array.isArray(rows[0].categories_travaux) && rows[0].categories_travaux.length)
          ? rows[0].categories_travaux
          : CATEGORIES_TRAVAUX_DEFAUT;
        return res.status(200).json({ success: true, categories, personnalisees: !!(rows[0] && rows[0].categories_travaux) });
      }

      case 'categories_travaux_sauver': {
        const brut = Array.isArray(req.body.categories) ? req.body.categories : [];
        const categories = brut
          .filter(c => c && typeof c.label === 'string' && c.label.trim())
          .slice(0, 10)
          .map(c => ({
            label: String(c.label).trim().substring(0, 24),
            icone: c.icone ? String(c.icone).trim().substring(0, 4) : '🔧',
          }));
        if (!categories.length) {
          return res.status(400).json({ success: false, error: 'Au moins une catégorie est requise.' });
        }
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}`,
          { method: 'PATCH', headers: supaHeaders(), body: JSON.stringify({ categories_travaux: categories }) }
        );
        if (!resp.ok) throw new Error(await resp.text());
        return res.status(200).json({ success: true, categories });
      }

      case 'devis_envoyer_email': {
        const { devisId, pdfBase64 } = req.body;
        if (!devisId || !pdfBase64) return res.status(400).json({ success: false, error: 'Paramètres manquants (devisId, pdfBase64).' });
        const rows = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}&draft_id=eq.${draftId}&select=*`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        if (!rows.length) return res.status(404).json({ success: false, error: 'Document introuvable.' });
        const d = rows[0];
        if (!d.client_email) return res.status(400).json({ success: false, error: "Ce client n'a pas d'adresse email enregistrée." });

        const draftRows = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=entreprise,email,franchise_tva`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        const draft = draftRows[0] || {};
        const entrepriseNom = draft.entreprise || 'Votre artisan';
        const libelle = d.type === 'facture' ? 'Facture' : 'Devis';
        // Signature par mail (13/11/2026) : même lien que le SMS de signature.
        const avecSignature = d.type === 'devis' && !d.signe_le;
        const tokenSignature = avecSignature ? (d.devis_token || genererTokenDevis()) : null;
        const lienSignature = avecSignature ? `${SITE_BASE_URL}/signer-mon-devis.html?t=${tokenSignature}` : null;

        await envoyerEmailAvecPJ({
          to: d.client_email,
          replyTo: draft.email,
          entrepriseNom,
          sujet: `${entrepriseNom} — ${libelle} n° ${d.numero}`,
          html: emailDevisHtml({ entrepriseNom, clientNom: d.client_nom, numero: d.numero, type: d.type, totalTtc: d.total_ttc, franchiseTva: draft.franchise_tva, lienSignature }),
          pdfBase64,
          nomFichier: `${d.type}-${d.numero}.pdf`,
        });

        const patch = { envoye_email_le: new Date().toISOString() };
        if (tokenSignature) patch.devis_token = tokenSignature;
        if (d.type === 'devis' && d.statut === 'brouillon') patch.statut = 'envoye';
        await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}`,
          { method: 'PATCH', headers: supaHeaders(), body: JSON.stringify(patch) }
        );

        return res.status(200).json({ success: true });
      }

      case 'paiement_parametres_get': {
        const rows = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=banque,iban,lien_paiement,acompte_pourcentage,acompte_auto`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        return res.status(200).json({ success: true, parametres: rows[0] || {} });
      }

      case 'paiement_parametres_sauver': {
        const { banque, iban, lienPaiement, acomptePourcentage, acompteAuto } = req.body;
        const ibanPropre = String(iban || '').replace(/\s+/g, '').toUpperCase();
        if (ibanPropre && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(ibanPropre)) {
          return res.status(400).json({ success: false, error: 'IBAN invalide.' });
        }
        if (lienPaiement && !lienPaiementValide(lienPaiement)) {
          return res.status(400).json({ success: false, error: 'Le lien de paiement doit commencer par https://' });
        }
        const pct = acomptePourcentage === '' || acomptePourcentage == null ? null : Number(acomptePourcentage);
        if (pct != null && !(pct > 0 && pct <= 100)) {
          return res.status(400).json({ success: false, error: "Pourcentage d'acompte invalide." });
        }
        const patch = {
          banque: banque ? String(banque).slice(0, 60) : null,
          iban: ibanPropre ? ibanPropre.replace(/(.{4})/g, '$1 ').trim() : null,
          lien_paiement: lienPaiement || null,
          acompte_pourcentage: pct,
          acompte_auto: !!acompteAuto,
        };
        const r = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}`,
          { method: 'PATCH', headers: supaHeaders(), body: JSON.stringify(patch) }
        );
        if (!r.ok) return res.status(500).json({ success: false, error: "Échec de l'enregistrement." });
        return res.status(200).json({ success: true });
      }

      case 'devis_demander_acompte': {
        const { devisId } = req.body;
        if (!devisId) return res.status(400).json({ success: false, error: 'devisId manquant.' });
        const rows = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}&draft_id=eq.${draftId}&select=*`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        if (!rows.length) return res.status(404).json({ success: false, error: 'Document introuvable.' });
        const d = rows[0];
        if (d.type !== 'devis') return res.status(400).json({ success: false, error: "L'acompte se demande sur un devis." });
        const draftRows = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=entreprise,email,iban,lien_paiement,acompte_pourcentage`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        const acompte = await envoyerDemandeAcompte(d, draftRows[0] || {});
        await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}`,
          { method: 'PATCH', headers: supaHeaders(), body: JSON.stringify({ acompte_demande_le: new Date().toISOString() }) }
        );
        return res.status(200).json({ success: true, ...acompte });
      }

      case 'devis_envoyer_sms_signature': {
        const { devisId } = req.body;
        if (!devisId) return res.status(400).json({ success: false, error: 'devisId manquant.' });

        const draftRows = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_vitrine_drafts?id=eq.${draftId}&select=entreprise,twilio_phone_number,sms_signature_actif`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        const draft = draftRows[0] || {};
        if (!draft.sms_signature_actif) {
          return res.status(400).json({ success: false, error: 'signature_sms_non_active' });
        }

        const rows = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}&draft_id=eq.${draftId}&select=*`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        if (!rows.length) return res.status(404).json({ success: false, error: 'Document introuvable.' });
        const d = rows[0];
        if (!d.client_telephone) return res.status(400).json({ success: false, error: "Ce client n'a pas de numéro de téléphone enregistré." });
        if (d.signe_le) return res.status(400).json({ success: false, error: 'Ce document a déjà été signé.' });

        const token = d.devis_token || genererTokenDevis();
        const lien = `${SITE_BASE_URL}/signer-mon-devis.html?t=${token}`;
        const nomEntreprise = draft.entreprise || 'Votre artisan';
        const libelle = d.type === 'facture' ? 'facture' : 'devis';
        const texte = `Bonjour${d.client_nom ? ' ' + d.client_nom : ''}, ${nomEntreprise} vous a envoyé votre ${libelle} n° ${d.numero}. Consultez-le et signez-le en ligne ici : ${lien}`;
        await envoyerSMS(d.client_telephone, texte, draft.twilio_phone_number);

        const patch = { devis_token: token };
        if (d.type === 'devis' && d.statut === 'brouillon') patch.statut = 'envoye';
        await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}`,
          { method: 'PATCH', headers: supaHeaders(), body: JSON.stringify(patch) }
        );

        return res.status(200).json({ success: true, lien });
      }

      case 'devis_ajouter_media': {
        const { devisId, fichierBase64, contentType, type } = req.body;
        if (!devisId || !fichierBase64 || !contentType) {
          return res.status(400).json({ success: false, error: 'Paramètres manquants.' });
        }
        const estImage = contentType.startsWith('image/');
        const estVideo = contentType.startsWith('video/');
        if (!estImage && !estVideo) {
          return res.status(400).json({ success: false, error: "Seuls les photos et vidéos sont acceptées." });
        }

        let buffer;
        try {
          buffer = Buffer.from(fichierBase64, 'base64');
        } catch (e) {
          return res.status(400).json({ success: false, error: 'Fichier invalide.' });
        }
        if (buffer.length > MEDIA_TAILLE_MAX_OCTETS) {
          return res.status(400).json({
            success: false,
            error: estVideo
              ? 'Vidéo trop volumineuse (max ~3,5 Mo — gardez un clip court et en basse résolution).'
              : 'Photo trop volumineuse (max ~3,5 Mo).',
          });
        }

        // Vérifie que ce devis appartient bien à ce compte avant d'écrire.
        const devisRows = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}&draft_id=eq.${draftId}&select=id,medias`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        if (!devisRows.length) return res.status(404).json({ success: false, error: 'Document introuvable.' });
        const devisActuel = devisRows[0];

        const ext = (contentType.split('/')[1] || (estVideo ? 'mp4' : 'jpg')).split(';')[0].replace(/[^a-z0-9]/gi, '') || 'bin';
        const nomFichier = `devis-medias/${draftId}/${devisId}/${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;

        const uploadResp = await fetch(
          `${SUPABASE_URL}/storage/v1/object/${MEDIA_BUCKET}/${nomFichier}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${SERVICE_KEY}`,
              apikey: SERVICE_KEY,
              'Content-Type': contentType,
            },
            body: buffer,
          }
        );
        if (!uploadResp.ok) {
          const detail = await uploadResp.text().catch(() => '');
          throw new Error("Échec de l'envoi vers le stockage : " + detail);
        }

        const url = `${SUPABASE_URL}/storage/v1/object/public/${MEDIA_BUCKET}/${nomFichier}`;
        const nouveauMedia = { url, type: estVideo ? 'video' : 'photo', ajouteLe: new Date().toISOString() };
        const medias = [...(devisActuel.medias || []), nouveauMedia];

        await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}`,
          { method: 'PATCH', headers: supaHeaders(), body: JSON.stringify({ medias }) }
        );

        return res.status(200).json({ success: true, medias });
      }

      case 'devis_supprimer_media': {
        const { devisId, url } = req.body;
        if (!devisId || !url) return res.status(400).json({ success: false, error: 'Paramètres manquants.' });

        const devisRows = await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}&draft_id=eq.${draftId}&select=id,medias`,
          { headers: supaHeaders() }
        ).then(r => r.json());
        if (!devisRows.length) return res.status(404).json({ success: false, error: 'Document introuvable.' });
        const medias = (devisRows[0].medias || []).filter(m => m.url !== url);

        await fetch(
          `${SUPABASE_URL}/rest/v1/skyeco_pro_devis?id=eq.${devisId}`,
          { method: 'PATCH', headers: supaHeaders(), body: JSON.stringify({ medias }) }
        );
        // Le fichier reste dans le bucket (comme les autres médias du site) —
        // pas de suppression du stockage ici, cohérent avec le reste du projet.
        return res.status(200).json({ success: true, medias });
      }

      default:
        return res.status(400).json({ success: false, error: 'Action inconnue.' });
    }
  } catch (err) {
    console.error('Erreur devis-gestion :', err);
    return res.status(500).json({ success: false, error: "Erreur serveur — reessaie dans un instant." });
  }
}
