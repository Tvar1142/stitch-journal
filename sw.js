const base = self.registration.scope;
const cachePrefix = `stitch-journal:${base}:`;
const cacheName = `${cachePrefix}2`;
const files = [
  './index.html',
  './styles.css',
  './app.js',
  './patterns.js',
  './manifest.webmanifest',
  './assets/wildflowers.jpg',
  './assets/fern.jpg',
  './assets/strawberry.jpg',
  './assets/icon-192.png',
  './assets/icon-512.png',
].map(path => new URL(path, base).href);
const entry = files[0];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting()));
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

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const path = url.origin + url.pathname;
  const entryNavigation = request.mode === 'navigate' && (path === base || path === entry);
  if (!entryNavigation && !files.includes(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(entryNavigation ? entry : request)) || fetch(request);
  })());
});
