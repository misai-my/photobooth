// Keeps the whole app on the device so it opens with no signal.
const V = 'photobooth-13', FILES = ['./', 'index.html', 'camera.html', 'get.html', 'style.css', 'config.js', 'link.js', 'design.js', 'store.js', 'events.js', 'booth.js', 'camera.js', 'qrcode.js', 'jsqr.js', 'font.woff2',
  'logo-light.svg', 'logo-red.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'camera-icon-180.png', 'camera-icon-192.png', 'camera-icon-512.png', 'booth.webmanifest', 'camera.webmanifest', 'designs/classic-strip.png', 'designs/two-strips.png', 'designs/postcard.png'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('photobooth-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', location).pathname)) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
