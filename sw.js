// Réseau d'abord, cache en secours : données fraîches en ligne, dernière version vue hors ligne.
const CACHE = 'cotecote-v8';
const SHELL = ['./', 'index.html', 'style.css', 'ligue.js', 'nba.js', 'nhl.js', 'tennis.js', 'paris.js', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  const mine = url.origin === location.origin;
  const player = url.hostname === 'site.web.api.espn.com' && url.pathname.includes('/athletes/');
  if (request.method !== 'GET' || !(mine || player)) return;
  e.respondWith(
    (mine ? fetch(url.href, { cache: 'no-cache' }) : fetch(request)) // nos fichiers : toujours la dernière version
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(request, copy)));
        }
        return res;
      })
      .catch(() => caches.match(request, { ignoreSearch: mine }).then((hit) => hit || Response.error()))
  );
});
