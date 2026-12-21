// Offline play: everything is cached on install. Bump CACHE with each release.
const CACHE = 'willow-0.1.0';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'fonts/barlow-semi-condensed-latin-500-normal.woff2', 'fonts/barlow-semi-condensed-latin-700-normal.woff2',
  ...['config', 'rng', 'loop', 'physics/bat', 'physics/collide', 'physics/wicket', 'physics/world', 'physics/zones', 'game/bowling', 'game/difficulty', 'game/innings', 'game/modes', 'game/save', 'game/stats', 'ui/audio', 'ui/batter', 'ui/input', 'ui/main', 'ui/screens', 'ui/view'].map(f => `src/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('willow-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
