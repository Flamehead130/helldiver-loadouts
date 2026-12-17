// Helldiver Loadouts PWA service worker — always-update strategy.
// App shell (HTML/JS/CSS/data) is network-first so a reopened iPhone PWA
// gets the newest deploy immediately; cache is only the offline fallback.
// Icons/images stay cache-first (they rarely change and keep it fast offline).
const CACHE = 'helldiver-v32';
const CORE = ['./', 'index.html', 'data.js', 'manifest.webmanifest',
  'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'];
// Files that must never be served stale when online.
const NETWORK_FIRST = /(?:^|\/)(?:index\.html|app\.js|style\.css|data\.js|manifest\.webmanifest)$/;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Bypass the HTTP cache so precaching can't store a stale shell.
    await Promise.all(CORE.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res.ok) await cache.put(url, res);
      } catch (e) { /* offline install: runtime caching fills in later */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Page can force a waiting worker to take over right away.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    // cache:'no-cache' revalidates with the server instead of trusting
    // the browser HTTP cache (GitHub Pages sends max-age=600).
    const res = await fetch(request, { cache: 'no-cache' });
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    if (request.mode === 'navigate') {
      const shell = await cache.match('index.html');
      if (shell) return shell;
    }
    throw e;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // live APIs go straight out
  const shell = request.mode === 'navigate' || NETWORK_FIRST.test(url.pathname);
  event.respondWith(shell ? networkFirst(request) : cacheFirst(request));
});
