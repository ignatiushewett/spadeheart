// The fight for the town at the end of the road, in the prologue: thousands of the dead coming in over the fields from every side, and the people on
// the wall holding them off with everything they have, which is not enough. It goes one way: rockets from the towers and every gun on the
// wall to begin with; then the gate goes in, they are over the wall in one place after another, and there are fewer and fewer people left to
// shoot; and by the time the message stops hardly anybody is.
//
// Nothing here is simulated. Where everyone is, who has been hit and when, is worked out from how many seconds in it is (t), like the rest of
// the shot (prologue.js), so it is the same fight every time and can be looked at from any moment. What does not change from one frame to the
// next (who a rocket catches, when each of the defenders goes down) is worked out once.
import { SET, TOWN, SILOS, WRECKS, landAt, wallTop, mastCells } from '../../shared/prologueset.js';
import { r2 } from '../../shared/rng.js';
import { Fall } from './prologuefall.js';
import { GATE_FALLS, LAST_SHOT } from './prologuetimes.js';
import { BASE_SPEED } from './horde.js';
import { personLook, WARDROBE, NPC_WEAPON } from '../../engine/actors.js';

const G = TOWN.ground, WALL = TOWN.x0, NEVER = 1e9;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, k) => a + (b - a) * k;
const ramp = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

export const MAST_GOES = .9;    // how long the mast stands there leaning, once it has been hit, before it comes down

// Where they come from, how broad a front, where along the wall they are making for, and what share of them all: up beside the road the whole
// length of the valley, and out of the woods on both sides. over: when they have piled up high enough there to go over the top. The ones making
// for the gate have only to wait for it to go.
const FLOODS = [
  { x: -190, z: 108, w: 66, to: 62, share: .16, over: 22.7 },
  { x: 260, z: 262, w: 120, to: 40, share: .13, over: 26.4 },
  { x: 900, z: 345, w: 190, to: 86, share: .1, over: 20.2 },
  { x: 1010, z: 205, w: 120, to: 2, share: .1, gate: true },
  { x: 1086, z: -100, w: 68, to: -3, share: .1, gate: true },
  { x: 985, z: -330, w: 200, to: -112, share: .12, over: 25.1 },
  { x: 1130, z: -540, w: 220, to: -168, share: .07, over: 19 },
  { x: 1210, z: 480, w: 230, to: 97, share: .05, over: 27.6 },
  // And with the road for the middle of them, the whole way: on it, along the verges, and out over the ground on both sides to where the rest are, as
  // many in one place as in another. from, w: how far out on the far side and on the near one.
  { x: -190, z: 0, from: -33, w: 62, to: 0, share: .17, gate: true, road: true },
];
// How fast they come: what the game has them do at night (horde.js), and as many steps to the block.
const SPEED = BASE_SPEED * 1.4 * 1.15, STRIDE = 2.4;
// To begin with the camera is only just over their heads, on the near side of the road: from here to here they leave it room.
const LENS = { x0: 950, x1: 1200 };
const CLIMB = 13;          // how far out from the wall the heap of them starts

// Where the rockets go up from: the four towers along the front, while there is somebody in each, and the top of the grain silos.
const ROCKET = 260;        // blocks a second
const TUBES = [{ x: 1441, y: G + 17, z: -16, till: 20.9 }, { x: 1441, y: G + 17, z: 15, till: 26.5 }, { x: 1445, y: G + 16, z: -188, till: 19.1 }, { x: 1445, y: G + 16, z: 89, till: 24 }, { x: 1590, y: G + SILOS.h + 3, z: -156, till: 25.1 }, { x: 1592, y: G + 34, z: -100, till: 32 }];

export class Battle {
  // n: how many of the dead there are in all.
  // lane, passes: where across the road the car is as it goes by any point of it, and when.
  constructor(n, lane = () => 0, passes = (x) => (1236 - x) / 28.7) {
    this.n = n; this.lane = lane; this.passes = passes;
    this.land = new Uint8Array((this.w = 1700) * (this.d = 1360));
    this.shots = this.rockets();
    this.bursts = this.guns();
    this.dead = this.horde(n);
    this.drawn = this.roadside(clamp(Math.round(n * .006), 30, 60));
    this.people = this.defenders();
    this.mast = mastCells();
    this.silos = new Fall();
  }

  // The ground anywhere out there, worked out the first time anyone treads on it. 0: water.
  at(x, z) {
    x = Math.floor(x); z = Math.floor(z);
    const i = x + 230 + (z + 680) * this.w;
    if (x < -230 || x >= this.w - 230 || z < -680 || z >= this.d - 680) return G;
    if (!this.land[i]) this.land[i] = 1 + landAt(x, z);
    return this.land[i] - 1;
  }

  // Every rocket there is going to be: when it goes, from where, and where it comes down. Fast to begin with, then as each tower is lost
  // there is one less to fire.
  rockets() {
    const out = [];
    for (const [i, a] of TUBES.entries()) {
      for (let t = -6 + r2(i, 3) * 3, k = 0; t < a.till; t += 3 + r2(k, i + 9) * 3.7, k++) {
        const q = r2(k * 3 + 1, i + 20), w = r2(k + 7, i * 5 + 2), x = WALL - 24 - 150 * q ** 1.4, z = clamp(a.z * (i > 3 ? .3 : .75) + (w - .5) * (110 + 120 * q), -215, 170), y = this.at(x, z), far = Math.hypot(x - a.x, y - a.y, z - a.z);
        out.push({ at: t, till: t + .1 + far / ROCKET, from: a, x, y, z, r: 7 + 3 * r2(i, k) });
      }
    }
    return out.sort((p, q) => p.till - q.till);
  }

  // One of the dead: which flood it is in, how far to one side of the middle of that, how fast, and when it sets out. Each comes from where it
  // starts to the wall and on in, and then another starts out in its place.
  horde(n) {
    const out = [];
    for (const [fi, f] of FLOODS.entries()) {
      const long = Math.hypot(WALL - f.x, f.to - f.z), many = Math.round(n * f.share);
      for (let i = 0; i < many; i++) {
        const v = SPEED * (.79 + r2(i, fi + 40) * .22);
        out.push({ f, i: out.length, side: (r2(i, fi) + r2(i + 3, fi + 90) - 1) * f.w, v, long, last: long + 60, off: r2(i * 7 + 1, fi + 11) * (long + 60) / v, turn: null, x: 0, z: 0, dies: 0, bang: null, look: Math.floor(r2(i, fi + 7) * 191.9), stop: r2(i + 1, fi + 60), base: f.road ? mix(f.from, f.w, (i + r2(i * 3 + 2, fi + 71)) / many) : 0 });
      }
    }
    return out;
  }

  // Where one of them is, d along its way.
  where(p, d) {
    const f = p.f, k = clamp(d / p.long, 0, 1);
    if (f.road) {
      const x = p.x = f.x + d, s = p.base < 0 ? -1 : 1, late = p.start + d / p.v - this.passes(x), car = ramp(late, -7, -1.5) * (1 - ramp(late, 1.5, 6));
      let a = Math.abs(p.base), out = 0;
      // Not along the top of the fence.
      if (s < 0 && Math.abs(a - 18) < 2) a = a < 18 ? 16 : 20;
      // Room for the camera, to begin with, when it is only just over their heads.
      if (s > 0) out = 10 * ramp(x, LENS.x0 - 30, LENS.x0) * (1 - ramp(x, LENS.x1, LENS.x1 + 30));
      // Round a car left on the road by the outside, and round one on the verge by whichever side is nearer.
      for (const [wx, wz] of WRECKS) {
        const w = Math.abs(wz), k = Math.sign(wz) === s ? ramp(34 - Math.abs(x - wx), 0, 27) : 0;
        if (k && w < 8) out = Math.max(out, 10.5 * k); else if (k) a += k * (a < w ? -3.2 * a / w : 3.2 * Math.max(0, 1 - (a - w) / 14));
      }
      // Out of the way of whoever is coming, those nearest it furthest; and back again when it has gone by.
      const by = Math.max(0, 1 - a / 9), z = s * (a + Math.max(out * Math.max(0, 1 - a / 26), 3.7 * car * by)) + this.lane(x) * car * by;
      const own = (Math.sin(d * .021 + p.i) * 1.5 + Math.sin(d * .057 + p.i * 2) * .6) * (1 - car * by);
      p.z = mix(s * (.5 + 6 * a / f.w), z + own, ramp(p.long - d, 0, 260));
      return;
    }
    const tight = f.gate ? 1 - .93 * k * k : 1 - .66 * k * k;
    p.x = mix(f.x, WALL, k) + Math.max(0, d - p.long);
    p.z = mix(f.z, f.to, k) + p.side * tight + Math.sin(d * .05 + p.i) * 2.2 * (1 - k);
  }

  // A few that the noise of it brings in: along with the rest over the fields, until it is nearly there; then for the road, to come out onto the edge of it
  // a step or two behind the car, and after it, down the middle.
  roadside(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const x = -110 + 1440 * (i + r2(i, 812)) / n, by = WRECKS.find(([wx]) => Math.abs(x - wx) < 16), s = x > LENS.x0 - 20 && x < LENS.x1 + 20 ? -1 : by ? -Math.sign(by[1]) : r2(i, 811) < .5 ? -1 : 1, v = SPEED * (.84 + r2(i, 813) * .2);
      out.push({ i, s, x, v, at: this.passes(x) + .1 + 2.2 * r2(i, 814) ** 1.5, edge: 3.9 + 2.4 * r2(i, 815), far: s < 0 ? 11 + 7 * r2(i, 816) : 13 + 17 * r2(i, 816), to: .4 + 4 * r2(i, 817), look: Math.floor(r2(i, 818) * 191.9), loose: .5 + r2(i, 819) });
    }
    return out;
  }

  // Where one of them is, and which way it is going.
  onRoad(p, t) {
    const lane = this.lane(p.x), edge = lane + p.s * p.edge, inward = p.far / .94, to = Math.min(p.to, Math.abs(edge)), e = Math.sign(edge), d = (p.at - t) * p.v;
    let x, z;
    // Over the field; then in, a little ahead of itself, as it is after something that is moving; then along the road after it.
    if (d > inward) { x = p.x + inward * .34 - (d - inward); z = edge + p.s * p.far; }
    else if (d > 0) { x = p.x + d * .34; z = edge + p.s * d * .94; }
    else {
      const side = Math.max(to, Math.abs(edge) + d * .3);
      x = p.x + d + .05 * Math.min(-d, (Math.abs(edge) - to) / .3); z = e * side + Math.sin(d * .11 + p.i) * .5 * Math.min(1, -d / 8);
      for (const [wx, wz] of WRECKS) { const near = ramp(12 - Math.abs(x - wx), 0, 6); if (near && Math.sign(wz) * z > 0) z = Math.sign(wz) * Math.min(Math.abs(z), mix(Math.abs(z), Math.max(0, Math.abs(wz) - 3.2), near)); }
    }
    let yaw = Math.PI / 2;
    for (const [at, h] of [[p.at - inward / p.v, Math.atan2(-.34, -p.s * .94)], [p.at, -Math.PI / 2 - e * .3], [p.at + (Math.abs(edge) - to) / .3 / p.v, -Math.PI / 2]]) yaw += Math.atan2(Math.sin(h - yaw), Math.cos(h - yaw)) * ramp(t, at - .3, at + .5);
    return [x, z, yaw];
  }

  // This time out: who gets shot down before they reach the wall, and who is stood where a rocket lands.
  fate(p, turn, start) {
    p.turn = turn; p.start = start; p.dies = NEVER; p.bang = null;
    const q = r2(p.i, turn + 5), at = p.long - 14 - 165 * r2(p.i + 9, turn + 2) ** 1.3, when = start + at / p.v;
    // (Fewer and fewer of them are, as there is less and less fire.)
    if (q < mix(.6, .06, ramp(when, 4, 32))) p.dies = when;
    for (const s of this.shots) {
      if (s.till > p.dies) break;
      const d = (s.till - start) * p.v;
      if (d < 0 || d > p.long) continue;
      this.where(p, d);
      if (Math.hypot(p.x - s.x, p.z - s.z) < s.r) { p.dies = s.till; p.bang = s; break; }
    }
  }

  // One of them that has the car in reach turns to it, and grabs at it.
  grab(x, z, yaw, car) {
    const near = car ? 1 - ramp(Math.hypot(x - car.x, z - car.z), 9, 20) : 0;
    if (!near) return [yaw, 0];
    const to = Math.atan2(car.x - x, car.z - z);
    return [yaw + Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw)) * near, near];
  }

  drawHorde(actors, t, eye, car = null) {
    for (const p of this.drawn) {
      const [x, z, yaw] = this.onRoad(p, t), y = this.at(x, z);
      if (!y) continue;
      const phase = t * p.v * STRIDE + p.i, step = Math.sin(phase), [face, near] = this.grab(x, z, yaw, car), off = Math.hypot(x - eye.x, z - eye.z);
      const reach = near > .2 || r2(Math.floor(t * .5 + p.loose * 9), p.i + 40) < (t > p.at ? .45 : .16);
      actors.push(off < 60 ? 0 : off < 620 ? 1 : 2, x + SET.x, y + Math.abs(step) * .1 * p.loose, z + SET.z, face + step * .2 * p.loose, phase, reach ? 2 : 1, p.look, 0);
    }
    const heap = FLOODS.map((f) => (f.gate ? 0 : 8.4 * ramp(t, f.over - 14, f.over)));
    for (const p of this.dead) {
      const f = p.f, long = p.last / p.v, turn = Math.floor((t + p.off) / long), start = turn * long - p.off;
      if (turn !== p.turn) this.fate(p, turn, start);
      const down = t - p.dies, d = (Math.min(t, p.dies) - start) * p.v, high = heap[FLOODS.indexOf(f)];
      this.where(p, d);
      let x = p.x, z = p.z, state = 1, phase = d * STRIDE + p.i, yaw = Math.atan2(WALL - f.x, f.to - f.z) + Math.sin(p.i * 3.7 + t * .8) * .2, y, bob = 0;
      if (down < 0) {
        // Up against it, and nowhere to go yet: they stand there and beat on it, more of them all the time.
        const open = f.gate ? GATE_FALLS : f.over, wait = p.long - 1.4 - p.stop * (f.gate ? 26 : 13);
        if (d > wait && start + wait / p.v < open - 2 * p.stop) {
          const late = t - open - p.stop * 6;
          if (late < 0) { this.where(p, wait); state = 2; phase = t * 6 + p.i; } else this.where(p, wait + late * p.v);
          x = p.x; z = p.z;
        }
        yaw = f.gate && x > WALL - 40 ? Math.PI / 2 - z * .03 : yaw;
        y = this.at(x, z);
        // None of them walks quite like the next: thrown from foot to foot, some much worse than others, and now and then one reaching for it already.
        const loose = .5 + p.stop, step = Math.sin(phase);
        x += Math.cos(yaw) * step * .14 * loose; z -= Math.sin(yaw) * step * .14 * loose;
        yaw += step * .2 * loose; bob = Math.abs(step) * .1 * loose;
        if (r2(Math.floor(t * .4 + p.stop * 9), p.i) < .16) state = 2;
        if (f.road) { const [face, near] = this.grab(x, z, yaw, car); yaw = face; if (near > .2) state = 2; }
        if (!f.gate) {
          const up = clamp((x - (WALL - CLIMB)) / CLIMB, 0, 1);
          if (x > WALL + 5) y = Math.max(G, G + 8 - (x - WALL - 5) * 3.2); else if (up > 0) y = Math.max(y, G + high * up);
        }
      } else {
        y = this.at(x, z);
        state = 10 + down;
        if (p.bang) {
          // Thrown: outward from it, up, and down again.
          const b = p.bang, away = Math.hypot(x - b.x, z - b.z) || 1, go = Math.min(down, 1.3) * (9 - away * .5);
          x += (x - b.x) / away * go; z += (z - b.z) / away * go;
          y = this.at(x, z) + Math.max(0, down * (15 - away) - 12 * down * down);
          yaw += down < 1.3 ? down * 4 : 5.2;
        }
      }
      if (!y) continue;
      // (The body for far off has no legs of its own, which the game can get away with at ninety blocks. Through a lens as long as this one it cannot.)
      const off = Math.hypot(x - eye.x, z - eye.z);
      actors.push(off < 60 ? 0 : off < 620 ? 1 : 2, x + SET.x, y + bob, z + SET.z, yaw, phase, state, p.look, 0);
    }
  }

  // The people: along the top of the wall, in the towers, and behind what they have dragged across inside the gate. till: when each goes down.
  defenders() {
    const out = [], put = (x, y, z, till, gun = 'rifle') => { const i = out.length, w = r2(i, 31) < .3 ? WARDROBE.mil : WARDROBE.scrap; out.push({ x, y, z, till, gun, i, look: w[0] + Math.floor(r2(i, 8) * w[1]), who: personLook(i * 7919 + 13) }); };
    for (let z = TOWN.z0 + 4, k = 0; z < TOWN.z1 - 4; z += 3.6 + r2(k, 1) * 3, k++) {
      if (Math.abs(z) < TOWN.gate + 8) continue;
      // The nearer to where they come over, the sooner.
      let till = LAST_SHOT - 1;
      for (const f of FLOODS) if (!f.gate) till = Math.min(till, f.over - 2 + Math.abs(z - f.to) * .26);
      put(WALL + 1 + r2(k, 2) * 2, wallTop(z), z, till + (r2(k, 5) - .7) * 5.5);
    }
    for (const a of TUBES.slice(0, 4)) for (const s of [-2, 2]) put(a.x - 1, a.y - 1, a.z + s, a.till + s, 'lmg');
    for (let k = 0; k < 9; k++) put(1592 + k * 6, G + SILOS.h + 9, -150 - r2(k, 6) * 6, 23 + r2(k, 9) * 7, 'sniper');
    for (let k = 0; k < 30; k++) { const rank = Math.floor(k / 10); put(WALL + 14 + rank * 26 + r2(k, 3) * 5, G, -7 + (k % 10) * 1.6, GATE_FALLS + 1 + rank * 5.5 + r2(k, 4) * 5, r2(k, 12) < .3 ? 'shotgun' : 'rifle'); }
    return out;
  }

  drawPeople(actors, t, dot) {
    for (const p of this.people) {
      // (The ones up on the silos go with them.)
      const sunk = p.gun === 'sniper' ? this.silos.sunk(t, p.x, p.z) : 0;
      if (sunk > 30) continue;
      const down = t - p.till, busy = r2(Math.floor(t * .7 + p.i * .37), p.i) < .42, face = -Math.PI / 2 + Math.sin(t * .5 + p.i * 2.1) * .5;
      actors.push(2, p.x + SET.x, p.y - sunk, p.z + SET.z, face, 0, down > 0 ? 10 + down : 3, p.look, NPC_WEAPON[p.gun] << 1, p.who);
      // The flash of it, a few to the second.
      if (down < 0 && busy && r2(Math.floor(t * 13), p.i) < .34) { const dx = Math.sin(face), dz = Math.cos(face); dot(2, p.x + dx * 1.6, p.y + 2.1, p.z + dz * 1.6, 1.2, 4.6, 2.8, 1.1, .7); dot(2, p.x + dx * 1.6, p.y + 2.1, p.z + dz * 1.6, 6, .3, .18, .06, .5); }
    }
  }

  // The machine guns along the wall, a burst at a time: when, from where, which way and for how long. Fewer of them and further apart as it
  // goes on, and at the end one, by itself, and then not that. What is seen of them and what is heard are both this list.
  guns() {
    const out = [];
    for (const [i, z] of [-118, -18, 15, 74, 92].entries()) {
      for (let t = -3 + r2(i, 201) * 3, k = 0; t < LAST_SHOT; k++) {
        const left = 1 - ramp(t, 9, LAST_SHOT), long = .5 + .7 * r2(k, i + 210);
        if (i === 1 || r2(k, i + 230) < .25 + left) out.push({ at: t, long, x: WALL + 2, y: i === 1 || i === 2 ? G + 17 : G + 10, z, h: Math.PI + (r2(k, 220 + i) - .5) * 1.4, reach: 70 + 120 * r2(k, 240 + i), k: k * 7 + i });
        t += long + (2 + 4.4 * r2(k, i + 250)) * (1.9 - .9 * left);
      }
    }
    return out;
  }

  // A round in every few is tracer: a short thin line, gone nearly before it is seen.
  tracer(t, dot) {
    for (const b of this.bursts) {
      if (t < b.at || t > b.at + b.long + .8) continue;
      for (let n = 0; n * .19 < b.long; n++) {
        const far = (t - b.at - n * .19) * 330, h = b.h + (r2(n, b.k) - .5) * .05;
        if (far > 0 && far < b.reach) dot(3, b.x + Math.cos(h) * far, mix(b.y + 2, G + 1, far / b.reach), b.z + Math.sin(h) * far, .13, 2.6, 1.35, .5, .5 * (1 - .6 * far / b.reach), 0, 0, Math.cos(h) * 330, (G - b.y - 1) / b.reach * 330, Math.sin(h) * 330, 4);
      }
    }
  }

  // The rockets on their way, what they leave hanging in the air behind them, and what happens at the other end.
  rocketry(t, dot, r) {
    let flash = 0;
    for (const [i, s] of this.shots.entries()) {
      if (t < s.at || t > s.till + 7) continue;
      const long = s.till - s.at, k = (t - s.at) / long, a = s.from, arc = (q) => [mix(a.x, s.x, q), mix(a.y, s.y, q) + 4 * q * (1 - q), mix(a.z, s.z, q)];
      for (let n = 0; n < 34; n++) {
        const q = (n + .5) / 34, age = t - s.at - q * long;
        if (age < 0 || age > 4.4) continue;
        const [x, y, z] = arc(q);
        dot(0, x + age * .9, y + age * 1.1, z - age * 1.4, 1.7 + age * 1.5, .5, .46, .4, .5 * (1 - age / 4.4), r2(n, i), age < .3 ? 1.5 * (1 - age / .3) : 0);
        if (age < .16) dot(2, x, y, z, 2.6, 5, 2.4, .7, .8 * (1 - age / .16));
      }
      if (t - s.at < .3) dot(2, a.x - 1, a.y + 1, a.z, 9, 5, 2.6, .8, .8);
      if (k < 1) { const [x, y, z] = arc(k); dot(2, x, y, z, 3, 12, 7, 2.8, 1); dot(2, x, y, z, 13, 1.1, .55, .17, .7); continue; }
      flash = Math.max(flash, this.burst(t - s.till, s, i, dot));
    }
    // Their light on the ground: the newest of them, as there are only so many lights to go round.
    let lit = 0;
    for (let i = this.shots.length - 1; i >= 0 && lit < 4; i--) { const s = this.shots[i], b = t - s.till; if (b < 0 || b > .9) continue; const f = Math.exp(-b * 4); r.addLight(s.x + SET.x, s.y + 6, s.z + SET.z, 85, 20 * f, 9 * f, 3 * f); lit++; }
    return flash;
  }

  // A ball of fire and it is gone; then the earth it threw up, coming down, and the smoke of it going off on the wind.
  burst(a, s, i, dot) {
    const out = 1 - Math.exp(-a * 3.4);
    if (a < .55) for (let n = 0; n < 9; n++) { const h = n * 2.4 + i, w = r2(n, i); dot(1, s.x + Math.cos(h) * s.r * .5 * out * w, s.y + 1 + s.r * .7 * out * r2(i, n), s.z + Math.sin(h) * s.r * .5 * out * w, s.r * (.5 + .5 * w) * (.5 + out), 9, 4, 1, (1 - a / .55) ** 1.4, w); }
    if (a < .3) dot(2, s.x, s.y + 3, s.z, 46, 2.4, 1.2, .4, 1 - a / .3);
    for (let n = 0; n < 10; n++) { const h = n * 2.4 + i * 1.7, w = r2(n + 20, i), up = s.r * (1.1 + 1.6 * w) * out - 1.1 * a * a * (1 - w); if (up > -1) dot(0, s.x + Math.cos(h) * s.r * .6 * out * w + a * 1.1, s.y + up, s.z + Math.sin(h) * s.r * .6 * out * w - a * 1.8, 2 + s.r * .55 * out + a, .06, .052, .043, .62 * (1 - a / 7) ** 1.5, w); }
    if (a < 1.5) for (let n = 0; n < 10; n++) { const h = n * 2.4 + i, w = r2(n, i + 50), v = 8 + 13 * w; dot(2, s.x + Math.cos(h) * v * a, s.y + v * a - 11 * a * a, s.z + Math.sin(h) * v * a, .5, 6, 2.6, .7, 1 - a / 1.5); }
    return Math.exp(-a * 5) * .35;
  }

  // The mast stands until they get to it. Then the feet go from under it: it leans, not far, the wires let go, and it comes straight down, buckling into
  // lengths as it does, each a little off to one side of the one under it, into a heap of itself by the gate. a: seconds since it was hit.
  mastCubes(out, n, a) {
    const M = TOWN.mast, LONG = 11, a1 = clamp(a / MAST_GOES, 0, 1), over = .05 * a1 * a1, g = Math.max(0, a - MAST_GOES), drop = 7.25 * g * g;
    for (const [x, y, z, v] of this.mast) {
      if ((n + 1) * 9 > out.length) break;
      const i = Math.floor(y / LONG), q = (k) => r2(i, 620 + k), loose = Math.max(0, g - .2 - .25 * q(0)), mid = (i + .5) * LONG, tilt = over + (q(1) - .5) * .7 * (1 - Math.exp(-loose * .9)), c = Math.cos(tilt), s = Math.sin(tilt), up = y + .5 - mid;
      // What has got to the ground is a tangle, no higher than a man, and the next length lands on it.
      const h = mid * Math.cos(over) - drop + up * c - z * s, floor = .5 + 3 * r2(x * 7 + y, z + 641) + i * .3, flat = clamp((floor - h) / 9, 0, 1), k = n++ * 9;
      out[k] = M.x + SET.x + .5 + x + (q(2) - .5) * 3 * loose + (r2(y, x + 650) - .5) * 9 * flat;
      out[k + 1] = G + Math.max(h, floor);
      out[k + 2] = M.z + SET.z + .5 + z * c + up * s + mid * Math.sin(over) + (q(3) - .5) * 3 * loose + (r2(y, z + 660) - .5) * 9 * flat;
      out[k + 3] = 1.001;
      out[k + 4] = v; out[k + 5] = v * .98; out[k + 6] = v * .95; out[k + 7] = -Math.PI / 2; out[k + 8] = -1 - 4 * 2 - 16 * (24 + clamp(Math.round(tilt * 16), -24, 24));
    }
    return n;
  }
}
