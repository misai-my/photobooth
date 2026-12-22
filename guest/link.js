// Direct iPhone-to-iPad connection. Photos and video travel over the hotspot itself.
// Only a short encrypted "here is how to reach me" note uses the internet, and scanning codes replaces it when offline.
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const newKey = () => b64u(crypto.getRandomValues(new Uint8Array(16)));

// Notes go through the booth's own mailbox, which keeps the newest ones so none are missed, and through a public one as a spare.
class Relay {
  constructor(key, role, onmsg) { this.key = key; this.role = role; this.onmsg = onmsg; this.dead = false; this.seen = new Set(); this.tries = {}; this.after = 0; this.wake(); this.ready = this.open(); this.ready.catch(() => {}); }
  wake() { this.awake = Date.now(); clearTimeout(this.p); if (this.box) this.p = setTimeout(() => this.check(), 50); }
  async open() {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('photobooth ' + this.key)));
    this.topic = 'pb' + [...h].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
    this.aes = await crypto.subtle.importKey('raw', unb64u(this.key), 'AES-GCM', false, ['encrypt', 'decrypt']);
    if (this.dead) return;
    this.base = window.BOOTH_RELAY || 'https://ntfy.sh'; this.box = window.BOOTH_LINK || '';
    this.listen();
  }
  async take(text, fresh) {
    if (this.dead || this.seen.has(text)) return; this.seen.add(text);
    try {
      const raw = unb64u(text), d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, this.aes, raw.slice(12))));
      if (d.from !== this.role && (fresh || Math.abs(Date.now() - d.at) < 120000)) this.onmsg(d);
    } catch {}
  }
  async post(a, body) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
    try { const r = await fetch(`${this.box}?a=${a}`, { method: 'POST', body: JSON.stringify({ topic: this.topic, from: this.role, ...body }), signal: stop.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); }
  }
  // Look often while the devices are finding each other, rarely after a few minutes, and not at all once connected.
  async check() {
    clearTimeout(this.p); if (this.dead || !this.box || this.busy) return; this.busy = true;
    const joined = typeof linked === 'function' ? linked() : connected();
    if (!joined && !document.hidden) try { const r = await this.post('hear', { after: this.after }); for (const m of r.notes) { this.after = Math.max(this.after, m.n); await this.take(m.body, true); } } catch {}
    this.busy = false; clearTimeout(this.p); if (!this.dead) this.p = setTimeout(() => this.check(), !joined && Date.now() - this.awake > 180000 ? 10000 : 1500);
  }
  listen() {
    this.wake(); this.es?.close(); if (this.dead || !this.base) return;
    this.es = new EventSource(`${this.base}/${this.topic}/sse`);
    this.es.onmessage = e => { try { const m = JSON.parse(e.data); if (m.event === 'message') this.take(m.message); } catch {} };
    this.es.onerror = () => { if (this.es.readyState === 2) { clearTimeout(this.t); this.t = setTimeout(() => this.listen(), 30000); } };
  }
  async send(o) {
    const mine = this.tries[o.t] = {};
    try {
      await this.ready; if (o.t !== 'hello') this.wake(); const iv = crypto.getRandomValues(new Uint8Array(12));
      const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.aes, new TextEncoder().encode(JSON.stringify({ ...o, from: this.role, at: Date.now() }))));
      const all = new Uint8Array(12 + c.length); all.set(iv); all.set(c, 12); const text = b64u(all);
      const spare = fetch(`${this.base}/${this.topic}`, { method: 'POST', body: text }).then(r => r.ok, () => false);
      if (this.box) for (let i = 0; i < 4 && !this.dead && this.tries[o.t] === mine; i++) {
        try { await this.post('say', { kind: o.t, body: text }); return true; } catch { await new Promise(r => setTimeout(r, 1000 * (i + 1))); }
      }
      return await spare;
    } catch { return false; }
  }
  close() { this.dead = true; clearTimeout(this.t); clearTimeout(this.p); this.es?.close(); }
}

// A connection description squeezed small enough for an easy-to-scan code.
function pack(sdp) {
  const g = r => (sdp.match(r) || [])[1];
  const fp = b64u(g(/a=fingerprint:sha-256 (\S+)/i).split(':').map(x => parseInt(x, 16)));
  const c = [...sdp.matchAll(/a=candidate:\S+ 1 udp (\d+) (\S+) (\d+) typ host/gi)].map(m => `${m[2]}_${m[3]}_${m[1]}`);
  return [g(/a=ice-ufrag:(\S+)/), g(/a=ice-pwd:(\S+)/), fp, ...new Set(c)].slice(0, 11).join('~');
}
function unpack(s, type) {
  const [u, p, f, ...c] = s.split('~');
  if (!u || !p || !f) throw new Error('bad code');
  const fp = [...unb64u(f)].map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
  return { type, sdp: ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
    ...c.map((x, i) => { const [ip, port, pr] = x.split('_'); return `a=candidate:${i + 1} 1 udp ${pr} ${ip} ${port} typ host generation 0`; }),
    `a=ice-ufrag:${u}`, `a=ice-pwd:${p}`, `a=fingerprint:sha-256 ${fp}`, `a=setup:${type === 'offer' ? 'actpass' : 'active'}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', ''].join('\r\n') };
}
const gathered = pc => new Promise(r => { if (pc.iceGatheringState === 'complete') return r(); const t = setTimeout(r, 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); });
// No outside servers: the two devices only ever try each other's local address.
const newPC = () => new RTCPeerConnection({ iceServers: [] });

function drawQR(el, text) {
  const q = qrcode(0, 'L'); q.addData(text); q.make();
  const n = q.getModuleCount(), s = 8, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = (n + 8) * s; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * s, (y + 4) * s, s, s);
  c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Code to scan'); el.replaceChildren(c);
}
function scanner(video, want, found) {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); let on = true;
  (function tick() {
    if (!on) return;
    if (video.videoWidth && video.readyState > 1) {
      const k = Math.min(1, 900 / Math.max(video.videoWidth, video.videoHeight)); c.width = video.videoWidth * k; c.height = video.videoHeight * k;
      g.drawImage(video, 0, 0, c.width, c.height);
      const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
      const t = r?.data && (r.data.includes('#') ? r.data.slice(r.data.indexOf('#') + 1) : r.data);
      if (t?.startsWith(want)) { on = false; found(t); return; }
    }
    setTimeout(tick, 150);
  })();
  return () => { on = false; };
}
let lock; async function stayAwake() { try { if (!lock || lock.released) lock = await navigator.wakeLock.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden) stayAwake(); });
addEventListener('pointerdown', stayAwake);
if ('serviceWorker' in navigator) {
  // Pick up a new version by itself, but only while nothing is going on.
  const had = !!navigator.serviceWorker.controller, idle = () => !document.querySelector('dialog[open]') && (document.body.dataset.state === 'intro' || (document.body.dataset.screen === 'home' && !linked() && !padStream));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && idle()) location.reload(); });
  navigator.serviceWorker.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
}
