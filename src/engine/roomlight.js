// The light in the rooms of a settlement, as it is seen from outside them. The lamp map the streets are lit by is flat: it lights
// everything in a column alike, so nothing upstairs can be in it without lighting the outside of the building too, all the way up. This is
// the same for rooms, in three dimensions: how much lamplight there is in every block of air in the place, let out from each lamp under a
// roof through the room it hangs in. Walls stop it; a little comes out at the windows. One settlement is held at a time, the one you are by.
import { CD, CS, CW, STREET_Y } from '../shared/constants.js';
import { FLAGS, F_GLASS, F_LEAF, isLamp } from '../shared/materials.js';
import { stampCamp, upstairs } from '../shared/camps.js';

const REACH = 12, FAR = Math.ceil(REACH / .31), BIN = 16;   // how far a lamp carries; the same in half steps round corners; a stretch done again at a time
const AIR = 0, GLASS = 1, SOLID = 2, LIT = 3;
const kindOf = (id) => (!id || (FLAGS[id] & F_LEAF) ? AIR : isLamp(id) ? LIT : FLAGS[id] & F_GLASS ? GLASS : SOLID);

export class RoomLight {
  constructor(c, ground, edits) {
    const x0 = this.x0 = c.x0 - 2, z0 = this.z0 = c.z0 - 2, y0 = this.y0 = STREET_Y - 1;
    const w = this.w = c.x1 - c.x0 + 5, d = this.d = c.z1 - c.z0 + 5, h = this.h = Math.min(60, Math.max(12, c.maxY - y0 + 3));
    this.camp = c; this.upper = upstairs(c);
    this.kind = new Uint8Array(w * h * d); this.data = new Uint8Array(w * h * d);
    const K = this.kind;
    stampCamp(c, {
      ox: c.x0 - 16, oy: 0, oz: c.z0 - 16, CS: 1 << 14, ground, car: () => {}, letterAt: () => false,
      put: (x, y, z, id) => { x -= x0; y -= y0; z -= z0; if (x >= 0 && y >= 0 && z >= 0 && x < w && y < h && z < d) K[x + w * (y + h * z)] = kindOf(id); },
      box: (a, b, e, f, g, i, id) => {
        const k = kindOf(id), p = Math.max(0, a - x0), q = Math.min(w - 1, f - x0);
        if (q < p) return;
        for (let z = Math.max(0, e - z0); z <= Math.min(d - 1, i - z0); z++) for (let y = Math.max(0, b - y0); y <= Math.min(h - 1, g - y0); y++) { const o = w * (y + h * z); K.fill(k, o + p, o + q + 1); }
      },
    });
    // What has been knocked out of it or put up in it since.
    if (edits) for (const [i, e] of edits) {
      const n = CW * CD, cy = Math.floor(i / n), cz = Math.floor((i % n) / CW), cx = i % CW;
      if (cx * CS > c.x1 + 2 || cx * CS + CS <= x0 || cz * CS > c.z1 + 2 || cz * CS + CS <= z0) continue;
      for (const [k, id] of e) { const at = this.index(cx * CS + (k & 31), cy * CS + ((k >> 5) & 31), cz * CS + (k >> 10)); if (at >= 0) K[at] = kindOf(id); }
    }
    // How high there is something over each column: under that is indoors, or under cover at least.
    this.roof = new Uint8Array(w * d);
    this.lamps = [];
    for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) this.cover(x, z);
    for (let i = 0; i < K.length; i++) if (K[i] === LIT) this.lamps.push(i);
    this.seen = new Uint8Array(w * h * d);
    this.rows = Array.from({ length: FAR + 1 }, () => []);
    this.todo = 0;            // lamps not let out yet, the first time round
    this.stale = new Set();   // the stretches to do again
    this.ready = false;
  }

  index(x, y, z) { x -= this.x0; y -= this.y0; z -= this.z0; return x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d ? -1 : x + this.w * (y + this.h * z); }

  cover(x, z) {
    const { w, h, kind } = this;
    let y = h - 1;
    while (y > 0 && kind[x + w * (y + h * z)] < SOLID) y--;
    this.roof[x + w * z] = y;
  }

  // Lets one lamp's light out, the nearest air first. bin: only write what falls in that stretch.
  spread(i, bin) {
    const { w, h, d, kind, data, seen, rows, roof } = this, wh = w * h;
    const lx = i % w, ly = ((i / w) | 0) % h, lz = (i / wh) | 0;
    if (ly >= roof[lx + w * lz]) return;   // out under the sky
    const power = 215 + ((lx * 7 + ly * 3 + lz * 13) % 5) * 10, touched = [];
    // The last bit of it says the light is from a lamp upstairs: the flat map has the rest of them in it.
    const up = this.upper(lx + this.x0, ly + this.y0, lz + this.z0) ? 1 : 0;
    rows[0].push(i); seen[i] = 1; touched.push(i);
    for (let n = 0; n < rows.length; n++) {
      const row = rows[n];
      for (let k = 0; k < row.length; k++) {
        const j = row[k];
        if (seen[j] !== n + 1) continue;   // got to sooner another way
        const x = j % w, y = ((j / w) | 0) % h, z = (j / wh) | 0;
        const far = Math.max(Math.sqrt((x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2), n * .31);
        if (far >= REACH) continue;
        if (!bin || (x >= bin[0] && x < bin[0] + BIN && z >= bin[1] && z < bin[1] + BIN)) {
          const v = ((power * (1 - far / REACH) ** 1.5) & 254) | up;
          if (v > data[j]) data[j] = v;
        }
        for (let s = 0; s < 6; s++) {
          if (s === 0 ? x + 1 >= w : s === 1 ? x < 1 : s === 2 ? y + 1 >= h : s === 3 ? y < 1 : s === 4 ? z + 1 >= d : z < 1) continue;
          const q = j + (s === 0 ? 1 : s === 1 ? -1 : s === 2 ? w : s === 3 ? -w : s === 4 ? wh : -wh), t = kind[q];
          if (t >= SOLID) continue;
          const qx = s === 0 ? x + 1 : s === 1 ? x - 1 : x, qz = s === 4 ? z + 1 : s === 5 ? z - 1 : z, qy = s === 2 ? y + 1 : s === 3 ? y - 1 : y;
          // Half of it is lost in the glass, and it thins out faster under the sky.
          const m = n + (t === GLASS ? 8 : qy >= roof[qx + w * qz] ? 4 : 2);
          if (m > FAR || (seen[q] && seen[q] <= m + 1)) continue;
          if (!seen[q]) touched.push(q);
          seen[q] = m + 1; rows[m].push(q);
        }
      }
      row.length = 0;
    }
    for (const j of touched) seen[j] = 0;
  }

  // A block changed. Everything a lamp by it could have lit is worked out again.
  touch(x, y, z, id) {
    const i = this.index(x, y, z);
    if (i < 0) return;
    const t = kindOf(id);
    if (this.kind[i] === t) return;
    this.kind[i] = t;
    if (t === LIT) this.lamps.push(i);
    x -= this.x0; z -= this.z0;
    this.cover(x, z);
    for (let b = Math.max(0, z - REACH) >> 4; b <= Math.min(this.d - 1, z + REACH) >> 4; b++) for (let a = Math.max(0, x - REACH) >> 4; a <= Math.min(this.w - 1, x + REACH) >> 4; a++) this.stale.add(a + b * 64);
  }

  // A little at a time, so it never holds up a frame. send(null) when it is all there the first time, send([x, z, w, d]) for a stretch after.
  work(ms, send) {
    const t0 = performance.now();
    while (this.todo < this.lamps.length && !this.ready) { this.spread(this.lamps[this.todo++]); if ((this.todo & 3) === 0 && performance.now() - t0 > ms) return; }
    if (!this.ready) { this.ready = true; send(null); return; }
    for (const s of this.stale) {
      const x = (s & 63) * BIN, z = (s >> 6) * BIN, { w, h, d } = this, W = Math.min(BIN, w - x), D = Math.min(BIN, d - z);
      this.stale.delete(s);
      for (let k = z; k < z + D; k++) for (let y = 0; y < h; y++) { const o = x + w * (y + h * k); this.data.fill(0, o, o + W); }
      this.lamps = this.lamps.filter((i) => this.kind[i] === LIT);
      for (const i of this.lamps) {
        const lx = i % w, lz = (i / (w * h)) | 0;
        if (lx > x - REACH && lx < x + BIN + REACH && lz > z - REACH && lz < z + BIN + REACH) this.spread(i, [x, z]);
      }
      send([x, z, W, D]);
      if (performance.now() - t0 > ms) return;
    }
  }
}
