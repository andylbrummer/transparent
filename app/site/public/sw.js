/*
 * Retires the service worker the app had here. Until 2026-12-22 the app was at the site's root and registered this
 * path; it is under app/ now, with its own (app/sw.js). A browser that has the old one checks this path for a new
 * version, takes this one, and is rid of both it and what it kept. Nothing registers this file: leave it here.
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const kept of ['shell-v1', 'assets-v1', 'data-v1', 'tiles-v1']) await caches.delete(kept);
      await self.registration.unregister();
    })(),
  );
});
