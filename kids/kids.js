// Star Booth: one iPad, its own camera, photos kept on the iPad. Written plainly so older iPads can run it.
var API = window.KIDS_API || 'https://gkugecflfddkpitlrmws.supabase.co/functions/v1/photobooth-kids';
var $ = function (id) { return document.getElementById(id); };
var cfg = { n: 1, words: 'Star Booth', qr: true, snd: true, key: '' };
try { Object.assign(cfg, JSON.parse(localStorage.kidsBooth || '{}')); } catch (e) {}
// The upload key arrives in the private setup link. It stays in the address so the Home Screen icon has it too.
var k = /[#&]k=([\w-]{20,80})/.exec(location.hash); if (k) cfg.key = k[1];
function keep() { try { localStorage.kidsBooth = JSON.stringify(cfg); } catch (e) {} } keep();
var W = 1200, H = 1800, R = 0.819, stream = null, run = 0, cur = null, idle = 0, bg = new Image(); bg.src = 'bg.svg';
var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
function side() { document.body.className = 'camside'; document.body.setAttribute('data-side', CamSide.edge(cfg.camBase)); }
function show(s) { side(); document.body.setAttribute('data-s', s); clearTimeout(idle); if (s === 'done') idle = setTimeout(home, 120000); fit(); }

/* photos on this iPad */
var dbp = new Promise(function (ok, no) { var r = indexedDB.open('kidsbooth', 1); r.onupgradeneeded = function () { r.result.createObjectStore('photos', { keyPath: 'id' }); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; });
function store(mode, fn) { return dbp.then(function (db) { return new Promise(function (ok, no) { var t = db.transaction('photos', mode), r = fn(t.objectStore('photos')); t.oncomplete = function () { ok(r && r.result); }; t.onerror = t.onabort = function () { no(t.error); }; }); }); }
var put = function (p) { return store('readwrite', function (s) { return s.put(p); }); }, all = function () { return store('readonly', function (s) { return s.getAll(); }).then(function (a) { return a.sort(function (x, y) { return y.at - x.at; }); }); };
function uuid() { var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; var h = Array.from(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); return h.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5'); }

/* sounds */
var ac = null;
function beep(f, d) { if (!cfg.snd || !ac) return; try { var o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.18, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + d); o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + d); } catch (e) {} }

/* camera */
function openCam() {
  if (stream && stream.getVideoTracks()[0].readyState === 'live') return $('v').play();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject({ name: 'Old' });
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }).then(function (s) { stream = s; $('v').srcObject = s; return $('v').play(); });
}
function closeCam() { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; $('v').srcObject = null; }
function ready() { return new Promise(function (ok, no) { var t = Date.now(); (function look() { if ($('v').videoWidth && $('v').readyState > 1) return ok(); if (Date.now() - t > 9000) return no({ name: 'Slow' }); setTimeout(look, 80); })(); }); }
function snap() {
  var v = $('v'), vw = v.videoWidth, vh = v.videoHeight, w = Math.min(vw, vh * R), h = w / R, c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h);
  c.getContext('2d').drawImage(v, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, c.width, c.height); return c;
}
function start() {
  var me = ++run, shots = []; $('msg').textContent = '';
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) {}
  $('num').textContent = ''; $('say').textContent = 'Get ready!'; show('cam');
  openCam().then(ready).then(async function () {
    await wait(900);
    for (var i = 0; i < cfg.n; i++) {
      $('say').textContent = cfg.n > 1 ? 'Photo ' + (i + 1) + ' of ' + cfg.n : 'Smile!';
      for (var s = 3; s; s--) { if (me !== run) return; $('num').textContent = s; $('num').className = ''; void $('num').offsetWidth; $('num').className = 'pop'; beep(520, .18); await wait(1000); }
      if (me !== run) return; $('num').textContent = ''; $('flash').className = 'on'; await wait(220); shots.push(snap()); beep(1040, .35); $('flash').className = 'off'; $('say').textContent = 'Yay!'; await wait(cfg.n > 1 ? 1100 : 500);
    }
    if (me !== run) return;
    var blob = await compose(shots); if (me !== run) return; closeCam();
    var p = { id: uuid(), at: Date.now(), blob: blob, sent: false };
    try { await put(p); } catch (e) { $('saveMsg').textContent = 'This iPad is full, so the photo was not kept. Save it now.'; }
    open(p);
  }).catch(function (e) {
    if (me !== run) return; closeCam(); show('home');
    $('msg').textContent = e && e.name === 'NotAllowedError' ? 'Ask a grown-up to allow the camera, then tap Start.' : e && e.name === 'Old' ? 'The camera does not work from this icon on this iPad. Open the link in Safari instead.' : 'The camera did not open. Tap Start to try again.';
  });
}

/* the photo card */
function round(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function star(g, x, y, r, c) { g.beginPath(); for (var i = 0; i < 10; i++) { var q = i % 2 ? r * .45 : r, a = i * Math.PI / 5; g.lineTo(x + q * Math.sin(a), y - q * Math.cos(a)); } g.closePath(); g.fillStyle = g.strokeStyle = c; g.lineWidth = r * .3; g.lineJoin = 'round'; g.fill(); g.stroke(); }
async function compose(shots) {
  var c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H; g.fillStyle = '#fffbe0'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high';
  if (!bg.complete) await wait(1500);
  if (document.fonts) await Promise.race([document.fonts.load('700 100px Fredoka'), wait(1500)]);
  var tw = 1200, th = tw * 414 / 736; if (bg.naturalWidth) for (var y = 0; y < H; y += th) g.drawImage(bg, 0, y, tw, th + 1);
  var S = shots.length > 1 ? [[78, 78], [612, 78], [78, 726], [612, 726]].map(function (p) { return [p[0], p[1], 510, 510 / R]; }) : [[90, 86, 1020, 1020 / R]];
  S.forEach(function (s, i) {
    var x = s[0], y = s[1], w = s[2], h = s[3], b = 16; g.fillStyle = '#fff'; round(g, x - b, y - b, w + 2 * b, h + 2 * b, 52); g.fill();
    g.save(); round(g, x, y, w, h, 38); g.clip(); g.drawImage(shots[i], x, y, w, h); g.restore();
  });
  var ty = shots.length > 1 ? 1572 : 1578, t = cfg.words.trim();
  if (t) {
    var f = 150; do { g.font = '700 ' + f + 'px Fredoka, sans-serif'; f -= 4; } while (g.measureText(t).width > 860 && f > 40);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 30; g.strokeStyle = '#fff'; g.strokeText(t, W / 2, ty); g.fillStyle = '#e2577f'; g.fillText(t, W / 2, ty);
    var m = Math.min(500, g.measureText(t).width / 2 + 80); star(g, W / 2 - m, ty, 34, '#a8c9ff'); star(g, W / 2 + m, ty, 34, '#a8c9ff');
  } else [-190, 0, 190].forEach(function (d, i) { star(g, W / 2 + d, ty, i === 1 ? 62 : 46, i === 1 ? '#ff94b1' : '#a8c9ff'); });
  return new Promise(function (ok, no) { c.toBlob(function (b) { b ? ok(b) : no({ name: 'Blob' }); }, 'image/jpeg', .9); });
}

/* show, share, save */
var url = '';
function open(p) { cur = p; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(p.blob); $('photo').src = url; $('saveMsg').textContent = ''; show('done'); code(); send(); }
function code() {
  if (!cur) return; var on = cfg.qr && cfg.key; $('qrBox').style.display = on ? '' : 'none'; if (!on) return;
  var gone = cur.sent && Date.now() - cur.sentAt > 7 * 864e5; $('qr').innerHTML = '';
  if (!cur.sent || gone) { $('qrTitle').textContent = gone ? 'All done' : 'Almost ready'; $('qrMsg').textContent = gone ? 'This code has ended. The photo is still on this iPad.' : navigator.onLine === false ? 'No internet. Your photo is safe on this iPad.' : cur.fail ? 'Still trying. Your photo is safe on this iPad.' : 'Making your code…'; return; }
  var q = qrcode(0, 'M'); q.addData(new URL('get.html#' + cur.id, location.href.split('#')[0]).href); q.make();
  var n = q.getModuleCount(), s = 8, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = (n + 6) * s; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 3) * s, (y + 3) * s, s, s);
  c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR code for this photo'); $('qr').appendChild(c); $('qrTitle').textContent = 'Scan me!'; $('qrMsg').textContent = 'Use a phone camera to get your photo.';
}
function call(a, body) { body.key = cfg.key; return fetch(API + '?a=' + a, { method: 'POST', body: JSON.stringify(body) }).then(function (r) { if (!r.ok) throw r.status; return r.json(); }); }
function b64(blob) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.onerror = no; r.readAsDataURL(blob); }); }
var busy = false;
async function send() { // the photo on screen goes first, then any that are waiting
  if (busy || !cfg.qr || !cfg.key) return; busy = true;
  try {
    var list = (await all()).filter(function (p) { return !p.sent; }); if (cur && !cur.sent) list = [cur].concat(list.filter(function (p) { return p.id !== cur.id; }));
    for (var i = 0; i < list.length; i++) { var p = list[i]; if (!cfg.qr) break; try { await call('upload', { id: p.id, jpg: await b64(p.blob) }); p.sent = true; p.sentAt = Date.now(); p.fail = false; if (cur && cur.id === p.id) { cur = p; code(); } await put(p); } catch (e) { p.fail = true; if (cur && cur.id === p.id) { cur = p; code(); } break; } }
  } catch (e) {} busy = false;
}
setInterval(send, 15000); addEventListener('online', send);
$('save').onclick = function () {
  if (!cur) return; var name = 'Star Booth ' + new Date(cur.at).toISOString().slice(0, 10) + '.jpg', f = null; try { f = new File([cur.blob], name, { type: 'image/jpeg' }); } catch (e) {}
  if (f && navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f] }).catch(function () {}); else $('saveMsg').textContent = 'Press and hold the photo, then tap Save.';
};
function home() { run++; closeCam(); cur = null; $('msg').textContent = ''; show('home'); }
$('start').onclick = $('again').onclick = start; $('stop').onclick = $('back').onclick = $('albumBack').onclick = home;
var urls = [];
$('mine').onclick = async function () {
  urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls = []; $('grid').innerHTML = ''; show('album'); var a = []; try { a = await all(); } catch (e) {}
  if (!a.length) { var e = document.createElement('p'); e.textContent = 'No photos yet. Tap Home, then Start!'; $('grid').appendChild(e); }
  a.forEach(function (p, i) { var b = document.createElement('button'), im = document.createElement('img'), u = URL.createObjectURL(p.blob); urls.push(u); im.src = u; im.alt = 'Photo ' + (a.length - i); b.appendChild(im); b.onclick = function () { open(p); }; $('grid').appendChild(b); });
};
[].forEach.call(document.querySelectorAll('.lay'), function (b) { b.onclick = function () { cfg.n = +b.getAttribute('data-n'); keep(); lays(); }; });
function lays() { [].forEach.call(document.querySelectorAll('.lay'), function (b) { b.setAttribute('aria-checked', String(+b.getAttribute('data-n') === cfg.n)); }); } lays();

/* everything fits the screen, either way up */
function fit() {
  side(); var w = innerWidth, h = innerHeight, e = document.body.getAttribute('data-side'), tall = e === 'top' || e === 'bottom', ph = h - 210 - (tall ? 140 : 0), pw = Math.min(w - 60 - (tall ? 0 : 130), ph * R); $('frame').style.width = Math.round(pw) + 'px'; $('frame').style.height = Math.round(pw / R) + 'px';
  var up = h > w, sh = up ? h - ($('side').offsetHeight || 330) - 90 : h - 70, sw = up ? w - 60 : w - 450, iw = Math.min(sw, sh * W / H); $('photo').style.width = Math.round(iw) + 'px'; $('photo').style.height = Math.round(iw * H / W) + 'px';
}
addEventListener('resize', fit); addEventListener('orientationchange', function () { setTimeout(fit, 300); }); $('photo').onload = fit; fit();

/* grown-ups */
var holdT, wipeT = 0, g = $('grown');
function down(e) { e.preventDefault(); g.className = 'hold'; clearTimeout(holdT); holdT = setTimeout(function () { g.className = ''; settings(); }, 1500); } function up() { g.className = ''; clearTimeout(holdT); }
g.addEventListener('touchstart', down, { passive: false }); g.addEventListener('mousedown', down); ['touchend', 'touchcancel', 'mouseup', 'mouseleave'].forEach(function (t) { g.addEventListener(t, up); });
g.onkeydown = function (e) { if (e.key === 'Enter' && !e.repeat) down(e); }; g.onkeyup = up; g.oncontextmenu = function (e) { e.preventDefault(); };
function note() { $('qrNote').textContent = !cfg.key ? 'To use QR codes, open the private setup link on this iPad.' : cfg.qr ? 'Photos go online for 7 days. Anyone with a photo\'s QR code can see that photo.' : 'Photos stay on this iPad only.'; }
function settings() { $('words').value = cfg.words; $('qrOn').checked = cfg.qr && !!cfg.key; $('qrOn').disabled = !cfg.key; $('snd').checked = cfg.snd; $('wipeMsg').textContent = ''; $('wipe').textContent = 'Delete all photos'; wipeT = 0; note(); $('set').className = 'open'; $('close').focus(); }
$('words').oninput = function () { cfg.words = this.value; keep(); }; $('qrOn').onchange = function () { cfg.qr = this.checked; keep(); note(); send(); }; $('snd').onchange = function () { cfg.snd = this.checked; keep(); };
$('camSet').onclick = function () { $('set').className = ''; CamSide.ask(function (b) { cfg.camBase = b; keep(); fit(); }); };
$('close').onclick = function () { $('set').className = ''; };
$('wipe').onclick = async function () {
  if (Date.now() - wipeT > 5000) { wipeT = Date.now(); this.textContent = 'Tap again to delete them all'; $('wipeMsg').textContent = 'They will be gone from this iPad and from their QR codes.'; return; } wipeT = 0; this.textContent = 'Delete all photos';
  try { var a = await all(), ids = a.filter(function (p) { return p.sent && Date.now() - p.sentAt < 7 * 864e5; }).map(function (p) { return p.id; }); if (ids.length) await call('remove', { ids: ids }); await store('readwrite', function (s) { return s.clear(); }); $('wipeMsg').textContent = 'All photos are deleted.'; }
  catch (e) { $('wipeMsg').textContent = 'The online copies could not be deleted, so nothing was removed. Connect to the internet and try again.'; }
};
document.addEventListener('visibilitychange', function () { if (document.hidden && document.body.getAttribute('data-s') === 'cam') home(); else if (!document.hidden) send(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
send();
