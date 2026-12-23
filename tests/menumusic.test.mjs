import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { MENU_MUSIC, MenuRecords, menuPlayer } from '../src/game/audio/menumusic.js';
import { StationMusic } from '../src/game/audio/stationmusic.js';
import { MENU_DEFAULTS } from '../src/game/ui/mainmenu.js';

const at = (p) => new URL(`../${p}`, import.meta.url);

test('the menu can play every record the radio has, every piano piece, and either lot at random', () => {
  const list = JSON.parse(readFileSync(at('assets/sounds/manifest.json'), 'utf8')).records.map((f) => `assets/sounds/${f}`).sort();
  assert.deepEqual(MENU_MUSIC.radio.records.slice().sort(), list);
  const own = Object.entries(MENU_MUSIC).filter(([k, m]) => m.records && k !== 'radio').map(([, m]) => m.records);
  assert.deepEqual(own.flat().sort(), list);
  for (const f of list) assert.ok(existsSync(at(f)), f);
  for (const s of MENU_MUSIC.piano.scores) assert.ok(Object.entries(MENU_MUSIC).some(([k, m]) => k !== 'piano' && m.scores?.length === 1 && m.scores[0] === s));
  assert.equal(MENU_DEFAULTS.menuMusic, 'piano');
  assert.equal(new Set(Object.values(MENU_MUSIC).map((m) => m.name)).size, Object.keys(MENU_MUSIC).length);
});

// Enough of a browser's sound to run it: every node does nothing, and the clock is ours.
const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; } });
const node = () => ({ gain: param(), frequency: param(), pan: param(), connect() {}, disconnect() { this.gone = true; } });
const sound = () => ({ currentTime: 0, state: 'running', createGain: node, createBiquadFilter: node, createMediaElementSource: node });
class Disc { constructor() { this.on = {}; this.paused = true; this.played = []; } addEventListener(k, f) { this.on[k] = f; } play() { this.paused = false; this.played.push(this.src); return Promise.resolve(); } pause() { this.paused = true; } }

test('a record starts at once, comes round again when it ends, and stops when the menu is left', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  globalThis.Audio = Disc;
  const ctx = sound(), one = menuPlayer(ctx, node(), 'avalon');
  assert.ok(one instanceof MenuRecords);
  one.play();
  assert.deepEqual(one.el.played, MENU_MUSIC.avalon.records);
  t.mock.timers.tick(3000);
  assert.equal(one.el.played.length, 1, 'only once while it is on');
  one.el.paused = true; one.el.on.ended();
  ctx.currentTime = 3; t.mock.timers.tick(300);
  assert.equal(one.el.played.length, 2);
  one.stop(6);
  ctx.currentTime = 8; t.mock.timers.tick(300);
  assert.equal(one.el.paused, false, 'on under the fade');
  ctx.currentTime = 9.1; t.mock.timers.tick(300);
  assert.ok(one.el.paused && !one.timer);
  // At random: all of them before any comes twice.
  const any = menuPlayer(ctx, node(), 'radio');
  any.play();
  const all = MENU_MUSIC.radio.records.length;
  for (let i = 1; i < all; i++) { any.el.on.ended(); ctx.currentTime += 3; t.mock.timers.tick(300); }
  assert.equal(new Set(any.el.played).size, all);
  // Something else picked: off and gone, even with the clock stopped.
  any.drop();
  t.mock.timers.tick(2000);
  assert.ok(any.el.paused && !any.timer && any.fade.gone);
  delete globalThis.Audio;
});

test('the radio goes off when the game stops, and the speakers in the settlements only at the title', () => {
  const s = Object.assign(Object.create(StationMusic.prototype), { ctx: sound(), radio: node(), world: node(), pan: node(), schedule() {} });
  s.set(.9, .3, .2);
  s.off(false);
  assert.deepEqual([s.radio.gain.value, s.world.gain.value], [0, .3]);
  s.set(.9, .3, .2);
  assert.equal(s.radio.gain.value, .9, 'and comes back');
  s.off(true);
  assert.deepEqual([s.radio.gain.value, s.world.gain.value], [0, 0]);
  const main = readFileSync(at('src/main.js'), 'utf8');
  assert.match(main, /if \(this\.state !== 'play' \|\| !live\) \{[^}]*this\.audio\.stationOff\(this\.state !== 'play'\);/);
});
