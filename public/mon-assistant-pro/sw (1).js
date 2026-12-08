// Service worker minimal de Skyeco l'assistant pro : permet d'installer l'appli
// sur le téléphone. Il ne met rien en cache (toujours la dernière version en ligne).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
