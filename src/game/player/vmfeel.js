// How what is in your hands moves with you: the lag of a turn, the bob and roll of a stride, the shove of a shot coming back into
// your hands, the lurch of a jump and a landing, and a hold that is never quite still and never the same twice.
// Plain numbers and no GL, so it runs headless (tools/vmtrace.mjs) and comes out the same at 30 frames a second as at 240: every
// spring is stepped at a fixed small step, and every knock is a change of speed, not of position, so no frame rate sees more of it.

const H = 1 / 240;
const clamp = (v, m) => (v > m ? m : v < -m ? -m : v);

// Smooth noise that never repeats: a random value at every whole number, eased from one to the next.
function hash(i) {
  let x = Math.imul((i | 0) ^ 0x2c1b3c6d, 0x297a2d39);
  x ^= x >>> 15; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13;
  return ((x >>> 0) / 4294967296) * 2 - 1;
}
export function noise(t, seed = 0) {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f), s = seed * 7919;
  const a = hash(i + s), b = hash(i + 1 + s);
  return a + (b - a) * u;
}
const fbm = (t, s) => noise(t, s) * .68 + noise(t * 2.17 + 11.3, s + 101) * .32;

// A weight on a spring, damped: k how stiff, z how damped (under 1 it swings past home once or twice before it settles).
class Spring {
  constructor(k, z) { this.x = 0; this.v = 0; this.to = 0; this.set(k, z); }
  set(k, z) {
    if (k === this.k && z === this.z) return;
    this.k = k; this.z = z; this.w = Math.sqrt(k); this.c = 2 * z * this.w;
    const d = Math.sqrt(Math.max(1e-4, 1 - z * z));
    // How far out a knock carries it, against speed over stiffness: so a knock can be asked for by how far it should go.
    this.peak = z < 1 ? Math.exp(-z / d * Math.atan2(d, z)) : .37;
  }
  kick(d) { this.v += d * this.w / this.peak; }
  step(h) { this.v += (this.k * (this.to - this.x) - this.c * this.v) * h; this.x += this.v * h; }
}
const AXES = ['x', 'y', 'z', 'rx', 'ry', 'rz'];
class Rig {
  constructor(k, z) { for (const a of AXES) this[a] = new Spring(k, z); }
  set(k, z) { for (const a of AXES) this[a].set(k, z); }
  step(h) { for (const a of AXES) this[a].step(h); }
}

// Per gun, what one shot does: how far it is driven back into your hands (back, along the bore), how far the muzzle flips up (rise),
// lifts (up), and twists (roll, yaw: either way, a different amount every time). `settle` is the share that comes back slowly, so a burst
// climbs and walks while the first shot of it only snaps.
export const RECOIL = {
  pistol: { back: .04, rise: .12, up: .011, roll: .075, yaw: .028, settle: .25 },
  revolver: { back: .058, rise: .26, up: .02, roll: .11, yaw: .034, settle: .3 },
  smg: { back: .028, rise: .04, up: .005, roll: .034, yaw: .017, settle: .45 },
  rifle: { back: .04, rise: .048, up: .006, roll: .04, yaw: .019, settle: .45 },
  lmg: { back: .034, rise: .038, up: .008, roll: .052, yaw: .025, settle: .5 },
  shotgun: { back: .085, rise: .14, up: .022, roll: .075, yaw: .022, settle: .4 },
  deer: { back: .075, rise: .11, up: .013, roll: .055, yaw: .022, settle: .4 },
  hunting: { back: .085, rise: .12, up: .015, roll: .055, yaw: .022, settle: .4 },
  rocket: { back: .13, rise: .08, up: .022, roll: .045, yaw: .022, settle: .5 },
};

export class VMFeel {
  constructor(rnd = Math.random) {
    this.rnd = rnd;
    // A shot's snap (stiff, swings past once) and its settle (slow, carries a burst); the lag of a turn; the body's own movement.
    this.punch = new Rig(700, .42);
    this.settle = new Rig(115, .78);
    this.sway = new Rig(130, .55);
    this.move = new Rig(85, .6);
    this.t = 0; this.breath = 0;
    this.lastYaw = null; this.lastPitch = 0; this.rateY = 0; this.rateP = 0;
    this.lastVF = 0; this.lastVR = 0; this.lastVy = 0;
    this.gripT = 4; this.hurt = 0; this.crouch = false;
    this.out = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, hx: 0, hy: 0, hz: 0 };
  }

  // Start over, for a new life or a new game: nothing carried over, and no jump of the view taken for a turn.
  reset() { const r = this.rnd; Object.assign(this, new VMFeel(r)); }

  // One shot of gun `id`, from the hip or aimed (ads 0 to 1).
  shot(id, ads = 0) {
    const P = RECOIL[id] || RECOIL.rifle, s = P.settle, r = this.rnd;
    // Aimed, the gun is tight in the shoulder: it still comes back hard, but it flips and twists far less.
    const kb = 1 - ads * .35, kr = 1 - ads * .62, vary = .85 + r() * .3;
    this.punch.z.kick(P.back * (1 - s) * kb * vary);
    this.settle.z.kick(P.back * s * kb);
    this.punch.rx.kick(P.rise * (1 - s) * kr * vary);
    this.settle.rx.kick(P.rise * s * kr * (.8 + r() * .4));
    this.punch.y.kick(P.up * kr);
    this.punch.rz.kick((r() - .5) * 2 * P.roll * kr);
    this.punch.ry.kick((r() - .5) * 2 * P.yaw * kr);
    // A burst wanders off a little, more often to the right.
    this.settle.ry.kick((r() - .62) * P.yaw * kr);
    this.settle.x.kick((r() - .5) * P.back * .25 * kr);
    this.gripT = Math.max(this.gripT, 2.5 + r() * 3);
  }

  // A knock from outside the gun (a reload slapped home, a gun drawn, a blow landing): straight onto the slow springs.
  nudge(x, y, z, rx, ry, rz) {
    const S = this.settle;
    if (x) S.x.kick(x); if (y) S.y.kick(y); if (z) S.z.kick(z);
    if (rx) S.rx.kick(rx); if (ry) S.ry.kick(ry); if (rz) S.rz.kick(rz);
  }

  // P: the player. o.weight: how heavy the thing is (items.js). o.bob: the view-bobbing setting. Returns the offsets to add to the pose.
  update(dt, P, o = {}) {
    const out = this.out;
    if (!(dt > 0)) return out;
    dt = Math.min(dt, .1);
    this.t += dt;
    const r = this.rnd, t = this.t, ads = P.ads || 0, bobK = o.bob ?? 1;
    // Heavier things lag further and come back slower: a pistol is round again before a machine gun has stopped swinging.
    const heavy = Math.max(.7, Math.min(1.6, .62 + (o.weight || 4) * .07));
    this.sway.set(150 / heavy, .52);

    // How fast the view is turning, less what the last shot did to it: that kick is the gun's, and it is already in the springs.
    if (this.lastYaw === null) { this.lastYaw = P.yaw; this.lastPitch = P.pitch; }
    let dy = P.yaw - this.lastYaw, dp = P.pitch - this.lastPitch;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    dy -= P.vmJerkY || 0; dp -= P.vmJerkP || 0;
    P.vmJerkY = 0; P.vmJerkP = 0;
    this.lastYaw = P.yaw; this.lastPitch = P.pitch;
    // A view thrown round in a single frame (a respawn, a cutscene) is not a turn of the wrist.
    if (Math.abs(dy) > 1.2 || Math.abs(dp) > 1.2) { dy = 0; dp = 0; }
    // Eased over a few hundredths of a second: a mouse reports in jumps, a hand does not.
    const f = 1 - Math.exp(-dt / .03);
    this.rateY += (dy / dt - this.rateY) * f;
    this.rateP += (dp / dt - this.rateP) * f;
    const turn = clamp(this.rateY, 9), nod = clamp(this.rateP, 7), aim = 1 - ads * .8, sw = this.sway;
    // Turn right and it is left behind: it slides left, its muzzle still pointing back where you were, and it cants into the turn.
    sw.x.to = clamp(-turn * .0075, .05) * heavy * aim;
    sw.ry.to = clamp(turn * .034, .15) * heavy * aim;
    sw.rz.to = clamp(-turn * .03, .11) * heavy * aim;
    sw.y.to = clamp(-nod * .0065, .035) * heavy * aim;
    sw.rx.to = clamp(-nod * .03, .11) * heavy * aim;

    // The body under it: speeding up leaves it behind, stopping throws it on; a strafe leans it over, steadily.
    const c = Math.cos(P.yaw), s = Math.sin(P.yaw), vF = (P.vx || 0) * s - (P.vz || 0) * c, vR = (P.vx || 0) * c + (P.vz || 0) * s;
    const dF = vF - this.lastVF, dR = vR - this.lastVR, mv = this.move, mk = (1 - ads * .75) * bobK;
    this.lastVF = vF; this.lastVR = vR;
    if (Math.abs(dF) < 15) { mv.z.v += dF * .045 * mk; mv.rx.v -= dF * .1 * mk; }
    if (Math.abs(dR) < 15) { mv.x.v -= dR * .03 * mk; mv.rz.v += dR * .09 * mk; }
    const side = clamp(vR / 6, 1);
    mv.rz.to = -side * .075 * mk; mv.x.to = -side * .012 * mk;
    // A jump and a landing: the body goes and the gun is a beat behind it, down, then back. Gravity alone is no knock: falling free,
    // nothing pulls the gun about in your hands; but it floats up a little while you are off the ground.
    const vy = P.vy || 0, jolt = vy - this.lastVy + 26 * dt;
    this.lastVy = vy;
    if (Math.abs(jolt) > 2.5 && Math.abs(jolt) < 45) {
      const j = Math.sign(jolt) * Math.min(18, Math.abs(jolt)) * bobK * (1 - ads * .6);
      mv.y.v -= j * .05; mv.rx.v -= j * .13; mv.rz.v += (r() - .5) * j * .06;
    }
    const air = !P.onGround && !P.swim && !P.fly;
    mv.y.to = air ? .01 * bobK : 0; mv.rx.to = air ? .025 * bobK : 0;
    if (!!P.crouch !== this.crouch) { this.crouch = !!P.crouch; mv.y.kick((this.crouch ? -.016 : .011) * bobK); mv.rz.kick((this.crouch ? .035 : -.02) * bobK); }

    // Hit: a jolt through the arms.
    if ((P.hurtFlash || 0) > this.hurt + .08) {
      const p = this.punch;
      p.x.kick((r() - .5) * .03); p.y.kick(-.014); p.rz.kick((r() - .5) * .16); p.rx.kick(-.04); p.ry.kick((r() - .5) * .05);
    }
    this.hurt = P.hurtFlash || 0;

    // Standing still for a while: now and then the grip is shifted and the gun settled again, a little differently each time.
    const moving = Math.hypot(P.vx || 0, P.vz || 0) > .6;
    if (moving || P.reloadT > 0 || P.swing > 0 || P.swapT > 0) this.gripT = Math.max(this.gripT, 2 + r() * 3);
    else if ((this.gripT -= dt) <= 0) {
      this.gripT = 5 + r() * 8;
      const g = (r() < .5 ? -1 : 1) * (1 - ads * .75);
      this.nudge((r() - .5) * .004, .006 * (1 - ads * .7), 0, (.012 + r() * .02) * (1 - ads * .7), -g * .012, g * (.03 + r() * .03));
    }

    let n = Math.min(32, Math.ceil(dt / H));
    const h = dt / n;
    for (; n > 0; n--) { this.punch.step(h); this.settle.step(h); this.sway.step(h); this.move.step(h); }

    // The stride: side to side once for every two steps, down at each one, rolled with it, and no two steps quite alike.
    const amp = (P.bobAmt || 0) * (P.crouch ? .6 : 1) * (1 + (P.sprintK || 0) * .85) * (1 - ads * .85), sb = P.bob || 0;
    const va = 1 + .28 * noise(sb / Math.PI * 1.37, 3), vb = 1 + .28 * noise(sb / Math.PI * 1.13, 4);
    const bx = Math.cos(sb) * .013 * amp * va, by = (.5 - Math.abs(Math.sin(sb))) * .019 * amp * vb;
    // Breathing, slow and never at quite the same pace; out of breath, deep and fast.
    const tired = Math.max(0, Math.min(1, 1 - (P.stamina ?? 100) / 55));
    this.breath += dt * (1.45 + .35 * fbm(t * .05, 7) + tired * 1.7);
    const br = Math.sin(this.breath) * (1 + tired * 2.2) * (1 - ads * .5) * (.8 + .4 * (fbm(t * .11, 8) * .5 + .5));
    // And a slow wander that never loops, less of it aimed.
    const dA = (1 - ads * .6) * (1 + tired * .8);
    // Bringing it up to the eye, or down from it, it swings in on an arc rather than sliding along a line.
    const arc = Math.sin(Math.PI * Math.max(0, Math.min(1, ads)));
    const p = this.punch, S = this.settle;
    out.x = p.x.x + S.x.x + sw.x.x + mv.x.x + bx + fbm(t * .4, 4) * .0022 * dA;
    out.y = p.y.x + S.y.x + sw.y.x + mv.y.x + by + br * .0032 + fbm(t * .37, 5) * .0018 * dA - arc * .007;
    out.z = p.z.x + S.z.x + sw.z.x + mv.z.x;
    out.rx = p.rx.x + S.rx.x + sw.rx.x + mv.rx.x + (Math.abs(Math.sin(sb)) - .64) * .028 * amp + br * .0055 + fbm(t * .33, 1) * .009 * dA;
    out.ry = p.ry.x + S.ry.x + sw.ry.x + mv.ry.x + Math.cos(sb) * .014 * amp * va + fbm(t * .27, 2) * .011 * dA;
    out.rz = p.rz.x + S.rz.x + sw.rz.x + mv.rz.x + Math.cos(sb) * .032 * amp * va + fbm(t * .21, 3) * .014 * dA + arc * .07;
    // The other hand is a moment behind the gun: it trails the stride and takes the kick late.
    out.hx = bx * .3; out.hy = by * .3; out.hz = S.z.x * .4 - p.z.x * .25;
    return out;
  }
}
