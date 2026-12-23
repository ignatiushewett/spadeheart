// The light where you are standing, for what is in your hands: how much of the sky there is overhead, whether the sun reaches you, and the
// lamps and fires round about, with where they are. It is worked out from the world the way the world itself is lit, and it changes
// smoothly as you walk: nothing here goes by which block you happen to be on. (The lamps themselves light it in the world's own shader,
// point by point; what comes of them here is which way they are, for the shade and the shine on it.)
import { FLAGS, F_LEAF, isGlass } from '../../shared/materials.js';

// Looks out over the upper half of everything, spread evenly but thickest overhead, where most of the sky's light comes from. Always the
// same looks, so standing still nothing flickers.
const LOOKS = Array.from({ length: 48 }, (_, i) => {
  const up = Math.sqrt(1 - (i + .5) / 48 * .97), r = Math.sqrt(1 - up * up), a = i * 2.39996;
  return [Math.cos(a) * r, up, Math.sin(a) * r];
});
const FAR = 22, SUN_FAR = 130;
// Where the sun is looked for from: a hand's breadth either side as well as the middle, so an edge of shade comes over you by degrees.
const AROUND = [[0, 0, 0], [.7, 0, .2], [-.7, 0, -.2], [.2, .3, -.7], [-.2, -.3, .7]];
const lum = (c) => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
const near = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

export class HandLight {
  constructor() { this.clear(); }
  // Somewhere new altogether (a new game, waking up): what is there now, with nothing carried over.
  clear() { this.seen = null; this.lit = null; this.k = 0; this.sky = 1; this.sun = 1; this.lamp = [0, 0, 0]; this.to = [0, 1, 0]; }

  // Whether light gets through from here that way, as far as it matters. Leaves let some by.
  clearWay(world, x, y, z, d, far) {
    let through = 1;
    for (let t = .6; t < far; t += t < 12 ? .7 : 1.4) {
      const id = world.get(Math.floor(x + d[0] * t), Math.floor(y + d[1] * t), Math.floor(z + d[2] * t));
      if (id === 0 || isGlass(id)) continue;
      if (!(FLAGS[id] & F_LEAF)) return 0;
      if ((through *= .72) < .1) return 0;
    }
    return through;
  }

  // How much sky there is over you. The player asks every frame, whatever is in hand or if nothing is, as their eyes go by it too.
  look(world, eye, dt) {
    const [x, y, z] = eye;
    // Put down somewhere else (a door, a bed, a long way off): start again there.
    if (this.was && Math.abs(x - this.was[0]) + Math.abs(y - this.was[1]) + Math.abs(z - this.was[2]) > 5) this.clear();
    this.was = eye;
    const first = !this.seen;
    if (first) this.seen = new Float32Array(LOOKS.length);
    // A few looks a frame, all of them in a quarter of a second or so.
    for (let n = first ? LOOKS.length : 4; n--;) { const i = this.k++ % LOOKS.length; this.seen[i] = this.clearWay(world, x, y, z, LOOKS[i], FAR); }
    // A street with houses along it has most of its light still, so more than half the sky counts as all of it.
    const open = this.seen.reduce((n, v) => n + v, 0) / LOOKS.length, o = Math.min(1, open / .62), sky = o * o * (3 - 2 * o);
    this.sky = first ? sky : near(this.sky, sky, 3.5, dt);
    this.looked = true;
    return this.sky;
  }

  update(world, r, eye, dt) {
    const [x, y, z] = eye, S = r.sky.sunDir;
    if (!this.looked) this.look(world, eye, dt);
    this.looked = false;
    const first = !this.lit;
    if (first) this.lit = new Float32Array(AROUND.length);
    for (let i = first ? 0 : (this.kSun = (this.kSun || 0) + 1) % AROUND.length, n = first ? AROUND.length : 1; n--; i = (i + 1) % AROUND.length) {
      const a = AROUND[i];
      this.lit[i] = lum(r.sky.sunCol) > .001 ? this.clearWay(world, x + a[0], y + a[1], z + a[2], S, SUN_FAR) : 1;
    }
    const sun = this.lit.reduce((n, v) => n + v, 0) / AROUND.length;
    this.sun = first ? sun : near(this.sun, sun, 7, dt);

    // The lamps: the glow they cast over the ground, brightest on the side it comes from, and warmer and closer indoors (as the world's
    // own shading has it), then every fire and light that moves.
    const k = r.sky.cityLightK, h = r.lightAt(x, z, y), inside = Math.max(0, 1 - this.sky / .7), L = [0, 0, 0], to = [0, 0, 0];
    const warm = [1.1, .86, .62];
    for (let i = 0; i < 3; i++) L[i] = h[i] * k + inside * Math.max(0, h[i] * h[i] / (h[i] + .16) * 1.3 * warm[i] * (k + (1 - k) * 1.6) - h[i] * k);
    const g = lum(L);
    if (g > .0005) {
      const e = 3, dx = lum(r.lightAt(x + e, z, y)) - lum(r.lightAt(x - e, z, y)), dz = lum(r.lightAt(x, z + e, y)) - lum(r.lightAt(x, z - e, y)), m = Math.hypot(dx, dz), side = Math.min(1, m / (lum(h) + .02)) / (m || 1);
      to[0] += dx * side * g; to[1] += .55 * g; to[2] += dz * side * g;
    }
    for (let i = 0; i < r.lightCount; i++) {
      const p = i * 4, q = i * 3, vx = r.lightPos[p] - x, vy = r.lightPos[p + 1] - y, vz = r.lightPos[p + 2] - z, l = Math.hypot(vx, vy, vz) || .01, R = r.lightPos[p + 3];
      if (l >= R) continue;
      const a = (1 - l / R) ** 2 * .62, c = [r.lightCol[q] * a, r.lightCol[q + 1] * a, r.lightCol[q + 2] * a], w = lum(c);
      for (let j = 0; j < 3; j++) L[j] += c[j];
      to[0] += vx / l * w; to[1] += vy / l * w; to[2] += vz / l * w;
    }
    // Headlamps and other people's torches: only inside the beam, as the world has it (dynLights in shaders.js).
    const ss = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let i = 0; i < (r.spotN || 0); i++) {
      const p = i * 4, q = i * 3, vx = r.spotPos[p] - x, vy = r.spotPos[p + 1] - y, vz = r.spotPos[p + 2] - z, l = Math.hypot(vx, vy, vz) || .01, R = r.spotDir[p + 3], s = r.spotPos[p + 3];
      if (l > R + 3) continue;
      const c = -(vx * r.spotDir[p] + vy * r.spotDir[p + 1] + vz * r.spotDir[p + 2]) / l;
      const cone = s < 0 ? ss(.7, .9, c) * .22 + ss(.84, .99, c) * .85 : ss(.86, .94, c) * .3 + ss(.94, .993, c);
      const a = Math.abs(s) * cone * (s < 0 ? ss(100, 12, l) * (.35 + .65 * ss(.5, 6, l)) / (1 + l * l * .0045) : 1 / (1 + l * l * .014)) * ss(R + 3, R, l), b = [r.spotCol[q] * a, r.spotCol[q + 1] * a, r.spotCol[q + 2] * a], w = lum(b);
      for (let j = 0; j < 3; j++) L[j] += b[j];
      to[0] += vx / l * w; to[1] += vy / l * w; to[2] += vz / l * w;
    }
    // How one-sided it all is: 1 is a single lamp, 0 the same from everywhere.
    const all = lum(L) || 1;
    for (let j = 0; j < 3; j++) {
      this.lamp[j] = first ? L[j] : near(this.lamp[j], L[j], 9, dt);
      this.to[j] = first ? to[j] / all : near(this.to[j], to[j] / all, 7, dt);
    }
    return this;
  }
}
