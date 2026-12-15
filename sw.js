const CACHE_NAME = 'scoreboard-ai-v2';
const ASSETS = [
  './',
  './index.html',
  './bigscreen.html',
  './manifest.json',
  './css/style.css',
  './js/storage.js',
  './js/scoringEngine.js',
  './js/scoringUI.js',
  './js/teamsPlayers.js',
  './js/tournaments.js',
  './js/pdfExport.js',
  './js/qrcode.js',
  './js/matchHistory.js',
  './js/createMatch.js',
  './js/statistics.js',
  './js/bigscreen.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/screen/')) {
    return;
  }
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
