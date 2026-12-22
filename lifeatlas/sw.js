// Offline copies of the app's own files. Records never pass through here:
// they live encrypted in IndexedDB, and only the files listed below are cached.
const VERSION = 'lifeatlas-0.1.0';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/tokens.css', 'css/app.css', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['crypto', 'store', 'vault', 'dates', 'money', 'fields', 'records', 'events', 'search', 'templates', 'demo'].map(f => `js/core/${f}.js`),
  ...['dom', 'parts', 'screens', 'record', 'lock', 'settings', 'app'].map(f => `js/ui/${f}.js`)];
const urls = new Set(FILES.map(f => new URL(f, self.location).href));

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('lifeatlas-') && k !== VERSION) await caches.delete(k); })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); u.hash = u.search = '';
  if (e.request.method !== 'GET' || !urls.has(u.href)) return;
  e.respondWith(caches.open(VERSION).then(async c => (await c.match(u.href)) || fetch(e.request)));
});
