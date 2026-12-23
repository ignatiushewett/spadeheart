// The grass in the prologue. The strands and tufts are the game's own (engine/renderer.js), but those go by where grass grows on the island, and this is
// nowhere on it: so the workers that build the set say where theirs is (strandsOn in shared/prologueset.js), and it is kept here the way the
// renderer wants it: a map of the ground round the camera for the strands (as GrassMap), and one of the whole set for the tufts further off.
import { CS } from '../../shared/constants.js';
import { SET } from '../../shared/prologueset.js';
import { GRASS_N } from '../../engine/grassmap.js';
import { FarGrass, FAR_GRASS_CELL, putHeight } from '../../engine/fargrass.js';

const N = GRASS_N, W = SET.x1 - SET.x0, D = SET.z1 - SET.z0;
// The camera is a long way off with a long lens on it, so what is a hundred blocks away looks as near as fifty would to you: the grass is kept as thick
// as that asks for. Only what is in front of the camera is drawn, which is a sixth of what is round it, so there is no more of it than there is in the game.
const REACH = 2;
export const TUFTS = [300, 400, 560, 720];

export class PrologueGrass {
  constructor() {
    this.tiles = new Map();
    this.rgba = new Uint8Array(N * N * 4);
    this.x0 = this.z0 = -1e6;
    this.version = 0;
    this.tufts = null;
    this.reach = REACH;
    this.see = null;
  }

  // What grows on top of one chunk of the set (its own coordinates), four bytes a column: how high, which grass, whether anything hangs over it.
  add(cx, cz, rgba) {
    const k = cx + cz * 4096, had = this.tiles.get(k);
    if (!had) { this.tiles.set(k, rgba); return; }
    // (Where the ground goes from one chunk up into the next.)
    for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 1]) had.set(rgba.subarray(i, i + 4), i);
  }

  // All of it is here: the tufts, for the whole set at once.
  done(gl) {
    const C = FAR_GRASS_CELL, w = W / C, d = D / C, tex = new Uint8Array(w * d * 4), kinds = new Uint8Array(w * d), per = CS / C;
    for (const [k, t] of this.tiles) {
      const cz = Math.round(k / 4096), cx = k - cz * 4096;
      for (let b = 0; b < per; b++) for (let a = 0; a < per; a++) {
        const o = ((b * C + 2) * CS + a * C + 2) * 4, i = (cz * CS - SET.z0) / C * w + b * w + (cx * CS - SET.x0) / C + a;
        if (!(kinds[i] = t[o + 1])) continue;
        putHeight(tex, i * 4, t[o] + 1 - FarGrass.BASE); putHeight(tex, i * 4 + 2, t[o] + 1 - FarGrass.BASE);
      }
    }
    this.tufts = new FarGrass(gl, { w, d, tex, kinds }, SET.x + SET.x0, SET.z + SET.z0);
  }

  // In front of the camera (in the world; asp: how wide its picture is for how high), sixteen blocks at a time.
  update({ x, z, yaw, fov }, asp) {
    const half = Math.atan(Math.tan(fov / 2) * asp) + .05, way = (a) => [Math.sin(yaw + a), -Math.cos(yaw + a)], [fx, fz] = way(0);
    const edge = [[0, 0], ...Array.from({ length: 13 }, (_, i) => way(half * (i / 6 - 1)))], xs = edge.map((e) => e[0]), zs = edge.map((e) => e[1]);
    const [ax, az, bx, bz] = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    this.see = (d) => [ax * d - 4, az * d - 4, bx * d + 4, bz * d + 4];
    const x0 = Math.floor((x + fx * 205) / 16) * 16 - N / 2, z0 = Math.floor((z + fz * 205) / 16) * 16 - N / 2, rgba = this.rgba;
    if (x0 === this.x0 && z0 === this.z0) return;
    this.x0 = x0; this.z0 = z0; this.version++;
    rgba.fill(0);
    const sx = x0 - SET.x, sz = z0 - SET.z;
    for (let cz = Math.floor(sz / CS); cz * CS < sz + N; cz++) for (let cx = Math.floor(sx / CS); cx * CS < sx + N; cx++) {
      const t = this.tiles.get(cx + cz * 4096);
      if (!t) continue;
      const from = Math.max(cx * CS, sx), to = Math.min(cx * CS + CS, sx + N);
      for (let q = Math.max(cz * CS, sz); q < Math.min(cz * CS + CS, sz + N); q++) {
        const row = (q - cz * CS) * CS - cx * CS;
        rgba.set(t.subarray((row + from) * 4, (row + to) * 4), ((q - sz) * N + from - sx) * 4);
      }
    }
  }

  takeRows() { return [0, N - 1]; }

  free() { if (this.tufts) this.tufts.free(); this.tufts = null; this.tiles.clear(); }
}
