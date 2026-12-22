// Only the static app shell is cached. Study files and model weights never enter this cache.
const prefix = 'fieldnotes-shell:' + self.registration.scope + ':';
const cacheName = prefix + 'v10';
const shell = [
  './',
  './index.html',
  './fieldnotes.js',
  './language.js',
  './specialist.js',
  './nli-worker.mjs',
  './vendor/language-id.js',
  './vendor/sentiment-words.js',
  './fieldnotes.css',
  './vendor/xlsx.js',
].map((x) => new URL(x, self.registration.scope).href);
const cached = shell.concat(
  [
    './vendor/ort-wasm-simd-threaded.mjs',
    './vendor/ort.wasm.bundle.min.mjs',
    './vendor/ort-wasm-simd-threaded.wasm',
    './vendor/tokenizers.min.mjs',
    './vendor/wllama.js',
    './vendor/wllama.wasm',
  ].map((x) => new URL(x, self.registration.scope).href),
);
self.addEventListener('install', (event) =>
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(shell))),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !cached.includes(event.request.url)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      // Revalidate on each load so a push to main reaches returning visitors.
      // An active analysis is never interrupted by a forced page reload.
      try {
        const response = await fetch(event.request, { cache: 'no-cache' });
        if (response.ok && response.type === 'basic') {
          try {
            await cache.put(event.request, response.clone());
          } catch {}
          return response;
        }
        return (await cache.match(event.request)) || response;
      } catch (error) {
        const saved = await cache.match(event.request);
        if (saved) return saved;
        throw error;
      }
    })(),
  );
});
