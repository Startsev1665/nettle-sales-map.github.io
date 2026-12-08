const TILE_CACHE = 'nettle-tiles-v1';
const META_CACHE = 'nettle-tile-dates-v1';
const MAX_TILES = 64;
const MAX_AGE = 24 * 60 * 60 * 1000;
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
let writes = Promise.resolve();
function remember(request, response) {
  writes = writes.catch(() => {}).then(async () => {
    const cache = await caches.open(TILE_CACHE);
    const dates = await caches.open(META_CACHE);
    try {
      await cache.put(request, response);
      await dates.put(request.url, new Response(String(Date.now())));
      const keys = await cache.keys();
      for (const key of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) {
        await cache.delete(key); await dates.delete(key.url);
      }
    } catch { await cache.delete(request); await dates.delete(request.url); }
  });
  return writes;
}
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.hostname !== 'core-renderer-tiles.maps.yandex.net' || url.pathname !== '/tiles') return;
  event.respondWith((async () => {
    try {
      const cache = await caches.open(TILE_CACHE);
      const dates = await caches.open(META_CACHE);
      const date = await dates.match(request.url);
      if (date && Date.now() - Number(await date.text()) < MAX_AGE) {
        const cached = await cache.match(request); if (cached) return cached;
      }
      await cache.delete(request); await dates.delete(request.url);
    } catch { /* Storage is optional; the SDK can always use the network. */ }
    const response = await fetch(request);
    // Opaque cross-origin images cannot expose their HTTP status to this worker.
    if (response.ok || response.type === 'opaque') event.waitUntil(remember(request, response.clone()));
    return response;
  })());
});
