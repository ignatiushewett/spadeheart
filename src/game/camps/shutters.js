// Steel shutters over the fronts of the market stalls. A few come down at night, each stall at its own hour, and more and more of them
// as an operation drags on or grows: nobody keeps a counter open with the wall about to go. They roll down and up smoothly: the real
// shutter blocks are there a row at a time and the chunk shader slides them the rest of the way, as it sways leaves. A shutter that
// has been shot through keeps its holes, up or down.
import { STREET_Y } from '../../shared/constants.js';
import { M, MOVING } from '../../shared/materials.js';
import { stallBed } from '../../shared/camps.js';

const YB = STREET_Y;
const SPEED = .7;   // of the way down, a second
const h2 = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class Shutters {
  constructor(g) {
    this.g = g;
    this.byCamp = new Map();
  }

  // The front of each stall: the two rows between the counter and the valance, all along it.
  stallsOf(c) {
    let list = this.byCamp.get(c.id);
    if (list) return list;
    list = [];
    c.parts.forEach((p, i) => {
      if (p.t !== 'stall') return;
      const face = p.face || 'S', hz = face === 'E' || face === 'W', lenL = hz ? p.z1 - p.z0 : p.x1 - p.x0;
      const cells = [];
      for (let l = 1; l < lenL; l++) {
        const x = hz ? (face === 'E' ? p.x1 : p.x0) : p.x0 + l, z = hz ? p.z0 + l : (face === 'S' ? p.z1 : p.z0);
        cells.push([x, z]);
      }
      list.push({ i, cells, down: 0, target: 0, holes: new Set(), cx: (p.x0 + p.x1) / 2, cz: (p.z0 + p.z1) / 2, p, bed: p.style !== 'clinic' ? stallBed(p, p.x0, p.z0, p.x1, p.z1) : null });
    });
    this.byCamp.set(c.id, list);
    return list;
  }

  raidNear(s, st) { return !!(s && s.raid && s.raid.near && s.raid.near.some(([x, z]) => (x - st.cx) ** 2 + (z - st.cz) ** 2 < 42 * 42)); }

  // Whether this stall wants its shutter down now.
  wantDown(c, st) {
    const g = this.g, s = g.campSim.state[c.id];
    if (!s || s.status !== 'holding') return false;
    // Raiders in the lanes nearby: most of the stalls round them come down, quickly.
    if (this.raidNear(s, st) && h2(st.i * 11 + 7, c.id) < .8) return true;
    const r = h2(c.id * 131 + st.i, Math.floor(g.day + g.tod - .5));
    const t = g.tod, shut = .8 + r * .1, opens = .2 + h2(st.i, c.id) * .06;
    const night = t > shut || t < opens;
    if (night && r < .22) return true;
    // Rain: a very few shut in a shower, a few more in a downpour.
    const rain = g.weather ? g.weather.rain || 0 : 0;
    if (rain > .08 && h2(st.i * 13 + 5, c.id + 3) < rain * .26) return true;
    const grim = g.campSim.civGrim ? g.campSim.civGrim(c) : 0;
    if (s.op && h2(st.i * 7, c.id) < .12 + grim * .85) return true;
    return !!s.locked && r < .5;
  }

  update(dt) {
    const g = this.g, P = g.player, W = g.world;
    for (const c of g.layout.camps) {
      if (!c.parts) continue;
      const mx = (c.x0 + c.x1) / 2, mz = (c.z0 + c.z1) / 2;
      if (Math.hypot(P.x - mx, P.z - mz) > Math.max(c.x1 - c.x0, c.z1 - c.z0) * .5 + 160) continue;
      for (const st of this.stallsOf(c)) {
        if (!W.isLoaded(st.cells[0][0], YB, st.cells[0][1])) continue;
        // Each stall keeps its own time: whatever the reason, it waits its own while before it goes up or down, so they never move
        // together. The first time a stall is seen it is simply as it should be, with no show of them all shutting at once.
        const want = this.wantDown(c, st) ? 1 : 0;
        if (!st.init) { st.init = true; st.target = st.down = want; if (want) this.place(st, false); }
        else if (want !== st.target) {
          st.waitT = (st.waitT ?? (want && this.raidNear(g.campSim.state[c.id], st) ? .5 + h2(st.i * 5 + 1, c.id) * 4 : 2 + h2(st.i * 5 + 1, c.id * 3 + Math.floor(g.day)) * 28)) - dt;
          if (st.waitT <= 0) { st.target = want; st.waitT = undefined; }
        } else st.waitT = undefined;
        const before = st.down;
        if (before !== st.target) {
          // Rolling up: whatever was shot out of it stays shot out.
          if (before === 1) this.scan(st);
          if (before === 0 || before === 1) g.audio.shutterRoll(st.cx, YB + 2, st.cz, 1 / SPEED, st.target === 1);
          st.down = Math.max(0, Math.min(1, st.down + Math.sign(st.target - st.down) * dt * SPEED));
        }
        const moving = st.down > 0 && st.down < 1;
        if (moving || st.down !== before) this.place(st, moving);
        else if (st.down === 1 && !st.holes.has('0,2') && W.get(st.cells[0][0], YB + 2, st.cells[0][1]) === 0) this.place(st, false);   // the chunk was built again with it open
        // While it moves it is all the way down in the world (a moving copy), drawn lifted up into the valance by however much it has
        // still to come; just rolled up, it is still drawn up there until its chunk has been built again without it.
        if (st.down === 0 && before > 0) st.lingerT = g.time + .4;
        if (moving || st.lingerT > g.time) {
          const xs = st.cells.map((q) => q[0]), zs = st.cells.map((q) => q[1]);
          g.renderer.movers.push([Math.min(...xs), YB + 1, Math.min(...zs), MOVING[M.SHUTTER], Math.max(...xs) + 1, YB + 3, Math.max(...zs) + 1, 2 * (1 - st.down)]);
        }
      }
    }
  }

  // The stall a vendor stands in, if its shutter is all the way down: and its cot, for them to sleep on behind it.
  closedStall(c, x, z) {
    for (const st of this.stallsOf(c)) {
      const p = st.p;
      if (x >= p.x0 - .5 && x <= p.x1 + 1.5 && z >= p.z0 - .5 && z <= p.z1 + 1.5) return st.down === 1 && st.bed ? st : null;
    }
    return null;
  }

  // Which of its blocks are missing, as it stands fully down.
  scan(st) {
    const W = this.g.world;
    st.cells.forEach(([x, z], k) => { for (const r of [1, 2]) { const id = W.get(x, YB + r, z); if (id !== M.SHUTTER && id !== MOVING[M.SHUTTER]) st.holes.add(`${k},${r}`); } });
  }

  // The blocks: all the way down while it moves or is down (the moving copy while it moves), none once it is up.
  place(st, moving) {
    const W = this.g.world;
    st.cells.forEach(([x, z], k) => {
      for (const r of [1, 2]) {
        const y = YB + r, now = W.get(x, y, z);
        if (now !== 0 && now !== M.SHUTTER && now !== MOVING[M.SHUTTER]) continue;   // someone's own block: left alone
        const id = st.holes.has(`${k},${r}`) || st.down === 0 ? 0 : moving ? MOVING[M.SHUTTER] : M.SHUTTER;
        if (now !== id) W.set(x, y, z, id, false);
      }
    });
  }
}
