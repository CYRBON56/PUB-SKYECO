// /api/prospects-paysagiste-admin.js
//
// Remplace les lectures/écritures directes en clé anonyme que faisait
// public/prospects-paysagiste.html sur la table prospects_paysagiste.
//
// Pourquoi ce fichier existe (06/09/2026) : audit de sécurité a trouvé que
// prospects_paysagiste (19 000+ entreprises avec nom, téléphone, email —
// la liste de prospection achetée par Cyrille) était intégralement lisible
// ET modifiable (SELECT/INSERT/UPDATE) par n'importe qui disposant de la
// clé anonyme publique, sans le moindre mot de passe. La politique RLS en
// place ("Accès anon complet (page interne protégée par mot de passe)")
// supposait à tort que le mot de passe affiché dans la page HTML suffisait
// à protéger l'accès — en réalité la clé anonyme permet d'appeler l'API
// Supabase directement, en contournant entièrement la page.
//
// Ce endpoint réutilise le mot de passe interne (INTERNAL_ACCESS_PASSWORD)
// déjà utilisé pour l'envoi des emails de prospection sur cette même page.
// Une fois ce fichier déployé et prospects-paysagiste.html basculé dessus,
// il faut retirer les droits anon/authenticated sur la table côté base
// (sinon la faille reste ouverte en parallèle du correctif applicatif).
//
// Requête attendue : POST { motDePasseInterne, action, ...params }
//   action = 'compteurs' -> { success, compteurs: { tous, a_contacter, envoyes, ouverts, cliques, desabonnes, obsoletes } }
//   action = 'liste'     -> { motDePasseInterne, action:'liste', filtre, searchNom, searchMetier, page, pageSize }
//                         -> { success, rows: [...], total }
//   action = 'import_lot'-> { motDePasseInterne, action:'import_lot', contacts: [{...}] }
//                         -> upsert par email ; { success, count }
//   action = 'ajouter'   -> { motDePasseInterne, action:'ajouter', contact: {...} }
//                         -> upsert d'un seul contact ; { success }
//   action = 'presence'  -> { success, presence: [{id, nom_entreprise, dernier_ping}] }
//                         -> uniquement les prospects ayant pingé dans les 3 dernières
//                            minutes (voir api/ping-presence-prospect.js) — "en ce
//                            moment sur le site" dans prospects-paysagiste.html (18/09)
//   action = 'historique'-> { motDePasseInterne, action:'historique', prospectId }
//                         -> { success, visites: [{page, entered_at, last_seen_at}] }
//                            pages consultées + temps resté, voir prospects_paysagiste_visites
//   action = 'interet'   -> { success, prospects: [{..., en_ligne, nb_visites,
//                            pages_distinctes, temps_total_ms, derniere_activite, pages:[...]}] }
//                         -> tous les prospects avec lien_clique=true, avec l'agrégat de leur
//                            historique de visite (prospects_paysagiste_visites) — page dédiée
//                            artisans-interesses.html (24/09/2026, demande de Cyrille) pour
//                            repérer qui montre de l'intérêt sans ouvrir un popup par artisan.
//                            Triés : en ligne maintenant d'abord, puis activité la plus récente.
//                            Limité aux 300 clics les plus récents (voir commentaire dans le code).
//
// Variables d'environnement requises : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
// INTERNAL_ACCESS_PASSWORD

import { verifierMotDePasseInterne } from './_lib/internal-auth.js';

const COLONNES_LISTE = 'id,nom_entreprise,metier,famille_metier,ville,departement,telephone,email,email_envoye,email_ouvert,lien_clique,opt_out,bounced,dernier_ping';

const FILTRES = {
  tous: {},
  a_contacter: { email_envoye: false, opt_out: false, bounced: false },
  envoyes: { email_envoye: true },
  ouverts: { email_ouvert: true },
  cliques: { lien_clique: true },
  desabonnes: { opt_out: true },
  obsoletes: { bounced: true },
};

function qsEqFilters(eqFilters) {
  return Object.entries(eqFilters)
    .map(([col, val]) => `${col}=eq.${val}`)
    .join('&');
}

// 28/09/2026 : séparer les statistiques par campagne email.
// La campagne Estimateur BTP se reconnaît à la destination de son bouton
// (lien_clic_destination = .../estimateur-btp-demo.html) ; les anciens
// emails (Skyeco IA Ads) n'ont pas cette destination.
const MARQUEUR_ESTIMATEUR = '*estimateur-btp*';
function filtreCampagne(campagne) {
  // Renvoie { eq: 'param=valeur' pour les URL de comptage, cond: condition PostgREST pour and=(...) }
  if (campagne === 'estimateur') return { qs: `lien_clic_destination=like.${MARQUEUR_ESTIMATEUR}`, cond: `lien_clic_destination.like.${MARQUEUR_ESTIMATEUR}` };
  if (campagne === 'anciens') return { qs: `email_envoye=eq.true&or=(lien_clic_destination.is.null,lien_clic_destination.not.like.${MARQUEUR_ESTIMATEUR})`, cond: `or(lien_clic_destination.is.null,lien_clic_destination.not.like.${MARQUEUR_ESTIMATEUR})`, envoye: true };
  return null;
}

// 29/09/2026 : campagne « Chantiers artisans » (recrutement pour skyeco.fr/chantiers.html).
// Son suivi est dans la table campagne_chantiers (envoi, ouverture, clic, désinscription),
// pas dans les colonnes de prospects_paysagiste : on ne mélange donc pas ses chiffres
// avec ceux des campagnes Estimateur BTP et Skyeco IA Ads.
const CONDITIONS_CHANTIERS = {
  tous: '', envoyes: 'statut=neq.erreur', ouverts: 'ouvert_le=not.is.null', cliques: 'clique_le=not.is.null',
  desabonnes: 'statut=eq.desabonne', obsoletes: 'statut=eq.erreur',
};
async function compteursChantiers(supaHeaders) {
  const compter = async (cond) => {
    const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/campagne_chantiers?select=id${cond ? '&' + cond : ''}`, { headers: { ...supaHeaders, Prefer: 'count=exact', Range: '0-0' } });
    if (!r.ok) throw new Error('Comptage campagne chantiers : ' + (await r.text()));
    return parseInt((r.headers.get('content-range') || '').split('/')[1], 10) || 0;
  };
  const entrees = await Promise.all(Object.entries(CONDITIONS_CHANTIERS).map(async ([k, c]) => [k, await compter(c)]));
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/compter_candidats_chantiers`, { method: 'POST', headers: supaHeaders, body: '{}' });
  const aContacter = r.ok ? Number(await r.json()) || 0 : 0;
  return { ...Object.fromEntries(entrees), a_contacter: aContacter };
}
async function listeChantiers(supaHeaders, { filtre, searchNom, searchMetier, searchFamille, page, pageSize }) {
  const taille = Math.min(Math.max(parseInt(pageSize, 10) || 100, 1), 200), p = Math.max(parseInt(page, 10) || 0, 0);
  const params = new URLSearchParams();
  params.set('select', `envoye_le,ouvert_le,clique_le,statut,prospects_paysagiste!inner(${COLONNES_LISTE})`);
  params.set('order', 'envoye_le.desc');
  const cond = CONDITIONS_CHANTIERS[filtre];
  if (cond) { const [col, val] = cond.split('='); params.append(col, val); }
  if (searchNom) params.set('prospects_paysagiste.or', `(nom_entreprise.ilike.*${searchNom}*,ville.ilike.*${searchNom}*)`);
  if (searchMetier) params.set('prospects_paysagiste.metier', `ilike.%${searchMetier}%`);
  if (searchFamille) params.set('prospects_paysagiste.famille_metier', `eq.${searchFamille}`);
  const resp = await fetch(`${process.env.SUPABASE_URL}/rest/v1/campagne_chantiers?${params.toString()}`, { headers: { ...supaHeaders, Prefer: 'count=exact', Range: `${p * taille}-${p * taille + taille - 1}` } });
  if (!resp.ok) throw new Error('Lecture campagne chantiers : ' + (await resp.text()));
  const lignes = await resp.json();
  const rows = lignes.map((l) => ({ ...l.prospects_paysagiste, email_envoye: l.statut !== 'erreur', email_ouvert: !!l.ouvert_le, lien_clique: !!l.clique_le, opt_out: l.statut === 'desabonne' || l.prospects_paysagiste.opt_out, bounced: l.statut === 'erreur' || l.prospects_paysagiste.bounced }));
  const total = parseInt((resp.headers.get('content-range') || '').split('/')[1], 10) || rows.length;
  return { rows, total };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée' });
  }

  const { motDePasseInterne, action } = req.body || {};

  const verif = await verifierMotDePasseInterne(req, motDePasseInterne);
  if (!verif.ok) {
    return res.status(verif.status).json({ success: false, error: verif.error });
  }

  const supaHeaders = {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
  };

  try {
    if (action === 'compteurs' && (req.body || {}).campagne === 'chantiers') {
      return res.status(200).json({ success: true, compteurs: await compteursChantiers(supaHeaders) });
    }
    if (action === 'liste' && (req.body || {}).campagne === 'chantiers') {
      if ((req.body || {}).filtre === 'a_contacter') return res.status(200).json({ success: true, rows: [], total: 0 });
      return res.status(200).json({ success: true, ...(await listeChantiers(supaHeaders, req.body || {})) });
    }
    if (action === 'compteurs') {
      const resultats = await Promise.all(
        Object.entries(FILTRES).map(async ([key, eqFilters]) => {
          let qs = qsEqFilters(eqFilters);
          const fc = filtreCampagne((req.body || {}).campagne);
          if (fc) qs = qs ? qs + '&' + fc.qs : fc.qs;
          const url = `${process.env.SUPABASE_URL}/rest/v1/prospects_paysagiste?select=id${qs ? '&' + qs : ''}`;
          const resp = await fetch(url, { headers: { ...supaHeaders, Prefer: 'count=exact', Range: '0-0' } });
          if (!resp.ok) throw new Error('Comptage impossible (' + key + ') : ' + (await resp.text()));
          const contentRange = resp.headers.get('content-range') || '';
          const total = parseInt(contentRange.split('/')[1], 10) || 0;
          return [key, total];
        })
      );
      return res.status(200).json({ success: true, compteurs: Object.fromEntries(resultats) });
    }

    if (action === 'liste') {
      const { filtre, searchNom, searchMetier, searchFamille, page, pageSize, campagne } = req.body || {};
      const eqFilters = FILTRES[filtre] || {};
      const taille = Math.min(Math.max(parseInt(pageSize, 10) || 100, 1), 200);
      const p = Math.max(parseInt(page, 10) || 0, 0);

      const params = new URLSearchParams();
      params.set('select', COLONNES_LISTE);
      params.set('order', 'created_at.desc');
      Object.entries(eqFilters).forEach(([col, val]) => params.append(col, `eq.${val}`));
      const conditions = [];
      if (searchNom) conditions.push(`or(nom_entreprise.ilike.*${searchNom}*,ville.ilike.*${searchNom}*)`);
      const fcListe = filtreCampagne(campagne);
      if (fcListe) {
        conditions.push(fcListe.cond);
        if (fcListe.envoye && !params.has('email_envoye')) params.append('email_envoye', 'eq.true');
      }
      if (conditions.length) params.set('and', `(${conditions.join(',')})`);
      if (searchMetier) params.set('metier', `ilike.%${searchMetier}%`);
      if (searchFamille) params.set('famille_metier', `eq.${searchFamille}`);

      const url = `${process.env.SUPABASE_URL}/rest/v1/prospects_paysagiste?${params.toString()}`;
      const resp = await fetch(url, {
        headers: { ...supaHeaders, Prefer: 'count=exact', Range: `${p * taille}-${p * taille + taille - 1}` },
      });
      if (!resp.ok) throw new Error('Lecture impossible : ' + (await resp.text()));
      const rows = await resp.json();
      const contentRange = resp.headers.get('content-range') || '';
      const total = parseInt(contentRange.split('/')[1], 10) || rows.length;

      return res.status(200).json({ success: true, rows, total });
    }

    if (action === 'presence') {
      const seuil = new Date(Date.now() - 3 * 60 * 1000).toISOString();
      const url = `${process.env.SUPABASE_URL}/rest/v1/prospects_paysagiste?select=id,nom_entreprise,dernier_ping&dernier_ping=gte.${seuil}&order=dernier_ping.desc&limit=50`;
      const resp = await fetch(url, { headers: supaHeaders });
      if (!resp.ok) throw new Error('Lecture présence impossible : ' + (await resp.text()));
      const presence = await resp.json();
      return res.status(200).json({ success: true, presence });
    }

    if (action === 'historique') {
      const { prospectId } = req.body || {};
      if (!prospectId) return res.status(400).json({ success: false, error: 'prospectId manquant' });
      const url = `${process.env.SUPABASE_URL}/rest/v1/prospects_paysagiste_visites?prospect_id=eq.${encodeURIComponent(prospectId)}&select=page,entered_at,last_seen_at&order=entered_at.desc&limit=200`;
      const resp = await fetch(url, { headers: supaHeaders });
      if (!resp.ok) throw new Error('Lecture historique impossible : ' + (await resp.text()));
      const visites = await resp.json();
      return res.status(200).json({ success: true, visites });
    }

    if (action === 'interet') {
      // Limité à 300 : au-delà, l'URL "in.(id1,id2,...)" pour récupérer les
      // visites de tout ce monde en un seul appel deviendrait trop longue.
      // Largement suffisant tant que la base de clics reste de cet ordre de
      // grandeur — à revoir (pagination ou requête RPC groupée) si un jour
      // Cyrille dépasse ce volume de clics.
      const colonnes = 'id,nom_entreprise,metier,ville,departement,telephone,email,clicked_at,nb_clics,dernier_ping,email_ouvert';
      const urlProspects = `${process.env.SUPABASE_URL}/rest/v1/prospects_paysagiste?select=${colonnes}&lien_clique=eq.true&order=clicked_at.desc&limit=300`;
      const respProspects = await fetch(urlProspects, { headers: supaHeaders });
      if (!respProspects.ok) throw new Error('Lecture prospects impossible : ' + (await respProspects.text()));
      const prospects = await respProspects.json();

      if (!prospects.length) return res.status(200).json({ success: true, prospects: [] });

      const ids = prospects.map((p) => p.id);
      const urlVisites = `${process.env.SUPABASE_URL}/rest/v1/prospects_paysagiste_visites?prospect_id=in.(${ids.join(',')})&select=prospect_id,page,entered_at,last_seen_at&order=entered_at.desc`;
      const respVisites = await fetch(urlVisites, { headers: supaHeaders });
      if (!respVisites.ok) throw new Error('Lecture visites impossible : ' + (await respVisites.text()));
      const visites = await respVisites.json();

      const visitesParProspect = new Map();
      visites.forEach((v) => {
        if (!visitesParProspect.has(v.prospect_id)) visitesParProspect.set(v.prospect_id, []);
        visitesParProspect.get(v.prospect_id).push(v);
      });

      const seuilEnLigne = Date.now() - 3 * 60 * 1000; // même seuil que l'action "presence"

      const resultats = prospects.map((p) => {
        const mesVisites = visitesParProspect.get(p.id) || [];
        const tempsTotalMs = mesVisites.reduce(
          (somme, v) => somme + Math.max(0, new Date(v.last_seen_at) - new Date(v.entered_at)),
          0
        );
        const pagesDistinctes = new Set(mesVisites.map((v) => v.page)).size;
        const derniereActivite = mesVisites.length
          ? mesVisites.reduce((max, v) => (v.last_seen_at > max ? v.last_seen_at : max), mesVisites[0].last_seen_at)
          : p.clicked_at || null;
        const enLigne = !!p.dernier_ping && new Date(p.dernier_ping).getTime() > seuilEnLigne;

        return {
          id: p.id,
          nom_entreprise: p.nom_entreprise,
          metier: p.metier,
          ville: p.ville,
          departement: p.departement,
          telephone: p.telephone,
          email: p.email,
          clicked_at: p.clicked_at,
          nb_clics: p.nb_clics,
          email_ouvert: p.email_ouvert,
          en_ligne: enLigne,
          dernier_ping: p.dernier_ping,
          nb_visites: mesVisites.length,
          pages_distinctes: pagesDistinctes,
          temps_total_ms: tempsTotalMs,
          derniere_activite: derniereActivite,
          pages: mesVisites.slice(0, 50),
        };
      });

      resultats.sort((a, b) => {
        if (a.en_ligne !== b.en_ligne) return a.en_ligne ? -1 : 1;
        return new Date(b.derniere_activite || 0) - new Date(a.derniere_activite || 0);
      });

      return res.status(200).json({ success: true, prospects: resultats });
    }

    if (action === 'import_lot') {
      const { contacts } = req.body || {};
      if (!Array.isArray(contacts) || !contacts.length) {
        return res.status(400).json({ success: false, error: 'contacts manquant ou vide' });
      }
      const resp = await fetch(`${process.env.SUPABASE_URL}/rest/v1/prospects_paysagiste?on_conflict=email`, {
        method: 'POST',
        headers: { ...supaHeaders, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(contacts),
      });
      if (!resp.ok) throw new Error('Import impossible : ' + (await resp.text()));
      return res.status(200).json({ success: true, count: contacts.length });
    }

    if (action === 'ajouter') {
      const { contact } = req.body || {};
      if (!contact || !contact.email) {
        return res.status(400).json({ success: false, error: 'contact (avec email) manquant' });
      }
      const resp = await fetch(`${process.env.SUPABASE_URL}/rest/v1/prospects_paysagiste?on_conflict=email`, {
        method: 'POST',
        headers: { ...supaHeaders, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify([contact]),
      });
      if (!resp.ok) throw new Error('Ajout impossible : ' + (await resp.text()));
      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ success: false, error: 'action inconnue' });
  } catch (err) {
    console.error('Erreur prospects-paysagiste-admin :', err);
    return res.status(500).json({ success: false, error: 'Impossible de traiter la demande pour le moment.' });
  }
}
