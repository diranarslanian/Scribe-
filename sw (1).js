// Scribe — cache hors ligne de l'application (aucune donnée de note n'y passe).
const CACHE = 'scribe-v2.6.0';
const FILES = ['./', 'index.html', 'ah600.png', 'icon-180.png', 'icon-512.png', 'manifest.webmanifest', 'forms.js', 'app.js', 'vault.js', 'reg0600.png', 'reg0455-1.png', 'reg0455-2.png', 'local.html', 'local-core.js', 'local-asr-worker.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // le relais n'est jamais mis en cache
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html')))
  );
});
