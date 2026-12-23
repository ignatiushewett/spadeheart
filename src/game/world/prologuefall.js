// The grain silos of the town in the prologue, coming down the way anything does in the game (dropPieces in main.js, falling in particles.js): each
// block starts out as it was, where it was, and the whole of it moves as one, going over the way it leans; then it breaks up into slabs, each
// pushed off its own way, and those into blocks, which tumble and turn to rubble on the way down. The same pull, and the same block drawn the same.
//
// They do not all go at once. The one the blast was under goes first, and takes the next with it, and so on to the far end, with the house
// along the top coming in on each as it goes from under it; and last the lift tower behind them, with nothing left to hold it, over the wreck of
// the rest. What is under them all this time is the heap they leave (heapAt in shared/prologueset.js), out of sight until then.
//
// Like the rest of the shot it is worked out from how many seconds in it is, so there is nothing to simulate: where each block starts, when it
// comes loose, which way it goes and when it lands are settled once, at the start.
import { SET, TOWN, SILOS, partCells, heapAt } from '../../shared/prologueset.js';
import { FLAGS, M, F_GLASS } from '../../shared/materials.js';
import { r2 } from '../../shared/rng.js';
import { SILOS_FALL } from './prologuetimes.js';

const G = TOWN.ground, TOP = G + SILOS.h, PULL = 14.5;
const ROOM = 25500;       // blocks of it there is room for, with what else is drawn as cubes

// The pieces it goes in: when, which way it goes over (x, z), how long it stands there leaning before it lets go and how far over it is by then, how
// raggedly it lets go, how big its slabs are, when they come loose (from, over) and the blocks after that, and how hard they are pushed off. The silos
// are numbered along the row from the town's front, the back row first; the blast is under number 4.
const silo = (at, lean, over) => ({ at, lean, over, tip: .5, late: .3, slab: 7, t1: [.12, .5], t2: [.3, .8], push: 4.2 });
const PARTS = [
  silo(.55, 1.2, .035), silo(1.05, 1.8, .03), silo(1.45, 1, .035), silo(1.9, 1.7, .03), silo(0, 2, .06), silo(.75, 1.5, .035), silo(1.25, 1.2, .04), silo(1.65, 1.8, .03),
  { at: 2.2, lean: 1.75, over: .07, tip: 1.1, late: .16, slab: 8, t1: [.1, .75], t2: [.35, 1], push: 4.6 },
];
const TOWER = 8;
const partOf = (x, y, z) => {
  if (x >= 1650 && (z >= -164 && z <= -146) && (x > 1654 || y > TOP)) return TOWER;
  const col = Math.max(0, Math.min(3, Math.floor((x - 1582) / 18)));
  // The house along the top goes with whichever row under it goes last.
  return y > TOP ? col + (PARTS[col].at > PARTS[col + 4].at ? 0 : 4) : col + (z >= -154 ? 4 : 0);
};
const hash = (a, b, c, s) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + s * 19.3) * 43758.5453; return v - Math.floor(v); };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ramp = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

export class Fall {
  constructor() {
    const { cells, at } = partCells('silos'), solid = (x, y, z) => { const id = at(x, y, z); return id && !(FLAGS[id] & F_GLASS) ? 1 : 0; };
    // Which way each face looks and the two ways across it, and the shading into its corners, as the mesher has them.
    const FACE = [[1, 0, 0, 0, 0, 1, 0, 1, 0], [-1, 0, 0, 0, 0, 1, 0, 1, 0], [0, 1, 0, 1, 0, 0, 0, 0, 1], [0, -1, 0, 1, 0, 0, 0, 0, 1], [0, 0, 1, 1, 0, 0, 0, 1, 0], [0, 0, -1, 1, 0, 0, 0, 1, 0]];
    const corner = (p, q, r) => (p && q ? 0 : 3 - (p + q + r));
    // It is only ever seen from down the road. What faces that way is drawn in full, and of the rest as much as there is room for.
    const front = [], rest = [];
    for (const c of cells) {
      const [x, y, z] = c;
      if (!at(x - 1, y, z) || !at(x, y + 1, z)) front.push(c); else if (!at(x + 1, y, z) || !at(x, y, z + 1) || !at(x, y, z - 1)) rest.push(c);
    }
    const share = clamp((ROOM - front.length) / rest.length, 0, 1), list = front.slice(0, ROOM).concat(rest.filter((c, i) => r2(i, 501) < share));
    this.trail = []; this.puffs = [];
    this.all = list.map(([x, y, z, id], i) => {
      const n = partOf(x, y, z), p = PARTS[n], h = y - G, q = (k) => r2(i, 510 + k);
      let ao = 0, ao2 = 0;
      for (let f = 0; f < 6; f++) {
        const [nx, ny, nz, ux, uy, uz, vx, vy, vz] = FACE[f], sx = x + nx, sy = y + ny, sz = z + nz;
        let b = 255;
        if (!solid(sx, sy, sz)) {
          const s = (u, v) => solid(sx + ux * u + vx * v, sy + uy * u + vy * v, sz + uz * u + vz * v), c0 = s(-1, 0), c1 = s(1, 0), c2 = s(0, -1), c3 = s(0, 1);
          b = corner(c0, c2, s(-1, -1)) | corner(c1, c2, s(1, -1)) << 2 | corner(c1, c3, s(1, 1)) << 4 | corner(c0, c3, s(-1, 1)) << 6;
        }
        if (f < 3) ao += b * 2 ** (f * 8); else ao2 += b * 2 ** ((f - 3) * 8);
      }
      // When it comes loose, sooner the less far it has to fall, and what its slab is pushed off with: outward, and a little to one side.
      const tl = Math.sqrt(2 * (h + .5) / PULL), sl = [Math.floor(x / p.slab), Math.floor(y / p.slab), Math.floor(z / p.slab)], r1 = hash(...sl, n), rr = hash(...sl, n + 7.7), r3 = hash(...sl, n + 3.1);
      // It leans as one thing, and then it goes, not quite all of it at the same moment: cracks run up it, and some of it hangs on a little longer.
      const wait = p.tip + p.late * hash(sl[0], 0, sl[2], n + 1.3) * (.4 + .6 * hash(...sl, n + 9.4));
      const t1 = Math.min(p.t1[0] + r1 * p.t1[1], tl * .45), t2 = Math.max(t1, Math.min(t1 + p.t2[0] + q(0) * p.t2[1], tl * .75)), mt = clamp(tl - t2, .12, .5);
      const mid = n === TOWER ? [1656, -155] : [1591 + (n % 4) * 18, n > 3 ? -146 : -164], dx = x + .5 - mid[0], dz = z + .5 - mid[1], dl = Math.hypot(dx, dz) || 1, out = (.5 + rr * .9) * p.push, side = (r3 - .5) * 1.2 * p.push;
      const v = 1.6 * p.over / p.tip * h * .55, c = {
        x, y, z, n, h, wait, ao, ao2, t1, t2, mt, id: FLAGS[id] & F_GLASS ? M.ROOF_TAR : id, vx: Math.cos(p.lean) * v, vz: Math.sin(p.lean) * v,
        kx: dx / dl * out - dz / dl * side, ky: (.35 - rr) * p.push, kz: dz / dl * out + dx / dl * side, rx: (q(1) - .5) * 1.3, rz: (q(2) - .5) * 1.3, down: q(3) * .6 + q(4) * .4, spin: (q(5) - .5) * 2.1, lands: 0, stays: false,
      };
      // When it lands: on the ground, or on what is there already.
      for (let k = 0, on = G; k < 3; k++) {
        const B = c.down - c.ky, H = Math.max(0, y - on) + c.down * t2 - c.ky * t1;
        c.lands = Math.max(t2, (-B + Math.sqrt(Math.max(0, B * B + 2 * PULL * H))) / PULL);
        const [px, , pz] = this.where(c, c.lands + wait);
        c.off = !heapAt(Math.floor(px), Math.floor(pz)); on = G + heapAt(Math.floor(px), Math.floor(pz)); c.on = on;
      }
      c.stays = q(6) < (c.off ? .3 : .06);
      // The dust it drags down after it, and what it knocks up where it lands.
      c.lands += wait;
      if (q(7) < (n === TOWER ? .03 : .009) && h > 20) this.trail.push({ at: p.at + wait + t1 + q(8) * .7, c, q: q(9) });
      if (q(7) > .988) this.puffs.push({ at: p.at + c.lands, c, q: q(9) });
      return c;
    });
    this.ends = Math.max(...this.all.map((c) => PARTS[c.n].at + c.lands));
    this.cloud = this.rolls();
  }

  // Where one of them is, a seconds after its part of it went.
  where(c, a) {
    const p = PARTS[c.n], over = p.over * Math.min(1, a / p.tip) ** 1.6;
    a -= c.wait;
    const g = Math.max(0, a), s = Math.max(0, a - c.t1), b = Math.max(0, a - c.t2), out = Math.sin(over) * c.h;
    return [c.x + .5 + Math.cos(p.lean) * out + c.vx * g + c.kx * s + c.rx * b, c.y + .5 - (1 - Math.cos(over)) * c.h - PULL / 2 * g * g + c.ky * s - c.down * b, c.z + .5 + Math.sin(p.lean) * out + c.vz * g + c.kz * s + c.rz * b];
  }

  // How far down something on top of them at (x, z) has gone.
  sunk(t, x, z) { const p = PARTS[partOf(x, G + 40, z)], a = t - SILOS_FALL - p.at - p.tip; return a > 0 ? Math.min(80, PULL / 2 * a * a) : 0; }

  draw(fx, t) {
    const a = t - SILOS_FALL;
    if (a < 0) return;
    for (const c of this.all) {
      const b = a - PARTS[c.n].at;
      if (b <= 0) { fx.pose(c.x + .5 + SET.x, c.y + .5, c.z + .5 + SET.z, 1.002, 0, c.x + SET.x, c.y, c.z + SET.z, c.id, c.ao, c.ao2, -1); continue; }
      const down = b >= c.lands;
      if (down && !c.stays) continue;
      const k = down ? c.lands : b, [x, y, z] = this.where(c, k), own = k - c.wait - c.t2;
      fx.pose(x + SET.x, down ? c.on + .48 : y, z + SET.z, own > 0 ? .96 : 1.002, own > 0 ? own * c.spin : 0, c.x + SET.x, c.y, c.z + SET.z, c.id, c.ao, c.ao2, own > 0 ? Math.min(1, own / c.mt) : -1);
    }
  }

  // The dust, a wall of it rolling out along the ground from each as it hits, and then what is left hanging over the wreck.
  rolls() {
    const out = [];
    for (const [n, p] of PARTS.entries()) {
      const mx = n === TOWER ? 1648 : 1591 + (n % 4) * 18, mz = n === TOWER ? -140 : n > 3 ? -146 : -164, big = n === TOWER ? 1.25 : 1;
      for (let i = 0; i < 30; i++) {
        const q = (k) => r2(i + n * 40, 530 + k), h = q(0) * 6.283, low = i % 5 < 3;
        out.push({ at: p.at + p.tip + .15 + q(1) * (low ? 1.3 : 2.4), x: mx + (q(2) - .5) * 18, z: mz + (q(3) - .5) * 18, y: G + 1 + q(4) * 4, dx: Math.cos(h), dz: Math.sin(h), far: (low ? 14 + 26 * q(5) : 4 + 9 * q(5)) * big, up: low ? 5 + 12 * q(6) : 20 + 30 * q(6), size: (low ? 5 + 4 * q(7) : 6 + 5 * q(7)) * big, grow: 11 + 8 * q(8), life: 12 + 12 * q(9), g: .5 + .16 * q(10), a: low ? .8 : .62, s: q(11) });
      }
    }
    for (let i = 0; i < 70; i++) { const q = (k) => r2(i, 560 + k); out.push({ at: 3.5 + i * .19, x: 1584 + q(0) * 76, z: -176 + q(1) * 56, y: G + 6 + q(2) * 7, dx: 0, dz: 0, far: 0, up: 10 + 16 * q(3), size: 5 + 4 * q(4), grow: 9, life: 12 + 6 * q(5), g: .44 + .12 * q(6), a: .34, s: q(7) }); }
    return out;
  }

  dust(t, dot) {
    const a = t - SILOS_FALL;
    if (a < 0) return;
    const puff = (x, y, z, size, g, al, s) => dot(0, x, y, z, size, g, g * .93, g * .82, al, s);
    for (const c of this.cloud) {
      const b = a - c.at;
      if (b <= 0 || b >= c.life) continue;
      // Out fast and then hardly at all; and the wind has what is left of it.
      const out = 1 - Math.exp(-b * 1.05), w = b * b / (b + 5);
      puff(c.x + c.dx * c.far * out + w * .9, c.y + c.up * (1 - Math.exp(-b * .5)), c.z + c.dz * c.far * out - w * 1.3, c.size + c.grow * (1 - Math.exp(-b * .6)) + b * .35, c.g, c.a * ramp(b, 0, .4) * (1 - b / c.life) ** 1.2, c.s);
    }
    for (const { at, c, q } of this.trail) {
      const b = a - at, life = 1.8 + 1.6 * q;
      if (b <= 0 || b >= life) continue;
      const [x, y, z] = this.where(c, at - PARTS[c.n].at);
      puff(x + b * .9, Math.max(G + 2, y - 7 * b), z - b * 1.3, 3 + 7 * (1 - Math.exp(-b * .9)), .46, .5 * ramp(b, 0, .2) * (1 - b / life), q);
    }
    for (const { at, c, q } of this.puffs) {
      const b = a - at, life = 1.6 + 1.6 * q;
      if (b <= 0 || b >= life) continue;
      const [x, , z] = this.where(c, c.lands);
      puff(x, c.on + 1 + b * 5, z, 2.5 + 4 * b, .5, .5 * (1 - b / life), q);
    }
  }
}
