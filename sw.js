const CACHE_NAME = 'satsim-gateway-v2';
const MODEL_URL = new URL('./assets/gateway/gateway-core-optimized.glb', self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.add(MODEL_URL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([caches.delete('model-cache-v1'), self.clients.claim()]));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || event.request.url !== MODEL_URL) return;
  event.respondWith(caches.open(CACHE_NAME).then(async cache => {
    const saved = await cache.match(event.request);
    if (saved) return saved;
    const response = await fetch(event.request);
    if (response.ok) await cache.put(event.request, response.clone());
    return response;
  }));
});
