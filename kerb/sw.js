// Offline support: cache the app shell on install, serve cache-first, refresh in the background.
const CACHE = 'kerb-v3';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'src/app/styles.css', 'src/app/main.js', 'src/app/audio.js', 'src/app/save.js', 'src/app/stats.js', 'src/app/input.js',
  'src/render/renderer.js', 'src/render/characters.js', 'src/render/sprites.js', 'src/render/shapes.js',
  'src/core/config.js', 'src/core/rng.js', 'src/core/lanes.js', 'src/core/collision.js', 'src/core/pathfind.js', 'src/core/biomes.js',
  'src/core/difficulty.js', 'src/core/modes.js', 'src/core/generator.js', 'src/core/world.js', 'src/core/scoring.js', 'src/core/camera.js', 'src/core/game.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((hit) => {
    const net = fetch(e.request).then((r) => { if (r.ok && new URL(e.request.url).origin === location.origin) caches.open(CACHE).then((c) => c.put(e.request, r.clone())); return r; }).catch(() => hit);
    return hit || net;
  }));
});
