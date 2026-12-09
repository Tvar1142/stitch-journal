const base = self.registration.scope;
const cachePrefix = `stitch-journal:${base}:`;
const version = 7;
const cacheName = `${cachePrefix}${version}`;
const files = [
  './index.html',
  './styles.css?v=7',
  './app.js?v=7',
  './patterns.js?v=7',
  './stitch-guide.js?v=7',
  './manifest.webmanifest',
  './assets/wildflowers.jpg',
  './assets/fern.jpg',
  './assets/strawberry.jpg',
  './assets/icon-192.png',
  './assets/icon-512.png',
].map(path => new URL(path, base).href);
const entry = files[0];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(url => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'app-version') event.ports[0]?.postMessage({ version });
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const path = url.origin + url.pathname;
  const entryNavigation = request.mode === 'navigate' && (path === base || path === entry);
  if (!entryNavigation && !files.includes(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    if (entryNavigation) {
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response.ok) return response;
      } catch {
        // Fall back to the installed copy when offline.
      }
      return (await cache.match(entry)) || Response.error();
    }
    return (await cache.match(request)) || fetch(request);
  })());
});
