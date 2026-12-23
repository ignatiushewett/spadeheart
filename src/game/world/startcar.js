import { STREET_Y, WX } from '../../shared/constants.js';

// The car you got out in: an old square-shouldered saloon, cream paint gone chalky and mud up its sides. The prologue drives it, and a new
// game leaves it at the side of the road with nothing in the tank. Built of small cubes like the motorbikes, a quarter of a block each: the
// same as the grid every block is drawn with, so it belongs beside the cars that are blocks.
//
// x across (right), y up from the ground, z forward: 13 wide, 10 high, 32 long, which is 3 by 2.5 by 8 blocks.
const VS = .25;
const PAINT = [.56, .52, .42], DOOR = [.4, .37, .3], SILL = [.34, .29, .22], DARK = [.045, .045, .05], GLASS = [.035, .045, .05], CHROME = [.55, .55, .54], TYRE = [.05, .05, .053], RIM = [.42, .42, .42], PLATE = [.62, .6, .5];
const WHEELS = [-10, 9];
export const CAR_BOX = { w: 13 * VS, h: 10 * VS, l: 32 * VS };

const hash = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };

// Everything but the wheels: [x, y, z, r, g, b, metal, lamp, coat]. metal as the bikes have it (0 none, 1 painted, 2 worn, 3 polished); lamp 1
// a headlamp, 2 a tail lamp; coat: how much of the car's own paint it has, for one of another colour.
const MODEL = (() => {
  const cells = new Map();
  const put = (x, y, z, c, metal = 1, lamp = 0) => cells.set(`${x},${y},${z}`, [x, y, z, c[0], c[1], c[2], metal, lamp, c === PAINT ? 1 : c === DOOR ? .71 : 0]);
  const arch = (y, z) => WHEELS.some((w) => Math.abs(z - w) <= 3 && y <= 4 && Math.hypot(z - w, y - 2) < 3.4);
  for (let z = -15; z <= 14; z++) for (let x = -6; x <= 6; x++) for (let y = 1; y <= 5; y++) {
    const ax = Math.abs(x);
    if (y === 1) { if (ax <= 5 && z >= -13 && z <= 12) put(x, y, z, DARK, 0); continue; }
    if (ax >= 5 && arch(y, z)) { if (ax === 5) put(x, y, z, DARK, 0); continue; }
    if (y === 5 && ax === 6 && (z > 13 || z < -14)) continue;
    // Mud off the road, thrown up behind the wheels and dried there. The seams of the doors, a shade down.
    const mud = ax === 6 && y <= 3 && hash(z, y, x) < (y === 2 ? .75 : .3), seam = ax === 6 && (z === 4 || z === -3 || z === -9) && y > 2;
    put(x, y, z, y === 2 && ax === 6 || mud ? SILL : seam ? DOOR : PAINT, mud ? 0 : 1);
  }
  for (const s of [-1, 1]) for (const z of [-1, -7]) put(s * 6, 5, z, CHROME, 3);
  // The cabin: glass all round between thin pillars, thick ones at the back, and a flat roof.
  for (let y = 6; y <= 8; y++) {
    const z0 = -12 + (y - 6), z1 = 5 - (y - 6);
    for (let z = z0; z <= z1; z++) for (let x = -5; x <= 5; x++) {
      const ax = Math.abs(x), end = z === z0 || z === z1;
      if (!end && ax < 5) { put(x, y, z, DARK, 0); continue; }
      const post = ax === 5 && (end || z === -3 || z <= z0 + 2);
      put(x, y, z, post ? PAINT : GLASS, post ? 1 : 3);
    }
  }
  for (let z = -9; z <= 2; z++) for (let x = -5; x <= 5; x++) if (!(Math.abs(x) === 5 && (z === -9 || z === 2))) put(x, 9, z, PAINT, 1);
  // Nose: the grille between its lamps. Tail: a lamp at each corner, and the plate.
  for (let x = -6; x <= 6; x++) {
    const ax = Math.abs(x);
    for (const y of [3, 4]) {
      if (ax <= 3) put(x, y, 14, y === 4 ? CHROME : DARK, y === 4 ? 3 : 0); else if (ax <= 5) put(x, y, 14, PLATE, 3, 1);
      if (ax >= 4) put(x, y, -15, [.4, .05, .04], 1, 2);
    }
    if (ax <= 6) { put(x, 2, 15, CHROME, 3); put(x, 2, -16, CHROME, 3); }
    if (ax <= 1) put(x, 3, -16, PLATE, 0);
  }
  for (const s of [-1, 1]) put(s * 7, 6, 4, PAINT, 1);
  const out = [];
  for (const p of cells.values()) {
    const [x, y, z] = p;
    if ([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([a, b, c]) => !cells.has(`${x + a},${y + b},${z + c}`))) out.push(p);
  }
  return out;
})();

// Added to a batch of cubes (nine numbers each) from its n-th on; gives how many there are after. lamps: how bright its lights are, 0 to 1;
// spin: how far the wheels have turned; paint: another colour than cream. (It has no lean on its springs: a cube only knows its tilt to the nearest few degrees, and anything finer
// makes a flight of little steps of every flat side.)
export function carCubes(out, n, { x, y, z, yaw, lamps = 0, spin = 0, paint = null }) {
  const rx = Math.cos(yaw), rz = Math.sin(yaw), fx = Math.sin(yaw), fz = -Math.cos(yaw);
  const add = (cx, cy, cz, r, g, b, metal, glow) => {
    if ((n + 1) * 9 > out.length) return;
    const k = n++ * 9;
    out[k] = x + (rx * cx + fx * cz) * VS; out[k + 1] = y + .01 + (cy + .5) * VS; out[k + 2] = z + (rz * cx + fz * cz) * VS; out[k + 3] = VS * 1.001;
    out[k + 4] = r; out[k + 5] = g; out[k + 6] = b; out[k + 7] = -yaw; out[k + 8] = -1 - glow - 4 * metal - 16 * 24;
  };
  for (const [cx, cy, cz, r, g, b, metal, lamp, coat] of MODEL) {
    if (lamp === 1 && lamps > .02) add(cx, cy, cz, 1, .9, .68, 3, 2.6 * lamps);
    else if (lamp === 2 && lamps > .02) add(cx, cy, cz, 1, .07, .04, 1, 1.5 * lamps);
    else if (paint && coat) add(cx, cy, cz, paint[0] * coat, paint[1] * coat, paint[2] * coat, metal, 0);
    else add(cx, cy, cz, r, g, b, metal, 0);
  }
  for (const w of WHEELS) for (const s of [-1, 1]) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    if (Math.abs(a) + Math.abs(b) > 3) continue;
    const hub = Math.abs(a) <= 1 && Math.abs(b) <= 1, turned = Math.floor((Math.atan2(a, b) + spin) / (Math.PI / 2)) & 1;
    for (const c of [5, 6]) if (c === 6 || !hub) { const t = hub ? (a || b ? (turned ? RIM : [.3, .3, .3]) : CHROME) : TYRE; add(s * c, a + 2, w + b, t[0], t[1], t[2], hub ? 2 : 0, 0); }
  }
  return n;
}

// Where it gave out: on the road that comes up from the south to the crossroads below Carver Yard, still pointing north, and where
// you are standing once you have got out of it.
export const LEFT = { x: 2194.6, z: 3817, yaw: 0, stand: { x: 2191, z: 3824.4, yaw: .15, pitch: -.04 } };

export class StartCar {
  constructor(g) { this.g = g; this.at = null; }

  // yaw: along the road one way or the other; it is only ever left square to it.
  put({ x, z, yaw }) {
    const g = this.g, y = STREET_Y + g.layout.terr[Math.floor(z) * WX + Math.floor(x)], long = Math.abs(Math.sin(yaw)) > .5, way = Math.round(long ? Math.sin(yaw) : -Math.cos(yaw));
    this.at = { x, y, z, yaw };
    // What you walk into, and what stops a round: two blocks high all along, and the cabin on that.
    const box = (a, b, y0, y1) => { const lo = Math.min(a * way, b * way), hi = Math.max(a * way, b * way), f = Math.floor; return long ? [f(x + lo), y0, f(z - 1.5), f(x + hi), y1, f(z + 1.5)] : [f(x - 1.5), y0, f(z + lo), f(x + 1.5), y1, f(z + hi)]; };
    g.world.park('start', [box(-4, 4, y, y + 2), box(-3, 1.3, y + 2, y + 3)]);
  }

  clear() { this.at = null; if (this.g.world) this.g.world.park('start', null); }
  toSave() { const c = this.at; return c ? [c.x, c.z, +c.yaw.toFixed(4)] : undefined; }
  fromSave(s) { if (Array.isArray(s) && s.every(Number.isFinite)) this.put({ x: s[0], z: s[1], yaw: s[2] }); else this.clear(); }

  // Its lamps, on what is left of the battery: they last till it is light on the first morning, and that is that.
  get lamps() { const g = this.g; return this.at && g.day === 1 ? .6 * Math.max(0, Math.min(1, (.262 - g.tod) / .02)) : 0; }

  build(cubes, n) {
    const c = this.at, P = this.g.player;
    return c && Math.hypot(c.x - P.x, c.z - P.z) < 260 ? carCubes(cubes, n, { ...c, lamps: this.lamps }) : n;
  }

  lights(r) {
    const c = this.at, k = this.lamps;
    if (!k || Math.hypot(c.x - this.g.player.x, c.z - this.g.player.z) > 160) return;
    const fx = Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    for (const s of [-1.1, 1.1]) {
      const x = c.x + fx * 4 - fz * s, z = c.z + fz * 4 + fx * s;
      if (r.spotN < 4) r.addSpot(x, c.y + 1.1, z, fx * .996, -.09, fz * .996, 46, -3.4 * k, 1, .84, .58);
      r.addBeam(x, c.y + 1.05, z, fx * .997, -.07, fz * .997, 18, 3, .05 * k, .042 * k, .029 * k);
    }
  }
}

// The same make up on the lift in each settlement's yard (liftCar, providence.js), each in a colour of its own gone dull: sat on the arms by
// its floor, its wheels hanging clear of the ground.
const COATS = {
  bryant: [.34, .36, .34], battery: [.1, .18, .24], wash: [.28, .09, .06], union: [.16, .18, .1], sheep: [.4, .3, .14], morning: [.5, .51, .47], garvey: [.11, .21, .16],
};
export class LiftCars {
  constructor(g) { this.g = g; this.all = null; this.near = null; }

  find() {
    this.all = this.g.layout.camps.flatMap((c) => c.parts.filter((p) => p.lifted).map((p) => {
      const north = p.face === 'N', nose = north ? p.z0 : p.z1 + 1, way = north ? 1 : -1, y = STREET_Y;
      const box = (a, b, y0, y1) => [p.x0, y0, Math.min(nose + a * way, nose + b * way), p.x1 + 1, y1, Math.max(nose + a * way, nose + b * way), 1];
      return { x: (p.x0 + p.x1 + 1) / 2, y: y + 1 - VS, z: (p.z0 + p.z1 + 1) / 2, yaw: north ? 0 : Math.PI, paint: COATS[c.key], boxes: [box(0, 8, y, y + 2), box(2, 7, y + 2, y + 3)] };
    }));
  }

  // Only the one nearest you is in anybody's way: nobody is ever really there round the others.
  update() {
    if (!this.all) this.find();
    const P = this.g.player, far = (c) => Math.hypot(c.x - P.x, c.z - P.z);
    const c = this.all.reduce((best, q) => (!best || far(q) < far(best) ? q : best), null), near = c && far(c) < 300 ? c : null;
    if (near !== this.near) { this.near = near; this.g.world.park('lift', near && near.boxes); }
  }

  build(cubes, n) {
    this.update();
    return this.near ? carCubes(cubes, n, this.near) : n;
  }
}
