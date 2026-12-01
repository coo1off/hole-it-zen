const CACHE_NAME = 'hole-it-zen-v8';
const ASSETS = [
  './', './index.html', './style.css', './manifest.json', './icon.svg',
  './js/main.js', './js/sound.js', './js/models.js', './js/levels.js', './js/game.js',
  './js/physics.js', './js/hole-geometry.js',
  './vendor/three.module.js', './vendor/three.core.js', './vendor/RoomEnvironment.js', './vendor/RoundedBoxGeometry.js',
  './vendor/cannon-es.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

// network-first, fall back to cache (works offline once visited)
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((resp) => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        }
        return resp;
      })
      .catch(() => caches.match(event.request))
  );
});
