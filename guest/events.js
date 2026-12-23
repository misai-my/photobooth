// Photos grouped by event: pack an event into zip files, save to Photos, or delete the event from this iPad.
// Shared by the staff and guest versions, which each supply openOne() and shareFiles().
const ZIP_MAX = 150; // photos in one zip, so an iPad has the memory for it
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = ~0; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const cleanName = s => s.replace(/[\/\\:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || 'Photos';
const plural = n => `${n} photo${n === 1 ? '' : 's'}`;
class Zip { // photos are already compressed, so they go in as they are
  constructor() { this.parts = []; this.index = []; this.at = 0; this.names = new Set(); }
  add(name, data, time) {
    let n = name; for (let i = 2; this.names.has(n); i++) n = name.replace(/(\.\w+)?$/, ` (${i})$1`); this.names.add(n);
    const u = new Uint8Array(data), nm = new TextEncoder().encode(n), d = new Date(time), head = new DataView(new ArrayBuffer(26));
    head.setUint16(0, 20, true); head.setUint16(2, 0x800, true); head.setUint16(6, d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, true); head.setUint16(8, (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate(), true);
    head.setUint32(10, crc32(u), true); head.setUint32(14, u.length, true); head.setUint32(18, u.length, true); head.setUint16(22, nm.length, true);
    this.parts.push(new Uint8Array([80, 75, 3, 4]), head.buffer, nm, new Blob([u]));
    const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, this.at, true); this.index.push(new Uint8Array([80, 75, 1, 2, 20, 0]), head.buffer, tail.buffer, nm); this.at += 30 + nm.length + u.length;
  }
  file(name) {
    const dir = new Blob(this.index), e = new DataView(new ArrayBuffer(22)), n = this.names.size;
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, n, true); e.setUint16(10, n, true); e.setUint32(12, dir.size, true); e.setUint32(16, this.at, true);
    return new File([...this.parts, dir, e.buffer], name, { type: 'application/zip' });
  }
}
// the list only needs names and small pictures, so the full photos stay on disk until they are used
const photoList = async () => { const d = await DB, out = []; return new Promise((ok, no) => { const q = d.transaction('photos').objectStore('photos').openCursor(); q.onerror = () => no(q.error); q.onsuccess = () => { const c = q.result; if (!c) return ok(out.sort((a, b) => b.time - a.time)); const { data, ...m } = c.value; out.push(m); c.continue(); }; }); };
const markSaved = async ms => { for (const m of ms) { const r = await store.get('photos', m.id); if (r) await store.put('photos', { ...r, saved: true }); } };
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
let galleryRun = 0;
async function gallery() {
  const me = ++galleryRun, all = await photoList(), groups = new Map(); if (me !== galleryRun) return;
  for (const p of all) { const k = p.event ? 'e' + p.event : 'd' + day(p.time); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  $('galMsg').textContent = all.length ? 'Each event has its own group. Save it first, then delete it to free up space.' : 'Photos you take will show up here.';
  $('events').replaceChildren(...[...groups.values()].map(ps => section(ps, () => me === galleryRun)));
}
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
function section(ps, current) {
  const name = ps[0].event || `No event name, ${day(ps[0].time)}`, s = el('section', '', 'evt'), fresh = ps.filter(p => !p.saved), a = day(ps[ps.length - 1].time), b = day(ps[0].time);
  const row = el('div', '', 'row'), pack = el('button', 'Pack into a zip file', 'pack'), toPhotos = el('button', '', 'toPhotos'), del = el('button', 'Delete all', 'delAll'), grid = el('div', '', 'grid');
  s.append(el('h3', name), el('p', `${plural(ps.length)}${ps[0].event ? `, ${a === b ? a : `${a} to ${b}`}` : ''}. ${fresh.length ? `${fresh.length === ps.length ? 'Not' : fresh.length + ' not'} saved yet.` : 'All saved.'}`), row, grid);
  // zip: the first tap packs, the second tap opens the Share menu (Safari only allows that straight after a tap)
  const order = [...ps].reverse(), parts = Math.ceil(order.length / ZIP_MAX); let k = 0, file = null;
  const make = async () => {
    pack.disabled = true; const z = new Zip(), mine = order.slice(k * ZIP_MAX, (k + 1) * ZIP_MAX), folder = cleanName(ps[0].event || 'LapitBooth ' + day(ps[0].time));
    try {
      for (let i = 0; i < mine.length; i++) { if (!current()) return; pack.textContent = `Packing ${i + 1} of ${mine.length}…`; const r = await store.get('photos', mine[i].id); if (r) z.add(`${folder}/${r.name}`, r.data, r.time); }
      file = z.file(`${folder}${parts > 1 ? ` part ${k + 1} of ${parts}` : ''}.zip`); pack.textContent = `Save zip${parts > 1 ? ` ${k + 1} of ${parts}` : ''} (${Math.max(1, Math.round(file.size / 1e6))} MB)`; pack.classList.add('ready');
    } catch (e) { console.error(e); pack.textContent = 'Pack into a zip file'; toast('These photos could not be packed. Close other apps, then try again.'); }
    pack.disabled = false;
  };
  pack.onclick = async () => {
    if (!file) return make(); if (!await shareFiles([file])) return;
    await markSaved(order.slice(k * ZIP_MAX, (k + 1) * ZIP_MAX)); file = null; pack.classList.remove('ready');
    if (++k < parts) make(); else gallery();
  };
  const next = fresh.slice(-20); toPhotos.hidden = !fresh.length; toPhotos.textContent = fresh.length > 20 ? `Save the next 20 of ${fresh.length} to Photos` : `Save ${fresh.length} to Photos`;
  toPhotos.onclick = async () => { toPhotos.disabled = true; try { const fs = []; for (const m of next) { const r = await store.get('photos', m.id); if (r) fs.push(asFile(r)); } if (await shareFiles(fs)) { await markSaved(next); return gallery(); } } finally { toPhotos.disabled = false; } };
  del.onclick = () => {
    $('sureTitle').textContent = `Delete ${plural(ps.length)}?`;
    $('sureMsg').textContent = `This removes every photo in "${name}" from this iPad. You can't undo it.`;
    $('sureWarn').hidden = !fresh.length; $('sureWarn').textContent = fresh.length === ps.length ? 'You haven\'t saved these photos yet.' : `${fresh.length} of them ${fresh.length === 1 ? 'is' : 'are'} not saved yet.`;
    $('sureYes').textContent = `Delete ${plural(ps.length)}`; $('sureYes').disabled = false;
    $('sureYes').onclick = async () => { $('sureYes').disabled = true; try { for (const p of ps) await store.del('photos', p.id); toast(`${plural(ps.length)} deleted from this iPad.`); } catch (e) { console.error(e); toast('Some photos could not be deleted. Try again.'); } $('sure').close(); gallery(); };
    $('sure').showModal();
  };
  row.append(pack, toPhotos, del);
  grid.replaceChildren(...ps.map(m => { const b = el('button'), i = new Image(); i.src = m.thumb; i.alt = m.name; i.loading = 'lazy'; b.append(i); b.onclick = () => openOne(m); return b; }));
  return s;
}
$('galleryBtn').onclick = async () => { await gallery(); $('gallery').showModal(); };

/* how many guest photos still have to go online */
const countUploads = async () => { const d = await DB; return new Promise((ok, no) => { const q = d.transaction('uploads').objectStore('uploads').count(); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); };
async function uploadsUI() {
  const on = !!cfg.key && !!BOOTH_API; let n = 0; if (on) try { n = await countUploads() || (preparing ? 1 : 0); } catch { return; }
  const off = navigator.onLine === false || upState === 'wait', t = !n ? 'Every photo with a QR code is online. You can close the booth.'
    : upState === 'key' ? `${plural(n)} can't upload. The booth key was not accepted, so check it in the settings.`
    : off ? `${plural(n)} waiting to upload. No connection right now. They'll go up when this iPad has internet and the booth is open.` : `${plural(n)} waiting to upload. Keep the booth open.`;
  document.querySelectorAll('.upl').forEach(e => { e.hidden = !on; if (e.textContent !== t) e.textContent = t; e.className = 'upl' + (n ? upState === 'key' ? ' key' : ' wait' : ''); });
}
setInterval(() => { if ($('settings').open || $('gallery').open) uploadsUI(); }, 1000);
for (const i of ['settings', 'gallery']) new MutationObserver(() => { if ($(i).open) uploadsUI(); }).observe($(i), { attributes: true, attributeFilter: ['open'] });
uploadsUI();
