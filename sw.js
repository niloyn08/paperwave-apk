// Bump after changing static assets. Leave model, voice and user caches alone.
const VERSION = 'paperwave-shell-text-2';
const shell = [
  "./",
  "./index.html",
  "./manifest.json",
  "./js/app.js",
  "./js/audioEngine.js",
  "./js/cleaner.js",
  "./js/db.js",
  "./js/parser.worker.js",
  "./js/resources.js",
  "./js/tts.worker.js",
  "./js/ui.js",
  "./styles/main.css",
  "./assets/brand.svg",
  "./assets/icon.svg",
  "./assets/icons.svg",
  "./assets/samples.json",
  "./assets/lake.svg",
  "./assets/prints.svg",
  "./assets/classics.svg"
];
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      await cache.addAll(shell);
      await self.skipWaiting();
    })()
  )
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith('paperwave-shell-') && k !== VERSION) await caches.delete(k);
      await self.clients.claim();
    })()
  )
);
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const u = new URL(request.url);
  const own = u.href.startsWith(self.registration.scope);
  const cdn = u.origin === 'https://cdn.jsdelivr.net' && u.pathname.startsWith('/npm/');
  if (!own && !cdn) return;
  // Model weights and voices are managed by Transformers.js and Kokoro.
  if (own && /\/vendor\/kokoro\/(?!ort-wasm)/.test(u.pathname)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(VERSION);
      const hit = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
      if (hit) return hit;
      try {
        const response = await fetch(request);
        if (response.ok && (cdn || (own && u.pathname.includes('/vendor/')) || /\/ort-wasm[^/]+\.(?:mjs|wasm)$/.test(u.pathname))) {
          await cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch (e) {
        if (request.mode === 'navigate') return cache.match('./index.html');
        throw e;
      }
    })()
  );
});
