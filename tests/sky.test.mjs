import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HandLight } from '../src/game/player/handlight.js';

const world = (solid) => ({ get: (x, y, z) => (solid(x, y, z) ? 1 : 0) });
const settle = (L, w, eye) => { let v; for (let i = 0; i < 240; i++) v = L.look(w, eye, 1 / 60); return v; };

test('one thing overhead does not count as being indoors', () => {
  // A beam across the way, right over your head, against a room with a roof and four walls.
  const beam = settle(new HandLight(), world((x, y, z) => y === 16 && z === 0), [.5, 14.4, .5]);
  const room = settle(new HandLight(), world((x, y, z) => y === 17 || (y < 17 && (Math.abs(x) === 4 || Math.abs(z) === 4))), [.5, 14.4, .5]);
  assert.ok(beam > .9, `under a beam ${beam}`);
  assert.ok(room < .05, `in a room ${room}`);
});

test('the sky overhead is read whether or not there is anything in hand', () => {
  const src = readFileSync(new URL('../src/game/player/player.js', import.meta.url), 'utf8');
  const line = src.split('\n').find((l) => l.includes('this.exposure = damp('));
  assert.ok(!/\broof\b/.test(line), 'the picture\'s brightness goes by one block overhead again');
  assert.match(src, /HL\.look\(w, this\.eyePos\(\), dt\)/);
});

test('the clouds never cut from one picture to another', async () => {
  // The drawing itself needs a graphics card; what is checked is which of the three pictures are on show from frame to frame.
  const { Renderer, HEAVENS } = await import('../src/engine/renderer.js');
  assert.ok(HEAVENS.cover > 0);
  const gl = new Proxy({}, { get: () => () => {} });
  const r = Object.assign(Object.create(Renderer.prototype), { gl, frameDt: 1 / 60, rain: 0, emptyVAO: null, sky: { sunDir: [0, 1, 0], sunCol: [1, 1, 1], night: 0 }, pClouds: { use: () => ({ u: {} }) } });
  r.clouds = { noise: null, maps: [{}, {}, {}], x: 0, z: 0, turn: 0, from: 0, to: 0, next: 1, strip: 0, now: null, since: 9 };
  r.drawClouds();
  let was = { from: r.clouds.from, to: r.clouds.to, strip: r.clouds.strip };
  for (let i = 0; i < 900; i++) {
    if (i === 300) r.rain = 1;                        // the weather put on all at once
    if (i === 600) r.sky.sunDir = [1, .1, 0];         // a night slept through
    r.drawClouds();
    const c = r.clouds;
    assert.ok(c.next !== c.from && c.next !== c.to, 'the one being drawn is never on show');
    // Going on to the next, the fade starts again from the picture it was fading to.
    if (c.strip === 0) assert.equal(c.from, was.to); else assert.deepEqual([c.from, c.to], [was.from, was.to]);
    was = { from: c.from, to: c.to, strip: c.strip };
  }
});

test('thick air goes over the sky as it goes over the city: by degrees with the rain, and not at all on a dry day', async () => {
  const { Renderer } = await import('../src/engine/renderer.js'), { SKY_FS, WATER_FS } = await import('../src/engine/shaders.js');
  // The sky as the weather and the hour leave it, without a screen to draw it on.
  const at = (t, rain, fogK = 1) => { const r = Object.assign(Object.create(Renderer.prototype), { sky: {}, rain, wet: rain, lightning: 0, fogK }); r.setTimeOfDay(t); return r.murk(); };
  for (let t = 0; t < 1; t += .05) assert.deepEqual(at(t, 0).slice(0, 2), [1, 0], `dry at ${t}`);
  let last = at(.5, 0);
  for (let rain = .02; rain <= 1; rain += .02) {
    const now = at(.5, rain);
    assert.ok(now[1] > last[1] && now[1] - last[1] < .03, 'more of it with more rain, never in a jump');
    assert.ok(now[0] < last[0] && now[0] >= 0, 'and less of the heat of a dry sky');
    last = now;
  }
  assert.ok(at(.5, 0, 2.5)[1] > 0, 'and wherever else the haze is thicker');
  for (const fs of [SKY_FS, WATER_FS]) assert.match(fs, /=skyMurk\(/, 'in the sky, and in the sea that mirrors it');
});
