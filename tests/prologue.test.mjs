// The prologue: that its script, its sound and its set hang together, and that it leaves you where it says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

globalThis.self ??= globalThis;
const { SCRIPT, TITLE, LENGTH, CUT, LEAD, CUT_OFF, carAt, cameraAt, laneAt } = await import('../src/game/world/prologue.js');
const { Battle } = await import('../src/game/world/prologuebattle.js');
const { Fall } = await import('../src/game/world/prologuefall.js');
const { SILOS_FALL, LAST_SHOT, HOLDS, FADE } = await import('../src/game/world/prologuetimes.js');
const { revsAt, carry, RECORD, SINGS, VOICE_IN } = await import('../src/game/audio/prologueaudio.js');
const { setChunks, fillSet, strandsOn, landAt, TOWN, SET } = await import('../src/shared/prologueset.js');
const { Player } = await import('../src/game/player/player.js');
const { ROCKET_SPEED } = await import('../src/game/player/items.js');
const { LEFT } = await import('../src/game/world/startcar.js');

test('the lines come one after another, and the last is cut short by the mast coming down', () => {
  for (const [i, l] of SCRIPT.entries()) {
    assert.ok(l.say && l.for > 0);
    if (i) assert.ok(l.at >= SCRIPT[i - 1].at + SCRIPT[i - 1].for, l.say);
  }
  const last = SCRIPT.at(-1);
  assert.ok(last.at + last.for <= CUT_OFF && CUT_OFF < LENGTH);
  assert.ok(LEAD + CUT === 8 && TITLE.at === CUT && TITLE.at + TITLE.for < SCRIPT[0].at);
});

test('it opens close on the car and draws back from it with the title still up, over twenty seconds', () => {
  const off = (t) => { const a = carAt(t), b = cameraAt(t); return Math.hypot(a.x - b.x, a.z - b.z); };
  assert.ok(off(CUT) < 25, `${off(CUT)}`);
  assert.ok(off(TITLE.at + TITLE.for) > off(CUT) + 5);
  assert.ok(off(6) < 45 && off(10) < 90 && off(17) < off(22.5) * .97, `${off(6)} ${off(10)} ${off(14)}`);
  // Twenty seconds of it, and never quite still after that.
  for (let t = 3; t < SILOS_FALL; t += 3) assert.ok(off(t + 3) > off(t) * 1.005, `${t}: ${off(t)} ${off(t + 3)}`);
  assert.ok(off(SILOS_FALL) > 120);
});

test('every sound it asks for is there, and credited', () => {
  const src = readFileSync(new URL('../src/game/audio/prologueaudio.js', import.meta.url), 'utf8'), credits = readFileSync(new URL('../assets/sounds/CREDITS.md', import.meta.url), 'utf8');
  const files = [...src.matchAll(/'(sfx\/prologue\/[^']+)'/g)].map((m) => m[1]);
  assert.ok(files.length >= 9);
  for (const f of [...files, RECORD]) assert.ok(existsSync(new URL(`../assets/sounds/${f}`, import.meta.url)), f);
  for (const f of files) assert.ok(credits.includes(f.split('/').pop()), f);
});

test('the engine is worked hard the whole way, and the town gets quieter, duller and later as it is left behind', () => {
  let hard = 0;
  for (let t = -LEAD; t < LENGTH; t += .1) { const { revs, load } = revsAt(t); assert.ok(revs > .6 && revs < 1.1 && load >= 0 && load <= 1); if (load > .9) hard++; }
  assert.ok(hard / ((LENGTH + LEAD) * 10) > .85);
  const town = (t) => carry(Math.hypot(TOWN.x0 - carAt(t).x, carAt(t).z)), a = town(2), b = town(LENGTH * .8);
  assert.ok(b.gain < a.gain * .6 && b.top < a.top * .5 && b.late > a.late * 3);
});

test('the battle thins out: fewer guns at the end than at the start, none after the last shot, and the infected no faster than in the game', () => {
  const B = new Battle(2400), n = (a, b) => B.bursts.filter((q) => q.at >= a && q.at < b).length;
  assert.ok(n(0, LAST_SHOT / 3) > n(LAST_SHOT * 2 / 3, LAST_SHOT) * 1.5);
  assert.ok(B.bursts.every((q) => q.at < LAST_SHOT));
  for (const p of B.dead) assert.ok(p.v > 2 && p.v < 3.4, `${p.v}`);
});

test('the silos come down the way things do in the game: whole, then leaning, then in pieces, and all of it down before the message is cut off', () => {
  const F = new Fall();
  assert.ok(F.all.length > 20000 && F.all.length < 26000, `${F.all.length}`);
  for (const c of F.all) {
    // Where it stood to begin with, on its way down after that, and on the ground or the heap at the end.
    assert.deepEqual(F.where(c, 0).map((v) => Math.round((v - .5) * 1e6) / 1e6), [c.x, c.y, c.z]);
    assert.ok(Number.isFinite(c.lands) && c.t1 <= c.t2 && c.wait + c.t2 <= c.lands + 1e-9);
  }
  assert.ok(SILOS_FALL + F.ends < CUT_OFF, `${F.ends}`);
  // The lift tower leans before it lets go, and after that it drops a good deal further than it goes sideways.
  const top = F.all.filter((c) => c.n === 8).sort((a, b) => b.y - a.y)[0], [x, y, z] = F.where(top, top.wait), [x2, y2, z2] = F.where(top, top.lands), far = (a, b) => Math.hypot(a - top.x - .5, b - top.z - .5);
  assert.ok(far(x, z) > 3 && far(x, z) < 9 && y > top.y - 2);
  assert.ok(top.y - y2 > 2.5 * far(x2, z2), `${top.y - y2} ${far(x2, z2)}`);
  assert.equal(F.sunk(SILOS_FALL, 1590, -146), 0);
});

test('it is quick, and ends where it always did', () => {
  assert.ok(LENGTH < 50 && carAt(LENGTH).x > SET.x0 + 40);
  assert.ok((carAt(0).x - carAt(10).x) / 10 > 27);
});

test('it is never driven quite straight: over and back, never the same twice, nose first, and clear of what is in the road', () => {
  const turns = []; let was = 0;
  for (let t = 0; t < LENGTH; t += .05) {
    const c = carAt(t), n = carAt(t + .01), vx = n.x - c.x, vz = n.z - c.z, way = Math.sign(vz);
    assert.ok(c.z > -3.2 && c.z < 1.6, `${t}: ${c.z}`);
    assert.ok((Math.sin(c.yaw) * vx - Math.cos(c.yaw) * vz) / Math.hypot(vx, vz) > .9995 && Math.abs(vz / .01) < 3.2, `${t}`);
    if (way && was && way !== was) turns.push(t);
    was = way || was;
  }
  const gaps = turns.slice(1).map((t, i) => t - turns[i]);
  assert.ok(turns.length > 12 && Math.max(...gaps) > Math.min(...gaps) * 2, gaps.map((g) => g.toFixed(1)).join(' '));
});

test('the infected are all round the road the whole way, spread evenly, nearly all of them going to the town, no faster than in the game, and the car hits none', () => {
  const B = new Battle(6000, laneAt, (x) => (carAt(0).x - x) / 28.7), seen = (t) => { const out = []; B.drawHorde({ push: (l, x, y, z, yaw, ph, state) => { if (state < 10) out.push([x - SET.x, z - SET.z]); } }, t, { x: 0, z: 0 }, carAt(t)); return out; };
  for (let t = 1.5; t < LENGTH; t += .25) {
    const c = carAt(t), all = seen(t), near = all.filter(([x, z]) => x > c.x - 60 && x < c.x + 260 && Math.abs(z) < 16);
    for (const [x, z] of all) assert.ok(Math.abs(x - c.x) > 4.6 || Math.abs(z - c.z) > 2.2, `${t}: ${x - c.x} ${z - c.z}`);
    if (t % 4 === 0) assert.ok(near.length > 30, `${t}: ${near.length}`);
    if (t % 4 || t < 12) continue;
    // Across the road and the ground beside it, ten blocks at a time: nowhere empty, and nowhere a line of them.
    const strips = Array.from({ length: 8 }, (_, i) => all.filter(([x, z]) => x > c.x - 60 && x < c.x + 260 && Math.floor((z + 30) / 10) === i).length);
    assert.ok(Math.min(...strips) > 4 && Math.max(...strips) < 7 * Math.min(...strips), `${t}: ${strips}`);
  }
  const road = B.dead.filter((p) => p.f.road);
  assert.ok(B.drawn.length < road.length * .06);
  for (const p of road) for (let d = 5; d < p.long - 40; d += 7) {
    p.start = -p.off; B.where(p, d); const { x, z } = p; B.where(p, d + .3);
    assert.ok(p.x > x && Math.abs(p.z - z) / .3 < 1.3, `${p.i} at ${d}: ${(p.z - z) / .3}`);
  }
  for (const p of B.drawn) for (let t = 0; t < LENGTH; t += .5) {
    const a = B.onRoad(p, t), b = B.onRoad(p, t + .1), v = Math.hypot(a[0] - b[0], a[1] - b[1]) / .1;
    assert.ok(v < 5, `${p.i} at ${t}: ${v}`);
  }
});

test('a rocket in play cannot go through a wall or a body between one frame and the next', () => {
  const hit = [], G = { world: { solid: (x) => x === 40 }, particles: { sprite() {}, fire() {} }, renderer: { addLight() {} }, explode: (x) => hit.push(x), horde: { py: [0], forRadius() {} } };
  const fire = () => ({ g: G, projectiles: [{ kind: 'rocket', x: 0, y: 1.4, z: 0, vx: ROCKET_SPEED, vy: 0, vz: 0, t: 0, fuse: 3 }] });
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) { const P = fire(); for (let k = 0; k < 200 && P.projectiles.length; k++) Player.prototype.updateProjectiles.call(P, dt); assert.ok(hit.at(-1) > 39 && hit.at(-1) < 41, `${dt}: ${hit.at(-1)}`); }
  G.horde.forRadius = (x, z, r, fn) => { if (Math.abs(x - 22) < r) fn(0); };
  const P = fire(); for (let k = 0; k < 200 && P.projectiles.length; k++) Player.prototype.updateProjectiles.call(P, 1 / 20);
  assert.ok(Math.abs(hit.at(-1) - 21) < 1.5, `${hit.at(-1)}`);
});

test('the rockets are fast', () => {
  for (const s of new Battle(10).shots) assert.ok(Math.hypot(s.x - s.from.x, s.y - s.from.y, s.z - s.from.z) / (s.till - s.at) > 130);
});

test('the mast comes down more than over', () => {
  const B = new Battle(2400), out = new Float32Array(2000 * 9), at = (a) => { const n = B.mastCubes(out, 0, a); let y = 0, k = 0; for (let i = 0; i < n; i++) if (out[i * 9 + 1] > y) { y = out[i * 9 + 1]; k = i; } return { y: y - TOWN.ground, over: Math.hypot(out[k * 9] - SET.x - TOWN.mast.x, out[k * 9 + 2] - SET.z - TOWN.mast.z) }; };
  assert.ok(at(0).y > 87);
  for (let a = 0; a < 6; a += .1) assert.ok(at(a).over < 16, `${a}: ${at(a).over}`);
  assert.ok(at(3).y < 65 && at(6).y < 12, `${at(3).y} ${at(6).y}`);
});

test('the singing comes in just after the picture does', () => {
  assert.ok(VOICE_IN > CUT && VOICE_IN < TITLE.at + TITLE.for && SINGS - VOICE_IN - LEAD > 0);
  assert.ok(SINGS - VOICE_IN + LENGTH < 169);
});

test('the silos are a piece of their own, and not in the ground they stand on', () => {
  const mine = setChunks(() => true, 1200).filter((c) => c[4] === 'silos');
  assert.ok(mine.length > 6);
  const [cx, cy, cz] = mine.find((c) => c[1] === 1), alone = fillSet(cx, cy, cz, 'silos'), rest = fillSet(cx, cy, cz);
  assert.ok(alone && alone.some((v) => v));
  assert.ok(!rest || rest.reduce((s, v) => s + (v ? 1 : 0), 0) < alone.reduce((s, v) => s + (v ? 1 : 0), 0));
});

// (On the road from the south, just above its bend, under the crossroads below Carver Yard. Building the whole map to check the tarmac takes ten seconds.)
test('it leaves you behind a car that points north, and to its left', () => {
  assert.equal(LEFT.yaw, 0);
  assert.ok(LEFT.stand.z > LEFT.z + 5 && LEFT.stand.x < LEFT.x - 2 && Math.abs(LEFT.stand.yaw) < .4);
});

test('the camera stops at the last and the car does not: it is out of the picture well before the picture goes', () => {
  assert.ok(TITLE.for > 7);
  const x = (t) => cameraAt(t).x, still = (t) => Math.abs(x(t + .1) - x(t)) < .2;
  assert.ok(!still(HOLDS - 1) && still(HOLDS + 1.8) && still(LENGTH - .5));
  for (let t = HOLDS; t < LENGTH; t += .5) assert.ok(Math.abs(carAt(t).x - carAt(t + .5).x - 14.35) < .01);
  // Where it is across the picture, from -1 to 1 (at 16 by 9).
  const across = (t) => { const a = carAt(t), c = cameraAt(t), dx = a.x - c.x, dz = a.z - c.z, f = Math.sin(c.yaw) * dx - Math.cos(c.yaw) * dz; return (Math.cos(c.yaw) * dx + Math.sin(c.yaw) * dz) / f / Math.tan(c.fov / 2) * 9 / 16; };
  assert.ok(Math.abs(across(HOLDS)) < .1 && across(LENGTH - FADE) < -1, `${across(HOLDS)} ${across(LENGTH - FADE)}`);
  assert.ok(LENGTH - HOLDS < 8);
});

test('the car has a sound for giving out and three for being locked, and no kit has anything to build with', async () => {
  const list = JSON.parse(readFileSync(new URL('../assets/sounds/manifest.json', import.meta.url)));
  for (const k of ['car_dies', 'car_locked']) { assert.ok(list._premixed.includes(k)); for (const f of list[k]) assert.ok(existsSync(new URL(`../assets/sounds/${f}`, import.meta.url)), f); }
  assert.equal(list.car_locked.length, 3);
  const { startingGear, CAMP_START, ITEMS } = await import('../src/game/player/items.js');
  for (const kit of ['survival', 'regular', 'drifter', 'random', 'creative', 'veteran']) for (const camp of Object.keys(CAMP_START)) assert.ok(startingGear(kit, camp).items.every(([id]) => ITEMS[id].type !== 'block'), `${kit} ${camp}`);
});

test('there is grass along the road the whole way, on top of the ground and none of it on the tarmac', () => {
  for (let x = SET.x0 + 40; x < TOWN.x0 - 60; x += 160) {
    const cx = Math.floor(x / 32), got = strandsOn(fillSet(cx, 0, 0), 0), at = (z) => got.subarray((z * 32 + 8) * 4, (z * 32 + 8) * 4 + 4);
    for (const z of [12, 14]) if (at(z)[1]) assert.equal(at(z)[0] + 1, landAt(cx * 32 + 8, z));
    assert.ok([11, 12, 13, 14, 15].some((z) => at(z)[1]), `${x}`);
    for (let z = 0; z < 7; z++) assert.equal(at(z)[1], 0);
  }
});

test('the planks come from the leader at Carver Yard, with the kit, and from nobody else', async () => {
  const { ITEMS } = await import('../src/game/player/items.js');
  const kit = (campKey, byLeader) => {
    const P = Object.create(Player.prototype), said = [];
    Object.assign(P, { inventory: { axe: 1 }, mags: {}, scrip: 0, weapon: 'axe', pendingKit: { kit: 'survival', campKey }, g: { ui: { toast: (s) => said.push(s) } } });
    return { got: P.takeKit(byLeader), P, said, blocks: Object.keys(P.inventory).filter((id) => ITEMS[id].type === 'block') };
  };
  const from = kit('garvey', true);
  assert.equal(from.P.count('block_wood'), 24);
  // You came in with an axe: there is no second one, and nothing in place of it.
  assert.ok(from.P.count('axe') === 1 && !from.P.count('crowbar') && !/crowbar/i.test(from.got[0]));
  assert.ok(from.said.includes('+24 Planks') && from.got[0].includes('some planks'), from.got[0]);
  assert.deepEqual(kit('garvey', false).blocks, []);
  assert.deepEqual(kit('battery', true).blocks, []);
});
