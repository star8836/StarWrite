const CACHE_NAME = 'starwrite-shell-v10';
const PRECACHE = [
  '/offline',
  '/editor/new',
  '/icon-star-v2-192.png',
  '/icon-star-v2-512.png',
  '/icon-star-v2-maskable-512.png',
  '/apple-touch-icon-star-v2.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith('starwrite-shell-') && key !== CACHE_NAME)
          .map(key => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Authentication, private data, media, and range requests are network-only.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/') || request.headers.has('range')) return;

  // Never persist route HTML. Mixing an old page shell with newly deployed
  // React chunks leaves the page visible but makes every control inert.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        if (url.pathname.startsWith('/editor/')) {
          const editorShell = await caches.match('/editor/new');
          if (editorShell) return editorShell;
        }
        return caches.match('/offline');
      }),
    );
    return;
  }

  const isVersionedAsset = url.pathname.startsWith('/_next/static/');
  const isPwaAsset = PRECACHE.includes(url.pathname);
  if (!isVersionedAsset && !isPwaAsset) return;

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, clone));
      }
      return response;
    })),
  );
});
