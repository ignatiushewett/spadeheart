import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Audio2 } from '../src/game/audio.js';
import { Player } from '../src/game/player.js';
import { M } from '../src/shared/materials.js';
import { ITEMS } from '../src/game/items.js';

const file = path => readFile(new URL('../' + path, import.meta.url));
const manifest = JSON.parse(await file('sounds/manifest.json'));

test('healing plays one dressing cue per use through inventory or quick heal', async () => {
  assert.equal((await file('sounds/' + manifest.heal[0])).toString('ascii', 0, 4), 'OggS');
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

// The footsteps and reloads as they were approved by ear, by their SHA-256 (sources and edits in sounds/CREDITS.md and sounds/sources.csv).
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
  'sfx/mixed/step_stone.wav': '74cfc895251c5514b0bc2203bed74f5c339b5a024af8c98f4bf0b85ca0d3f365',
  'sfx/mixed/step_wood_a.wav': '1bd4c0f81a02e127631fadf3faa5f039c7247e13de043ebb0485bf7aecd73cef',
  'sfx/mixed/step_wood_b.wav': 'e8fcfc7e9debe9a30a614e86cc131273e621391512b81cfd28ac97c1e19d264e',
  'sfx/mixed/step_wood_c.wav': '2c9af6b3b6014c2ee39c7219e179723622b95b8901d77b5d24af53cfbfc73254',
};

test('the game uses exactly the approved footstep and reload clips, byte for byte', async () => {
  const paths = manifest._premixed.flatMap(k => manifest[k]);
  assert.equal(paths.length, 17);
  assert.deepEqual([...paths].sort(), Object.keys(APPROVED).sort());
  for (const path of paths) assert.equal(sha(await file('sounds/' + path)), APPROVED[path], path);
});

test('surface underfoot, shelter and rain determine the step cue', () => {
  const player = Object.create(Player.prototype);
  let heard, material;
  Object.assign(player, { x: 2.4, y: 9, z: 7.6, skyVis: 1, g: {
    audio: { simple: k => { heard = k; } }, weather: { rain: 0 },
    world: { get(...pos) { assert.deepEqual(pos, [2, 8, 7]); return material; } },
  } });
  for (const [id, cue] of [[M.CONCRETE, 'stone'], [M.ASPHALT, 'stone'], [M.GRASS, 'leaves'],
    [M.RUBBLE, 'gravel'], [M.SOIL, 'mud'], [M.WOOD_FLOOR, 'wood']]) {
    material = id;
    player.footstep();
    assert.equal(heard, 'step_' + cue);
  }
  player.g.weather.rain = .7;
  player.footstep();
  assert.equal(heard, 'splash');
  player.skyVis = 0;
  player.footstep();
  assert.equal(heard, 'step_wood');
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
      assert.equal(last.gain, 1);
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
