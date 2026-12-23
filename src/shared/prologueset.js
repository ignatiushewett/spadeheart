// The place the prologue happens in: a straight road down a valley in the south of Georgia, farmland and pine woods either side and one lake, and
// at the far end of it the walled mill town that is falling, under the same sort of wooded ridges, with a line of peaks behind them, as stand
// south-west of Ballarat. A film set: nowhere on the island, nobody can walk to it, and only what the camera ever sees of it is built. It is
// made of the same blocks, meshed and lit the same way, as everything else.
//
// Its own coordinates: x runs along the road (the town is at the high end, and the car drives towards 0), z across it (the lake is on the low
// side, the camera on the high). SET.x and SET.z say where in the world that puts it: far off the edge of the map, where nothing else is drawn.
import { CS } from './constants.js';
import { M, GRASS_KIND, grassSees } from './materials.js';
import { r2, r3, noise2, fbm2, makeRng } from './rng.js';

export const SET = { x: -8192, z: -4096, x0: -224, x1: 2240, z0: -1088, z1: 768, road: 11 };
// The town, inside its wall; the gate is where the road meets it. mast: what the message is going out from.
export const TOWN = { x0: 1440, x1: 1712, z0: -196, z1: 104, gate: 8, ground: 10, mast: { x: 1476, z: -46, h: 88 } };
export const SILOS = { h: 64, tower: 90 };   // how high the grain silos are, and the lift tower at the end of them
export const WRECKS = [[1386, 3, 1, M.CAR_S, -1], [1352, -8, 1, M.BURNT, 1], [1190, 6, 1, M.CAR_W, -1], [1010, -11, 1, M.CAR_B, -1], [842, 6, 1, M.BURNT, 1], [816, 5, 1, M.CAR_R, -1], [604, -10, 1, M.CAR_K, -1], [392, 6, 1, M.CAR_S, 1], [180, -10, 1, M.CAR_W, -1], [60, 6, 1, M.TAXI, 1]];   // the cars left on the road: x, z, lying along it, paint, which way it faces
export const LAKE = { x: 640, z: -190, rx: 310, rz: 148 };

const P = CS + 2, PP = P * P, P3 = P * P * P;
const sstep = (k) => { k = k < 0 ? 0 : k > 1 ? 1 : k; return k * k * (3 - 2 * k); };
const WET = 0;   // no ground there at all: the lake

// How far up out of the valley the land is: nothing along the bottom of it, then long low ridges round the end and both sides, and a line
// of tops and saddles a little higher behind them. (The island's own hills are made the same way: elev0 in layout.js.)
const ridged = (a, b, o) => { const r = 1 - Math.abs(2 * fbm2(a + o, b + o * .7, 4) - 1); return r * r; };
const out = (x, z) => Math.hypot(Math.max(0, x - 900), z * 1.32);
function hills(x, z) {
  const u = out(x, z), k = sstep((u - 830) / 330);
  if (k <= 0) return 0;
  const turn = Math.atan2(z * 1.32, Math.max(0, x - 900)), along = turn * 1150 + Math.sign(z) * Math.max(0, 900 - x), line = 1170 + 150 * (fbm2(along * .0016 + 41, 7.3, 2) - .5);
  // Low behind the town, where the road used to go through: first light comes in by it.
  const pass = 1 - .5 * sstep(1 - Math.abs(turn + .1) / .27);
  return pass * (k * (13 + 19 * ridged(along * .0027, u * .006, 5)) + sstep(1 - Math.abs(u - line) / 240) * (7 + 21 * ridged(along * .0036, u * .0052, 13) + 8 * fbm2(along * .011 + 3, u * .01, 3)));
}
export const lakeAt = (x, z) => ((x - LAKE.x) / LAKE.rx) ** 2 + ((z - LAKE.z) / LAKE.rz) ** 2 + (fbm2(x * .011 + 4, z * .011 + 9, 3) - .5) * .85;

// The fields: a patchwork of them, each its own crop or none, with trees and wire along the lines between. what: 0 pasture, 1 hay grass,
// 2 wheat, 3 cotton, 4 ploughed.
const FIELD = { w: 148, d: 96 };
const fieldAt = (x, z) => {
  const row = Math.floor(z / FIELD.d), sx = x + 1000 + row * 61, col = Math.floor(sx / FIELD.w), fx = sx - col * FIELD.w, fz = z - row * FIELD.d, q = r2(col * 7 + 3, row * 13 + 5);
  // (The ones the camera goes over are picked: something in every other one of them.)
  return { what: row === 0 ? [3, 0, 2, 3, 1][((col % 5) + 5) % 5] : q < .34 ? 0 : q < .52 ? 1 : q < .7 ? 2 : q < .86 ? 3 : 4, edge: Math.min(fx, fz, FIELD.w - fx, FIELD.d - fz), row };
};
const woodAt = (x, z) => fbm2(x * .0062 + 3, z * .0062 + 8, 3) + .16 * sstep((Math.abs(z) - 230) / 260) - .3 * sstep(1 - Math.abs(z - 30) / 95);

// The ground at (x, z): how high its top block is (WET for the lake), what that is made of, and what is growing out of it, how tall. Further
// off it goes in steps of two and then four blocks, which from there look like one.
const at = { top: 0, id: 0, up: 0, plant: 0 };
const stepOf = (x, z) => { const cx = (Math.floor(x / CS) + .5) * CS, cz = (Math.floor(z / CS) + .5) * CS; return out(cx, cz) > 800 && cx < 1980 && Math.abs(cz) < 230 && cx > 1400 ? 2 : out(cx, cz) > 780 || Math.abs(cz) > 420 ? 4 : Math.abs(cz) > 200 ? 2 : 1; };
let kept = new Map();
function ground(x, z) {
  const q = stepOf(x, z);
  if (q === 1) { groundOf(x, z, 1); return; }
  const a = Math.floor(x / q), b = Math.floor(z / q), key = ((a + 32768) * 65536 + b + 32768) * 2 + (q >> 2), had = kept.get(key);
  if (had) { at.top = had[0]; at.id = had[1]; at.up = had[2]; at.plant = had[3]; return; }
  groundOf(a * q + (q >> 1), b * q + (q >> 1), q);
  if (kept.size > 60000) kept = new Map();
  kept.set(key, [at.top, at.id, at.up, at.plant]);
}
function groundOf(x, z, q) {
  at.up = 0; at.plant = 0;
  const d = Math.abs(z);
  const inTown = x >= TOWN.x0 - 10 && x <= TOWN.x1 + 8 && z >= TOWN.z0 - 8 && z <= TOWN.z1 + 8;
  if (inTown) { at.top = TOWN.ground - 1; at.id = d <= 6 ? M.PATH : noise2(x * .09, z * .09) < .4 ? M.PATH : M.GRAVEL; return; }
  // The road: two lanes, its lines worn, its edges broken, up on its bank. It stops at the town.
  if (d <= 9 && x < TOWN.x1) {
    at.top = SET.road - 1;
    const worn = noise2(x * .11 + 3, z * .2);
    if (d > 7 || (d === 7 && worn < .42)) { at.id = M.GRAVEL; return; }
    at.id = d === 0 && (((x % 14) + 14) % 14) < 7 && worn > .3 ? M.LINE_Y : d === 6 && worn > .36 ? M.LINE_W : noise2(x * .05, z * .13 + 9) < .36 ? M.ASPHALT2 : M.ASPHALT;
    return;
  }
  const near = noise2(x * .08, z * .08);
  if (d <= 15 && x < TOWN.x1) { at.top = d <= 10 ? 9 : 8; at.id = near < .5 ? M.GRASS_DRY : M.GRASS2; return; }
  // The lake, and the wet ground round it.
  if (d > 24 && Math.abs(x - LAKE.x) < LAKE.rx + 90 && Math.abs(z - LAKE.z) < LAKE.rz + 60) {
    const l = lakeAt(x, z);
    if (l < 1) { at.top = WET; return; }
    if (l < 1.14) { at.top = 8; at.id = l < 1.05 ? M.DIRT : M.GRASS2; if (r2(x, z) < .42 && noise2(x * .05, z * .05 + 40) > .4) { at.up = 1 + (r2(z, x) < .4 ? 1 : 0); at.plant = M.REED; } return; }
  }
  const e = hills(x, z), flat = Math.min(sstep((d - 15) / 70), sstep((Math.max(TOWN.x0 - x, x - TOWN.x1, TOWN.z0 - z, z - TOWN.z1) - 8) / 60)), wood = woodAt(x, z);
  const land = 9 + Math.max(0, flat * ((fbm2(x * .0058 + 11, z * .0058 + 5, 3) - .36) * 15)) + e;
  at.top = q === 4 ? Math.round(land / 2) * 2 : Math.round(land);
  if (e > 5) {
    // Woods on the hills, seen from too far off to be trees: the tops of them, no two the same height, and clearings between.
    const trees = wood + .3 * sstep(e / 26) - .1 * near;
    at.id = near < .4 ? M.GRASS_DRY : M.GRASS2;
    if (trees > .5) { const h = r2(x + 7, z + 3); at.top += h < .12 ? 4 : 8 + 2 * Math.floor(r2(z, x) * 4); at.id = near < .62 ? M.LEAF : M.LEAF3; }
    return;
  }
  const f = fieldAt(x, z);
  if (wood > .53 || f.edge < 3) { at.id = near < .5 ? M.GRASS : M.GRASS2; return; }
  at.id = f.what === 4 || f.what === 3 ? M.DIRT : near < (f.what ? .7 : .45) ? M.GRASS_DRY : M.GRASS2;
  // (From a way off a crop is the top of the ground, that much higher.)
  if (q > 1 && f.what && f.what < 4) { at.top++; at.id = f.what === 1 ? M.REED : f.what === 2 ? M.WHEAT : r2(x, z) < .3 ? M.COTTON : M.LEAF3; return; }
  if (f.what === 1) { if (noise2(x * .03, z * .03) > .3) { at.up = 1; at.plant = M.REED; } }
  else if (f.what === 2) { if (noise2(x * .035 + 9, z * .035) > .25) { at.up = 1; at.plant = M.WHEAT; } }
  else if (f.what === 3) { if (q === 1 ? ((z % 3) + 3) % 3 === 0 && r2(x, z) > .16 : r2(x, z) > .3) { at.up = 1; at.plant = r2(z, x) < .34 ? M.COTTON : M.LEAF3; } }
}

// Everything that stands on it. Each is a box it fits in, and how to put it up, given ways to set one block or a box of them.
let things = null, poles = [];
const CELL = 32, bins = new Map();
function build() {
  if (things) return;
  things = [];
  const rng = makeRng(90210);
  // (part: something that will not be standing at the end of it, so it is a mesh of its own. See setChunks.)
  const add = (x0, y0, z0, x1, y1, z1, draw, part = '') => {
    const t = { x0, y0, z0, x1, y1, z1, draw, part };
    things.push(t);
    for (let cz = Math.floor((z0 - 1) / CELL); cz <= Math.floor((z1 + 1) / CELL); cz++) for (let cx = Math.floor((x0 - 1) / CELL); cx <= Math.floor((x1 + 1) / CELL); cx++) {
      const k = cx + cz * 4096;
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k).push(t);
    }
  };
  const topOf = (x, z) => { ground(x, z); return at.top; };
  const YARDS = [[960, -112, 1072, -20], [188, -84, 252, -20], [664, -76, 700, -20]];   // round the farm, the chapel and the shack: kept clear

  // --- What grows -------------------------------------------------------------------------------------------
  const pine = (x, y, z, s) => {
    const tall = 13 + s % 7;
    add(x - 4, y, z - 4, x + 4, y + tall + 1, z + 4, (put) => {
      for (let k = 0; k < tall - 1; k++) put(x, y + k, z, M.TRUNK);
      // Loblollies: bare for most of their height, and what there is at the top of it in loose shelves.
      let prev = 4;
      for (let k = Math.floor(tall * .5); k <= tall; k++) {
        const r = prev = Math.min(prev, Math.round((tall - k) * .5 + (k & 1 ? 1 : 0)));
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dz * dz <= r * r + 1 && r3(x + dx, k, z + dz) > .12) put(x + dx, y + k, z + dz, dx || dz || k >= tall - 1 ? M.LEAF : M.TRUNK);
      }
    });
  };
  const oak = (x, y, z, s) => {
    const r = 5 + s % 3, h = 5 + s % 2;
    add(x - r - 1, y, z - r - 1, x + r + 1, y + h + 5, z + r + 1, (put) => {
      for (let k = 0; k < h; k++) { put(x, y + k, z, M.TRUNK); if (k < 2) put(x + 1, y + k, z, M.TRUNK); }
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let q = 1; q < r - 1; q++) put(x + a * q, y + h - 1 + (q >> 1), z + b * q, M.TRUNK);
      for (let dy = 0; dy <= 4; dy++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const q = (dx * dx + dz * dz) / (r * r) + ((dy - 1) * (dy - 1)) / 10;
        if (q < .72 + r3(x + dx, dy, z + dz) * .4) put(x + dx, y + h + dy, z + dz, s % 3 ? M.LEAF : M.LEAF2);
      }
    });
  };
  const snag = (x, y, z, s) => {
    const h = 7 + s % 5, a = s & 1 ? 1 : -1;
    add(x - 3, y, z - 3, x + 3, y + h, z + 3, (put) => {
      for (let k = 0; k < h; k++) put(x, y + k, z, M.LOG);
      for (let q = 1; q <= 2; q++) { put(x + a * q, y + h - 4 + q - 1, z, M.LOG); put(x + a * q, y + h - 4 + q, z, M.LOG); }
      put(x, y + h - 3, z - a, M.LOG); put(x, y + h - 2, z - a, M.LOG); put(x, y + h - 2, z - a * 2, M.LOG);
    });
  };
  for (let z = -520; z < 520; z += 8) for (let x = SET.x0; x < 1980; x += 8) {
    const px = x + Math.floor(r2(x, z) * 7), pz = z + Math.floor(r2(z, x) * 7), q = r2(x + 5, z + 5), s = Math.floor(r2(x + 1, z + 7) * 9999), d = Math.abs(pz);
    // Nothing between the road and the camera, or up against the town's wall.
    if (d < 20 || (pz > 0 && pz < 74 && px < 1300)) continue;
    if (px > TOWN.x0 - 40 && px < TOWN.x1 + 20 && pz > TOWN.z0 - 20 && pz < TOWN.z1 + 20) continue;
    if (YARDS.some((y) => px > y[0] && px < y[2] && pz > y[1] && pz < y[3])) continue;
    const top = topOf(px, pz);
    if (!top || out(px, pz) > 850) continue;
    const wood = woodAt(px, pz), l = lakeAt(px, pz), f = fieldAt(px, pz);
    // Down to the water it is open, but for a tree here and there.
    if (pz < 0 && pz > -90 && px > 300 && px < 930) { if (q < .035) (s % 3 ? oak : pine)(px, top + 1, pz, s); continue; }
    if (l < 1.3 && l > 0 && Math.abs(px - LAKE.x) < 420 && Math.abs(pz - LAKE.z) < 200) { if (q < .1) (s % 4 ? oak : snag)(px, top + 1, pz, s); continue; }
    if (wood > .53) { if (q < .62) (s % 6 ? pine : oak)(px, top + 1, pz, s); }
    else if (f.edge < 6 && f.row % 2 && q < .3) (s % 3 ? oak : pine)(px, top + 1, pz, s);
    else if (q < .008) (s % 3 ? oak : pine)(px, top + 1, pz, s);
  }

  // --- Along the road ---------------------------------------------------------------------------------------
  // The line that fed the port: a pole every so often along the far side, a couple of them over.
  for (let x = SET.x0 + 20, n = 0; x < TOWN.x0 - 20; x += 58, n++) {
    const z = -13, y = topOf(x, z) + 1, tilt = n % 13 === 7 ? 2 : 0;
    poles.push(tilt === 2 ? null : [x + .5 + (tilt ? 3 : 0), y + 16, z + .5]);
    add(x - 2, y - 1, z - 5, x + 12, y + 17, z + 5, (put) => {
      const lean = (k) => (tilt === 1 ? Math.floor(k / 4) : 0);
      if (tilt === 2) { for (let k = 0; k < 11; k++) put(x + k, y, z + (k >> 3), M.LOG); for (let q = -2; q <= 2; q++) put(x + 10, y, z + 1 + q, M.LOG); put(x, y + 1, z, M.LOG); return; }
      for (let k = -1; k < 16; k++) { put(x + lean(k), y + k, z, M.LOG); if (lean(k) !== lean(k + 1)) put(x + lean(k + 1), y + k, z, M.LOG); }
      for (let q = -3; q <= 3; q++) put(x + lean(14), y + 14, z + q, M.WOOD_D);
      for (const q of [-3, 0, 3]) put(x + lean(14), y + (q ? 15 : 16), z + q, M.STEEL);
      if (n % 4 === 1) for (let k = 10; k <= 12; k++) for (let a = 1; a <= 2; a++) put(x + lean(k), y + k, z + a, M.STEEL_D);
    });
  }
  // Cars that got no further, off on the verge, the way they were left. The same cars there are everywhere else.
  const car = (x, z, along, paint, nose = 1) => {
    const y = SET.road;
    add(x, y - 2, z, x + (along ? 9 : 4), y + 4, z + (along ? 4 : 9), (put) => {
      const p = (l, w, h, id) => { const q = nose > 0 ? l : 8 - l; if (along) put(x + q, y + h, z + w, id); else put(x + w, y + h, z + q, id); };
      for (let l = 0; l < 9; l++) for (let w = 0; w < 4; w++) {
        const side = w === 0 || w === 3, end = l === 0 || l === 8;
        p(l, w, 0, (l === 1 || l === 7) && side ? M.TIRE : M.STEEL_D);
        p(l, w, 1, end && side && paint !== M.BURNT ? (l ? M.HEADLIGHT : M.TAILLIGHT) : paint);
        if (l >= 2 && l <= 6) p(l, w, 2, paint === M.BURNT ? (side && l % 2 ? 0 : paint) : l === 2 || l === 6 || side ? M.CAR_GLASS : paint);
      }
    });
  };
  for (const [x, z, along, paint, nose] of WRECKS) car(x, z, along, paint, nose);
  // A fishing shack on the lake: tin roof, up on piles, and somewhere to tie a boat.
  const shack = (x, z0, w, wall) => {
    const y = 10;
    add(x - 2, 4, z0 - 12, x + w + 2, y + 9, z0 + 3, (put, box) => {
      for (let a = 0; a <= w; a += 4) for (const b of [0, -4, -9]) box(x + a, 4, z0 + b, x + a, y - 1, z0 + b, M.LOG);
      box(x - 1, y, z0 - 10, x + w + 1, y, z0 + 1, M.PLANK);
      box(x, y + 1, z0 - 9, x + w, y + 4, z0 - 2, wall); box(x + 1, y + 1, z0 - 8, x + w - 1, y + 4, z0 - 3, 0);
      for (const a of [2, w - 3]) box(x + a, y + 2, z0 - 2, x + a + 1, y + 3, z0 - 2, M.CAR_GLASS);
      box(x + (w >> 1), y + 1, z0 - 2, x + (w >> 1) + 1, y + 3, z0 - 2, 0);
      for (let k = 0; k < 5; k++) { box(x - 1, y + 5 + k, z0 - 10 + k, x + w + 1, y + 5 + k, z0 - 10 + k + 1, M.ROOF_TIN); box(x - 1, y + 5 + k, z0 - 1 - k - 1, x + w + 1, y + 5 + k, z0 - 1 - k, M.ROOF_TIN); }
      for (let k = 0; k < 4; k++) { box(x, y + 5 + k, z0 - 9 + k, x, y + 5 + k, z0 - 2 - k, wall); box(x + w, y + 5 + k, z0 - 9 + k, x + w, y + 5 + k, z0 - 2 - k, wall); }
      for (let a = 0; a <= w; a += 4) put(x + a, y + 1, z0 + 1, M.WOOD_D);
      box(x + 2, y, z0 + 2, x + 3, y, z0 + 3, M.PLANK);
    });
  };
  shack(676, -52, 13, M.PLANK);
  // Post and rail down both sides of the road, with a gap wherever something went through it.
  for (const z of [-18, 19]) for (let x = SET.x0; x < 1376; x += 24) add(x, 5, z - 1, x + 24, 16, z + 1, (put) => {
    for (let k = 0; k < 24; k++) {
      const gone = noise2((x + k) * .05, z * 3) < .3 || YARDS.some((y) => z < 0 && x + k > y[0] + 12 && x + k < y[2] - 12), y = topOf(x + k, z) + 1;
      if ((x + k) % 6 === 0) { if (!gone) for (let h = -1; h < 3; h++) put(x + k, y + h, z, M.LOG); }
      else if (!gone) put(x + k, y + 1, z, M.WOOD_D);
    }
  });
  // A roof running along x over a box of the given size, its gables filled in. Each course laps the one under it.
  const gable = (box, x0, x1, z0, z1, y, roof, wall, pitch = 1) => {
    const half = Math.ceil((z1 - z0 + 3) / 2);
    for (let k = 0; k < half; k++) {
      const h = y + Math.floor(k * pitch), g = y + Math.floor((k + 1) * pitch);
      box(x0 - 1, h, z0 - 1 + k, x1 + 1, g, z0 - 1 + k, roof); box(x0 - 1, h, z1 + 1 - k, x1 + 1, g, z1 + 1 - k, roof);
      if (k) for (const x of [x0, x1]) box(x, h, z0 - 1 + k, x, h, z1 + 1 - k, wall);
    }
    // A steep one starts a course above the wall: the wall goes up to meet it.
    for (let h = y; h < y + Math.floor(pitch); h++) { for (const z of [z0, z1]) box(x0, h, z, x1, h, z, wall); for (const x of [x0, x1]) box(x, h, z0, x, h, z1, wall); }
  };
  // The farm: a red barn gone brown with its doors open, a tin silo beside it, and the house, a porch along the front of it.
  add(966, 5, -112, 1070, 44, -24, (put, box) => {
    const G = 10, floor = (x0, z0, x1, z1) => { box(x0, 5, z0, x1, G - 1, z1, M.DIRT); box(x0, G, z0, x1, G + 24, z1, 0); };
    floor(1030, -78, 1064, -54);
    box(1032, G, -76, 1060, G + 7, -58, M.BARN_R); box(1033, G, -75, 1059, G + 7, -59, 0);
    box(1032, G, -70, 1032, G + 5, -64, 0); box(1060, G, -70, 1060, G + 5, -64, 0);
    for (const x of [1038, 1046, 1053]) box(x, G + 3, -58, x + 1, G + 4, -58, M.CAR_GLASS);
    gable(box, 1032, 1060, -76, -58, G + 8, M.ROOF_TIN, M.BARN_R, .8);
    for (let y = 0; y < 21; y++) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const q = a * a + b * b; if (q <= 18 && (q > 9 || y === 20)) put(1068 + a - 4, G + y, -86 + b, y % 5 === 4 ? M.STEEL_D : M.ALUM); }
    floor(976, -64, 1000, -38);
    box(980, G, -58, 996, G + 1, -46, M.BRICK_R2); box(980, G + 2, -58, 996, G + 11, -46, M.CLAP_W); box(981, G + 2, -57, 995, G + 11, -47, 0);
    for (const y of [G + 4, G + 8]) for (const x of [982, 986, 990, 993]) { box(x, y, -46, x + 1, y + 1, -46, M.CAR_GLASS); box(x, y, -58, x + 1, y + 1, -58, M.CAR_GLASS); }
    box(988, G + 2, -46, 989, G + 4, -46, M.DOOR);
    gable(box, 980, 996, -58, -46, G + 12, M.SHINGLE, M.CLAP_W, .8);
    box(979, G + 1, -45, 997, G + 1, -42, M.PLANK); box(979, G + 6, -45, 997, G + 6, -42, M.SHINGLE);
    for (const x of [979, 985, 991, 997]) box(x, G + 2, -42, x, G + 5, -42, M.CLAP_W);
    box(987, G, -41, 990, G, -41, M.CONCRETE); box(994, G + 12, -53, 995, G + 21, -52, M.BRICK_R2);
  });
  // A chapel by the road, white boards and a short square steeple.
  add(196, 5, -74, 246, 48, -34, (put, box) => {
    const G = 10;
    box(200, 5, -66, 236, G - 1, -40, M.DIRT); box(200, G, -66, 236, G + 24, -40, 0);
    box(208, G, -60, 230, G, -46, M.BRICK_R2); box(208, G + 1, -60, 230, G + 8, -46, M.CLAP_W); box(209, G + 1, -59, 229, G + 8, -47, 0);
    for (const x of [212, 217, 222, 226]) for (const z of [-60, -46]) box(x, G + 3, z, x + 1, G + 6, z, M.CAR_GLASS);
    gable(box, 208, 230, -60, -46, G + 9, M.SHINGLE, M.CLAP_W, 1);
    box(203, G, -57, 208, G + 19, -49, M.CLAP_W); box(204, G, -56, 207, G + 18, -50, 0); box(203, G + 1, -54, 203, G + 4, -52, M.DOOR); box(202, G, -55, 202, G, -51, M.CONCRETE);
    box(203, G + 14, -54, 203, G + 17, -52, M.SHUTTER); for (const z of [-57, -49]) box(205, G + 14, z, 206, G + 17, z, M.SHUTTER);
    for (let k = 0; k < 5; k++) for (let h = 0; h < 2; h++) box(202 + k, G + 20 + k * 2 + h, -58 + k, 209 - k, G + 20 + k * 2 + h, -48 - k, M.SHINGLE);
    box(205, G + 28, -53, 206, G + 34, -53, M.CLAP_W); box(205, G + 32, -55, 206, G + 32, -51, M.CLAP_W);
  });

  // --- The town ---------------------------------------------------------------------------------------------
  const G = TOWN.ground, { x0: px0, x1: px1, z0: pz0, z1: pz1 } = TOWN;
  const TINS = [M.CONT_R, M.CONT_B, M.CONT_G, M.RUST, M.CONT_R, M.CONT_O, M.RUST, M.STEEL];
  // The wall: shipping containers, two up and here and there three, end to end, none of them quite in line.
  const box18 = (x, y, z, along, id) => {
    const w = along ? 17 : 4, l = along ? 4 : 17;
    add(x, y, z, x + w, y + 3, z + l, (put, box) => {
      box(x, y, z, x + w - 1, y + 3, z + l - 1, id);
      // Ribbed down the sides, and its doors at one end.
      for (let k = 1; k < 16; k += 2) for (let h = 1; h <= 2; h++) { if (along) { put(x + k, y + h, z, 0); put(x + k, y + h, z + 1, id); } else { put(x, y + h, z + k, 0); put(x + 1, y + h, z + k, id); } }
    });
  };
  const run = (x, z, n, along) => {
    for (let k = 0; k < n; k++) for (let lv = 0; lv < 3; lv++) {
      const bx = along ? x + k * 17 : x + (r2(k, lv + z) < .3 ? 1 : 0), bz = along ? z + (r2(k, lv + x) < .3 ? 1 : 0) : z + k * 17;
      if (!along && Math.abs(bz + 8) < TOWN.gate + 9 && x === px0) continue;
      if (lv === 2 && r2(k * 3 + 1, x + z) > .22) continue;
      box18(bx, G + lv * 4, bz, along, TINS[Math.floor(r2(k * 7 + lv, x + z) * TINS.length)]);
    }
  };
  run(px0, pz0, 18, false); run(px1 - 4, pz0, 18, false); run(px0 + 4, pz0, 15, true); run(px0 + 4, pz1 - 4, 15, true);
  // The gate: a tower either side, the two leaves of it down, and what was put in front of it to slow things down.
  const tower = (x, z, h) => add(x - 1, G, z - 1, x + 8, G + h + 8, z + 8, (put, box) => {
    for (const a of [0, 6]) for (const b of [0, 6]) box(x + a, G, z + b, x + a, G + h + 4, z + b, M.LOG);
    for (let k = 0; k < h - 1; k++) { const q = k % 12 < 6 ? k % 12 : 12 - (k % 12); put(x + q, G + k, z, M.WOOD_D); put(x, G + k, z + q, M.WOOD_D); }
    box(x - 1, G + h, z - 1, x + 7, G + h, z + 7, M.PLANK);
    for (let a = -1; a <= 7; a++) for (const h2 of [1, 2]) { put(x + a, G + h + h2, z - 1, M.SHUTTER); put(x + a, G + h + h2, z + 7, M.SHUTTER); put(x - 1, G + h + h2, z + a, M.SHUTTER); }
    box(x - 1, G + h + 5, z - 1, x + 7, G + h + 5, z + 7, M.ROOF_TIN); box(x + 1, G + h + 6, z + 1, x + 5, G + h + 6, z + 5, M.ROOF_TIN);
  });
  tower(px0 - 2, -20, 15); tower(px0 - 2, 11, 15); tower(px0 + 2, pz0 + 4, 14); tower(px0 + 2, pz1 - 18, 14);
  add(px0 - 14, G, -10, px0 + 2, G + 3, 10, (put, box) => { box(px0 - 11, G, -8, px0 - 3, G, -1, M.STEEL_D); box(px0 - 6, G, 2, px0 + 1, G + 1, 7, M.STEEL_D); });
  add(1384, 10, -16, 1430, 16, 16, (put, box) => {
    for (const [x, z, n] of [[1392, -9, 5], [1392, 3, 6], [1412, -4, 6], [1424, 4, 5]]) for (let k = 0; k < n; k++) { put(x, 11, z + k, M.JERSEY); if (k !== 2) put(x, 12, z + k, M.JERSEY); }
    for (let k = 0; k < 6; k++) { put(1418 + k, 11, -8, M.SANDBAG); put(1418 + k, 12, -8, M.SANDBAG); if (k < 4) { put(1417, 11, -8 + k, M.SANDBAG); put(1417, 12, -8 + k, M.SANDBAG); } }
  });

  // Inside: packed. Shacks and sheds in crooked rows, one leaning on the next, tin and boards, with lanes you could touch both sides of.
  const WALLS = [M.PLANK, M.CLAP_W, M.RUST, M.BRICK_R2, M.CLAP_G, M.ROOF_TIN, M.WOOD, M.BRICK_B, M.CLAP_B, M.CONT_B, M.STUCCO], ROOFS = [M.ROOF_TIN, M.RUST, M.SHINGLE, M.ROOF_TIN, M.SHINGLE_R];
  const kept = [[1578, -178, 1700, -62], [1462, -60, 1490, -32], [1484, 48, 1520, 84], [1640, 24, 1664, 48]];   // where something bigger stands
  for (let z = pz0 + 8; z < pz1 - 16; ) {
    const deep = 9 + Math.floor(rng() * 4);
    for (let x = px0 + 8; x < px1 - 18; ) {
      const w = 9 + Math.floor(rng() * 7), jog = Math.floor(rng() * 3), z1 = z + jog, h = 4 + Math.floor(rng() ** 1.6 * 13), wall = WALLS[Math.floor(rng() * WALLS.length)], roof = ROOFS[Math.floor(rng() * ROOFS.length)], lit = rng(), flat = rng() < .35;
      const X = x;
      x += w + (rng() < .3 ? 4 : 1);
      if (Math.abs(z1 + deep / 2) < 6 + deep / 2 || kept.some((k) => X + w > k[0] && X < k[2] && z1 + deep > k[1] && z1 < k[3])) continue;
      add(X - 1, G, z1 - 1, X + w + 1, G + h + 8, z1 + deep + 1, (put, box) => {
        box(X, G, z1, X + w - 1, G + h, z1 + deep - 1, wall);
        if (h > 5) box(X + 1, G + 1, z1 + 1, X + w - 2, G + h - 1, z1 + deep - 2, 0);
        // Windows down its long sides and in its gable, a few with somebody's lamp still behind them.
        for (let y = 2; y + 2 < h; y += 5) {
          for (let a = 2; a + 2 < w; a += 4) for (const b of [0, deep - 1]) box(X + a, G + y, z1 + b, X + a + 1, G + y + 1, z1 + b, r3(X + a, y, b) < lit * .22 ? M.WIN_LIT : M.CAR_GLASS);
          for (let b = 2; b + 2 < deep; b += 4) box(X, G + y, z1 + b, X, G + y + 1, z1 + b + 1, r3(X, y, z1 + b) < lit * .3 ? M.WIN_LIT : M.CAR_GLASS);
        }
        if (flat) { box(X - 1, G + h + 1, z1 - 1, X + w, G + h + 1, z1 + deep, roof); if (lit > .5) { box(X + 2, G + h + 2, z1 + 2, X + 4, G + h + 4, z1 + 4, M.TANK); } }
        else {
          const half = Math.ceil((deep + 2) / 2);
          for (let k = 0; k < half; k++) {
            const y = G + h + 1 + (k >> 1);
            box(X - 1, y, z1 - 1 + k, X + w, y, z1 - 1 + k, roof); box(X - 1, y, z1 + deep - k, X + w, y, z1 + deep - k, roof);
            if (k & 1) { box(X - 1, y + 1, z1 - 1 + k, X + w, y + 1, z1 - 1 + k, roof); box(X - 1, y + 1, z1 + deep - k, X + w, y + 1, z1 + deep - k, roof); }
            if (k) for (const e of [X, X + w - 1]) box(e, y, z1 - 1 + k, e, y, z1 + deep - k, wall);
          }
        }
        // A stovepipe.
        if (lit > .6) box(X + w - 3, G + h + 1, z1 + 2, X + w - 3, G + h + 5, z1 + 2, M.IRON);
      });
    }
    z += deep + 3;
  }
  // The grain silos the town was there for, two rows of them, and the house over the top.
  const H = SILOS.h, T = SILOS.tower;
  add(1580, G, -176, 1662, G + T + 2, -124, (put, box) => {
    for (let n = 0; n < 8; n++) {
      const cx = 1591 + (n % 4) * 18, cz = -164 + (n >> 2) * 18;
      for (let dz = -9; dz <= 9; dz++) for (let dx = -9; dx <= 9; dx++) {
        const q = dx * dx + dz * dz;
        if (q > 84) continue;
        if (q > 60) for (let y = 0; y < H; y++) put(cx + dx, G + y, cz + dz, y % 10 === 9 ? M.CONCRETE_D : (dx * 3 + dz) % 7 ? M.PLASTER : M.CONCRETE);
        put(cx + dx, G + H, cz + dz, M.CONCRETE_D);
      }
    }
    box(1586, G + H + 1, -160, 1650, G + H + 8, -150, M.CONCRETE); box(1587, G + H + 2, -159, 1649, G + H + 7, -151, 0);
    for (let a = 1590; a < 1648; a += 5) box(a, G + H + 4, -150, a + 1, G + H + 5, -150, M.CAR_GLASS);
    box(1650, G, -164, 1661, G + T, -146, M.CONCRETE); box(1651, G + 1, -163, 1660, G + T - 1, -147, 0);
    // (Floors in it, and a wall up the middle, so that there is something to see when it comes apart.)
    for (let y = 12; y < T - 4; y += 9) box(1651, G + y, -163, 1660, G + y, -147, M.CONCRETE_D);
    box(1656, G + 1, -163, 1656, G + T - 1, -147, M.CONCRETE_D);
    box(1650, G + T + 1, -164, 1661, G + T + 1, -146, M.ROOF_TAR);
    for (let y = 6; y < T - 2; y += 7) box(1650, G + y, -158, 1650, G + y + 2, -156, M.CAR_GLASS);
  }, 'silos');
  // What they come down to: a heap inside them, out of sight until there is no more of them round it.
  add(1582, G, -174, 1662, G + 24, -128, (put) => {
    for (let z = -173; z <= -129; z++) for (let x = 1583; x <= 1661; x++) {
      const h = heapAt(x, z);
      for (let y = 0; y < h; y++) put(x, G + y, z, r3(x >> 1, y >> 1, z >> 1) < .55 ? M.CONCRETE : r3(x >> 1, y, z) < .6 ? M.PLASTER : M.CONCRETE_D);
    }
  });
  // The mill it was milled in: four floors of brick, a window to every bay, and a tin roof.
  add(1588, G, -118, 1656, G + 46, -84, (put, box) => {
    box(1590, G, -114, 1654, G + 25, -90, M.BRICK_R2); box(1591, G + 1, -113, 1653, G + 24, -91, 0);
    for (const y of [6, 12, 18]) box(1591, G + y, -113, 1653, G + y, -91, M.WOOD_D);
    for (let f = 0; f < 4; f++) for (let a = 0; a < 12; a++) for (const z of [-114, -90]) { const x = 1593 + a * 5; box(x, G + 2 + f * 6, z, x + 1, G + 4 + f * 6, z, r3(a, f, z) < .1 ? M.WIN_LIT : M.CAR_GLASS); }
    for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) { const z = -111 + b * 5; box(1590, G + 2 + f * 6, z, 1590, G + 4 + f * 6, z + 1, r3(b, f, 1) < .3 ? M.WIN_LIT : M.CAR_GLASS); }
    gable(box, 1590, 1654, -114, -90, G + 26, M.ROOF_TIN, M.BRICK_R2, .6);
  });
  // The water tower.
  add(1486, G, 50, 1518, G + 54, 82, (put, box) => {
    const cx = 1502, cz = 66;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let k = 0; k < 32; k++) { const o = 9 - Math.floor(k / 8); box(cx + a * o, G + k, cz + b * o, cx + a * o, G + k + 1, cz + b * o, M.STEEL_D); if (k % 8 === 7) box(Math.min(cx + a * o, cx + a * (o - 1)), G + k, cz + b * o, Math.max(cx + a * o, cx + a * (o - 1)), G + k, cz + b * o, M.STEEL_D); }
    for (const y of [10, 21]) { const o = 9 - Math.floor(y / 8); for (let q = -o; q <= o; q++) { put(cx + q, G + y, cz - o, M.STEEL_D); put(cx + q, G + y, cz + o, M.STEEL_D); put(cx - o, G + y, cz + q, M.STEEL_D); put(cx + o, G + y, cz + q, M.STEEL_D); } }
    box(cx, G, cz, cx + 1, G + 32, cz + 1, M.STEEL_D);
    for (let y = 31; y <= 50; y++) { const r = y < 34 ? 6 + (y - 31) * 1.3 : y < 44 ? 10 : 10 - (y - 43) * 1.5; if (r <= 0) continue; for (let dz = -11; dz <= 11; dz++) for (let dx = -11; dx <= 11; dx++) if (dx * dx + dz * dz <= r * r) put(cx + dx, G + y, cz + dz, y > 43 ? M.RUST : M.CLAP_W); }
  });
  // The old boiler house stack.
  add(1640, G, 24, 1664, G + 62, 48, (put, box) => {
    box(1642, G, 26, 1662, G + 13, 46, M.BRICK_R2); box(1641, G + 14, 25, 1663, G + 14, 47, M.ROOF_TAR);
    for (let y = 14; y < 60; y++) { const r = y > 56 ? 4 : 3.4; for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (dx * dx + dz * dz <= r * r) put(1652 + dx, G + y, 36 + dz, y > 50 && y < 54 ? M.CLAP_W : M.BRICK_R); }
  });
}

// How high that heap is at (x, z).
export function heapAt(x, z) {
  if (x < 1583 || x > 1661 || z < -173 || z > -129) return 0;
  let inside = x > 1651 && x < 1660 && z > -163 && z < -147 || x > 1592 && x < 1650 && z > -163 && z < -147;
  for (let n = 0; n < 8 && !inside; n++) { const dx = x - 1591 - (n % 4) * 18, dz = z + 164 - (n >> 2) * 18; inside = dx * dx + dz * dz <= 58; }
  if (!inside) return 0;
  const u = (x - 1620) / 42, v = (z + 153) / 25;
  return Math.max(0, Math.round((1 - u * u * u * u - v * v * .8) * 14 + 6 * r3(x >> 2, z >> 2, 4) - 3 + 2 * r3(x, z, 5)));
}

// Every block of one of the parts that come down ([x, y, z, id] each), and what there is of it at any place.
export function partCells(part) {
  build();
  const got = new Map(), key = (x, y, z) => (x + 512) + (z + 2048) * 4096 + y * 16777216;
  const put = (x, y, z, id) => { if (id) got.set(key(x, y, z), [x, y, z, id]); else got.delete(key(x, y, z)); };
  const box = (x0, y0, z0, x1, y1, z1, id) => { for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, z, id); };
  for (const t of things) if (t.part === part) t.draw(put, box);
  return { cells: [...got.values()], at: (x, y, z) => { const c = got.get(key(x, y, z)); return c ? c[3] : 0; } };
}

// The mast, a lattice, four square, stepped in as it goes up. Not part of the set, since it does not stay up: each block of it from the middle of
// its foot, and how light it is.
export function mastCells() {
  const cells = new Map(), put = (x, y, z, v) => { const k = `${x},${y},${z}`; if (!cells.has(k)) cells.set(k, [x, y, z, v]); };
  for (let k = 0; k < TOWN.mast.h; k++) {
    const o = k < 30 ? 2 : k < 72 ? 1 : 0;
    if (!o) { put(0, k, 0, .3); continue; }
    for (const a of [-o, o]) for (const b of [-o, o]) put(a, k, b, .3);
    if (k % 6 === 0 || k === 29 || k === 71) for (let q = -o; q <= o; q++) { put(q, k, -o, .26); put(q, k, o, .26); put(-o, k, q, .26); put(o, k, q, .26); }
    else { const q = (k % (2 * o + 1)) - o; put(q, k, -o, .16); put(-o, k, -q, .16); }
  }
  return [...cells.values()];
}
// What stays it: from two thirds of the way up to the ground at each corner, as ends of lines.
export const stays = () => { const { x, z, h } = TOWN.mast, g = TOWN.ground, out = []; for (const a of [-1, 1]) for (const b of [-1, 1]) for (const [y, o] of [[h * .8, 34], [h * .42, 34]]) out.push(x + .5 + a, g + y, z + .5 + b, x + .5 + a * o, g, z + .5 + b * o); return new Float32Array(out); };

// The top of the ground at (x, z), to stand on; 0 out on the water. And the top of the wall along the front of the town.
export function landAt(x, z) { ground(x, z); return at.top ? at.top + 1 : 0; }
export const wallTop = (z) => TOWN.ground + (r2(Math.floor((z - TOWN.z0) / 17) * 3 + 1, TOWN.x0 + TOWN.z0) > .22 ? 8 : 12);

// The wires on the poles that still stand, sagging from each to the next: pairs of ends of short straight lines, x, y, z each.
export function wires() {
  build();
  const out = [];
  for (let n = 1; n < poles.length; n++) {
    const a = poles[n - 1], b = poles[n];
    if (!a || !b) continue;
    for (const q of [-3, 0, 3]) {
      const at = (k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + (q ? 0 : 1) - 9 * k * (1 - k) * (1 + .12 * q / 3), a[2] + q];
      for (let i = 0; i < 14; i++) out.push(...at(i / 14), ...at((i + 1) / 14));
    }
  }
  return new Float32Array(out);
}

// The chunks the camera will ever see (seen(x, z): whether a point of the ground is), nearest first: only
// those the ground comes up through, or that something stands in. What is going to come down is on its own, after the rest: [..., the part's name].
export function setChunks(seen, from) {
  build();
  const list = [];
  for (let cz = Math.floor(SET.z0 / CS); cz < SET.z1 / CS; cz++) for (let cx = Math.floor(SET.x0 / CS); cx < SET.x1 / CS; cx++) {
    const x = cx * CS + 16, z = cz * CS + 16;
    // Over the crest there is nothing to see.
    if (!seen(x, z) || out(x, z) > 1255) continue;
    let top = 0, low = 999;
    for (let b = -2; b <= CS + 2; b += 4) for (let a = -2; a <= CS + 2; a += 4) { ground(cx * CS + a, cz * CS + b); if (at.top) { top = Math.max(top, at.top + 4); low = Math.min(low, at.top - 5); } }
    for (const t of bins.get(cx + cz * 4096) || []) {
      top = Math.max(top, t.y1); low = Math.min(low, t.y0);
      if (t.part && t.x0 < cx * CS + CS && t.x1 >= cx * CS && t.z0 < cz * CS + CS && t.z1 >= cz * CS) for (let cy = t.y0 >> 5; cy <= t.y1 >> 5; cy++) list.push([cx, cy, cz, 5000, t.part]);
    }
    if (!top) continue;
    for (let cy = Math.max(0, low >> 5); cy <= top >> 5; cy++) list.push([cx, cy, cz, Math.hypot(x - from, z)]);
  }
  return list.sort((a, b) => a[3] - b[3]);
}

// One chunk of it, with the row of blocks round it the mesher needs to see. Null if there is nothing in it.
export function fillSet(cx, cy, cz, part = '') {
  build();
  const d = new Uint8Array(P3), ox = cx * CS - 1, oy = cy * CS - 1, oz = cz * CS - 1;
  let any = false;
  const put = (x, y, z, id) => {
    x -= ox; y -= oy; z -= oz;
    if (x < 0 || y < 0 || z < 0 || x >= P || y >= P || z >= P) return;
    d[x + y * P + z * PP] = id; any = true;
  };
  const box = (x0, y0, z0, x1, y1, z1, id) => {
    const ax = Math.max(x0 - ox, 0), bx = Math.min(x1 - ox, P - 1), ay = Math.max(y0 - oy, 0), by = Math.min(y1 - oy, P - 1), az = Math.max(z0 - oz, 0), bz = Math.min(z1 - oz, P - 1);
    if (ax > bx || ay > by || az > bz) return;
    for (let z = az; z <= bz; z++) for (let y = ay; y <= by; y++) d.fill(id, ax + y * P + z * PP, bx + 1 + y * P + z * PP);
    any = true;
  };
  if (!part) for (let z = 0; z < P; z++) for (let x = 0; x < P; x++) {
    ground(ox + x, oz + z);
    if (!at.top) continue;
    const k = x + z * PP, top = at.top - oy;
    if (top + at.up < 0) continue;
    any = true;
    for (let y = Math.max(0, 5 - oy); y < Math.min(top, P); y++) d[k + y * P] = M.DIRT;
    // A treetop on the hills goes down as leaves, not as earth.
    if (at.id === M.LEAF || at.id === M.LEAF2 || at.id === M.LEAF3) for (let y = Math.max(0, top - 6); y < Math.min(top, P); y++) d[k + y * P] = at.id;
    if (top >= 0 && top < P) d[k + top * P] = at.id;
    for (let q = 1; q <= at.up; q++) if (top + q >= 0 && top + q < P) d[k + (top + q) * P] = at.plant;
  }
  const seen = new Set();
  for (const t of bins.get(cx + cz * 4096) || []) {
    if (seen.has(t) || t.part !== part || t.x1 < ox || t.x0 > ox + P || t.z1 < oz || t.z0 > oz + P || t.y1 < oy || t.y0 > oy + P) continue;
    seen.add(t);
    t.draw(put, box);
  }
  return any ? d : null;
}

// Where grass grows on one chunk of it (what fillSet gave): the grass at the top of each column, with nothing over it but leaves; and on the hay, the
// reeds and the wheat, blades of their own colour. Four bytes a column,
// as the renderer has them: how high, which grass, and whether anything hangs over it. Null if there is none.
export function strandsOn(d, cy) {
  const out = new Uint8Array(CS * CS * 4);
  let any = false;
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const k = x + 1 + (z + 1) * PP;
    let over = d[k + (CS + 1) * P];
    if (over && !grassSees(over)) continue;
    let covered = over ? 255 : 0;
    for (let y = CS; y > 0; y--) {
      const id = d[k + y * P], kind = GRASS_KIND[id] || (id === M.REED ? 4 : id === M.WHEAT ? 5 : 0);
      if (kind) { out.set([cy * CS + y - 1, kind, covered], (x + z * CS) * 4); any = true; break; }
      if (id && !grassSees(id)) break;
      if (id) covered = 255;
    }
  }
  return any ? out : null;
}
