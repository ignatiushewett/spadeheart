// Builds the map headlessly, draws it to a picture and lists what breaks the design rules (see .claude/skills/voxel-map-design).
//   node tools/mapcheck.mjs [out.png] [scale]      scale: blocks per pixel, default 4
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
globalThis.self = globalThis;
const { buildLayout, STYLES } = await import('../src/shared/layout.js');
const { WX, WZ, G, STREET_Y, FLOOR_H } = await import('../src/shared/constants.js');

const out = process.argv[2] || 'map.png', S = +(process.argv[3] || 4);
// An optional window, in blocks: x0 z0 x1 z1.
const [CX0, CZ0, CX1, CZ1] = process.argv[4] ? process.argv.slice(4, 8).map(Number) : [0, 0, 0, 0];
const t0 = performance.now();
const L = buildLayout();
console.log(`layout ${Math.round(performance.now() - t0)} ms, ${L.buildings.length} buildings, ${L.camps.length} settlements`, JSON.stringify(L.timings));
const { ground, lot, height, terr, buildings, camps } = L;

// --- Picture ---------------------------------------------------------------------------------------
const OX = CX1 ? CX0 : 0, OZ = CX1 ? CZ0 : 0, W = Math.floor((CX1 ? CX1 - CX0 : WX) / S), H = Math.floor((CX1 ? CZ1 - CZ0 : WZ) / S), img = Buffer.alloc((W * 3 + 1) * H);
const COL = { [G.WATER]: [28, 58, 92], [G.ROAD]: [70, 70, 74], [G.WALK]: [150, 148, 140], [G.LOT]: [120, 110, 100], [G.PARK]: [70, 100, 52], [G.PLAZA]: [170, 165, 150],
  [G.ALLEY]: [110, 105, 98], [G.PROM]: [140, 110, 70], [G.CAMP]: [190, 150, 90], [G.ROCK]: [120, 112, 100], [G.SAND]: [200, 185, 140], [G.FIELD]: [150, 140, 70], [G.DIRT]: [140, 115, 80] };
for (let y = 0; y < H; y++) {
  img[y * (W * 3 + 1)] = 0;
  for (let x = 0; x < W; x++) {
    const i = (OZ + y * S + (S >> 1)) * WX + OX + x * S + (S >> 1), g = ground[i];
    let c = COL[g] || [255, 0, 255];
    if (g === G.LOT && height[i]) { const k = Math.min(1, (height[i] - STREET_Y) / 120); c = [200 - 120 * k, 190 - 120 * k, 180 - 110 * k]; }
    if (g === G.PARK || g === G.FIELD || g === G.DIRT) { const e = Math.max(0, Math.min(1, terr[i] / 90)); c = c.map((v) => v * (.75 + .5 * e)); }
    const o = y * (W * 3 + 1) + 1 + x * 3;
    img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2];
  }
}
const dot = (x, z) => { const px = Math.floor((x - OX) / S), pz = Math.floor((z - OZ) / S); if (px < 0 || pz < 0 || px >= W || pz >= H) return; const o = pz * (W * 3 + 1) + 1 + px * 3; img[o] = 255; img[o + 1] = 60; img[o + 2] = 40; };
for (const c of camps) { for (let x = c.x0; x <= c.x1; x += S) { dot(x, c.z0); dot(x, c.z1); } for (let z = c.z0; z <= c.z1; z += S) { dot(c.x0, z); dot(c.x1, z); } }
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(img)), chunk('IEND', Buffer.alloc(0))]));

// --- Rules -----------------------------------------------------------------------------------------
const bad = {};
const flag = (k, s) => { (bad[k] || (bad[k] = [])).push(s); };
for (const b of buildings) {
  if (b.gone || b.blank || b.open) continue;
  const floors = Math.round((b.top - STREET_Y - b.lift) / FLOOR_H);
  const w = b.x1 - b.x0 + 1, d = b.z1 - b.z0 + 1;
  if (Math.min(w, d) < (b.house ? 9 : 11)) flag('thin building', `#${b.id} ${w}x${d} at ${b.x0},${b.z0}`);
  if (floors >= 2 && b.sx < 0) flag('upper floors with no stairs', `#${b.id} ${floors} floors at ${b.x0},${b.z0}`);
  // A part too thin for a room: footprint cells, storey by storey, that no 7 x 7 square of the building at that height covers (a
  // strip between a landmark and the street, a thin top tier). layout.js cuts these (SLIM); named landmarks are left as drawn.
  if (b.name === undefined) {
    const sq = new Int16Array(w * d), seen = new Set();
    for (const hh of new Set(b.tiers.filter((_, k) => k % 2))) {
      const on = (x, z) => { const i = (b.z0 + z) * WX + b.x0 + x; return lot[i] === b.id && height[i] >= hh; };
      for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) { const k = z * w + x; sq[k] = on(x, z) ? 1 + Math.min(x ? sq[k - 1] : 0, z ? sq[k - w] : 0, x && z ? sq[k - w - 1] : 0) : 0; }
      const cov = new Uint8Array(w * d);
      for (let z = 6; z < d; z++) for (let x = 6; x < w; x++) if (sq[z * w + x] >= 7) for (let a = 0; a < 7; a++) cov.fill(1, (z - a) * w + x - 6, (z - a) * w + x + 1);
      for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) if (on(x, z) && !cov[z * w + x]) seen.add(hh);
    }
    if (seen.size) flag('part too thin for a room', `#${b.id} at heights ${[...seen].join(',')} at ${b.x0},${b.z0}`);
  }
  // Windows: a row of whole windows along each wall, the same margin at both corners (give or take a block when it cannot split
  // evenly). gen.js puts one wherever (t + phase) % p < w and the whole window fits between the corners.
  const st = STYLES[b.style];
  if (st && st.p && st.w) for (const [a0, a1, ph, ax] of [[b.x0, b.x1, b.phX ?? (b.seed & 7), 'x'], [b.z0, b.z1, b.phZ ?? (b.seed & 7), 'z']]) {
    const runs = [];
    for (let t = a0 + 1; t <= a1 - 1; t++) if ((t + ph) % st.p < st.w && t - ((t + ph) % st.p) > a0 && t - ((t + ph) % st.p) + st.w - 1 < a1) { if (runs.length && runs[runs.length - 1][1] === t - 1) runs[runs.length - 1][1] = t; else runs.push([t, t]); }
    if (!runs.length) continue;
    const m0 = runs[0][0] - a0, m1 = a1 - runs[runs.length - 1][1], cut = runs.some(([u, v]) => v - u + 1 < st.w);
    if (cut || Math.abs(m0 - m1) > 1) flag('windows off-centre or cut by a corner', `#${b.id} along ${ax} margins ${m0}/${m1}${cut ? ' half a window' : ''} at ${b.x0},${b.z0}`);
  }
}
const ids = camps.map((c) => c.key || c.name);
for (let a = 0; a < camps.length; a++) for (let b = a + 1; b < camps.length; b++) {
  const A = camps[a], B = camps[b], dd = Math.hypot((A.x0 + A.x1 - B.x0 - B.x1) / 2, (A.z0 + A.z1 - B.z0 - B.z1) / 2);
  if (dd < 700) flag('settlements too close', `${ids[a]} - ${ids[b]} ${Math.round(dd)}`);
}
for (const c of camps) {
  let town = 0;
  for (let z = c.z0 - 150; z <= c.z1 + 150; z += 10) for (let x = c.x0 - 150; x <= c.x1 + 150; x += 10) if (x >= 0 && z >= 0 && x < WX && z < WZ && L.townAt(x, z) && !(x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1)) town++;
  if (town > 20) flag('settlement inside or against a town', `${c.key || c.name} (${town} town samples within 150)`);
}
let fieldSteep = 0; const steepAt = {};
for (let z = 8; z < WZ - 8; z += 8) for (let x = 8; x < WX - 8; x += 8) {
  const i = z * WX + x;
  if (ground[i] !== G.FIELD) continue;
  if (Math.max(Math.abs(terr[i + 8] - terr[i - 8]), Math.abs(terr[i + 8 * WX] - terr[i - 8 * WX])) > 4) { fieldSteep++; const k = `${x >> 8 << 8},${z >> 8 << 8}`; steepAt[k] = (steepAt[k] || 0) + 1; }
}
if (fieldSteep) flag('fields on slopes', `${fieldSteep} samples, most at ` + Object.entries(steepAt).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} (${v})`).join(' '));
// --- Water: the river even, the bank left clear, bridges only where chosen ----------------------------
if (L.waterDist) {
  const dw = L.waterDist, BANK = L.bank, land = L.land, deck = L.deck;
  let onBank = 0, builtBank = 0; const onBankAt = {}, builtAt = {};
  for (let z = 1; z < WZ - 1; z++) for (let x = 1, i = z * WX + 1; x < WX - 1; x++, i++) {
    if (!land[i] || dw[i] >= BANK || !L.townAt(x, z)) continue;
    if ((ground[i] === G.ROAD) && !deck[i]) { onBank++; const k = `${x >> 6 << 6},${z >> 6 << 6}`; onBankAt[k] = (onBankAt[k] || 0) + 1; }
    if (lot[i]) { builtBank++; const k = `${x >> 6 << 6},${z >> 6 << 6}`; builtAt[k] = (builtAt[k] || 0) + 1; }
  }
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} (${v})`).join(' ');
  if (onBank) flag('street on a bank', `${onBank} cells, most at ${top(onBankAt)}`);
  if (builtBank) flag('built on a bank', `${builtBank} cells, most at ${top(builtAt)}`);
  // The river's width, across it, every 40 blocks along (not where it meets the lake).
  let off = 0, offAt = '';
  const P = L.riverPath; let run = 0, next = 0, wmin = 1e9, wmax = 0, atMin = null, atMax = null; const tot = P.reduce((s, p, k) => s + (k ? Math.hypot(p[0] - P[k - 1][0], p[1] - P[k - 1][1]) : 0), 0);
  for (let k = 1; k < P.length; k++) {
    const [ax, az] = P[k - 1], [bx, bz] = P[k], l = Math.hypot(bx - ax, bz - az);
    if (run >= next && run < tot * .95 && ax > 2 && az > 2 && ax < WX - 2) {
      const nx = -(bz - az) / l, nz = (bx - ax) / l; let w = 0;
      for (let o = -40; o <= 40; o += .5) { const x = Math.round(ax + nx * o), z = Math.round(az + nz * o); if (x >= 0 && z >= 0 && x < WX && z < WZ && !land[z * WX + x]) w += .5; }
      if (w < wmin) { wmin = w; atMin = [Math.round(ax), Math.round(az)]; } if (w > wmax) { wmax = w; atMax = [Math.round(ax), Math.round(az)]; }
      // Against what it was laid out as there (a bend measures a little wider straight across).
      const want = 2 * L.riverHW(run) + 1; if (Math.abs(w - want) > 5) { off++; if (!offAt) offAt = `${w} where ${want.toFixed(0)} at ${Math.round(ax)},${Math.round(az)}`; }
      next = run + 40;
    }
    run += l;
  }
  console.log(`river: ${Math.round(tot)} blocks long, ${wmin}-${wmax} across (narrowest at ${atMin}, widest at ${atMax}); bridges by town ${JSON.stringify(L.bridges)}`);
  if (off) flag('river width uneven', `${off} places, e.g. ${offAt}`);
}
// --- Streets: the longest straight run in each town, and every road joined to the rest -----------------
for (const t of L.towns) {
  const runs = [];
  for (let z = t.z0; z <= t.z1; z++) { let st = -1; for (let x = t.x0; x <= t.x1 + 1; x++) { const on = x <= t.x1 && ground[z * WX + x] === G.ROAD && L.townAt(x, z); if (on && st < 0) st = x; if (!on && st >= 0) { if (x - st > 300) runs.push([x - st, `E-W at z ${z}, x ${st}-${x}`]); st = -1; } } }
  for (let x = t.x0; x <= t.x1; x++) { let st = -1; for (let z = t.z0; z <= t.z1 + 1; z++) { const on = z <= t.z1 && ground[z * WX + x] === G.ROAD && L.townAt(x, z); if (on && st < 0) st = z; if (!on && st >= 0) { if (z - st > 300) runs.push([z - st, `N-S at x ${x}, z ${st}-${z}`]); st = -1; } } }
  runs.sort((a, b) => b[0] - a[0]);
  // (A street is many rows of road wide: one report a street.)
  const seen = []; const long = [];
  for (const r of runs) { const key = r[1].replace(/ (\d+),/, (m, v) => ` ${Math.round(v / 30)},`); if (seen.includes(key)) continue; seen.push(key); long.push(r); }
  console.log(`${t.key}: longest straight streets ${long.slice(0, 3).map((r) => `${r[0]} (${r[1]})`).join('; ') || 'none over 300'}`);
  for (const r of long) if (r[0] > 480) flag('street runs on too long', `${t.key} ${r[0]} ${r[1]}`);
}
{
  const comp = new Int32Array(WX * WZ), sizes = [0], stk = [];
  for (let s0 = 0; s0 < WX * WZ; s0++) {
    if (ground[s0] !== G.ROAD || comp[s0]) continue;
    const id = sizes.length; let n = 0; stk.push(s0); comp[s0] = id;
    while (stk.length) { const c = stk.pop(); n++; for (const nb of [c - 1, c + 1, c - WX, c + WX]) if (nb >= 0 && nb < WX * WZ && ground[nb] === G.ROAD && !comp[nb]) { comp[nb] = id; stk.push(nb); } }
    sizes.push(n);
  }
  let big = 1; for (let k = 1; k < sizes.length; k++) if (sizes[k] > sizes[big]) big = k;
  const cut = [];
  for (let k = 1; k < sizes.length; k++) if (k !== big && sizes[k] > 400) { const i = comp.indexOf(k); cut.push(`${sizes[k]} cells at ${i % WX},${(i / WX) | 0}`); }
  if (cut.length) flag('roads cut off from the rest', cut.join('; '));
}
// --- Buildings wholly on their own lot ---------------------------------------------------------------
{ let off = 0; const ex = [];
  for (const b of buildings) { if (b.gone || b.camp || b.name || b.blank) continue; let n = 0; for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) if (lot[z * WX + x] !== b.id) n++; if (n) { off++; if (ex.length < 4) ex.push(`#${b.id} ${n} cells at ${b.x0},${b.z0}`); } }
  if (off) flag('building off its lot', ex.join('; ') + ` (${off} buildings)`); }
// The warp: nowhere folded over, and how hard the country is stretched or squeezed.
if (L.warpStats) { const w = L.warpStats(); if (w.minDet <= 0) flag('warp folds over', `at ${w.at}`); console.log(`warp: smallest area scale ${w.minDet.toFixed(2)} at ${w.at}, largest stretch ${w.maxS.toFixed(1)} blocks a pixel at ${w.atS}`); }
for (const k in bad) console.log(`${k}: ${bad[k].length}${bad[k].length ? '  e.g. ' + bad[k].slice(0, 4).join('; ') : ''}`);
if (!Object.keys(bad).length) console.log('no rule broken');
