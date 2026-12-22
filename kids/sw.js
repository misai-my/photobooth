// Keeps Star Booth on the iPad so it opens with no internet. Touches only its own storage.
const V = 'kidsbooth-2', FILES = ['./', 'index.html', 'get.html', 'style.css', 'kids.js', 'cam-side.js', 'cam-side.css', 'qrcode.js', 'bg.svg', 'font.woff2', 'icon.png'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kidsbooth-') && k !== V).map(k => caches.delete(k)))).then(() => clients.claim())));
addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
