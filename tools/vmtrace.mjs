// Runs the gun's feel (src/game/player/vmfeel.js) headless through a script of things a player does (a shot, a burst, a flick of the mouse,
// a jump, a walk) at several frame rates, and checks every frame rate sees the same motion: the peaks and when each settles.
// node tools/vmtrace.mjs [csv-out]
import { VMFeel } from '../src/game/player/vmfeel.js';
import { writeFileSync } from 'node:fs';

function seeded(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function run(fps, log) {
  const F = new VMFeel(seeded(7)), dt = 1 / fps;
  const P = { yaw: 0, pitch: 0, vx: 0, vz: 0, vy: 0, onGround: true, ads: 0, bob: 0, bobAmt: 0, sprintK: 0, stamina: 100, reloadT: 0, swing: 0, swapT: 0, hurtFlash: 0 };
  const rows = [];
  let nextShot = Infinity, shots = 0;
  for (let k = 0, t = 0; t < 8; k++, t = k * dt) {
    // The script.
    if (t >= 1 && shots === 0) { F.shot('rifle', 0); shots = 1; nextShot = 2; }
    if (t >= nextShot && shots < 11) { F.shot('rifle', 0); shots++; nextShot += .095; }
    const turning = t >= 4 && t < 4.15;
    P.yaw += turning ? 6 * dt : 0;
    if (t >= 5 && t - dt < 5) { P.vy = 8.6; P.onGround = false; }
    if (!P.onGround) { P.vy -= 26 * dt; if (t > 5.66) { P.vy = 0; P.onGround = true; } }
    const walk = t >= 6.2 ? Math.min(6, (t - 6.2) * 30) : 0;
    P.vx = 0; P.vz = -walk;
    P.bob += walk * dt * 1.55;
    P.bobAmt += ((P.onGround ? Math.min(1, walk / 6) : 0) - P.bobAmt) * (1 - Math.exp(-10 * dt));
    const o = F.update(dt, P, { weight: 6 });
    rows.push([t, o.x, o.y, o.z, o.rx, o.ry, o.rz]);
  }
  if (log) writeFileSync(log, 't,x,y,z,rx,ry,rz\n' + rows.map((r) => r.map((v) => v.toFixed(5)).join(',')).join('\n'));
  return rows;
}

// Peak and settling time of a channel over a window.
function stat(rows, ch, t0, t1) {
  let peak = 0, at = t0, settle = t0;
  for (const r of rows) if (r[0] >= t0 && r[0] < t1 && Math.abs(r[ch]) > Math.abs(peak)) { peak = r[ch]; at = r[0]; }
  for (const r of rows) if (r[0] >= at && r[0] < t1 && Math.abs(r[ch]) > Math.abs(peak) * .1) settle = r[0];
  return { peak, at: at - t0, settle: settle - t0 };
}

const NAMES = ['t', 'x', 'y', 'z', 'rx', 'ry', 'rz'];
const CASES = [['one shot', 1, 1.9, [3, 4]], ['burst of ten', 2, 3.9, [3, 4, 5]], ['flick and stop', 4, 4.9, [1, 5, 6]], ['jump and land', 5, 6.1, [2, 4]]];
const runs = [30, 60, 144, 240].map((fps) => [fps, run(fps, fps === 144 && process.argv[2])]);
let worst = 0;
for (const [name, t0, t1, chs] of CASES) {
  console.log(`\n${name}`);
  for (const ch of chs) {
    const s = runs.map(([fps, rows]) => [fps, stat(rows, ch, t0, t1)]), ref = s[s.length - 1][1];
    for (const [fps, v] of s) {
      const d = Math.abs(v.peak - ref.peak) / Math.max(1e-6, Math.abs(ref.peak));
      worst = Math.max(worst, fps >= 60 ? d : 0);
      console.log(`  ${NAMES[ch].padEnd(3)} ${String(fps).padStart(3)} fps  peak ${v.peak.toFixed(4).padStart(8)} at ${v.at.toFixed(3)}s  settled ${v.settle.toFixed(2)}s  ${(d * 100).toFixed(1)}% off 240`);
    }
  }
}
console.log(`\nworst peak difference at 60 fps and up: ${(worst * 100).toFixed(1)}%`);
