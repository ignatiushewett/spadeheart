// The map, laid out the way a GPS unit or a phone's map app lays one out (flat colour, smooth roads, clean building outlines, contour
// lines) but in the colours of the same country seen from above: dry grass, dark woods, gravel, tar and clay roofs, brown-green water. All
// of it goes through the game's own colour grade first (film, below), so the map and the world look shot on the same stock. It is worked out from the layout itself, so what it shows is what
// is there, and it is drawn in square tiles at four levels of detail, so it stays sharp however close in you look
// (mapbake.js draws them, maptiles.js shows them). Past the edges of
// the world the country, the sea and the roads carry on.
import { WX, WZ, STREET_Y, G } from '../../shared/constants.js';
import { P, PROP_STRIDE, STYLES } from '../../shared/layout.js';
import { h2 } from '../../shared/rng.js';

const rgbOf = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// The game's colour grade as far as hue goes (FINAL in engine/shaders.js): greens pushed to olive and dry yellow, blues turned to a dull
// slate, a sallow warmth in the midtones, a little of the colour drained out. Then an overcast day over the lot: the colours pulled in
// close to one cold grey-green, and everything a little darker but the pale things (roads, walls), which are what has to be read.
function film(hex) {
  let [r, g, b] = rgbOf(hex).map((v) => v / 255);
  const light = () => r * .299 + g * .587 + b * .114;
  const green = Math.min(1, Math.max(0, (g - Math.max(r, b)) * 5)), blue = Math.min(1, Math.max(0, (b - Math.max(r, g)) * 4)) * .42;
  r += green * (g - r) * .45; b -= green * b * .12;
  let L = light();
  r += (L * .94 - r) * blue; g += (L - g) * blue; b += (L * 1.02 - b) * blue;
  const t = Math.min(1, Math.max(0, (L - .1) / .6)), k = t * t * (3 - 2 * t);
  r *= .965 + .05 * k; g *= 1.005 + .005 * k; b *= .98 - .02 * k;
  L = light();
  const p = Math.min(1, L * 1.25), dusk = [.91 + .06 * p, .995, 1.07 - .055 * p];      // colder in the shade than on the pale things
  return '#' + [r, g, b].map((v, i) => Math.round(Math.min(1, Math.pow(Math.max(0, L + (v - L) * .52), 1.19) * dusk[i]) * 255).toString(16).padStart(2, '0')).join('');
}
export const TAC = {
  water: '#34494f', shallow: '#4b6463', shore: '#a39c84',
  // What has to be found at a glance (roads, towns, settlement walls) is paler than the ground, not brighter in colour.
  land: '#727a58', wood: '#4f6443', park: '#63784c', field: ['#8b8c5b', '#6f7d4e', '#a2915f', '#5e6f48'], hedge: 'rgba(14,22,22,.42)', furrow: 'rgba(12,18,18,.12)', dry: '#8f8961', lane: '#aba384', yard: '#95896d', track: '#8f8768', rock: '#878379', sand: '#b8aa80',
  town: '#727371', deckwood: '#96836a', contour: 'rgba(206,222,232,.09)', contourMain: 'rgba(206,222,232,.17)',
  street: '#a0a1a0', road: '#b1b2b1', avenue: '#cbcccb', highway: '#cbcccb', highwayEdge: '#53534f', roadEdge: '#575753',
  roofEdge: 'rgba(16,20,24,.42)', rim: 'rgba(214,226,236,.08)', shadow: 'rgba(8,12,16,.36)',
  canopy: '#4a633d', tree: ['#4f6942', '#465f3a', '#5a7349'], pine: '#3e5537', treeEdge: 'rgba(10,18,16,.16)', treeShade: 'rgba(8,14,14,.2)',
  camp: '#5d5d5a', campRoof: ['#93918b', '#80766b', '#858a8c', '#989282', '#76746f', '#7e6b61'], campStall: '#7a7771', campHall: '#c9c8c2', campWall: '#e4e3de', campWallEdge: 'rgba(12,16,20,.72)', campGreen: '#66804d',
};
for (const k in TAC) if (Array.isArray(TAC[k])) TAC[k] = TAC[k].map(film); else if (TAC[k][0] === '#') TAC[k] = film(TAC[k]);
const CROP_TONE = [0, 1, 2, 3, 0, 1, 0];      // which green or straw each crop is
const TONE = Object.fromEntries(['land', 'wood', 'canopy', 'park', 'track', 'rock', 'sand', 'town', 'dry'].map((k) => [k, rgbOf(TAC[k])]));
// The roofs, from tar to whitewash, and which of them each kind of building is likely to have: clay and umber over the brick streets, pale
// gravel over stone and concrete, slate over the glass. The taller it stands the paler it is.
const ROOF = { tar: '#5d5e5f', gravel: '#838482', ash: '#979897', chalk: '#a8a9a7', sand: '#98917f', clay: '#82695e', umber: '#73675d', slate: '#697379', moss: '#717970' };
const OVER = {
  brick: 'clay clay umber tar gravel sand', brick2: 'umber clay tar gravel slate', brownstone: 'umber umber clay tar gravel', limestone: 'chalk ash gravel sand tar', castiron: 'slate gravel tar ash',
  concrete: 'ash gravel chalk tar slate', glassB: 'slate ash tar chalk', glassT: 'slate chalk ash moss', glassK: 'tar slate gravel', deco: 'sand ash gravel umber',
  projects: 'tar gravel clay', whitebrick: 'chalk ash gravel tar', granite: 'gravel ash slate', redstone: 'clay umber tar gravel', tenement: 'clay sand tar umber gravel', graystone: 'ash gravel chalk slate',
  terracotta: 'clay clay sand umber', stucco: 'sand chalk gravel umber', stuccoB: 'slate ash gravel chalk', stuccoG: 'moss ash gravel tar',
  clapW: 'slate gravel umber ash', clapB: 'slate slate gravel', clapY: 'clay umber sand', clapG: 'moss slate gravel', cottage: 'clay clay umber', cedar: 'umber gravel slate', manor: 'slate tar slate', manorB: 'slate tar umber',
  barn: 'ash clay gravel', beachP: 'clay sand clay', beachT: 'slate sand ash', silo: 'chalk ash', warehouse: 'ash gravel chalk tar',
};
const ANY = 'gravel umber sand slate clay tar ash gravel moss'.split(' ');
for (const k in OVER) OVER[k] = OVER[k].split(' ');
const ROOFS = Object.fromEntries(Object.entries(ROOF).map(([k, hex]) => [k, [-6, 0, 7, 14].map((up) => `rgb(${rgbOf(film(hex)).map((v) => v + up).join()})`)]));
const roofOf = (q, a) => { const set = OVER[STYLES[q.style]?.name] || ANY; return ROOFS[set[Math.floor(hash(q.x0 * 3 + 11, q.z0 * 5 + 7) * set.length)]][a]; };
const ramp = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export const GUT = 3;
const PX = 512, EDGE = 12;
const WOOD = 208, WW = Math.ceil(WX / WOOD), WD = Math.ceil(WZ / WOOD);      // the trees are kept by square, this many blocks across
// Each level: how many blocks across a tile is, and how many blocks apart the ground is read.
export const LEVELS = [{ b: 1664, st: 4 }, { b: 832, st: 2 }, { b: 416, st: 1 }, { b: 208, st: 1 }].map((l) => ({ ...l, s: PX / l.b }));
// A canvas to draw on, here or in a worker. Kept in ordinary memory: every one is read back or packed up as soon as it is done.
const blank = (w) => { const c = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(w, w); c.width = c.height = w; return c; };
const pen = (c) => c.getContext('2d', { willReadFrequently: true });
// Which tiles are made: the two widest levels well out over the country past the edges, the closer ones as far as anyone can look.
const REACH = [[1664, 900, 600], [1664, 900, 600], [416, 416, 416], [208, 208, 208]];
const span = (lv) => { const { b } = LEVELS[lv], [o, e, f] = REACH[lv]; return [-Math.ceil(o / b), Math.ceil((WX + e) / b) - 1, Math.ceil((WZ + f) / b) - 1]; };
const SPANS = LEVELS.map((_, lv) => span(lv));
export const isBaked = (lv, i, j) => { const [lo, hx, hz] = SPANS[lv]; return i >= lo && j >= lo && i <= hx && j <= hz; };
export function bakedTiles(lv) {
  const [lo, hx, hz] = SPANS[lv], out = [];
  for (let j = lo; j <= hz; j++) for (let i = lo; i <= hx; i++) out.push(`${lv},${i},${j}`);
  return out;
}

const hash = (a, b) => h2(a | 0, b | 0) / 4294967296;
function noise(a, b) {
  const ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib, ua = fa * fa * (3 - 2 * fa), ub = fb * fb * (3 - 2 * fb);
  const p = hash(ia, ib), q = hash(ia + 1, ib), r = hash(ia, ib + 1), t = hash(ia + 1, ib + 1);
  return p + (q - p) * ua + (r - p) * ub + (p - q - r + t) * ua * ub;
}

// Rounds a run of corners off.
function chaikin(pts, times = 2) {
  for (let n = 0; n < times; n++) {
    const o = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; o.push([ax * .75 + bx * .25, az * .75 + bz * .25], [ax * .25 + bx * .75, az * .25 + bz * .75]); }
    o.push(pts[pts.length - 1]);
    pts = o;
  }
  return pts;
}

export class TacMap {
  constructor(layout) {
    this.L = layout;
    this.makeSea();
    this.makeFields();
    // The highways, with the four that leave the world carried on from where they go.
    const beyond = [[[40, 2278], [0, 2290], [-196, 2350], [-480, 2412], [-760, 2400], [-1060, 2452], [-1440, 2472], [-3400, 2560]], [[40, 3559], [0, 3560], [-300, 3570], [-620, 3560], [-900, 3604], [-1180, 3622], [-1440, 3648], [-3400, 3700]],
      [[333, 40], [334, 0], [350, -180], [318, -380], [262, -560], [250, -800], [250, -2400]], [[2379, 40], [2378, 0], [2360, -160], [2410, -360], [2470, -560], [2500, -800], [2560, -2400]]];
    this.roads = this.joined(layout.highways).concat(beyond.map((p) => ({ pts: chaikin(p), w: 16 }))).map((r) => ({ ...r, box: boxOf(r.pts, 24) }));
    // The wide streets in town, as the stretches of each that were really built.
    this.avenues = [];
    for (const s of layout.streets) {
      if (s.w < 14) continue;
      for (const [a, b] of this.built(s)) this.avenues.push({ pts: s.v ? [[s.p + .5, a], [s.p + .5, b + 1]] : [[a, s.p + .5], [b + 1, s.p + .5]], w: s.w - 1, main: s.w >= 18, box: s.v ? [s.p - 12, a, s.p + 12, b] : [a, s.p - 12, b, s.p + 12] });
    }
    // The trees that stand in the world, by square: where each is, how wide its crown, and which green. Half of them: all of them is a solid mass.
    const { props } = layout, squares = Array.from({ length: WW * WD }, () => []);
    for (let i = 0; i < props.length; i += PROP_STRIDE) {
      const t = props[i], tx = props[i + 1], tz = props[i + 2], a = props[i + 3];
      if (t !== P.PARKTREE && (t !== P.TREE || layout.ground[tz * WX + tx] !== G.WALK) || hash(tx, tz) < .5) continue;
      const pine = t === P.PARKTREE && a % 5 < 2;
      squares[((tx / WOOD) | 0) + ((tz / WOOD) | 0) * WW].push(tx, tz, pine ? 3 : t === P.TREE ? 2 : 3 + a % 3, pine ? 3 : a % 7 === 0 ? 2 : a & 1);
    }
    this.woods = squares.map((q) => Int16Array.from(q));
    this.crowns = new Map();
    const n = (LEVELS[2].b + EDGE * 2 + 2) | 0;
    this.buf = new Float32Array(n * n); this.tmp = new Float32Array(n * n); this.next = new Int32Array(n * n * 2);
  }

  // The stretches of a street that are road, end to end: junctions and short gaps do not break it.
  built(s, all = false) {
    const [sx0, sz0, sx1, sz1] = s.v ? [s.p, s.a0, s.p, s.a1] : [s.a0, s.p, s.a1, s.p];
    // For its name (all), a street straight along a highway still counts: it is only a highway curving across that takes the road away.
    const under = this.roads.filter(({ box: b }) => b[0] <= sx1 && b[2] >= sx0 && b[1] <= sz1 && b[3] >= sz0).flatMap((r) => r.pts.slice(1).map((q, k) => [r.pts[k], q, r.w / 2 - 1])).filter(([p, q]) => !all || Math.abs(p[0] - q[0]) > 1 && Math.abs(p[1] - q[1]) > 1);
    // Where a highway runs along or over the street, it is the highway that is drawn.
    const hidden = (x, z) => under.some(([a, b, w]) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < w;
    });
    const { ground } = this.L, out = [];
    let a = -1, last = -1;
    for (let k = s.a0; k <= s.a1; k++) {
      const x = s.v ? s.p : k, z = s.v ? k : s.p;
      if (x < 0 || z < 0 || x >= WX || z >= WZ || ground[z * WX + x] !== G.ROAD || (under.length && hidden(x, z))) { if (a >= 0 && k - last > 3) { if (last - a > 30) out.push([a, last]); a = -1; } continue; }
      if (a < 0) a = k;
      last = k;
    }
    if (a >= 0 && last - a > 30) out.push([a, last]);
    return out;
  }

  // The highways as one network: an end that stops just short of another road meets it.
  joined(list) {
    // The ones that go through a town turn at its corners, a little rounded.
    const bend = (pts) => pts.flatMap((p, k) => {
      if (!k || k === pts.length - 1) return [p];
      const cut = (q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]), r = Math.min(9, d / 2) / d; return [p[0] + (q[0] - p[0]) * r, p[1] + (q[1] - p[1]) * r]; };
      const a = cut(pts[k - 1]), b = cut(pts[k + 1]);
      return [a, [(a[0] + b[0] + p[0] * 2) / 4, (a[1] + b[1] + p[1] * 2) / 4], b];
    });
    const all = list.map((r) => ({ pts: r.through ? bend(r.pts) : r.pts.slice(), w: r.w, key: r.key }));
    const near = (p, r) => {
      let best = [Infinity, 0, 0];
      for (let k = 0; k + 1 < r.pts.length; k++) {
        const [ax, az] = r.pts[k], dx = r.pts[k + 1][0] - ax, dz = r.pts[k + 1][1] - az, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(p[0] - ax - dx * t, p[1] - az - dz * t);
        if (d < best[0]) best = [d, ax + dx * t, az + dz * t];
      }
      return best;
    };
    for (const r of all) for (const last of [false, true]) {
      const p = last ? r.pts[r.pts.length - 1] : r.pts[0], hit = all.filter((o) => o !== r).map((o) => near(p, o)).sort((a, b) => a[0] - b[0])[0];
      if (hit && hit[0] > 2 && hit[0] < 40) r.pts[last ? 'push' : 'unshift']([hit[1], hit[2]]);
    }
    return all;
  }

  // Every named street as the stretches that can carry its name.
  get names() {
    if (!this.named) this.named = this.L.streets.filter((s) => s.name).flatMap((s) => this.built(s, true).map(([a, b]) => ({ v: s.v, p: s.p + .5, a, b, w: s.w, name: s.name })));
    return this.named;
  }

  // Where the sea and the rivers are past the edges: the shore keeps bending the way it was heading, and a small island tapers off.
  makeSea() {
    const L = this.L, G0 = L.ground;
    const runsOf = (z) => {
      const out = [];
      let x = 0;
      while (x < WX) {
        while (x < WX && G0[z * WX + x] === G.WATER) x++;
        const a = x;
        while (x < WX && G0[z * WX + x] !== G.WATER) x++;
        if (x > a + 4) out.push([a, x - 1]);
      }
      return out;
    };
    const top = runsOf(0), bot = runsOf(WZ - 1);
    const wob = (z) => (noise(z * .006 + 2, 7.7) - .5) * 60 + (noise(z * .03, 1.3) - .5) * 10;
    const landAt = (runs, wx, d, trend) => {
      const last = runs.reduce((m, r, k) => (r[1] - r[0] > 300 ? k : m), -1);
      for (let k = 0; k < runs.length; k++) {
        const [a, b] = runs[k];
        if (b - a > 300) {
          const right = k === last ? b + trend * d * Math.max(.35, 1 - d / 1600) + wob(d) - wob(0) : b;
          if ((wx >= a || a === 0) && wx <= right) return true;
          continue;
        }
        const c = (a + b) / 2 + d * .06, hw = (b - a) / 2 - d * .28;
        if (hw > 0 && Math.abs(wx - c) <= hw) return true;
      }
      return false;
    };
    this.seaAt = (wx, wz) => {
      if (wx >= WX) return true;
      if (wz < 0) return !landAt(top, wx, -wz, -.45);
      if (wz >= WZ) return !landAt(bot, wx, wz - WZ + 1, -.11);
      return wx > L.coastAt(wz);
    };
  }

  // Closed outlines round everything in f that is at least iso, as one path in tile pixels. Walks the grid once, joining where the
  // line crosses each cell, so a shape of any size comes out as one smooth loop.
  trace(f, n, iso, X, k) {
    const next = this.next, path = new Path2D();
    const V = n * n;
    next.fill(-1, 0, V * 2);
    for (let i = 0; i < n; i++) { f[i] = Math.min(f[i], iso - 1); f[(n - 1) * n + i] = Math.min(f[(n - 1) * n + i], iso - 1); f[i * n] = Math.min(f[i * n], iso - 1); f[i * n + n - 1] = Math.min(f[i * n + n - 1], iso - 1); }
    let any = false;
    for (let y = 0; y < n - 1; y++) for (let x = 0, i = y * n; x < n - 1; x++, i++) {
      const c = (f[i] >= iso ? 1 : 0) | (f[i + 1] >= iso ? 2 : 0) | (f[i + n + 1] >= iso ? 4 : 0) | (f[i + n] >= iso ? 8 : 0);
      if (c === 0 || c === 15) continue;
      any = true;
      const T = i, B = i + n, l = V + i, R = V + i + 1;
      switch (c) {
        case 1: next[T] = l; break; case 2: next[R] = T; break; case 4: next[B] = R; break; case 8: next[l] = B; break;
        case 3: next[R] = l; break; case 6: next[B] = T; break; case 12: next[l] = R; break; case 9: next[T] = B; break;
        case 7: next[B] = l; break; case 11: next[R] = B; break; case 13: next[T] = R; break; case 14: next[l] = T; break;
        case 5: if (f[i] + f[i + 1] + f[i + n] + f[i + n + 1] >= iso * 4) { next[T] = R; next[B] = l; } else { next[T] = l; next[B] = R; } break;
        case 10: if (f[i] + f[i + 1] + f[i + n] + f[i + n + 1] >= iso * 4) { next[l] = T; next[R] = B; } else { next[R] = T; next[l] = B; } break;
      }
    }
    if (!any) return null;
    const at = (e, first) => {
      const v = e >= V, i = v ? e - V : e, x = i % n, y = (i / n) | 0, j = v ? i + n : i + 1, t = (iso - f[i]) / (f[j] - f[i]);
      const px = ((v ? x : x + t) - X) * k, py = ((v ? y + t : y) - X) * k;
      if (first) path.moveTo(px, py); else path.lineTo(px, py);
    };
    for (let e = 0; e < V * 2; e++) {
      if (next[e] < 0) continue;
      let p = e, first = true;
      while (next[p] >= 0) { at(p, first); first = false; const q = next[p]; next[p] = -1; p = q; }
      path.closePath();
    }
    return path;
  }

  soften(f, n, times) {
    const t = this.tmp;
    for (let p = 0; p < times; p++) {
      for (let y = 0; y < n; y++) { const o = y * n; t[o] = f[o]; t[o + n - 1] = f[o + n - 1]; for (let x = 1; x < n - 1; x++) t[o + x] = (f[o + x - 1] + f[o + x] * 2 + f[o + x + 1]) * .25; }
      for (let x = 0; x < n; x++) { f[x] = t[x]; f[(n - 1) * n + x] = t[(n - 1) * n + x]; }
      for (let i = n; i < (n - 1) * n; i++) f[i] = (t[i - n] + t[i] * 2 + t[i + n]) * .25;
    }
  }

  // The fields and the lanes between them, as rectangles of whole blocks, and the runs of edge round each field. Somebody measured these
  // out, so unlike the rest of the ground they are never softened. The farmyards too.
  makeFields() {
    const L = this.L, W = WX + 1, DEEP = WZ + 900, LANE = 5, YARD = 6;
    this.plots = []; this.hedges = [];
    let row = new Uint8Array(W), above = new Uint8Array(W), open = new Map();
    const down = new Int32Array(W).fill(-1), edged = (v) => v > 0 && v !== LANE;
    for (let z = 0; z <= DEEP; z++) {
      const next = new Map();
      for (let x = 0; x < WX; x++) {
        let v = 0;
        if (z < WZ) { const i = z * WX + x, g = L.ground[i]; if (g === G.FIELD) v = 1 + CROP_TONE[L.mark[i] % 7]; else if (g === G.DIRT && L.cropAt(x, z) === -1) v = LANE; }
        else if (z < DEEP) { const f = L.cropAt(x, z); if (f && f !== 7 && !this.seaAt(x, z)) v = f < 0 ? LANE : 1 + CROP_TONE[f % 7]; }
        row[x] = v;
      }
      for (const y of L.yards) if (z >= y.z0 && z <= y.z1 && z < WZ) for (let x = y.x0; x <= y.x1; x++) if (L.ground[z * WX + x] === G.DIRT) row[x] = YARD;
      for (let x = 0, a = 0, h = -1; x < W; x++) {
        if (x && row[x] !== row[x - 1]) {
          if (row[x - 1]) { const key = a * 8192 * 8 + x * 8 + row[x - 1], had = open.get(key); if (had) { had[3] = z + 1; next.set(key, had); } else { const p = [a, z, x, z + 1, row[x - 1] - 1]; this.plots.push(p); next.set(key, p); } }
          a = x;
        }
        const across = row[x] !== above[x] && (edged(row[x]) || edged(above[x]));
        if (across && h < 0) h = x; else if (!across && h >= 0) { this.hedges.push([h, z, x, z]); h = -1; }
        const side = x && row[x] !== row[x - 1] && (edged(row[x]) || edged(row[x - 1]));
        if (side && down[x] < 0) down[x] = z; else if (!side && down[x] >= 0) { this.hedges.push([x, down[x], x, z]); down[x] = -1; }
      }
      open = next;
      [row, above] = [above, row];
    }
  }

  farmland(x, x0, z0, b, s) {
    const tones = [...TAC.field, TAC.lane, TAC.yard], paths = tones.map(() => new Path2D()), all = new Path2D(), line = new Path2D(), near = (r) => r[2] >= x0 - 8 && r[0] <= x0 + b + 8 && r[3] >= z0 - 8 && r[1] <= z0 + b + 8;
    let some = false;
    for (const r of this.plots) if (near(r)) { some = true; for (const p of r[4] === 4 ? [paths[4]] : [paths[r[4]], all]) p.rect((r[0] - x0) * s, (r[1] - z0) * s, (r[2] - r[0]) * s, (r[3] - r[1]) * s); }
    if (!some) return;
    paths.forEach((p, k) => { x.fillStyle = tones[k]; x.fill(p); });
    // The rows things were planted in, one way in some fields and across in the others.
    if (s > .5) {
      const p = new Path2D(), gap = 5;
      for (const r of this.plots) {
        if (r[4] > 3 || !near(r)) continue;
        const [ax, az, bx, bz] = r;
        if (r[4] & 1) for (let v = Math.ceil(ax / gap) * gap; v < bx; v += gap) { p.moveTo((v - x0) * s, (az - z0) * s); p.lineTo((v - x0) * s, (bz - z0) * s); }
        else for (let v = Math.ceil(az / gap) * gap; v < bz; v += gap) { p.moveTo((ax - x0) * s, (v - z0) * s); p.lineTo((bx - x0) * s, (v - z0) * s); }
      }
      x.lineCap = 'butt'; x.lineWidth = Math.max(1, 1.5 * s); x.strokeStyle = TAC.furrow; x.stroke(p);
    }
    for (const r of this.hedges) if (near(r)) { line.moveTo((r[0] - x0) * s, (r[1] - z0) * s); line.lineTo((r[2] - x0) * s, (r[3] - z0) * s); }
    x.save(); x.clip(all); x.lineCap = 'square'; x.lineWidth = Math.max(2, 2.4 * s); x.strokeStyle = TAC.hedge; x.stroke(line); x.restore();
  }

  // The ground under everything: grass, woods, parks and the floor of the towns, each running into the next with no edges, lit a
  // little from the north-west and paler the higher it is. Read every four blocks at every level, so it is the same however close in.
  *backdrop(x, x0, z0, b, s) {
    const L = this.L, Q = 4, M = 18, n = b / Q + M * 2, N = n * n, pix = [new Float32Array(N), new Float32Array(N), new Float32Array(N)], alt = new Float32Array(N), urb = new Float32Array(N), leaf = new Float32Array(N), tmp = new Float32Array(N);
    const blur = (f, r, times) => {
      for (let t = 0; t < times; t++) for (const [src, dst, along, over] of [[f, tmp, 1, n], [tmp, f, n, 1]]) for (let j = 0; j < n; j++) {
        const o = j * over;
        let sum = src[o] * (r + 1);
        for (let k = 0; k < r; k++) sum += src[o + Math.min(n - 1, k) * along];
        for (let k = 0; k < n; k++) { sum += src[o + Math.min(n - 1, k + r) * along] - src[o + Math.max(0, k - r - 1) * along]; dst[o + k * along] = sum / (r * 2 + 1); }
      }
    };
    for (let q = 0; q < n; q++) {
      if ((q & 15) === 15) yield;
      for (let p = 0; p < n; p++) {
        const wx = x0 + (p - M) * Q + 2, wz = z0 + (q - M) * Q + 2, o = p + q * n, inW = wx >= 0 && wz >= 0 && wx < WX && wz < WZ, i = wz * WX + wx;
        const t = inW ? L.terr[i] : L.elevAt(wx, wz);
        const g = inW ? L.ground[i] : G.PARK;
        let c;
        const town = inW && L.townAt(wx, wz);
        if (town) urb[o] = 1;
        if (g === G.FIELD || (g === G.DIRT && (L.cropAt(wx, wz) === -1 || L.yards.some((y) => wx >= y.x0 && wx <= y.x1 && wz >= y.z0 && wz <= y.z1)))) c = TONE.land;      // drawn on top, with their own edges (farmland)
        else if (g === G.DIRT) c = TONE.track;
        else if (g === G.SAND) c = TONE.sand;
        else if (g === G.ROCK || (!inW && t > 128 + noise(wx * .02, wz * .02) * 30)) c = TONE.rock;
        else if (g !== G.PARK && g !== G.WATER && (town || g !== G.ROAD)) c = TONE.town;
        else if (town && g === G.PARK) c = TONE.park;
        else {
          const w = Math.min(1, L.forestAt(wx, wz) * .8 + L.trinityAt(wx, wz) * .35) + (noise(wx * .011, wz * .011) - .5) * .3 + (noise(wx * .05, wz * .05) - .5) * .16, k = ramp(.16, .92, w) * .45;
          if (!inW) leaf[o] = Math.min(1, L.forestAt(wx, wz) * .95);
          // Open ground is never one green: it has dried out to straw in patches.
          const dry = ramp(.5, .82, noise(wx * .013 + 40, wz * .013) * .65 + noise(wx * .045, wz * .045 + 9) * .35) * .6;
          c = [0, 1, 2].map((v) => { const open = TONE.land[v] + (TONE.dry[v] - TONE.land[v]) * dry; return open + (TONE.wood[v] - open) * k; });
        }
        for (let v = 0; v < 3; v++) pix[v][o] = c[v];
        alt[o] = Math.max(0, t);
      }
    }
    // How much of the ground is under trees, going by the trees themselves: it takes on their colour, so a wood thins out into open
    // country and the circles sit in it and not on top of it.
    for (let j = Math.max(0, Math.floor((z0 - M * Q) / WOOD)); j < WD && j * WOOD <= z0 + b + M * Q; j++) for (let i = Math.max(0, Math.floor((x0 - M * Q) / WOOD)); i < WW && i * WOOD <= x0 + b + M * Q; i++) {
      const q = this.woods[i + j * WW];
      for (let k = 0; k < q.length; k += 4) {
        const p = ((q[k] - x0) / Q + M) | 0, r = ((q[k + 1] - z0) / Q + M) | 0;
        if (p >= 0 && r >= 0 && p < n && r < n) leaf[p + r * n] += q[k + 2] * q[k + 2] * .34;
      }
    }
    for (const f of pix) blur(f, 1, 3);
    blur(alt, 2, 2); blur(urb, 5, 3); blur(leaf, 3, 3);
    yield;
    const c = blank(n), g = pen(c), img = g.createImageData(n, n), d = img.data;
    for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) {
      const o = p + q * n, l = q * n + Math.max(0, p - 1), r = q * n + Math.min(n - 1, p + 1), u = Math.max(0, q - 1) * n + p, e = Math.min(n - 1, q + 1) * n + p;
      const lit = Math.max(-9, Math.min(9, ((alt[r] - alt[l]) * .6 + (alt[e] - alt[u]) * .45) * 2.2)) + Math.min(15, alt[o] * .12), k = Math.min(1, urb[o]) * .5, m = Math.pow(Math.min(1, leaf[o]), .6) * .88;
      for (let v = 0; v < 3; v++) { const c = pix[v][o] + (TONE.town[v] - pix[v][o]) * k; d[o * 4 + v] = c + (TONE.canopy[v] - c) * m + lit; }
      d[o * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(c, -M * Q * s, -M * Q * s, n * Q * s, n * Q * s);
    c.width = c.height = 0;
  }

  // One tile, a layer at a time, so it can be spread over several frames.
  *steps(lv, ti, tj) {
    const L = this.L, { b, st, s } = LEVELS[lv], n = b / st + EDGE * 2 + 1, x0 = ti * b, z0 = tj * b, k = st * s;
    const c = blank(PX + GUT * 2), x = pen(c);
    x.translate(GUT, GUT);
    x.lineJoin = 'round'; x.lineCap = 'round';
    yield* this.backdrop(x, x0, z0, b, s);
    // What is at each point: the ground class, and how high it is.
    const cls = new Uint8Array(n * n), alt = new Float32Array(n * n), g16 = 16, gx0 = Math.floor((x0 - EDGE * st) / g16) - 1, gz0 = Math.floor((z0 - EDGE * st) / g16) - 1, gn = Math.ceil((n * st) / g16) + 4;
    const leaves = x0 - EDGE * st < 0 || z0 - EDGE * st < 0 || x0 + b + EDGE * st >= WX || z0 + b + EDGE * st >= WZ, E = leaves ? new Float32Array(gn * gn) : null;
    if (leaves) for (let gz = 0; gz < gn; gz++) for (let gx = 0; gx < gn; gx++) E[gx + gz * gn] = L.elevAt((gx + gx0) * g16, (gz + gz0) * g16);
    const rise = (wx, wz) => {
      const fx = wx / g16 - gx0, fz = wz / g16 - gz0, ix = fx | 0, iz = fz | 0, ux = fx - ix, uz = fz - iz, q = ix + iz * gn;
      return (E[q] * (1 - ux) + E[q + 1] * ux) * (1 - uz) + (E[q + gn] * (1 - ux) + E[q + gn + 1] * ux) * uz;
    };
    let hi = -99;
    for (let q = 0; q < n; q++) {
      if ((q & 127) === 127) yield;
      const wz = z0 + (q - EDGE) * st;
      for (let p = 0; p < n; p++) {
        const wx = x0 + (p - EDGE) * st, o = p + q * n;
        if (wx >= 0 && wz >= 0 && wx < WX && wz < WZ) {
          const i = wz * WX + wx, g = L.ground[i];
          cls[o] = g === G.PARK && L.terr[i] < -2 ? G.WATER : g;
          alt[o] = L.terr[i];
        } else if (this.seaAt(wx, wz)) { cls[o] = G.WATER; alt[o] = -4; } else { cls[o] = G.PARK; alt[o] = rise(wx, wz); }
        if (alt[o] > hi) hi = alt[o];
      }
    }
    yield;
    const f = this.buf, has = new Set(cls);
    const shape = (g, soft) => { for (let i = 0; i < n * n; i++) f[i] = cls[i] === g ? 1 : 0; this.soften(f, n, soft); return this.trace(f, n, .5, EDGE, k); };
    const fill = (path, col) => { if (path) { x.fillStyle = col; x.fill(path); } };
    const stroke = (path, col, w) => { if (path) { x.strokeStyle = col; x.lineWidth = w; x.stroke(path); } };

    // The lie of the land: a line at each step up, and a stronger one every fourth.
    const gap = lv === 0 ? 16 : 8;
    if (hi > gap) {
      for (let i = 0; i < n * n; i++) f[i] = alt[i];
      this.soften(f, n, st === 1 ? 8 : st === 2 ? 5 : 3);
      const keep = f.slice(0, n * n);
      for (let h = gap; h <= hi; h += gap) {
        f.set(keep);
        const main = h % (gap * 4) === 0;
        stroke(this.trace(f, n, h, EDGE, k), main ? TAC.contourMain : TAC.contour, main ? 1.3 : 1);
        if (main) yield;
      }
      yield;
    }
    this.farmland(x, x0, z0, b, s);
    yield;
    // Water, paler along the shore the way a chart has it.
    const wet = has.has(G.WATER) ? shape(G.WATER, st === 1 ? 4 : st === 2 ? 3 : 2) : null;
    if (wet) {
      fill(wet, TAC.water);
      x.save(); x.clip(wet);
      x.globalAlpha = .4;
      for (const w of [1, .6, .28]) stroke(wet, TAC.shallow, Math.min(26 * s, k * EDGE * 1.6) * w);
      x.globalAlpha = 1;
      x.restore();
      stroke(wet, TAC.shore, lv === 0 ? 1 : 1.4);
      yield;
    }
    if (has.has(G.PROM)) fill(shape(G.PROM, 1), TAC.deckwood);
    const way = has.has(G.ROAD) ? shape(G.ROAD, st === 1 ? 2 : 1) : null;
    if (lv > 1) stroke(way, TAC.roadEdge, 1.6);
    fill(way, TAC.street);
    const near = (r) => r.box[2] > x0 - 40 && r.box[0] < x0 + b + 40 && r.box[3] > z0 - 40 && r.box[1] < z0 + b + 40;
    const line = (pts) => { const p = new Path2D(); pts.forEach(([px, pz], i) => (i ? p.lineTo((px - x0) * s, (pz - z0) * s) : p.moveTo((px - x0) * s, (pz - z0) * s))); return p; };
    const avs = this.avenues.filter(near).sort((p, q) => p.main - q.main).map((r) => [line(r.pts), r.w * s, r.main]), hws = this.roads.filter(near).map((r) => [line(r.pts), r.w * s]);
    x.lineCap = 'butt';
    for (const [p, w, main] of avs) stroke(p, main ? TAC.avenue : TAC.road, Math.max(1.6, w));
    x.lineCap = 'round';
    yield;
    yield* this.trees(x, lv, x0, z0, b, s);
    yield* this.buildings(x, lv, x0, z0, b, s);
    for (const [p, w] of hws) stroke(p, TAC.highwayEdge, Math.max(3, w + 1) + (lv === 0 ? 1.4 : 2.4));
    for (const [p, w] of hws) stroke(p, TAC.highway, Math.max(3, w + 1));
    this.settlements(x, lv, x0, z0, b, s);
    return c;
  }

  // One crown: a disc with a thin dark rim and its shade on the ground beside it. Drawn once for each size and green, then stamped. The
  // rim and the shade keep their share of it at every scale, so a wood is as dark from far out as it is close in.
  // Up on high ground they are paler, as the ground is (up: how many steps).
  crown(lv, s, r, tone, up) {
    const key = lv * 1000 + r * 100 + tone * 10 + up, had = this.crowns.get(key);
    if (had) return had;
    const R = (r + .4) * s, rim = .33 * s, half = Math.ceil(R * 1.5) + 2, c = blank(half * 2);
    const x = pen(c), disc = (dx, dz, rad) => { x.beginPath(); x.arc(half + dx, half + dz, rad, 0, 6.2832); };
    disc(R * .28, R * .38, R); x.fillStyle = TAC.treeShade; x.fill();
    disc(0, 0, R); x.fillStyle = `rgb(${rgbOf(tone === 3 ? TAC.pine : TAC.tree[tone]).map((v) => v + up * 6.5).join()})`; x.fill();
    disc(0, 0, R - rim / 2); x.lineWidth = rim; x.strokeStyle = TAC.treeEdge; x.stroke();
    const it = { c, half };
    this.crowns.set(key, it);
    return it;
  }

  // The trees, each a circle the size of its crown where it really stands, and past the edges woods of the same thickness.
  *trees(x, lv, x0, z0, b, s) {
    const L = this.L, pad = 8, ax = x0 - pad, az = z0 - pad, bx = x0 + b + pad, bz = z0 + b + pad;
    let done = 0;
    const put = (wx, wz, r, tone, alt) => { const { c, half } = this.crown(lv, s, r, tone, Math.round(Math.max(0, Math.min(15, alt * .12)) / 6.5)); x.drawImage(c, (wx + .5 - x0) * s - half, (wz + .5 - z0) * s - half); };
    x.globalAlpha = .84;
    for (let j = Math.max(0, Math.floor(az / WOOD)); j < WD && j * WOOD <= bz; j++) for (let i = Math.max(0, Math.floor(ax / WOOD)); i < WW && i * WOOD <= bx; i++) {
      const q = this.woods[i + j * WW];
      for (let k = 0; k < q.length; k += 4) {
        if (q[k] < ax || q[k] > bx || q[k + 1] < az || q[k + 1] > bz) continue;
        put(q[k], q[k + 1], q[k + 2], q[k + 3], L.terr[q[k + 1] * WX + q[k]]);
        if (++done % 900 === 0) yield;
      }
    }
    if (ax < 0 || az < 0 || bx > WX || bz > WZ) {
      const ways = this.roads.filter((r) => r.box[2] > ax && r.box[0] < bx && r.box[3] > az && r.box[1] < bz).flatMap((r) => r.pts.slice(1).map((q, k) => [r.pts[k], q]));
      const onRoad = (wx, wz) => ways.some(([p, q]) => { const dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((wx - p[0]) * dx + (wz - p[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(wx - p[0] - dx * t, wz - p[1] - dz * t) < 14; });
      for (let wz = Math.ceil(az / 6) * 6; wz <= bz; wz += 6) {
        for (let wx = Math.ceil(ax / 6) * 6; wx <= bx; wx += 6) {
          if (wx >= 0 && wz >= 0 && wx < WX && wz < WZ) { wx = Math.floor(WX / 6) * 6; continue; }
          const v = hash(wx, wz);
          if (v >= L.forestAt(wx, wz) * .8 || hash(wx + 1, wz) < .5 || this.seaAt(wx, wz) || onRoad(wx, wz) || L.elevAt(wx, wz) > 135 || (wz >= WZ && L.cropAt(wx, wz) !== 0)) continue;
          const a = Math.floor(v * 9999), pine = a % 5 < 2;
          put(wx + a % 4, wz + (a >> 3) % 4, pine ? 3 : 3 + a % 3, pine ? 3 : a % 7 === 0 ? 2 : a & 1, L.elevAt(wx, wz));
          done++;
        }
        if ((wz / 6) % 6 === 0) yield;
      }
    }
    x.globalAlpha = 1;
    yield;
  }

  // Every building as its own footprint: the taller it is, the paler, and the longer the shadow it throws.
  *buildings(x, lv, x0, z0, b, s) {
    const L = this.L, { lot, height } = L;
    const drawn = [];
    let done = 0;
    for (const q of L.buildings) {
      if (q.x1 < x0 - 4 || q.x0 > x0 + b + 4 || q.z1 < z0 - 4 || q.z0 > z0 + b + 4) continue;
      const on = (wx, wz) => wx >= q.x0 && wx <= q.x1 && wz >= q.z0 && wz <= q.z1 && lot[wz * WX + wx] === q.id && height[wz * WX + wx] > 0;
      const fl = Math.max(0, (q.top - STREET_Y) / 6), a = fl < 2.5 ? 0 : fl < 5 ? 1 : fl < 10 ? 2 : 3;
      const body = new Path2D(), edge = lv > 0 ? new Path2D() : null;
      // Rows that match the one above join it, so a plain building is one rectangle.
      let open = [];
      const px = (wx) => (wx - x0) * s, pz = (wz) => (wz - z0) * s;
      const shut = (r, z) => body.rect(px(r[0]), pz(r[2]), (r[1] - r[0]) * s, (z - r[2]) * s);
      for (let wz = q.z0; wz <= q.z1 + 1; wz++) {
        const runs = [];
        for (let wx = q.x0; wx <= q.x1; wx++) {
          if (!on(wx, wz)) continue;
          const a0 = wx;
          while (on(wx, wz)) wx++;
          runs.push([a0, wx, wz]);
        }
        const kept = [];
        for (const r of open) { const m = runs.find((o) => o[0] === r[0] && o[1] === r[1]); if (m) { m[2] = r[2]; kept.push(m); } else shut(r, wz); }
        open = runs;
        if (!edge) continue;
        for (let wx = q.x0; wx <= q.x1; wx++) {
          if (on(wx, wz) === on(wx, wz - 1)) continue;
          const a0 = wx, up = on(wx, wz);
          while (wx <= q.x1 && on(wx, wz) !== on(wx, wz - 1) && on(wx, wz) === up) wx++;
          edge.moveTo(px(a0), pz(wz)); edge.lineTo(px(wx), pz(wz));
          wx--;
        }
      }
      if (edge) for (let wx = q.x0; wx <= q.x1 + 1; wx++) for (let wz = q.z0; wz <= q.z1; wz++) {
        if (on(wx, wz) === on(wx - 1, wz)) continue;
        const a0 = wz, up = on(wx, wz);
        while (wz <= q.z1 && on(wx, wz) !== on(wx - 1, wz) && on(wx, wz) === up) wz++;
        edge.moveTo(px(wx), pz(a0)); edge.lineTo(px(wx), pz(wz));
        wz--;
      }
      drawn.push({ body, edge, col: roofOf(q, a), drop: Math.min(7, 1 + fl * .45) * s });
      if (++done % 24 === 0) yield;
    }
    if (lv > 0) {
      x.fillStyle = TAC.shadow;
      for (const { body, drop } of drawn) { x.save(); x.translate(drop * .75, drop); x.fill(body); x.restore(); }
      yield;
    }
    for (const { body, edge, col } of drawn) {
      x.fillStyle = col;
      x.fill(body);
      if (!edge) continue;
      // Close in, the parapet round the roof catches the light.
      if (lv > 1) { x.save(); x.clip(body); x.strokeStyle = TAC.rim; x.lineWidth = 2.4 * s; x.stroke(edge); x.restore(); }
      x.strokeStyle = TAC.roofEdge; x.lineWidth = lv === 1 ? .6 : 1; x.stroke(edge);
    }
  }

  // A settlement is drawn in the same tones as the towns (board, tin, tarpaulin), on darker ground and packed closer, and what marks it out is its wall: one clean
  // pale line right round it. The hall is the palest thing inside.
  settlements(x, lv, x0, z0, b, s) {
    const px = (wx) => (wx - x0) * s, pz = (wz) => (wz - z0) * s;
    for (const c of this.L.camps) {
      if (c.x1 < x0 - 12 || c.x0 > x0 + b + 12 || c.z1 < z0 - 12 || c.z0 > z0 + b + 12) continue;
      const rect = (p, pad = 0) => [px(p.x0 + pad), pz(p.z0 + pad), (p.x1 - p.x0 + 1 - pad * 2) * s, (p.z1 - p.z0 + 1 - pad * 2) * s];
      x.fillStyle = TAC.camp; x.fillRect(...rect(c));
      x.lineWidth = lv < 2 ? .6 : 1; x.strokeStyle = TAC.roofEdge;
      for (const p of c.parts) {
        const kind = CAMP_KIND[p.t];
        if (!kind || (lv === 0 && kind !== 'roof')) continue;
        if (kind === 'small' && lv < 2) continue;
        x.fillStyle = kind === 'green' ? TAC.campGreen : kind === 'small' ? TAC.campStall : TAC.campRoof[Math.floor(hash(p.x0 * 7, p.z0 * 3 + 5) * TAC.campRoof.length)];
        x.fillRect(...rect(p));
        if (lv > 1 && kind === 'roof') x.strokeRect(...rect(p));
      }
      if (c.hall) { x.fillStyle = TAC.campHall; x.fillRect(...rect(c.hall)); if (lv > 0) x.strokeRect(...rect(c.hall)); }
      const w = Math.max(1.4, 2 * s);
      x.lineJoin = 'miter';
      x.lineWidth = w + 2; x.strokeStyle = TAC.campWallEdge; x.strokeRect(...rect(c, 1));
      x.lineWidth = w; x.strokeStyle = TAC.campWall; x.strokeRect(...rect(c, 1));
      x.lineJoin = 'round';
    }
  }
}

function boxOf(pts, pad) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, z] of pts) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); }
  return [a - pad, b - pad, c + pad, d + pad];
}

// What each part of a settlement is on the map. Anything not named here (lamps, signs, barriers) is left off.
const CAMP_KIND = {};
for (const t of ['commons', 'humvee', 'mechyard', 'clinic', 'bar', 'rowhouse', 'trailer', 'workshop', 'kitchen', 'school', 'shelter', 'stack', 'shack', 'tent', 'stable', 'bunk', 'bigtent', 'bunker', 'hut', 'greenhouse', 'cabin', 'ambulance', 'hallchurch', 'ferry', 'lifeboat', 'crane', 'tank', 'tower']) CAMP_KIND[t] = 'roof';
for (const t of ['stall', 'canopy', 'laundry', 'table', 'booth', 'racks', 'range', 'windmill', 'wreck', 'smokers']) CAMP_KIND[t] = 'small';
for (const t of ['crops', 'garden', 'court', 'graves']) CAMP_KIND[t] = 'green';
