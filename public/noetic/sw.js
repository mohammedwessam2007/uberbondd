// Offline support when the vault is served over http(s) (phone home-screen install).
// App shell is cached on install; library shards are cached the first time they load.
const VERSION = '__NOETIC_BUILD__';
const CACHE = `ubermind-noetic-${VERSION}`;
const SHELL = ['./', './index.html', './noetic.css', './noetic.js', './lib/meaning.js', './lib/executor.js', './lib/living.js', './lib/chatimport.js', './data/core.js', './cortex.html', './data/cortex.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('ubermind-noetic-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return; // never touches other origins (e.g. the opt-in answer engine)
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  })));
});
