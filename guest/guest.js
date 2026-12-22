const $ = id => document.getElementById(id), wait = ms => new Promise(r => setTimeout(r, ms));
const cfg = { secs: '3', mirror: true, sound: true, design: '', twins: {}, room: '', source: 'phone', event: '', host: '', key: '', auto: true, tagline: '', phone: '', email: '', link: '', cardSent: '', flash: null, reset: '60', ...JSON.parse(localStorage.guestBooth || localStorage.booth || '{}') };
const keep = () => localStorage.guestBooth = JSON.stringify(cfg);
const scr = () => document.body.dataset.screen, go = s => { document.body.dataset.screen = s; fit(); };
let tt; function toast(m) { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 7000); }
document.querySelectorAll('.close').forEach(b => b.onclick = () => b.closest('dialog').close());

/* iPhone link */
let pc, dc, relay, offerCode = '', offerId = '', made = 0, last = 0, waiting = null, stopScan, padStream, making;
const linked = () => dc?.readyState === 'open' && Date.now() - last < 7000;
const live = () => cfg.source === 'pad' ? !!padStream : linked() && !!$('video').videoWidth;
const tell = o => { if (dc?.readyState === 'open') dc.send(JSON.stringify(o)); };
function makeOffer(force) { // reuse an unanswered offer, so the code on screen stays valid
  if (making) return making;
  if (!force && offerCode && pc && !pc.remoteDescription && Date.now() - made < 300000) return Promise.resolve(offerCode);
  return making = (async () => {
    pc?.close(); const me = pc = newPC(), ch = dc = me.createDataChannel('booth'); ch.binaryType = 'arraybuffer';
    me.ontrack = e => { if (me !== pc || cfg.source !== 'phone') return; $('video').srcObject = e.streams[0] || new MediaStream([e.track]); $('video').play().catch(() => {}); };
    ch.onopen = () => { if (ch !== dc) return; last = Date.now(); shapeSent = ''; $('pair').close(); toast('iPhone connected'); sync(); }; ch.onmessage = e => { if (ch === dc) onMsg(e); };
    await me.setLocalDescription(await me.createOffer()); await gathered(me);
    offerCode = pack(me.localDescription.sdp); offerId = offerCode.split('~')[0]; made = Date.now(); return offerCode;
  })().finally(() => making = null);
}
async function takeAnswer(t, scanned) {
  const s = t.slice(3), id = s.split('~')[0];
  if (id !== offerId || pc.remoteDescription) { if (scanned && !linked()) { $('pairMsg').textContent = 'That code is from an earlier try. Scan the new code with the iPhone, then try again.'; showPair(); } return; }
  try { await pc.setRemoteDescription(unpack(s.slice(id.length + 1), 'answer')); } catch { return; }
  $('pairMsg').textContent = 'Connecting…'; const me = pc;
  setTimeout(() => { if (me === pc && dc.readyState !== 'open') { offerCode = ''; if ($('pair').open) { $('pairMsg').textContent = 'They could not reach each other. Check that this iPad is on the iPhone\'s hotspot, then scan the new code.'; showPair(true); } } }, 12000);
}
function joinRelay() { relay?.close(); relay = new Relay(cfg.room, 'booth', async m => {
  if (m.t === 'answer') takeAnswer(m.c);
  if (m.t === 'hello' && !linked() && cfg.source === 'phone') relay.send({ t: 'offer', c: await makeOffer() }); }); }
async function onMsg(e) {
  last = Date.now();
  if (typeof e.data !== 'string') { if (!waiting?.size) return; waiting.parts.push(e.data); waiting.got += e.data.byteLength; if (waiting.got >= waiting.size) { const w = waiting; waiting = null; w.ok(new Blob(w.parts, { type: 'image/jpeg' })); } return; }
  const m = JSON.parse(e.data);
  if (m.t === 'sdp') { await pc.setRemoteDescription(m.d); await pc.setLocalDescription(await pc.createAnswer()); tell({ t: 'sdp', d: pc.localDescription }); }
  if (m.t === 'photo' && waiting?.n === m.n) { Object.assign(waiting, { size: m.size, parts: [], got: 0 }); $('flash').classList.remove('hold'); }
  if (m.t === 'info') { $('torchRow').hidden = !m.torch; $('lensRow').hidden = m.cams.length < 2; $('lens').replaceChildren(...m.cams.map(([id, n]) => new Option(n, id))); $('lens').value = m.lens; }
}
const flashOn = () => cfg.flash ?? true; // this iPad always faces the guests
let shotId = 0;
async function phonePhoto() {
  const n = ++shotId, blob = await new Promise((ok, no) => { waiting = { n, ok }; tell({ t: 'shoot', n, a: spot() }); const t0 = Date.now(), iv = setInterval(() => { if (waiting?.n !== n) return clearInterval(iv); if (!linked() || Date.now() - t0 > 20000) { clearInterval(iv); waiting = null; no(new Error('phone')); } }, 300); });
  const b = await createImageBitmap(blob), c = canvas(b.width, b.height); c.getContext('2d').drawImage(b, 0, 0); b.close(); return c;
}
async function showPair(fresh) {
  if (!$('pair').open) $('pair').showModal();
  const code = await makeOffer(fresh); drawQR($('qr'), `${new URL('../camera.html', location.href.split('#')[0])}#c1.${cfg.room}.${code}`);
}
async function pair() {
  $('settings').close(); cfg.source = 'phone'; cfg.room ||= newKey(); keep(); stopPad(); $('pairMsg').textContent = ''; $('scanBox').hidden = true; $('qr').hidden = false; $('scanBtn').hidden = false;
  if (!relay) joinRelay(); if (linked()) { tell({ t: 'bye' }); dc.close(); } showPair(true);
}
$('pairBtn').onclick = $('repair').onclick = pair;
let scanStream; const endScan = () => { stopScan?.(); scanStream?.getTracks().forEach(t => t.stop()); scanStream = null; $('scanBox').hidden = true; $('qr').hidden = false; $('scanBtn').hidden = false; };
$('scanBtn').onclick = async () => {
  try { scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } } }); } catch { $('pairMsg').textContent = 'Allow camera access so this iPad can read the code on the iPhone.'; return; }
  $('scanVideo').srcObject = scanStream; $('scanVideo').play().catch(() => {}); $('scanBox').hidden = false; $('qr').hidden = true; $('scanBtn').hidden = true; $('pairMsg').textContent = 'After the iPhone has read this iPad\'s code, hold the iPhone\'s screen up to this iPad\'s front camera.';
  stopScan = scanner($('scanVideo'), 'a1.', t => { endScan(); takeAnswer(t, true); });
};
$('pairClose').onclick = () => $('pair').close(); $('pair').onclose = endScan;

/* this iPad's own camera */
function stopPad() { padStream?.getTracks().forEach(t => t.stop()); padStream = null; if (cfg.source === 'phone' && !linked()) $('video').srcObject = null; }
async function usePad() {
  $('settings').close(); cfg.source = 'pad'; keep(); stopPad();
  try { padStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } } }); $('video').srcObject = padStream; $('video').play().catch(() => {}); }
  catch { toast('The camera did not open. Allow camera access when asked, then try again.'); } sync();
}
$('padBtn').onclick = $('usePad').onclick = usePad;
// with the iPad's own camera, the arrow points at the camera itself, and follows when the iPad is turned
function side() { const on = cfg.source === 'pad', e = on ? CamSide.edge(cfg.camBase) : ''; document.body.classList.toggle('camside', on); if (document.body.dataset.side !== e) { document.body.dataset.side = e; if (typeof fit === 'function') fit(); } }
addEventListener('resize', side); addEventListener('orientationchange', () => setTimeout(side, 300));
$('camSet').onclick = () => { $('settings').close(); CamSide.ask(b => { cfg.camBase = b; keep(); side(); toast('Saved. The arrow will point there, whichever way you turn this iPad.'); }); };

// tell the iPhone which shape the next photo will be, so it frames and takes exactly that
let shapeSent = '';
const spot = () => { const s = cur?.slots.find(s => s.shot === shotNow); return s ? +(s.w / s.h).toFixed(3) : 0; };
function sendShape() { const a = spot(); if (a && linked() && String(a) !== shapeSent) { tell({ t: 'shape', a }); shapeSent = String(a); } }
let was = null;
function sync() {
  sendShape();
  const on = live(), have = cfg.source === 'pad' ? on : linked();
  $('cam').hidden = !on && scr() !== 'shoot'; $('nocam').hidden = on || scr() !== 'home'; $('start').disabled = !on || !cur;
  $('nocamTitle').textContent = cfg.source === 'phone' && cfg.room ? (have ? 'Starting the picture…' : 'Waiting for the iPhone') : 'Connect your iPhone';
  const paired = cfg.source === 'phone' && cfg.room; $('pairBtn').hidden = $('padBtn').hidden = !!paired;
  $('why').textContent = paired ? 'One moment. The camera is getting ready.' : 'The iPhone takes the photos. Guests use this iPad to start and to get their QR code.';
  $('status').hidden = cfg.source !== 'phone' || !on; $('status').textContent = 'iPhone connected';
  $('video').classList.toggle('mirror', cfg.mirror);
  $('noQR').hidden = !!cfg.key || !BOOTH_API || scr() !== 'home';
  if (on !== was) { was = on; fit(); }
}
let lost = true;
setInterval(() => { tell({ t: 'ping' }); const l = linked(); if (!l && !lost && cfg.source === 'phone') { waiting = null; relay?.send({ t: 'here' }); } lost = !l; sync(); }, 2000);
document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (cfg.source === 'pad') { const t = padStream?.getVideoTracks()[0]; if (!t || t.readyState !== 'live' || t.muted) usePad(); } else { $('video').play().catch(() => {}); if (!linked() && relay) { relay.listen(); relay.send({ t: 'here' }); } } });

/* designs */
let list = [], cur = null, shotNow = 0;
function fit() {
  const v = $('video'), s = cur?.slots.find(s => s.shot === shotNow), pad = innerWidth < 700 ? 12 : 26, a = s ? s.w / s.h : (v.videoWidth / v.videoHeight || 4 / 3);
  const F = scr() === 'shoot' ? $('filling') : null, tall = innerHeight > innerWidth; // the design preview shares the room during a shoot
  const W = $('stage').clientWidth - (F && !tall ? F.offsetWidth : 0) - pad * 2, H = $('stage').clientHeight - (F && tall ? F.offsetHeight : 0) - pad * 2, w = Math.min(W, H * a); $('cam').style.width = w + 'px'; $('cam').style.height = w / a + 'px';
}
addEventListener('resize', fit); new ResizeObserver(() => fit()).observe($('stage')); $('video').addEventListener('loadedmetadata', () => { fit(); sync(); }); $('video').addEventListener('resize', fit);
const thumbOf = d => compose(d, [], null, 420).toDataURL('image/png');
async function loadDesigns() {
  list = await store.all('designs');
  if (!list.length && !localStorage.seeded) {
    for (const n of ['postcard', 'two-strips', 'classic-strip']) try { const data = await (await fetch(`designs/${n}.png`)).arrayBuffer(), d = await readDesign(n, data); await store.put('designs', { id: n, name: n.replace('-', ' '), data, thumb: thumbOf(d), shots: d.shots, time: Date.now() }); } catch (e) { console.error(e); }
    localStorage.seeded = 1; list = await store.all('designs');
  }
  const old = list.find(d => d.id === 'classic-strip'); // the starter strip now carries the LapitBooth name
  if (old && old.brand !== 1) try { const data = await (await fetch('designs/classic-strip.png')).arrayBuffer(), d = await readDesign('classic strip', data); Object.assign(old, { data, thumb: thumbOf(d), shots: d.shots, brand: 1 }); await store.put('designs', old); } catch (e) { console.error(e); }
  list.sort((a, b) => b.time - a.time); if (cfg.lock) { cfg.design = cfg.lock; delete cfg.lock; keep(); }
  await pick(list.find(d => d.id === cfg.design) || list[0]);
}
async function pick(row) {
  cur = null; if (row) { cur = await readDesign(row.name, row.data); cur.id = row.id; if (cur.canTwin && row.id in cfg.twins) setTwin(cur, cfg.twins[row.id]); cfg.design = row.id; keep(); }
  shotNow = 0; $('twinRow').hidden = !cur?.canTwin; $('twin').checked = !!cur?.twin; drawDesigns(); fit(); sync();
}
// The event is the headline; with no event name, the logo is.
function title() { const e = cfg.event; $('homeTitle').textContent = e || 'LapitBooth'; $('signName').textContent = e; document.body.classList.toggle('noevent', !e); $('homeTitle').classList.toggle('long', e.length > 22); fit(); }
function drawDesigns() {
  title();
  $('designs').replaceChildren(...list.map(d => {
    const card = document.createElement('div'), b = document.createElement('button'), p = document.createElement('p'), n = document.createElement('span'), x = document.createElement('button'), i = new Image();
    card.className = 'card'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', d.id === cur?.id); b.setAttribute('aria-label', d.name); i.src = d.thumb; i.alt = ''; b.append(i); b.onclick = () => pick(d);
    n.textContent = `${d.shots} photo${d.shots > 1 ? 's' : ''}`; x.className = 'x'; x.textContent = 'Remove'; x.setAttribute('aria-label', 'Remove ' + d.name);
    x.onclick = async () => { if (x.textContent === 'Remove') { x.textContent = 'Sure?'; setTimeout(() => x.textContent = 'Remove', 3000); return; } await store.del('designs', d.id); list = list.filter(q => q !== d); if (cur?.id === d.id) pick(list[0]); else drawDesigns(); };
    p.append(n, x); card.append(b, p); return card;
  }));
  if (!list.length) $('designs').textContent = 'No designs yet. Add an image you made in Canva.';
}
$('twin').onchange = async () => { cfg.twins[cur.id] = $('twin').checked; keep(); setTwin(cur, $('twin').checked); const row = list.find(d => d.id === cur.id); row.shots = cur.shots; row.thumb = thumbOf(cur); await store.put('designs', row); drawDesigns(); fit(); };
$('add').onclick = () => $('file').click();
$('file').onchange = async () => {
  let lastRow; for (const f of [...$('file').files]) try {
    const data = await f.arrayBuffer(), d = await readDesign(f.name, data);
    if (!d.slots.length) { toast(`No photo spots found in ${f.name}. In Canva, add shapes colored #00FF00 where the photos go, then download it again.`); continue; }
    lastRow = { id: crypto.randomUUID(), name: f.name, data, thumb: thumbOf(d), shots: d.shots, time: Date.now() }; await store.put('designs', lastRow); list.unshift(lastRow);
  } catch (e) { console.error(e); toast(`${f.name} could not be opened. Download it from Canva again as PNG.`); }
  $('file').value = ''; if (lastRow) { await pick(lastRow); $('designs').scrollTop = 0; }
};

/* shooting */
let shots = [], run = 0, photo = null, audio;
function beep(f, len = .12) { if (!cfg.sound || !audio) return; const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime; o.frequency.value = f; g.gain.setValueAtTime(.2, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len); }
const replay = (el, c) => { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); };
async function shoot(todo) {
  const me = ++run; $('toast').hidden = true; document.body.classList.toggle('lit', flashOn()); document.body.classList.add('lookup'); side(); go('shoot'); sync();
  for (const i of todo) {
    shotNow = i; fit(); sendShape(); $('filling').replaceChildren(compose(cur, shots, null, 1000));
    for (let ok = false; !ok;) {
      while (!live()) { $('shotno').textContent = 'Waiting for the iPhone…'; await wait(400); if (me !== run) return; }
      $('shotno').textContent = `Photo ${i + 1} of ${cur.shots}`;
      for (let n = +cfg.secs; n > 0; n--) { $('count').textContent = n; replay($('count'), 'pop'); beep(n === 1 ? 880 : 620); await wait(1000); if (me !== run) return; }
      $('count').textContent = '';
      try {
        // the white screen comes on first, so the camera has time to adjust to the light
        if (flashOn()) { $('flash').classList.add('hold'); await wait(700); if (me !== run) return; }
        if (cfg.source === 'pad') { const v = $('video'), c = canvas(v.videoWidth, v.videoHeight); c.getContext('2d').drawImage(v, 0, 0); shots[i] = c; $('flash').classList.remove('hold'); }
        else { const p = phonePhoto(); if (!flashOn()) replay($('flash'), 'go'); beep(1400, .08); $('shotno').textContent = 'Getting the photo…'; const c = await p; if (me !== run) return; shots[i] = c; }
        ok = true;
      } catch { $('flash').classList.remove('hold'); if (me !== run) return; toast('That photo did not arrive. Taking it again.'); }
    }
    $('shotno').textContent = ''; $('filling').replaceChildren(compose(cur, shots, null, 1000)); await wait(700); if (me !== run) return;
  }
  review();
}
$('start').onclick = () => { audio ??= new AudioContext(); audio.resume(); shots = []; const t = new Date(), z = n => String(n).padStart(2, '0');
  photo = { id: crypto.randomUUID(), time: +t, name: `LapitBooth ${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())} ${z(t.getHours())}.${z(t.getMinutes())}.${z(t.getSeconds())}.jpg` }; shoot([...Array(cur.shots).keys()]); };
$('cancel').onclick = () => { run++; waiting = null; $('count').textContent = $('shotno').textContent = ''; $('flash').classList.remove('hold'); shotNow = 0; home(); };

/* review */
const jpg = (c, q = .93) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('blob')), 'image/jpeg', q));
function forPrint(c) { // thin strips go two to a sheet
  if (c.width / c.height >= .45) return c; const o = canvas(1200, 1800), g = o.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1200, 1800); const k = Math.min(600 / c.width, 1800 / c.height), w = c.width * k, h = c.height * k;
  for (const x of [0, 600]) g.drawImage(c, x + (600 - w) / 2, (1800 - h) / 2, w, h); return o;
}
let guestId = '', full, saving = Promise.resolve(), tickT;
const guestUrl = id => `${new URL('../get.html', location.href.split('#')[0])}#${id}`;
const note = t => { $('guestMsg').textContent = t; $('rmsg').textContent = t; };
function home() { clearInterval(tickT); shots = []; full = null; shotNow = 0; guestId = ''; for (const i of ['result', 'rqr', 'filling']) $(i).replaceChildren(); go('home'); sync(); }
function review() { // the finished photo, with the code to save it right beside it
  clearInterval(tickT); go('review'); sync(); $('filling').replaceChildren();
  full = compose(cur, shots); $('result').replaceChildren(full); $('tick').textContent = ''; $('again').disabled = true;
  const mine = full, p = photo, on = !!(cfg.key && BOOTH_API); guestId = on ? p.id : '';
  $('takeTitle').textContent = on ? 'Scan to save your photo' : 'Looking good!'; $('rqr').hidden = !on; $('setQR').hidden = on;
  if (on) { drawQR($('rqr'), guestUrl(p.id)); note('Uploading…'); } else note('Ask our staff for your photo.');
  saving = saving.then(async () => { if (mine !== full) return;
    let b; try { b = await jpg(mine); const th = canvas(240, Math.round(240 * mine.height / mine.width)); th.getContext('2d').drawImage(mine, 0, 0, th.width, th.height);
      await store.put('photos', { ...p, data: await b.arrayBuffer(), thumb: th.toDataURL('image/jpeg', .8), saved: false }); }
    catch (e) { console.error(e); toast('This photo was not saved on the iPad. Staff: check the iPad\'s storage.'); }
    if (on && b) await upload(p.id, b); if (mine === full) $('again').disabled = false; });
  let left = +cfg.reset; tickT = setInterval(() => { if (document.querySelector('dialog[open]')) return; if (--left <= 0) return home(); if (left <= 20) $('tick').textContent = `Next guest in ${left}`; }, 1000);
}
$('done').onclick = home;
$('again').onclick = () => { clearInterval(tickT); shots = []; shoot([...Array(cur.shots).keys()]); }; // same code, so the new photo replaces the old one
async function shareFiles(files) {
  if (navigator.canShare?.({ files })) { try { await navigator.share({ files }); return true; } catch (e) { if (e.name !== 'AbortError') toast('The Share menu did not open. Tap once more.'); return false; } }
  for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); } return true;
}

/* gallery */
let rows = [], open1, sheet;
const asFile = r => new File([r.data], r.name, { type: 'image/jpeg' });
async function gallery() {
  rows = (await store.all('photos')).sort((a, b) => b.time - a.time); const n = rows.filter(r => !r.saved).length;
  $('galMsg').textContent = rows.length ? 'Save them to the Photos app after each event, so you have a second copy.' : 'Photos you take will show up here.'; $('saveNew').hidden = !n; $('saveNew').textContent = n > 20 ? `Save the next 20 of ${n} new photos` : `Save ${n} new photo${n > 1 ? 's' : ''}`;
  $('grid').replaceChildren(...rows.map(r => { const b = document.createElement('button'), i = new Image(); i.src = r.thumb; i.alt = r.name; i.loading = 'lazy'; b.append(i); b.onclick = () => { open1 = r; sheet = null; createImageBitmap(asFile(r)).then(async m => { const c = canvas(m.width, m.height); c.getContext('2d').drawImage(m, 0, 0); const p = forPrint(c); if (p !== c && open1 === r) sheet = new File([await jpg(p)], r.name, { type: 'image/jpeg' }); }); const im = new Image(); im.src = URL.createObjectURL(asFile(r)); im.onload = () => URL.revokeObjectURL(im.src); im.alt = r.name; $('oneImg').replaceChildren(im); $('oneSend').hidden = !BOOTH_API; $('oneDel').textContent = 'Delete'; $('one').showModal(); }; return b; }));
}
$('galleryBtn').onclick = async () => { await gallery(); $('gallery').showModal(); };
$('saveNew').onclick = async () => { const b = rows.filter(r => !r.saved).slice(-20); if (await shareFiles(b.map(asFile))) { for (const r of b) await store.put('photos', { ...r, saved: true }); gallery(); } };
$('oneShare').onclick = () => shareFiles([asFile(open1)]); $('onePrint').onclick = () => shareFiles([sheet || asFile(open1)]); $('oneSend').onclick = () => { $('one').close(); sendGuest(open1.id, new Blob([open1.data])); };
$('oneDel').onclick = async () => { if ($('oneDel').textContent === 'Delete') { $('oneDel').textContent = 'Tap again to delete'; return; } await store.del('photos', open1.id); $('one').close(); gallery(); };

/* online photos: only photos you choose to send are uploaded, and they wait here if there is no signal */
const api = (a, opt = {}, q = '') => fetch(`${BOOTH_API}?a=${a}${q}`, { method: 'POST', ...opt, headers: { 'x-booth-key': cfg.key, ...opt.headers } });
let pushing = false;
let queued = null;
async function sendGuest(id, blob) {
  if (!cfg.key) { queued = [id, blob]; onlineUI(); $('onlineMsg').textContent = 'Fill in your business name, then tap Turn on. The QR code for this photo shows right after.'; $('settings').showModal(); $('onlineSet').scrollIntoView({ block: 'center' }); return; }
  guestId = id; drawQR($('guestQr'), guestUrl(id)); note('Uploading…'); $('guest').showModal(); upload(id, blob);
}
async function upload(id, blob) { // also called when a sent photo is retaken or its look changes, so the guest gets the latest one
  try {
    const b = await createImageBitmap(blob), k = Math.min(1, 1800 / Math.max(b.width, b.height)), c = canvas(Math.round(b.width * k), Math.round(b.height * k)); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close();
    await store.put('uploads', { id, data: await (await jpg(c, .86)).arrayBuffer(), event: cfg.event, host: cfg.host, time: Date.now() }); push();
  } catch (e) { console.error(e); note('This photo could not be prepared. Try sending it again.'); }
}
async function push() {
  if (pushing || !cfg.key || !BOOTH_API) return; pushing = true;
  try {
    const card = JSON.stringify({ host: cfg.host, tagline: cfg.tagline, phone: cfg.phone, email: cfg.email, link: cfg.link });
    if (card !== cfg.cardSent) { const r = await api('card', { body: card }); if (r.ok) { cfg.cardSent = card; keep(); } }
    for (const u of (await store.all('uploads')).sort((a, b) => a.time - b.time)) {
    const r = await api('upload', { body: u.data, headers: { 'content-type': 'image/jpeg' }, signal: AbortSignal.timeout?.(60000) }, `&id=${u.id}&event=${encodeURIComponent(u.event)}&host=${encodeURIComponent(u.host)}`);
    if (r.status === 401) { if (u.id === guestId) note('The online service did not accept this booth. Check the booth key in Settings.'); break; }
    if (!r.ok) throw new Error(r.status); const now = await store.get('uploads', u.id); if (now?.time === u.time) await store.del('uploads', u.id);
    if (u.id === guestId) note('Ready. Scan it with your phone camera.');
  } } catch { if ($('guest').open || scr() === 'review') note('Weak signal. You can still scan it now. The photo appears once the upload finishes.'); }
  pushing = false;
}
setInterval(push, 20000); addEventListener('online', push);
function onlineUI() { $('onlineSet').hidden = !BOOTH_API; $('onlineOn').hidden = $('keyRow').hidden = !!cfg.key; $('leads').hidden = $('copyKey').hidden = !cfg.key; $('onlineMsg').textContent = cfg.key ? 'On. Photos with a guest code go online and are deleted after 30 days.' : 'Guests scan a code and save their photo. They can leave their details if they want to book you.'; }
$('onlineOn').onclick = async () => {
  const typed = $('keyIn').value.trim(), say = m => { $('onlineMsg').textContent = m; };
  if (!typed && !cfg.host) return say('New here? Add your business name first. If you already use the other booth app, paste its booth key instead.');
  say('Turning on…'); $('onlineOn').disabled = true;
  try {
    const k = typed || newKey() + newKey(), r = await api('claim', { headers: { 'x-booth-key': k } });
    if (r.ok) {
      const card = (await r.json()).card || {}; // bring over the saved business card, never replace it with blanks
      for (const f of ['host', 'tagline', 'phone', 'email', 'link']) if (!cfg[f] && card[f]) { cfg[f] = card[f]; $(f).value = card[f]; }
      cfg.key = k; $('keyIn').value = ''; keep(); onlineUI(); sync();
      if (queued) { const q = queued; $('settings').close(); sendGuest(...q); } else if (scr() === 'review' && full) { $('settings').close(); review(); } else say('QR codes are on. Every guest gets one after their photo.');
    } else if (r.status === 409 || r.status === 400) { say(typed ? 'That key does not match. In the other booth app, open Settings and tap Copy booth key, then paste it again.' : 'The other booth app already set this up. Open it, go to Settings, tap Copy booth key, then paste it in the box above.'); if (!typed) $('keyRow').scrollIntoView({ block: 'center' }); }
    else throw 0;
  } catch { say('Could not reach the online service. Check the signal and try again.'); }
  $('onlineOn').disabled = false;
};
$('copyKey').onclick = async () => { try { await navigator.clipboard.writeText(cfg.key); $('onlineMsg').textContent = 'Copied. Keep this key private.'; } catch { toast('Copying was blocked. Try again.'); } };
let csv; $('leads').onclick = async () => {
  if (csv) { shareFiles([csv]); csv = null; $('leads').textContent = 'Get leads list'; return; }
  try { const r = await api('leads'); if (!r.ok) throw 0; const L = await r.json(), q = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    if (!L.length) { $('onlineMsg').textContent = 'No leads yet.'; return; }
    csv = new File(['\ufeff' + [['Date', 'Event', 'Name', 'Contact', 'OK to message'], ...L.map(l => [new Date(l.created_at).toLocaleString(), l.event, l.name, l.contact, l.marketing ? 'Yes' : 'No'])].map(r => r.map(q).join(',')).join('\r\n')], 'photobooth leads.csv', { type: 'text/csv' });
    $('leads').textContent = `Save ${L.length} lead${L.length > 1 ? 's' : ''}`; } catch { $('onlineMsg').textContent = 'Could not get the list. Check the signal and try again.'; }
};

/* settings */
$('settings').addEventListener('close', () => queued = null);
$('secs').value = cfg.secs; $('secs').onchange = () => { cfg.secs = $('secs').value; keep(); };
for (const k of ['mirror', 'sound']) { $(k).checked = cfg[k]; $(k).onchange = () => { cfg[k] = $(k).checked; keep(); sync(); }; }
for (const k of ['event', 'host', 'tagline', 'phone', 'email', 'link']) { $(k).value = cfg[k]; $(k).oninput = () => { cfg[k] = $(k).value.trim(); keep(); if (k === 'event') title(); }; }
$('link').onchange = () => { if (cfg.link && !/^https?:\/\//i.test(cfg.link)) { cfg.link = 'https://' + cfg.link; $('link').value = cfg.link; keep(); } };
$('settings').addEventListener('close', push);
$('preview').onclick = () => { $('peekFrame').src = 'get.html?' + Date.now() + '#preview'; $('peek').showModal(); };
$('lens').onchange = () => tell({ t: 'lens', id: $('lens').value }); $('torch').onchange = () => tell({ t: 'torch', on: $('torch').checked });
$('screenFlash').onchange = () => { cfg.flash = $('screenFlash').checked; keep(); };
const onHome = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
$('homeBtn').onclick = () => $('addHome').showModal();
// full screen, where the browser offers it
const root = document.documentElement, fullNow = () => !!(document.fullscreenElement || document.webkitFullscreenElement), canFull = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const fullUI = () => { $('fullBtn').hidden = !canFull || fullNow(); $('leaveFull').hidden = !fullNow(); $('homeBtn').hidden = onHome || fullNow(); setTimeout(fit, 300); };
$('fullBtn').onclick = async () => { try { await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen()); } catch { toast('Full screen did not open here. Open the booth from its Home Screen icon instead.'); } };
$('leaveFull').onclick = () => { $('settings').close(); (document.exitFullscreen || document.webkitExitFullscreen).call(document); };
for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, fullUI); fullUI();
const openStaff = () => { $('screenFlash').checked = flashOn(); onlineUI(); $('settings').showModal(); };
const setupQR = () => { openStaff(); $('onlineSet').scrollIntoView({ block: 'start' }); };
$('setQR').onclick = $('noQR').onclick = setupQR;
let holdT; const letGo = () => { clearTimeout(holdT); $('staff').classList.remove('holding'); };
$('staff').addEventListener('pointerdown', () => { $('staff').classList.add('holding'); holdT = setTimeout(() => { letGo(); openStaff(); }, 1500); });
for (const e of ['pointerup', 'pointerleave', 'pointercancel']) $('staff').addEventListener(e, letGo);
$('staff').addEventListener('contextmenu', e => e.preventDefault()); $('staff').addEventListener('keydown', e => { if (e.key === 'Enter') openStaff(); });
$('settings').addEventListener('close', () => drawDesigns());
$('reset').value = cfg.reset; $('reset').onchange = () => { cfg.reset = $('reset').value; keep(); };
$('help2').onclick = () => $('help').showModal();
document.fonts.load('600 20px Bricolage').catch(() => {}).then(loadDesigns).catch(e => { console.error(e); toast('Designs could not be loaded. Close the app and open it again.'); });
if (cfg.source === 'pad') usePad(); else if (cfg.room) { joinRelay(); relay.send({ t: 'here' }); } sync(); push();
