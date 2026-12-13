/**
 * Creator Studio Cleanup Service Worker (served at creator.taffarus.com/sw.js)
 *
 * Purges any stale listener/marketing caches from prior cross-app registrations
 * and cleanly unregisters itself so Creator Studio always serves fresh authenticated
 * studio views without caching marketing HTML as an offline shell.
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      } catch (err) {
        console.warn('[creator-sw] cache purge error:', err);
      }
      try {
        await self.registration.unregister();
      } catch (err) {
        console.warn('[creator-sw] unregister error:', err);
      }
      try {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
          if (client && typeof client.postMessage === 'function') {
            client.postMessage({ type: 'CREATOR_SW_CLEANED' });
          }
        }
      } catch (err) {
        console.warn('[creator-sw] client notify error:', err);
      }
    })()
  );
});
