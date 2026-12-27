// Démarrage immédiat : les fichiers de l'appli viennent du téléphone, puis sont vérifiés en arrière-plan pour la fois d'après.
// La page elle-même est demandée au réseau, avec la copie en secours s'il tarde ou s'il manque.
const V = 84, CACHE = `cotecote-v${V}`, DATA = 'cotecote-donnees', TENNIS = 'cotecote-tennis'; // DATA : géré par app.js
const FILES = ['style.css', 'ligue.js', 'equipe.js', 'nba.js', 'nhl.js', 'foot.js', 'circuit.js', 'prono.js', 'tennis.js', 'court.js', 'paris.js', 'bilan.js', 'accueil.js', 'app.js'].map((f) => `${f}?v=${V}`);
const SHELL = ['./', ...FILES, 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![CACHE, DATA, TENNIS].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const keep = (e, request, res, where = CACHE) => {
  if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(where).then((c) => c.put(request, copy))); }
  return res;
};
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

self.addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET') return;
  const mine = url.origin === location.origin;
  const archive = mine && url.pathname.includes('/data/');
  if (archive || (mine && /^\?v=\d+$/.test(url.search))) { // un fichier de l'appli, ou les archives du tennis
    const fresh = fetch(url.href, { cache: 'no-cache' }).then((res) => keep(e, request, res, archive ? TENNIS : CACHE));
    e.waitUntil(fresh.catch(() => {}));
    e.respondWith(caches.match(request).then((hit) => hit || fresh));
    return;
  }
  // Les fiches des joueurs restent lisibles hors ligne (leurs matchs sont gardés par app.js).
  const person = url.hostname === 'site.web.api.espn.com' && /\/athletes\/\d+$/.test(url.pathname);
  if (!mine && !person) return;
  const copy = () => caches.match(request, { ignoreSearch: mine });
  const net = (mine ? fetch(url.href, { cache: 'no-cache' }) : fetch(request)).then((res) => keep(e, request, res));
  e.respondWith((async () => {
    if (request.mode === 'navigate') { // réseau trop lent : on ouvre la copie, la nouvelle version sera là la fois d'après
      net.catch(() => {});
      const fast = await Promise.race([net.catch(() => null), wait(1800)]);
      const page = fast || await copy() || await caches.match('./');
      if (page) return page;
    }
    try { return await net; } catch { return (await copy()) || Response.error(); }
  })());
});
