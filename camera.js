const $ = id => document.getElementById(id), onHome = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
let stream, pc, dc, relay, key = localStorage.camKey || '', stopScan, last = 0, backoff = 3000, helloT, lens = localStorage.lens || '';
function say(state, title, msg) { document.body.dataset.state = state; $('title').textContent = title; $('msg').textContent = msg; $('go').hidden = state !== 'intro'; $('homeBtn').hidden = onHome || state !== 'intro'; $('again').hidden = !['wait', 'on'].includes(state); if (state !== 'answer') $('qr').hidden = true; frame(); }
// Match the photo spot on the iPad: show only that part of the picture, and take only that part.
let shape = 0;
function frame() {
  const v = $('video'), on = shape && document.body.dataset.state === 'on' && v.videoWidth; document.body.classList.toggle('shaped', !!on); $('frame').hidden = !on;
  if (!on) { v.removeAttribute('style'); return; }
  const p = $('panel').getBoundingClientRect(), side = innerWidth > innerHeight, m = 14, W = (side ? p.left : innerWidth) - m * 2, H = (side ? innerHeight : p.top) - m * 2;
  const w = Math.min(W, H * shape), h = w / shape, css = `left:${m + (W - w) / 2}px;top:${m + (H - h) / 2}px;width:${w}px;height:${h}px`;
  v.style.cssText = css + ';right:auto;bottom:auto'; $('frame').style.cssText = css;
  const used = a => Math.min(a / shape, shape / a), now = v.videoWidth / v.videoHeight;
  $('msg').textContent = used(1 / now) > used(now) + .1 ? `Turn the iPhone ${now > 1 ? 'upright' : 'sideways'} to fit more people in this design.` : 'This is exactly what the photo will show. Keep this screen open.';
}
addEventListener('resize', frame);
const connected = () => dc?.readyState === 'open' && Date.now() - last < 7000;

async function openCam() {
  stream?.getTracks().forEach(t => t.stop());
  const size = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { ...size, ...(lens ? { deviceId: { exact: lens } } : { facingMode: { ideal: 'environment' } }) }, audio: false }); }
  catch (e) { if (lens) { lens = ''; delete localStorage.lens; return openCam(); }
    say('intro', 'The camera did not open', e.name === 'NotAllowedError' ? 'Allow camera access when asked. If it was turned off, open Settings, Apps, Safari, Camera and choose Ask or Allow.' : 'Close other apps that use the camera, then try again.'); return false; }
  $('video').srcObject = stream; await $('video').play().catch(() => {});
  const t = stream.getVideoTracks()[0]; pc?.getSenders().find(s => s.track?.kind === 'video')?.replaceTrack(t); return true;
}
$('go').onclick = async () => { if (await openCam()) begin(); };
function begin() {
  if (location.hash.startsWith('#c1.')) { const t = location.hash.slice(1); history.replaceState(null, '', location.pathname); return answerScan(t); }
  if (key) { joinRelay(); say('wait', 'Looking for the iPad', 'Open Photobooth on the iPad. If they don\'t connect, scan the code again.'); hello(); } else scan();
}
function scan() { clearTimeout(helloT); stopScan?.(); say('scan', 'Point at the code on the iPad', 'On the iPad, tap Connect iPhone.'); stopScan = scanner($('video'), 'c1.', answerScan); }
$('again').onclick = scan;
function joinRelay() { relay?.close(); relay = new Relay(key, 'phone', async m => {
  if (m.t === 'offer' && !connected()) {
    const id = m.c.split('~')[0], age = Date.now() - ans.at; // never restart a connection that is still being made
    if (id === ans.id && age < 15000) { if (ans.code) relay.send({ t: 'answer', c: ans.code }); return; }
    if (age < 12000) return;
    try { relay.send({ t: 'answer', c: await answer(m.c) }); } catch {}
  }
  if (m.t === 'here' && !connected()) { backoff = 3000; hello(); } }); }
let ans = { at: 0 };
function hello() { clearTimeout(helloT); if (connected() || !key) return; if (Date.now() - ans.at < 12000) { helloT = setTimeout(hello, 3000); return; } relay?.send({ t: 'hello' }); helloT = setTimeout(hello, backoff); backoff = Math.min(backoff * 2, 60000); }

async function answerScan(t) {
  stopScan?.(); clearTimeout(helloT);
  const [, k, ...rest] = t.split('.');
  try {
    if (k !== key || !relay) { key = k; localStorage.camKey = k; joinRelay(); }
    const a = await answer(rest.join('.')); drawQR($('qr'), a); $('qr').hidden = false;
    say('answer', 'Connecting…', 'If this takes more than a few seconds, tap "No internet?" on the iPad and show it this code.'); $('again').hidden = false;
    const mine = ans, sent = await relay.send({ t: 'answer', c: a });
    if (ans !== mine || connected()) return;
    if (!sent) $('msg').textContent = 'This iPhone has no internet right now. Tap "No internet?" on the iPad and show it this code.';
    helloT = setTimeout(hello, 15000); // if this code did not work, ask the iPad for a new one
  } catch { say('wait', 'That code did not work', 'Tap Connect iPhone on the iPad again for a fresh code.'); }
}
async function answer(offer) {
  const my = ans = { id: offer.split('~')[0], at: Date.now() };
  pc?.close(); const me = pc = newPC(); dc = null;
  me.ondatachannel = e => { dc = e.channel; dc.binaryType = 'arraybuffer'; dc.onopen = ready; if (dc.readyState === 'open') ready(); dc.onmessage = onMsg; };
  await me.setRemoteDescription(unpack(offer, 'offer')); await me.setLocalDescription(await me.createAnswer()); await gathered(me);
  return my.code = `a1.${my.id}~${pack(me.localDescription.sdp)}`;
}
const tell = o => { if (dc?.readyState === 'open') dc.send(JSON.stringify(o)); };
async function ready() {
  if (dc.started) return; dc.started = true; last = Date.now(); clearTimeout(helloT); backoff = 3000; shape = 0; // the other iPad version sends no shape and gets the full picture
  say('on', 'Connected', 'Point this at your guests and keep this screen open.');
  const s = pc.addTrack(stream.getVideoTracks()[0], stream), p = s.getParameters();
  if (p.encodings?.[0]) { Object.assign(p.encodings[0], { maxBitrate: 2500000, scaleResolutionDownBy: 2, maxFramerate: 24 }); s.setParameters(p).catch(() => {}); }
  await pc.setLocalDescription(await pc.createOffer()); tell({ t: 'sdp', d: pc.localDescription }); info();
}
async function info() {
  const t = stream.getVideoTracks()[0], cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  tell({ t: 'info', torch: !!t.getCapabilities?.().torch, lens: t.getSettings().deviceId, cams: cams.map((c, i) => [c.deviceId, c.label || `Camera ${i + 1}`]) });
}
async function onMsg(e) {
  last = Date.now(); const m = JSON.parse(e.data);
  if (m.t === 'ping') tell({ t: 'pong' });
  if (m.t === 'sdp') pc.setRemoteDescription(m.d);
  if (m.t === 'torch') stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: m.on }] }).catch(() => {});
  if (m.t === 'lens') { lens = m.id; localStorage.lens = lens; await openCam(); info(); }
  if (m.t === 'shape' && m.a > .1 && m.a < 10) { shape = m.a; frame(); }
  if (m.t === 'shoot') shoot(m.n, m.a);
}
async function shoot(n, a) {
  const v = $('video'), c = document.createElement('canvas'), out = dc; const vw = v.videoWidth, vh = v.videoHeight, w = a ? Math.min(vw, Math.round(vh * a)) : vw, h = a ? Math.min(vh, Math.round(vw / a)) : vh;
  c.width = w; c.height = h; c.getContext('2d').drawImage(v, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, w, h);
  $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go');
  const b = await (await new Promise(r => c.toBlob(r, 'image/jpeg', .93))).arrayBuffer();
  tell({ t: 'photo', n, size: b.byteLength }); out.bufferedAmountLowThreshold = 262144;
  try { for (let i = 0; i < b.byteLength; i += 16384) {
    if (out.bufferedAmount > 1048576) await new Promise((r, x) => { out.addEventListener('bufferedamountlow', r, { once: true }); out.addEventListener('close', x, { once: true }); });
    out.send(b.slice(i, i + 16384));
  } } catch {}
}
let wasOn = false;
setInterval(() => { const c = connected(); if (wasOn && !c) { say('wait', 'Connection lost', 'Reconnecting. Stay close to the iPad.'); backoff = 3000; hello(); } wasOn = c; }, 1500);
document.addEventListener('visibilitychange', async () => { if (document.hidden || !stream) return;
  const t = stream.getVideoTracks()[0]; if (t.readyState !== 'live' || t.muted) await openCam(); else $('video').play().catch(() => {});
  if (!connected() && key) { relay?.listen?.(); backoff = 3000; hello(); } });
if (key || location.hash.startsWith('#c1.')) $('msg').textContent = 'Turn on Personal Hotspot, then open the camera. It will look for your iPad.';
$('video').addEventListener('resize', frame); $('video').addEventListener('loadedmetadata', frame);
$('homeBtn').hidden = onHome; $('homeBtn').onclick = () => $('addHome').showModal(); $('homeClose').onclick = () => $('addHome').close();
