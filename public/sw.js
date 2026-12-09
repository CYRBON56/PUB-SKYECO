// /sw.js — service worker minimal, rend mon-dashboard.html installable
// (Ajouter à l'écran d'accueil / PWA), met en cache uniquement les fichiers
// statiques (jamais les données live de l'API).
//
// IMPORTANT : ce fichier doit rester dans /public (servi tel quel, en JS
// statique) — un service worker placé sous /api serait exécuté comme une
// fonction serverless au lieu d'être servi comme fichier JS, et ne
// fonctionnerait pas du tout comme service worker.
//
// 09/12/2026 : c'était justement le cas — ce fichier vivait par erreur dans
// /api (jamais réellement atteignable comme service worker à l'URL '/sw.js'
// enregistrée par mon-dashboard.html, ce qui empêchait toute installation en
// PWA). Déplacé ici, dans /public, où il appartient.
//
// L'ancien fichier api/skyeco-service-worker.js reste dans le repo sans
// être utilisé — à supprimer un jour si Cyrille veut nettoyer, sans urgence.

const CACHE_NAME = "skyeco-pro-dashboard-v1";
const STATIC_ASSETS = [
  "/mon-dashboard.html",
  "/manifest.json",
  "/icons/skyeco-icon-192.png",
  "/icons/skyeco-icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

// 09/12/2026 (revue Graphify) : la purge ne doit JAMAIS toucher aux caches
// d'une autre appli servie sur le même domaine (ex: contact-chantier/sw.js,
// qui a son propre service worker et son propre cache). Le Cache Storage
// est partagé par ORIGINE (le domaine entier), pas par scope de service
// worker — supprimer "tout ce qui n'est pas CACHE_NAME" effaçait donc aussi
// le cache hors-ligne de ces autres applis à chaque activation de celui-ci.
// On ne nettoie désormais que les anciennes versions du cache DE CE
// dashboard (préfixe "skyeco-pro-dashboard-"), jamais les caches d'un autre
// préfixe.
const PREFIXE_CACHE_DASHBOARD = "skyeco-pro-dashboard-";

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k.startsWith(PREFIXE_CACHE_DASHBOARD))
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Ne JAMAIS mettre en cache les appels API (leads, sessions, RDV, coach IA, etc.)
  if (url.pathname.startsWith("/api/")) {
    return;
  }

  // Réseau en priorité, cache en secours (utile si connexion faible sur chantier)
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
