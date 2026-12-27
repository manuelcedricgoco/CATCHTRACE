/* Stores the whole app on the first visit, so every screen opens without a network.
 * scripts/build-service-worker.mjs fills in the two values after each web build.
 * Records are not kept here. They live in SQLite and synchronize by themselves. */
const VERSION = '__VERSION__';
const FILES = __FILES__;

const CACHE = `catchtrace-${VERSION}`;
const known = new Set(FILES);

self.addEventListener('install', (event) => {
  // "reload" skips the browser's own cache, so an old file can never be stored under a new version.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((path) => new Request(path, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith('catchtrace-') && name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // The API and map tiles always go to the network.
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  const path = request.mode === 'navigate' ? '/index.html' : url.pathname;
  if (!known.has(path)) return;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(path)).then((stored) => stored ?? fetch(request)));
});
