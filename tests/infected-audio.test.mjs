import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { InfectedAudio } from '../src/game/audio/infectedaudio.js';

// The five recordings as they were approved by ear, by their SHA-256.
const APPROVED = {
  breath: 'd79312861c8983ebebc1cc2b38c0138ac298e888925c914ec74ae66940eff22b',
  lunge: 'e9f106d68d0fdabfed49419493e9d4b1ffc1cf650166ee4fd5b798664e9f6d94',
  overpass: '699fb48e3dae967bf906011145e87d5d5d66cf242deb4f15860b19eca2df5bd4',
  approach: '2fb98c1ebccec399dd789a062ff5380cfbf63a1b448e765805b097d63772e505',
  breach: '6ccd1c4ac19cfcb769335a956ea3c3eeb533424f6edc1d030f04b88e7870888d',
};

test('only the five approved recordings ship for the infected', async () => {
  const file = path => readFile(new URL('../' + path, import.meta.url));
  const manifest = JSON.parse(await file('assets/sounds/manifest.json'));
  const names = Object.keys(APPROVED);
  assert.equal(Object.keys(manifest).filter(k => k.startsWith('infected_')).length, names.length);
  await Promise.all(names.map(async name => {
    const paths = manifest['infected_' + name];
    assert.equal(paths.length, 1);
    assert.equal(createHash('sha256').update(await file('assets/sounds/' + paths[0])).digest('hex'), APPROVED[name], name);
  }));
});

function setup() {
  const param = () => ({ setTargetAtTime(v) { this.value = v; } });
  const node = () => ({ connect() {}, disconnect() {} });
  const ctx = {
    currentTime: 0,
    createBufferSource: () => ({ ...node(), playbackRate: {}, start() {}, stop() { this.stopped = true; } }),
    createBiquadFilter: () => ({ ...node(), frequency: param() }),
    createGain: () => ({ ...node(), gain: param() }),
    createPanner: () => ({ ...node(), positionX: param(), positionY: param(), positionZ: param() }),
  };
  const audio = new InfectedAudio(ctx, {});
  for (const key of ['breath', 'lunge', 'overpass', 'approach', 'breach']) audio.clips.set(key, { duration: 10 });
  const cam = { x: 10, y: 14, z: 10, yaw: 0, pitch: 0 };
  const step = (x, n, active, blocked = false) => {
    ctx.currentTime += .2;
    audio.update(.2, cam, { raycast: () => blocked }, {
      forInfected(cx, cz, radius, visit) {
        for (let i = 0; i < n; i++) visit(i, x, 15, 10, active);
      },
    });
  };
  return { audio, cam, step };
}

test('solo voices track movement, camera rotation, walls and removal', () => {
  const { audio, cam, step } = setup();
  step(16, 1, false);
  const v = audio.solo, level = v.gain.gain.value;
  assert.equal(v.name, 'breath');
  assert.equal(v.pan.panningModel, 'HRTF');
  assert.equal(v.pan.positionX.value, 6);
  assert.equal(v.pan.positionY.value, 1);
  cam.yaw = Math.PI;
  step(18, 1, false, true);
  assert.equal(v.pan.positionX.value, -8);
  assert.ok(v.gain.gain.value < level / 2);
  assert.ok(v.filter.frequency.value < 1000);
  step(18, 0, false);
  assert.equal(v.source.stopped, true);
  assert.equal(audio.solo, null);
  audio.reset();
  step(14, 1, true);
  assert.equal(audio.solo.name, 'lunge');
});

test('horde recordings follow local groups and fade when they leave', () => {
  const { audio, step } = setup();
  step(115, 30, true);
  assert.equal(audio.crowd.name, 'overpass');
  step(60, 30, true);
  assert.equal(audio.crowd.name, 'approach');
  step(19, 30, true);
  const group = audio.crowd;
  assert.equal(group.name, 'breach');
  step(250, 30, true);
  assert.equal(group.source.stopped, true);
  assert.equal(audio.crowd, null);
});

test('infected carry further outdoors and taper at each hearing limit', () => {
  for (const [n, key, near, far, limit, level, ref] of [
    [1, 'solo', 6, 75, 96, 1.6, 13],
    [45, 'crowd', 18, 175, 220, 1.64, 78],
  ]) {
    const gain = distance => {
      const { audio, cam, step } = setup();
      cam.y = 15;
      step(cam.x + distance, n, true);
      return audio[key]?.gain.gain.value ?? 0;
    };
    assert.ok(Math.abs(gain(near) - level / (1 + (near / ref) ** 2)) < 1e-9);
    assert.ok(gain(far) > .2);
    assert.ok(gain(limit - 1) > 0 && gain(limit - 1) < gain(far) / 5);
    assert.equal(gain(limit + 1), 0);
  }
});
