// Original settlement lettering for the 13 px map labels. Stroke paths use a ten-unit cap height.
const caps = {
  B: 'M0 0V10H5L7 8V6L5 5H0M5 5L6.5 3.5V1.5L5 0H0',
  A: 'M0 10L3.5 0L7 10M1.3 6.4H5.7',
  C: 'M7 2L5 0H2L0 2V8L2 10H5L7 8',
  D: 'M0 0V10H4L7 7.5V2.5L4 0Z',
  E: 'M7 0H0V10H7M0 5H5',
  F: 'M7 0H0V10M0 5H5',
  G: 'M7 2L5 0H2L0 2V8L2 10H7V5.5H4',
  I: 'M0 0H4M2 0V10M0 10H4',
  L: 'M0 0V10H6',
  N: 'M0 10V0L7 10V0',
  O: 'M2 0H5L7 2V8L5 10H2L0 8V2Z',
  P: 'M0 10V0H5L7 2V4L5 6H0',
  R: 'M0 10V0H5L7 2V4L5 5.5H0M3.5 5.5L7 10',
  T: 'M0 0H7M3.5 0V10',
  V: 'M0 0L3.5 10L7 0',
  Y: 'M0 0L3.5 5L7 0M3.5 5V10',
  '.': 'M0 9.6H.45',
  a: 'M0 4L1 3H4.5L6 4.5V10M6 6H1.3L0 7.3V9L1 10H4L6 8.5',
  c: 'M6 4L5 3H1.5L0 4.5V8.5L1.5 10H5L6 9',
  e: 'M0 6.5H6V4.5L4.5 3H1.5L0 4.5V8.5L1.5 10H5L6 9',
  r: 'M0 3V10M0 5L2 3H4',
  n: 'M0 3V10M0 5L2 3H4.5L6 4.5V10',
  d: 'M6 0V10M6 4.5L4 3H1.5L0 4.5V8.5L1.5 10H4L6 8.5',
  o: 'M1.5 3H4.5L6 4.5V8.5L4.5 10H1.5L0 8.5V4.5Z',
  g: 'M6 3V12L4.5 13.5H1L0 12.5M6 4.5L4 3H1.5L0 4.5V8L1.5 9.5H4L6 8',
  h: 'M0 0V10M0 5L2 3H4.5L6 4.5V10',
  i: 'M0 3.5V10M0 0V.4',
  k: 'M0 0V10M5.5 3L0 7.5M2.5 5.5L6 10',
  s: 'M5.5 4L4.5 3H1.2L0 4.2V5.5L1 6.4H4.5L5.6 7.5V9L4.5 10H1L0 9',
};
const brush = {
  C: 'M7 1L5 0L2 .5L0 3V8L2 10H5L7 8.5',
  D: 'M0 10V0M-.5 0H3L6 1.5L7 5L6 8L3.5 10H-.5',
  e: 'M0 7L4 6.5L6 5L5 3H2L0 5V8L2 10H4L6 9',
  r: 'M0 3L.4 10L.6 6L2.4 3.5L4 3',
};
const square = {
  S: 'M7 0H0V5H7V10H0',
  C: 'M7 2V0H0V10H7V8',
  R: 'M0 10V0H7V5H0M3.5 5L7 10',
};
const serifs = {
  P: 'M-1 10H1.4',
  R: 'M-1 10H1.4M6 10H8',
  E: 'M7 0V1M7 9V10',
  V: 'M-1 0H1M6 0H8',
  D: 'M-1 0H0M-1 10H0',
  N: 'M-1 0H0M6 0H8M-1 10H1',
  C: 'M7 0V2M7 8V10',
};
const widths = { I: 4, L: 6, i: 0, r: 4, '.': .65 };

// Keep the art tied to the settlement, independent of its position or array index.
const styles = {
  garvey: { family: 'Varsity', upper: true, weight: 2.25, width: .83, gap: 4, hand: .15, slab: true },
  wash: { family: 'Pavilion', weight: 1.9, width: .98, gap: 3.65, lean: .08, hand: 1.2 },
  bryant: { family: 'State seal', weight: 2.2, width: .91, gap: 4.1, glyphs: square },
  union: { family: 'Patrol', upper: true, weight: 2.05, width: .86, gap: 3.7, lean: .17, stencil: true },
  sheep: { family: 'Grange', upper: true, weight: 1.85, width: .91, gap: 4.2, slab: true },
  morning: { family: 'Ward', weight: 1.9, width: 1, gap: 3.5 },
  battery: { family: 'Quayside', weight: 1.95, width: .96, gap: 3.8, lean: .12, hand: .85 },
};

function lettering(name, style, color) {
  const { upper, weight, width, gap, hand = 0, lean = 0, slab, stencil, glyphs } = style;
  const text = upper ? name.toUpperCase() : name;
  const ink = new Path2D(), bridges = new Path2D();
  let x = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === ' ') { x += 4.5; continue; }
    const w = widths[c] ?? (c === c.toLowerCase() ? 6 : 7);
    const path = glyphs?.[c] || (hand >= .6 && brush[c]) || caps[c];
    if (!path) return null; // Fall back to the UI font for names outside the drawn alphabet.
    const seed = (i + 1) * 3.57 + c.charCodeAt(0) * .35;
    const dy = hand * .58 * Math.sin(seed), angle = hand * 4.3 * Math.cos(seed * 1.24);
    const sy = 1 + hand * .055 * Math.sin(seed * .77);
    const mat = new DOMMatrix().translate(x, dy + 10 * (1 - sy))
      .translate(w / 2, 5).rotate(angle).translate(-w / 2, -5).scale(1, sy);
    ink.addPath(new Path2D(path + (slab ? serifs[c] || '' : '')), mat);
    if (stencil && 'ORG'.includes(c)) bridges.rect(x + 3, -2, 1, 14);
    x += w + gap;
  }

  // Resolve the outline and ink together once. Integer placement keeps the fine
  // strokes and stencil cuts stable while panning, even over pale rooftops.
  const scale = 4, tile = document.createElement('canvas'), hi = document.createElement('canvas');
  tile.width = Math.ceil((x - gap + lean * 10) * width) + 8;
  tile.height = 18;
  hi.width = tile.width * scale;
  hi.height = tile.height * scale;
  const ctx = hi.getContext('2d', { willReadFrequently: true });
  ctx.scale(scale, scale);
  ctx.translate(4 + lean * 10 * width, 3.5);
  ctx.transform(width, 0, -lean * width, .9, 0, 0);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'square';
  ctx.lineWidth = weight + 3.8;
  ctx.strokeStyle = 'rgba(8,10,12,.94)';
  ctx.stroke(ink);
  ctx.lineJoin = 'bevel';
  ctx.lineWidth = weight;
  ctx.strokeStyle = color;
  ctx.stroke(ink);
  if (stencil) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(8,10,12,.84)';
    ctx.fill(bridges);
  }
  const out = tile.getContext('2d');
  // Reduce in two exact 2:1 passes. A single bilinear sample misses the
  // outside rows of a 4x4 pixel, especially visible on the Patrol stencil.
  const half = document.createElement('canvas');
  half.width = hi.width / 2;
  half.height = hi.height / 2;
  half.getContext('2d').drawImage(hi, 0, 0, half.width, half.height);
  out.drawImage(half, 0, 0, tile.width, tile.height);
  return tile;
}

const cache = new Map();
export function settlementLabel(camp, color) {
  const style = styles[camp.key];
  if (!style) return null;
  const key = camp.key + color;
  let entry = cache.get(key);
  if (!entry || entry.name !== camp.name) {
    entry = { name: camp.name, tile: lettering(camp.name, style, color) };
    cache.set(key, entry);
  }
  return entry.tile;
}
