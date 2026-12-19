// Offline support: cache the app shell on install, serve cache-first, refresh in the background.
const CACHE = 'mandate-v1';
const SHELL = ['./', 'index.html', 'css/style.css', 'manifest.webmanifest', 'icons/icon.svg',
  'js/ui/app.js', 'js/ui/charts.js', 'js/ui/store.js', 'js/engine/game.js', 'js/engine/core.js', 'js/engine/rng.js', 'js/engine/state.js',
  'js/engine/economy.js', 'js/engine/cabinet.js', 'js/engine/politics.js', 'js/engine/events.js', 'js/engine/news.js', 'js/engine/legacy.js',
  'js/data/world.js', 'js/data/modes.js', 'js/data/scenarios/index.js', 'js/data/scenarios/_h.js', 'js/data/scenarios/economy.js',
  'js/data/scenarios/services.js', 'js/data/scenarios/society.js', 'js/data/scenarios/world.js', 'js/data/scenarios/politics.js',
  'js/data/scenarios/strikes.js', 'js/data/scenarios/media.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(res => { if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});
