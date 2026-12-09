-- "Nouveau chantier" (mini yakachiffrer dans Mon Assistant Pro) — 09/12/2026.
-- Capture rapide sur chantier (photo, adresse, client, type de travaux) qui
-- alimente ensuite un devis via le mécanisme d'import existant de
-- mes-devis.html (proposerImportPwa). Voir public/mon-assistant-pro/nouveau-chantier.html.
-- À exécuter une fois dans Supabase (projet ecosky-salesflow) > SQL Editor.

-- Catégories de travaux personnalisées par l'artisan (icône + libellé),
-- affichées en gros boutons sur l'écran "Nouveau chantier". NULL/vide =
-- l'écran retombe sur une liste par défaut dérivée du catalogue BTP.
-- Format : [{"label": "Couverture", "icone": "🏠"}, ...] (10 entrées max,
-- validé côté serveur dans api/devis-gestion.js).
alter table public.skyeco_pro_vitrine_drafts
  add column if not exists categories_travaux jsonb;

-- Catégorie choisie au moment de la création du chantier, pour pré-filtrer
-- la recherche du catalogue de prix dans "Mes devis". Purement indicatif,
-- jamais utilisé pour des calculs.
alter table public.skyeco_pro_devis
  add column if not exists categorie text;
