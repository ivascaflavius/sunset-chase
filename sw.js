// SUNSET CHASE — sw.js
// Makes the app installable and playable offline. One build is saved as a
// whole and used as a whole, so files of two versions never mix. A new build
// is saved in the background and waits; the page says when to switch
// (updates.js), which it only does from the menu.
//
// Publishing replaces BUILD, which is what makes the browser see an update.
// tests/release.test.js checks that FILES is complete.

const BUILD = 'dev';
const PREFIX = 'sunset-chase-'; // other apps share this github.io address, and so the same cache storage
const CACHE = PREFIX + BUILD;

const FILES = [
  './',
  'index.html',
  'style.css',
  'manifest.webmanifest',
  'LICENSE',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'errors.js',
  'version.js',
  'util.js',
  'controls.js',
  'audio.js',
  'car.js',
  'sprites.js',
  'world.js',
  'handling.js',
  'quality.js',
  'navigation.js',
  'updates.js',
  'ui.js',
  'game.js',
];

self.addEventListener('install', (event) => {
  // 'reload' goes past the browser's own cache, which may hold older files.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

// Another open tab may be in the middle of something, still using the old files.
self.addEventListener('message', (event) => {
  if (event.data !== 'switch') return;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((tabs) => {
    const alone = tabs.filter((tab) => tab.url.startsWith(self.registration.scope)).length <= 1;
    event.ports[0]?.postMessage(alone);
    return alone && self.skipWaiting();
  }));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return; // other sites are never saved
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(request.mode === 'navigate' && !request.url.endsWith('/LICENSE') ? './' : request, { ignoreSearch: true }))
    .then((saved) => saved || fetch(request)));
});
