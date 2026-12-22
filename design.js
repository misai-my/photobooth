// Turns a flat image into a design: finds see-through or pure green areas and treats each as a photo spot.
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const isHole = (d, i) => d[i + 3] < 40 || (d[i + 3] > 200 && d[i + 1] > 195 && d[i] < 90 && d[i + 2] < 90);

async function readDesign(name, data) {
  const bmp = await createImageBitmap(new Blob([data]));
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const W = Math.round(bmp.width * k), H = Math.round(bmp.height * k);
  const art = canvas(W, H), g = art.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, W, H); bmp.close();
  const im = g.getImageData(0, 0, W, H), d = im.data;
  const step = Math.max(1, Math.max(W, H) / 500), cw = Math.ceil(W / step), ch = Math.ceil(H / step);
  const cell = new Uint8Array(cw * ch), seen = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const px = Math.min(W - 1, Math.floor((x + .5) * step)), py = Math.min(H - 1, Math.floor((y + .5) * step));
    cell[y * cw + x] = isHole(d, (py * W + px) * 4) ? 1 : 0;
  }
  let slots = [];
  for (let s = 0; s < cell.length; s++) {
    if (!cell[s] || seen[s]) continue;
    const q = [s]; seen[s] = 1;
    let x0 = cw, y0 = ch, x1 = 0, y1 = 0;
    for (let n = 0; n < q.length; n++) {
      const c = q[n], x = c % cw, y = (c / cw) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]])
        if (nx >= 0 && ny >= 0 && nx < cw && ny < ch) { const t = ny * cw + nx; if (cell[t] && !seen[t]) { seen[t] = 1; q.push(t); } }
    }
    if (q.length < cell.length * .008) continue;
    const edge = !x0 || !y0 || x1 === cw - 1 || y1 === ch - 1;
    const fill = q.length / ((x1 - x0 + 1) * (y1 - y0 + 1));
    slots.push({ cells: q, stray: edge && fill < .5, x0, y0, x1, y1 });
  }
  // A see-through margin around the artwork is background, unless it is the only opening.
  if (slots.some(s => !s.stray)) slots = slots.filter(s => !s.stray);
  // Green slivers cut off by stickers on top still belong to the photo spot around them.
  const mine = new Uint8Array(cw * ch); for (const s of slots) for (const c of s.cells) mine[c] = 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4; if (d[i + 1] < 196 && d[i + 3] > 39 || !isHole(d, i)) continue;
    const cx = Math.min(cw - 1, Math.floor(x / step)), cy = Math.min(ch - 1, Math.floor(y / step)), c = cy * cw + cx; if (mine[c]) continue;
    const s = slots.find(s => cx >= s.x0 - 1 && cx <= s.x1 + 1 && cy >= s.y0 - 1 && cy <= s.y1 + 1); if (s) { mine[c] = 1; s.cells.push(c); }
  }
  slots = slots.map(s => {
    const mask = canvas(cw, ch), mg = mask.getContext('2d');
    for (const c of s.cells) mg.fillRect(c % cw - 2, ((c / cw) | 0) - 2, 5, 5);
    const x = Math.max(0, Math.floor((s.x0 - 1) * step)), y = Math.max(0, Math.floor((s.y0 - 1) * step));
    const w = Math.min(W, Math.ceil((s.x1 + 2) * step)) - x, h = Math.min(H, Math.ceil((s.y1 + 2) * step)) - y;
    return { mask, x, y, w, h, cells: s.cells };
  });
  // Cut the green out of real photo spots only, and clean the blended pixels on their edges.
  const near = new Uint8Array(cw * ch);
  for (const s of slots) for (const c of s.cells) { const x = c % cw, y = (c / cw) | 0;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (x + a >= 0 && x + a < cw && y + b >= 0 && y + b < ch) near[(y + b) * cw + x + a] = 1; }
  const src = new Uint8ClampedArray(d), hole = (x, y) => x >= 0 && y >= 0 && x < W && y < H && isHole(src, (y * W + x) * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!near[Math.min(ch - 1, Math.floor(y / step)) * cw + Math.min(cw - 1, Math.floor(x / step))]) continue;
    const i = (y * W + x) * 4; if (src[i + 3] < 200) continue;
    if (isHole(src, i)) { d[i + 3] = 0; continue; }
    const spill = src[i + 1] - Math.max(src[i], src[i + 2]);
    if (spill < 12 || !(hole(x + 1, y) || hole(x - 1, y) || hole(x, y + 1) || hole(x, y - 1) || hole(x + 2, y) || hole(x - 2, y) || hole(x, y + 2) || hole(x, y - 2))) continue;
    const a = 1 - spill / 255; if (a < .16) { d[i + 3] = 0; continue; }
    d[i] = src[i] / a; d[i + 1] = (src[i + 1] - (1 - a) * 255) / a; d[i + 2] = src[i + 2] / a; d[i + 3] = a * 255;
  }
  g.putImageData(im, 0, 0);
  slots.forEach(s => delete s.cells);
  const design = { name, W, H, art, slots: order(slots) };
  const L = design.slots.filter(s => s.x + s.w / 2 < W / 2), R = design.slots.filter(s => s.x + s.w / 2 >= W / 2);
  const twins = L.length > 0 && L.length === R.length && L.every((s, i) => Math.abs(s.y - R[i].y) < H * .03 && Math.abs(s.w - R[i].w) < W * .03 && Math.abs(s.h - R[i].h) < H * .03);
  design.canTwin = twins; design.halves = [L, R];
  setTwin(design, twins && design.slots.length >= 6);
  return design;
}
function order(slots) {
  const rest = [...slots].sort((a, b) => a.y - b.y), out = [];
  while (rest.length) {
    const top = rest[0].y;
    const row = rest.filter(s => s.y - top <= Math.min(s.h, rest[0].h) * .4).sort((a, b) => a.x - b.x);
    row.forEach(s => rest.splice(rest.indexOf(s), 1)); out.push(...row);
  }
  return out;
}
function setTwin(d, on) {
  d.twin = on;
  if (on) d.halves.forEach(h => h.forEach((s, i) => s.shot = i)); else d.slots.forEach((s, i) => s.shot = i);
  d.shots = Math.max(0, ...d.slots.map(s => s.shot + 1));
}
// Safari has no canvas filters, so each look is one color matrix applied to the pixels.
const mul = (a, b) => [0, 1, 2].flatMap(r => [0, 1, 2, 3].map(c => a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0)));
const gain = (k, o = 0) => [k, 0, 0, o, 0, k, 0, o, 0, 0, k, o], contrast = c => gain(c, 127.5 * (1 - c));
const mix = (m, a) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => m[r * 3 + c] * a + (r === c ? 1 - a : 0)).concat(0));
const GREY = [.2126, .7152, .0722, .2126, .7152, .0722, .2126, .7152, .0722], SEPIA = [.393, .769, .189, .349, .686, .168, .272, .534, .131];
const sat = k => mix(GREY, 1 - k), look = (...m) => m.reduce((a, b) => mul(b, a));
const FILTERS = { Original: null, 'Black & white': look(sat(0), contrast(1.12)), Warm: look(mix(SEPIA, .28), sat(1.25), gain(1.04)), Faded: look(contrast(.86), sat(.72), gain(1.1)), Punchy: look(contrast(1.16), sat(1.38)) };
function tint(g, w, h, m) {
  const im = g.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const r = d[i], a = d[i + 1], b = d[i + 2]; d[i] = m[0] * r + m[1] * a + m[2] * b + m[3]; d[i + 1] = m[4] * r + m[5] * a + m[6] * b + m[7]; d[i + 2] = m[8] * r + m[9] * a + m[10] * b + m[11]; }
  g.putImageData(im, 0, 0);
}
function compose(d, shots, filter = null, maxSide = Infinity) {
  const k = Math.min(1, maxSide / Math.max(d.W, d.H)), W = Math.round(d.W * k), H = Math.round(d.H * k);
  const out = canvas(W, H), g = out.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  for (const s of d.slots) {
    const w = Math.ceil(s.w * k), h = Math.ceil(s.h * k), t = canvas(w, h), c = t.getContext('2d'), p = shots[s.shot];
    c.imageSmoothingQuality = 'high';
    if (p) { const z = Math.max(w / p.width, h / p.height); c.drawImage(p, (w - p.width * z) / 2, (h - p.height * z) / 2, p.width * z, p.height * z); if (filter) tint(c, w, h, filter); }
    else { c.fillStyle = '#b9c5c1'; c.fillRect(0, 0, w, h); c.fillStyle = '#5b6a66'; c.font = `600 ${Math.min(w, h) * .4}px Bricolage`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s.shot + 1, w / 2, h / 2); }
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(s.mask, -s.x * k, -s.y * k, W, H);
    g.drawImage(t, s.x * k, s.y * k);
  }
  g.drawImage(d.art, 0, 0, W, H);
  return out;
}
