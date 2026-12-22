// Designs and photos live on this iPad.
const DB = new Promise((ok, no) => { const r = indexedDB.open('photobooth', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('designs', { keyPath: 'id' }); r.result.createObjectStore('photos', { keyPath: 'id' }); r.result.createObjectStore('uploads', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (s, mode, f) => { const d = await DB; return new Promise((ok, no) => { const t = d.transaction(s, mode), q = f(t.objectStore(s)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
const store = { all: s => tx(s, 'readonly', o => o.getAll()), get: (s, id) => tx(s, 'readonly', o => o.get(id)), put: (s, v) => tx(s, 'readwrite', o => o.put(v)), del: (s, id) => tx(s, 'readwrite', o => o.delete(id)) };
navigator.storage?.persist?.().catch(() => {});
