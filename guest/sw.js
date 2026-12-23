// Keeps the guest version on the iPad so it opens with no signal. Separate from the other version's storage.
const V = 'guestbooth-11', FILES = ['./', 'index.html', 'get.html', 'style.css', 'guest.css', 'config.js', 'link.js', 'design.js', 'store.js', 'events.js', 'guest.js', 'cam-side.js', 'cam-side.css', 'qrcode.js', 'jsqr.js', 'font.woff2',
  'logo-light.svg', 'logo-red.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'guest.webmanifest', 'designs/classic-strip.png', 'designs/two-strips.png', 'designs/postcard.png'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('guestbooth-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', location).pathname)) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
