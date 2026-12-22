import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Audio2 } from '../src/game/audio/audio.js';
import { Player } from '../src/game/player/player.js';
import { M } from '../src/shared/materials.js';
import { ITEMS } from '../src/game/player/items.js';

const file = path => readFile(new URL('../' + path, import.meta.url));
const manifest = JSON.parse(await file('assets/sounds/manifest.json'));

test('healing plays one dressing cue per use through inventory or quick heal', async () => {
  assert.equal((await file('assets/sounds/' + manifest.heal[0])).toString('ascii', 0, 4), 'OggS');
  const heard = [], bag = new Set(['bandage', 'medkit', 'beans']);
  const p = Object.assign(Object.create(Player.prototype), {
    health: 10, hunger: 10, count: id => Number(bag.has(id)), remove: id => bag.delete(id),
    g: { audio: { simple: key => heard.push(key) }, ui: { toast() {} } }
  });
  p.quickHeal();
  assert.ok(p.useItem('bandage'));
  assert.equal(p.useItem('bandage'), false);
  assert.ok(p.useItem('beans'));
  assert.deepEqual(heard, ['heal', 'heal', 'pickup']);
});
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('only nearby glass gains extra volume', () => {
  const audio = new Audio2();
  audio.listener = { x: 0, y: 0, z: 0, yaw: 0 };
  audio.samples = { glass: [{}], glass_hit: [{}], step_wood: [{}] };
  let heard;
  audio.out = gain => gain;
  audio.play = (_, gain) => { heard = gain; };
  for (const [distance, boost] of [[1, 1.8], [4, 1.8], [8, 1.4], [12, 1], [25, 1]]) {
    const base = audio.spatial(distance, 0, 0, 20).gain;
    for (const kind of ['glass_hit', 'glass', 'step_wood']) {
      audio.sample(kind, distance, 0, 0);
      assert.ok(Math.abs(heard / base - (kind === 'step_wood' ? 1 : 1.25 * boost)) < 1e-6);
    }
  }
});

test('glass hits and other breaks use the selected recordings byte for byte', async () => {
  const hashes = [
    '470c6896069d81d3bcc6abd54f26831a3c922fd1f093a19af64fa50027a523c1',
    'c79364cef90d97de8e1a5c64feebde475eeb1e817e06b9ce468a15eb3d1646d4',
    'ed8a5a740a5e93764e9330c053dcf68e8accdb74baf703bd1c2c7612ff69528c',
    '727d1814390526bf743d602f9ee10488e65e425f59f71c2cd40dd27c2cb09564',
  ];
  for (const [key, takes] of Object.entries({ glass_hit: [2, 3], glass: [1, 4] })) {
    assert.ok(manifest._premixed.includes(key));
    const actual = await Promise.all(manifest[key].map(async path => sha(await file('assets/sounds/' + path))));
    assert.deepEqual(actual, takes.map(n => hashes[n - 1]));
  }
});

// The footsteps and reloads as they were approved by ear, by their SHA-256 (sources and edits in assets/sounds/CREDITS.md and assets/sounds/sources.csv).
const APPROVED = {
  'sfx/mixed/click.wav': '806ec769caf1d4672fbcd480785c9d367c7cf2d1f64130a8cd34776da60461e6',
  'sfx/mixed/pump_a.wav': '35432663fad93b60805c5b1e464f155ba72453add9eadc27b53b2f2b4411a5c6',
  'sfx/mixed/pump_b.wav': '69182cd959698e87109884acfdb79699571cc664c6f6463350f269e8869f7e5b',
  'sfx/mixed/reload_lmg.wav': 'c7368c972eaac8e9cb72e726ed37bdb7f93789c35322710d9470147c1937f8ee',
  'sfx/mixed/reload_pistol.wav': '40bce7479cef02e53b6d338a690b311f0fbc33bd7c59efad5fa5bb242ceb2158',
  'sfx/mixed/reload_rifle.wav': '57d993d88f16c828ddbf6bd7584f5011e314eb8862338d9fdfc77c7fdd541bb1',
  'sfx/mixed/round.wav': 'b00b6737fe005acaa86990d9d108a7dc23c4d89ea4b3d8bf02d38f1c0c29ba16',
  'sfx/mixed/shell_a.wav': '1b4053ee32003133342a3b038a3096ef07f5fd682b0310635cd26f792094e1ad',
  'sfx/mixed/shell_b.wav': 'd0f30ca97632c28984ee3d66b0ca261e757a1cb926501a47341cf0dcadeb63e2',
  'sfx/mixed/step_gravel.wav': 'dcf11dbdf6752c6ad3d8c5bedff7a337dfcced058e135e976bd1898a6bfc569c',
  'sfx/mixed/step_leaves_a.wav': '338eebc22c096258d260f7aec32bb66c383aeb02e9f9e4e67f2be404b9061899',
  'sfx/mixed/step_leaves_b.wav': 'f7657181b02a9455362c0a24e350a8ef66069d7fd51130884ca90ec46eb2f019',
  'sfx/mixed/step_mud.wav': '68e92be4fb03b0a5fda7bd804f755dfe3a8a6ef75b4f0cf18a0ce9c1ccf64f25',
  'sfx/mixed/stone_0.wav': '4d1b364e095281ca1496a85ca9198abbbdf15e0fa9f41567b79a89f48dbc9e26',
  'sfx/mixed/stone_1.wav': '7be7eb02861d4c15da071efc9ab2431cd2843b6c1726f3ba7aa50cb1a2873a60',
  'sfx/mixed/stone_2.wav': '05a1df4f29836fbc5132fe29494a91467375ba381785898e356d7abfdd087723',
  'sfx/mixed/stone_3.wav': '35cb73bb6791160ea21b4f16478e5510bcbd32d825b77b834b5918e8978a68c7',
  'sfx/mixed/step_wood_a.wav': '1bd4c0f81a02e127631fadf3faa5f039c7247e13de043ebb0485bf7aecd73cef',
  'sfx/mixed/step_wood_b.wav': 'e8fcfc7e9debe9a30a614e86cc131273e621391512b81cfd28ac97c1e19d264e',
  'sfx/mixed/step_wood_c.wav': '2c9af6b3b6014c2ee39c7219e179723622b95b8901d77b5d24af53cfbfc73254',
};

test('the game uses exactly the approved footstep and reload clips, byte for byte', async () => {
  const paths = manifest._premixed.filter(k => /^(step_|reload_|pump$|round$|shell$|bolt_open$)/.test(k)).flatMap(k => manifest[k]);
  assert.equal(paths.length, 20);
  assert.deepEqual([...paths].sort(), Object.keys(APPROVED).sort());
  for (const path of paths) assert.equal(sha(await file('assets/sounds/' + path)), APPROVED[path], path);
});

test('surface underfoot, shelter and rain determine the step cue', () => {
  const player = Object.create(Player.prototype);
  let heard, material;
  const layers = [];
  Object.assign(player, { x: 2.4, y: 9, z: 7.6, skyVis: 1, g: {
    audio: { simple: k => { heard = k; }, sample: (key, x, y, z, gain) => layers.push({key, gain}) }, weather: { rain: 0 },
    world: { get(...pos) { assert.deepEqual(pos, [2, 8, 7]); return material; } },
  } });
  for (const [id, cue] of [[M.CONCRETE, 'stone'], [M.ASPHALT, 'stone'], [M.GRASS, 'leaves'],
    [M.RUBBLE, 'gravel'], [M.SOIL, 'mud'], [M.WOOD_FLOOR, 'wood']]) {
    material = id;
    player.footstep();
    assert.equal(heard, 'step_' + cue);
  }
  assert.equal(layers.length, 0);
  player.g.weather.rain = .7;
  player.footstep();
  assert.equal(heard, 'step_wood');
  assert.equal(layers[0].key, 'wet_step');
  player.g.weather.rain = 0;
  player.g.weather.wet = 1;
  player.footstep();
  assert.ok(layers[1].gain > layers[0].gain);
  player.roofed = true;
  player.footstep();
  player.roofed = false;
  player.skyVis = 0;
  player.footstep();
  assert.equal(heard, 'step_wood');
  assert.equal(layers.length, 2);
});

test('wet layer follows puddle depth and stays softer on grass', () => {
  let material = M.STEEL;
  const gains = [];
  const p = Object.assign(Object.create(Player.prototype), { y: 12, z: 100, skyVis: 1, g: {
    audio: { simple() {}, sample: (key, x, y, z, gain) => gains.push(gain) },
    weather: { rain: 0, wet: 1 }, world: { get: () => material },
  } });
  for (p.x = 0; p.x < 64; p.x++) p.footstep();
  assert.ok(Math.max(...gains) > 2 * Math.min(...gains));
  p.x--;
  material = M.GRASS;
  p.footstep();
  assert.ok(gains.at(-1) < gains.at(-2));
});

test('premixed samples stay whole, rotate takes and respect reload time', async t => {
  const audio = new Audio2();
  const selection = Object.fromEntries(manifest._premixed.map(k => [k, manifest[k]]));
  t.mock.method(globalThis, 'fetch', async path => ({
    ok: true, json: () => ({ ...selection, _premixed: manifest._premixed }),
    arrayBuffer: () => file(path),
  }));
  audio.ctx = { decodeAudioData: async bytes => ({ duration: bytes.readUInt32LE(40) / 96000 }) };
  audio.out = gain => gain;
  audio.shots = audio.level = () => { throw Error('Unexpected sample processing'); };
  let last;
  audio.play = (buf, gain, rate) => { last = { buf, gain, rate }; };
  await audio.loadSamples();
  for (const key of manifest._premixed) {
    assert.equal(audio.samples[key].length, manifest[key].length);
    let prev;
    for (let i = 0; i < 10; i++) {
      audio.simple(key);
      if (key.startsWith('glass')) { assert.equal(last.gain, 1.25); assert.equal(last.rate, 1); }
      else assert.equal(last.gain, 1);
      if (manifest[key].length > 1) assert.notEqual(last.buf, prev);
      prev = last.buf;
    }
  }
  const p = Object.assign(Object.create(Player.prototype), { g: { audio }, count: () => 1, mags: {} });
  p.startReload(ITEMS.pistol, 'pistol');
  assert.ok(last.buf.duration > 1.4);
  assert.ok(last.buf.duration / last.rate <= ITEMS.pistol.reload + .001);
  let fallback = false;
  delete audio.samples.step_mud;
  audio.noiseBurst = () => { fallback = true; };
  audio.simple('step_mud');
  assert.ok(fallback);
});
