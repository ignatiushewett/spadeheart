import test from 'node:test';
import assert from 'node:assert/strict';
import { HandLight } from '../src/game/player/handlight.js';
import { Renderer } from '../src/engine/renderer.js';
import { MODELS, POSES, meshOf } from '../src/game/player/viewmodel.js';
import { M } from '../src/shared/materials.js';

// A lamp map with one bright spot in it, and a world of whatever `solid` says.
const W = 64, map = new Uint8Array(W * W * 4);
for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) { const v = Math.max(0, 255 - Math.hypot(x - 30, z - 30) * 40); map.set([v, v * .8, v * .5, 255], (x + z * W) * 4); }
const rig = (o = {}) => Object.assign(Object.create(Renderer.prototype), { lightData: map, lightW: W, lightH: W, lightCount: 0, lightPos: [], lightCol: [], sky: { sunDir: [0, 1, 0], sunCol: [1, 1, 1], cityLightK: 1 }, ...o });
const world = (solid = () => false) => ({ get: (x, y, z) => (solid(x, y, z) ? M.CONCRETE : 0) });
const lum = (c) => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;

test('walking past a lamp, the light on your hands never jumps', () => {
  const H = new HandLight(), r = rig(), w = world(); let last = null, most = 0, top = 0;
  for (let x = 80; x < 160; x += 5 / 60) { H.update(w, r, [x, 14, 126], 1 / 60); const l = lum(H.lamp); if (last !== null) most = Math.max(most, Math.abs(l - last)); last = l; top = Math.max(top, l); }
  assert.ok(top > 1, `${top}`); assert.ok(most < top * .02, `${most} of ${top} in a frame`);
});

test('the lamp is on the side it is on', () => {
  const r = rig(), at = (x) => new HandLight().update(world(), r, [x, 14, 122], 1).to;
  assert.ok(at(100)[0] > .2 && at(146)[0] < -.2);
  const fire = new HandLight().update(world(), rig({ lightData: null, lightCount: 1, lightPos: [5, 1, 0, 20], lightCol: [4, 2, 1] }), [0, 1, 0], 1);
  assert.ok(fire.to[0] > .9 && lum(fire.lamp) > .5);
});

test('in the open there is all the sky and the sun; under a roof neither; one beam overhead changes little', () => {
  const eye = [50.5, 14.4, 50.5], see = (solid) => { const H = new HandLight().update(world(solid), rig(), eye, 1); return [H.sky, H.sun]; };
  assert.deepEqual(see(() => false), [1, 1]);
  const [sky, sun] = see((x, y) => y === 17); assert.ok(sky < .1 && sun === 0, `${sky} ${sun}`);
  assert.ok(see((x, y, z) => y === 19 && z === 50)[0] > .85, 'a beam');
});

test('every held model is few enough parts, and its sights are where it is aimed from', () => {
  for (const id of ['pistol', 'rifle', 'lmg']) assert.ok(MODELS[id].length <= 28, `${id}: ${MODELS[id].length} parts`);
  for (const [id, pose] of Object.entries(POSES)) {
    if (pose.tip === undefined) continue;
    const top = Math.max(...MODELS[id].filter((b) => b[2] < -.15).map((b) => b[1] + b[4] / 2));
    assert.ok(Math.abs(top - pose.tip) < .0045, `${id}: the front sight is at ${top}, aimed at ${pose.tip}`);
  }
});

test('nothing on a held model floats: every part touches the rest of it', () => {
  const touch = (a, b) => [0, 1, 2].every((k) => Math.abs(a[k] - b[k]) <= (a[k + 3] + b[k + 3]) / 2 + .0006);
  for (const [id, parts] of Object.entries(MODELS)) {
    const seen = new Set([0]), next = [0];
    while (next.length) { const a = parts[next.pop()]; parts.forEach((b, i) => { if (!seen.has(i) && touch(a, b)) { seen.add(i); next.push(i); } }); }
    assert.deepEqual(parts.filter((b, i) => !seen.has(i)).map((b) => b.slice(0, 6).join(' ')), [], id);
  }
});

test('held parts darken where they meet and stay open where they do not', () => {
  // A post standing on a plate: the plate is darker at the foot of the post than out at its edge, and a box on its own is not cut up or darkened at all.
  const alone = meshOf([[0, 0, 0, .2, .02, .2, 0x808080]]);
  assert.equal(alone.length / 17, 36);
  for (let i = 16; i < alone.length; i += 17) assert.equal(alone[i], 1);
  const v = meshOf([[0, 0, 0, .2, .02, .2, 0x808080], [0, .06, 0, .03, .1, .03, 0x808080]]);
  let foot = 1, edge = 1;
  for (let i = 0; i < v.length; i += 17) {
    if (v[i + 4] !== 1 || Math.abs(v[i + 1] - .01) > 1e-6) continue;   // the top of the plate
    const d = Math.hypot(v[i], v[i + 2]);
    if (d < .03 && d > .02) foot = Math.min(foot, v[i + 16]);
    if (d > .12) edge = Math.min(edge, v[i + 16]);
  }
  assert.ok(foot < .9, `at the foot ${foot}`);
  assert.ok(edge > .97, `at the edge ${edge}`);
});

test('no two kinds of texture share a slot with the shadow map of what is held', async () => {
  // Two samplers of different kinds on one slot, and the blocks are not drawn at all.
  const { readFileSync, readdirSync } = await import('node:fs');
  const files = ['src/engine', 'src/game', 'tools/builder'].flatMap((d) => readdirSync(new URL(`../${d}/`, import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f.replaceAll('\\', '/')}`));
  const slot = /uOwn, (\d+)\)/.exec(readFileSync(new URL('../src/game/player/viewmodel.js', import.meta.url), 'utf8'))[1];
  const users = files.filter((f) => new RegExp(`TEXTURE${slot}\\b|TEXTURE0 ?\\+ ?${slot}\\b|uniform1i\\([^;]*, ?${slot}\\);`).test(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')));
  assert.deepEqual(users, ['src/game/player/viewmodel.js']);
});
