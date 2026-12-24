import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Tinker, nice, rangeFor, specFor, num } from '../src/dev/tinker/tinker.js';
import { webgl } from '../src/dev/tinker/webgl.js';

// Without a page: what it changes, holds, keeps and puts back is all apart from what it draws.
const shelf = (start = {}) => { const m = new Map(Object.entries(start)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };
const make = (store = shelf()) => new Tinker({ id: 't', store, raf: () => {} });
const row = (t, id) => t.allRows().find((r) => r.id === id);
const run = (t, n = 25, game = () => {}) => { for (let i = 0; i < n; i++) { game(); t.tick(); } };

test('the control comes from the value, or from the shortest way of saying', () => {
  assert.equal(specFor(undefined, true).kind, 'check');
  assert.equal(specFor(undefined, () => {}).kind, 'button');
  assert.equal(specFor(undefined, '#ff8800').kind, 'color');
  assert.equal(specFor(undefined, 'hello').kind, 'text');
  assert.equal(specFor(undefined, [1, 2, 3], 'tint').kind, 'color');
  assert.equal(specFor(undefined, [1, 2, 3], 'pos').kind, 'vector');
  assert.deepEqual(specFor([0, 5], 1), { kind: 'number', min: 0, max: 5, step: undefined });
  assert.deepEqual(specFor(['low', 'high'], 'low').options, [['Low', 'low'], ['High', 'high']]);
  assert.deepEqual(specFor({ options: { Off: 0, On: 1 } }, 0).options, [['Off', 0], ['On', 1]]);
  assert.equal(specFor(undefined, { a: 1 }), null, 'an object is a group, not a control');
  for (const v of [.0021, .4, 1, 4.9, 26, 980, -3]) { const [a, b] = rangeFor(v); assert.ok(a <= v && v < b && b - a < Math.abs(v) * 12 + 1, `${v}: ${a} to ${b}`); }
  assert.equal(nice('fogDensity'), 'Fog density');
  assert.equal(nice('ammo_rifle'), 'Ammo rifle');
  assert.equal(num(.00211), '0.00211');
});

test('point it at an object and everything in it can be changed, with a group for each object inside', () => {
  const o = { speed: 4, on: true, name: 'x', _own: 1, sun: { colour: [1, .5, .2], size: 2 }, list: ['#ffffff', '#000000'], none: null };
  const t = make().add('World', o);
  assert.deepEqual([...t.groups.keys()].sort(), ['World', 'World/List', 'World/Sun']);
  assert.deepEqual(t.allRows().map((r) => r.id).sort(), ['World/List/0', 'World/List/1', 'World/Sun/colour', 'World/Sun/size', 'World/name', 'World/on', 'World/speed']);
  const was = o.sun.colour;
  row(t, 'World/Sun/colour').edit([0, 0, 1]);
  assert.equal(o.sun.colour, was, 'filled in, not replaced: whatever holds it sees it');
  assert.deepEqual(was, [0, 0, 1]);
  t.remove('World/Sun');
  assert.equal(t.groups.size, 2);
});

test('a value the game writes every frame is held once it is changed; one it leaves alone is not', () => {
  const o = { gust: .5, walk: 5 }, t = make().add('W', o, { gust: [0, 1], walk: [0, 10] });
  const game = () => { o.gust = .5; };
  row(t, 'W/gust').edit(.9); row(t, 'W/walk').edit(6);
  run(t, 30, game);
  assert.equal(o.gust, .9);
  assert.equal(row(t, 'W/gust').locked, true);
  assert.equal(row(t, 'W/walk').locked, false);
  assert.deepEqual(JSON.parse(JSON.stringify(o)), { gust: .9, walk: 6 }, 'still an ordinary value to the game');
  row(t, 'W/gust').reset(); game();
  assert.equal(o.gust, .5);
  assert.ok('value' in Object.getOwnPropertyDescriptor(o, 'gust'));
});

test('a held value holds on whatever replaces the object, and on lists changed in place', () => {
  let me = { health: 80, at: [1, 2, 3] };
  const t = make().add('P', () => me, { health: [0, 100], at: 'vector' }, { keep: false });
  row(t, 'P/health').edit(100); row(t, 'P/health').lock(true); row(t, 'P/at').lock(true);
  run(t, 3, () => { me.health = 10; me.at[0] = 9; });
  assert.deepEqual([me.health, me.at[0]], [100, 1]);
  me = { health: 30, at: [5, 5, 5] };
  run(t, 3);
  assert.deepEqual([me.health, me.at], [100, [1, 2, 3]]);
});

test('kept for next time, put back, and let go once the game itself has it', () => {
  const store = shelf(), a = { fog: .1, hp: 50 };
  const t = make(store).add('Look', a, { fog: [0, 1] }).add('Now', a, { hp: [0, 100] }, { keep: false });
  row(t, 'Look/fog').edit(.4); row(t, 'Now/hp').edit(90); run(t);
  const b = { fog: .1, hp: 50 }, again = make(store).add('Look', b, { fog: [0, 1] }).add('Now', b, { hp: [0, 100] }, { keep: false });
  run(again, 1);
  assert.deepEqual(b, { fog: .4, hp: 50 }, 'how things stood just then is not kept');
  assert.equal(again.count, 1);
  const baked = { fog: .4 }, third = make(store).add('Look', baked, { fog: [0, 1] });
  run(third);
  assert.equal(third.count, 0, 'made the real value: no longer a change');
  let late = null; const fourth = make(store).add('Look', () => late, { fog: [0, 1] });
  run(fourth, 5); late = { fog: .1 };
  store.setItem('tinker:t', JSON.stringify({ values: { 'Look/fog': { from: .1, to: .7 } } }));
  const fifth = make(store).add('Look', () => late, { fog: [0, 1] }); run(fifth, 2);
  assert.equal(late.fog, .7);
});

test('presets: saved, switched, reverted to, deleted, and all of it undone', () => {
  const o = { a: 1, b: 1 }, t = make().add('G', o, { a: [0, 9], b: [0, 9] });
  const set = (k, v) => { t.mark(row(t, `G/${k}`)); row(t, `G/${k}`).edit(v); };
  set('a', 2); t.savePreset('Two');
  set('b', 5); assert.equal(t.edited, true);
  t.revert(); run(t);
  assert.deepEqual(o, { a: 2, b: 1 }); assert.equal(t.edited, false);
  set('a', 7); t.savePreset('Seven');
  t.loadPreset('Two'); run(t); assert.equal(o.a, 2);
  t.loadPreset('Seven'); run(t); assert.equal(o.a, 7);
  t.loadPreset(''); run(t); assert.deepEqual(o, { a: 1, b: 1 }, 'the game as it is');
  t.undoLast(); run(t); assert.equal(o.a, 7); assert.equal(t.saved.preset, 'Seven');
  t.deletePreset('Seven'); assert.deepEqual(Object.keys(t.saved.presets), ['Two']);
  t.undoLast(); assert.deepEqual(Object.keys(t.saved.presets).sort(), ['Seven', 'Two']);
});

test('the preset that is on is still on next time, however soon the page is closed', () => {
  const store = shelf(), start = (settings) => { const t = make(store), o = { a: 1 }; t.add('G', o, { a: { range: [0, 10] } }); t.add('S', settings, { v: { range: [0, 1] } }, { saved: true }); run(t); return { t, o }; };
  const s = { v: 0 };
  let { t, o } = start(s);
  row(t, 'G/a').edit(7); row(t, 'S/v').edit(.5); run(t); t.savePreset('Mine');
  for (const [name, a, v] of [['', 1, 0], ['Mine', 7, .5], ['', 1, 0], ['Mine', 7, .5]]) {
    t.loadPreset(name);   // and closed, without another frame
    ({ t, o } = start(s));
    assert.deepEqual([t.saved.preset, t.edited, o.a, s.v], [name, false, a, v]);
  }
  t.deletePreset('Mine');
  assert.deepEqual(Object.keys(start(s).t.saved.presets), []);
});

test('before shows it as it was; the copied text says from, to and where, and can be pasted back', () => {
  const o = { fog: .1 }, t = make().add('Look', o, { fog: [0, 1] }, { src: 'src/sky.js FOG' });
  row(t, 'Look/fog').edit(.3);
  t.before(true); assert.equal(o.fog, .1); t.before(false); assert.equal(o.fog, .3);
  const text = t.report();
  assert.match(text, /^src\/sky\.js FOG\n  fog: 0\.1 -> 0\.3\n/);
  t.resetAll(); run(t); assert.equal(o.fog, .1);
  assert.equal(t.paste('nothing to do with it'), false);
  assert.equal(t.paste(text), true); run(t); assert.equal(o.fog, .3);
});

test('shaders: found by asking, set or scaled on the way through, and out of the way when nothing is changed', () => {
  const sent = {}, proto = { uniform1f(l, x) { sent[l.n] = [x]; }, uniform1fv(l, a) { sent[l.n] = [...a]; }, uniform3fv(l, a) { sent[l.n] = [...a]; } };
  for (const n of [2, 3, 4]) { proto[`uniform${n}f`] ||= () => {}; proto[`uniform${n}fv`] ||= () => {}; }
  const U = [['uFogDensity', 0x1406], ['uFogCol', 0x8b51], ['uViewProj', 0x8b5c], ['uTime', 0x1406]], locs = Object.fromEntries(U.map(([n]) => [n, { n }]));
  const gl = Object.assign(Object.create(Object.assign(proto, { getProgramParameter: () => U.length, getActiveUniform: (p, i) => ({ name: U[i][0], type: U[i][1], size: 1 }), getUniform: (p, l) => (l.n === 'uFogCol' ? new Float32Array([1, 1, 1]) : .1), getParameter: () => null, useProgram() {} })), {});
  const t = make(); t.use(webgl({ gl, programs: () => [{ name: 'sky', program: {}, uniforms: locs }] }));
  assert.equal(Object.hasOwn(gl, 'uniform1f'), false);
  t.fill(t.groups.get('Shaders'));
  assert.deepEqual(t.groups.get('Shaders/Sky').rows.map((r) => r.key), ['uFogDensity', 'uFogCol'], 'the plumbing is left out');
  const frame = (v) => { gl.uniform1f(locs.uFogDensity, v); gl.uniform3fv(locs.uFogCol, [1, 1, 1]); };
  row(t, 'Shaders/Sky/uFogDensity').edit(.5); frame(.2); assert.deepEqual(sent.uFogDensity, [.5]);
  row(t, 'Shaders/mode').edit('multiply');
  row(t, 'Shaders/Sky/uFogDensity').edit(3); frame(.2); assert.ok(Math.abs(sent.uFogDensity[0] - .6) < 1e-9);
  assert.equal(t.count, 1);
  t.resetAll(); assert.equal(Object.hasOwn(gl, 'uniform1f'), false, 'and the game has its own calls back');
  frame(.2); assert.deepEqual(sent.uFogDensity, [.2]);
});

test('presets that come with the game cannot be saved over or deleted; what was kept is put in order once when its values move', () => {
  const store = shelf({ 'tinker:t': JSON.stringify({ values: { 'G/a': { from: 1, to: 3 } }, presets: { Mine: { values: { 'G/a': { to: 3 } }, plugins: {} } }, preset: 'Mine' }) });
  let times = 0;
  const open = () => new Tinker({ id: 't', store, raf: () => {}, presets: { Old: { values: { 'G/a': { to: 9 } }, plugins: {} } }, base: 2, rebase: (s) => { times++; s.values = {}; s.presets = {}; s.preset = ''; } });
  const o = { a: 2 }, t = open().add('G', o, { a: [0, 9] });
  run(t); assert.equal(o.a, 2); assert.equal(t.count, 0);
  t.loadPreset('Old'); run(t); assert.equal(o.a, 9); assert.equal(t.edited, false);
  t.savePreset('Old'); t.deletePreset('Old'); assert.deepEqual(Object.keys(t.saved.presets), []);
  t.loadPreset(''); run(t); assert.equal(o.a, 2);
  open(); assert.equal(times, 1);
});

test('a preset to begin on is put on once, for anyone with nothing of their own, and Default is still the game as it is', () => {
  const Try = { values: { 'G/a': { to: 7 }, 'S/v': { from: 0, to: .5 } }, plugins: {} };
  const open = (store, s) => { const t = new Tinker({ id: 't', store, raf: () => {}, presets: { Try }, start: 'Try' }), o = { a: 1 }; t.add('G', o, { a: [0, 9] }).add('S', s, { v: [0, 1] }, { saved: true }); run(t); return { t, o }; };
  const seen = (store, s) => { const { t, o } = open(store, s); return [t.saved.preset, t.edited, o.a, s.v]; };
  let store = shelf(), s = { v: 0 };
  assert.deepEqual(seen(store, s), ['Try', false, 7, .5]);
  assert.deepEqual(seen(store, s), ['Try', false, 7, .5], 'and on again next time');
  open(store, s).t.loadPreset('');
  for (let i = 0; i < 2; i++) assert.deepEqual(seen(store, s), ['', false, 1, 0], 'Default stays once it is picked');
  assert.deepEqual(seen(shelf(), { v: .8 }), ['Try', true, 7, .8], 'what somebody had set on the settings page is left as it is');
  for (const [kept, want] of [[{ values: { 'G/a': { from: 1, to: 3 } } }, ['', true, 3, 0]], [{ presets: { Mine: { values: {}, plugins: {} } } }, ['', false, 1, 0]]]) {
    store = shelf({ 't': '', 'tinker:t': JSON.stringify(kept) });
    assert.deepEqual(seen(store, { v: 0 }), want, 'nor is anything done to what they have of their own');
  }
});

test('one of your own keeps its name when the game brings out one called the same, and what is set on the settings page since stands', () => {
  const store = shelf({ 'tinker:t': JSON.stringify({ values: { 'S/v': { from: 0, to: .5 } }, presets: { Try: { values: { 'S/v': { from: 0, to: .5 } }, plugins: {} } }, preset: 'Try' }) }), s = { v: .5 };
  const open = () => { const t = new Tinker({ id: 't', store, raf: () => {}, presets: { Try: { values: { 'S/v': { from: 0, to: .9 } }, plugins: {} } }, start: 'Try' }).add('S', s, { v: [0, 1] }, { saved: true }); run(t); return t; };
  let t = open();
  assert.deepEqual([t.saved.preset, t.edited, s.v], ['Try', false, .5]);
  row(t, 'S/v').edit(.6); run(t); t.savePreset('Try'); assert.equal(t.edited, false, 'and can still be saved to');
  s.v = .2;   // on the settings page
  t = open(); assert.equal(s.v, .2);
  t.revert(); run(t); assert.equal(s.v, .6);
  t.deletePreset('Try'); assert.equal(t.saved.preset, 'Try'); t.revert(); run(t); assert.equal(s.v, .9, 'the one that comes with the game');
  t.loadPreset(''); run(t); assert.equal(s.v, 0);
});

test('what there is no use for just now is not shown, and is let go of; what is kept stays as it is', () => {
  let playing = true;
  const me = { health: 50 }, move = { walk: 4 }, when = () => playing;
  const t = make().add('Player', me, { health: [0, 100] }, { keep: false, when }).add('Player/Movement', move, { walk: [0, 9] }, { when });
  const health = row(t, 'Player/health'), walk = row(t, 'Player/Movement/walk');
  assert.ok(health.here && walk.here);
  health.lock(true); walk.lock(true); run(t);
  me.health = 10; run(t); assert.equal(me.health, 50, 'held while it applies');
  playing = false; run(t);
  assert.ok(!health.here && !walk.here);
  assert.equal(health.locked, false);
  me.health = 10; run(t); assert.equal(me.health, 10, 'the game has it back');
  assert.equal(walk.locked, true, 'a setting is not touched');
});

test('starting over puts on the preset to begin on as it comes, whatever is on now and whatever is kept under its name', () => {
  const Try = { values: { 'G/a': { to: 7 }, 'S/v': { from: 0, to: .5 } }, plugins: {} }, o = { a: 1, b: 2 }, s = { v: 0 };
  const t = new Tinker({ id: 't', store: shelf(), raf: () => {}, presets: { Try }, start: 'Try' }).add('G', o, { a: [0, 9], b: [0, 9] }).add('S', s, { v: [0, 1] }, { saved: true });
  run(t);
  row(t, 'G/a').edit(3); row(t, 'G/b').edit(5); row(t, 'S/v').edit(.9); run(t); t.savePreset('Try');
  t.startOver(); run(t);
  assert.deepEqual([t.saved.preset, o.a, o.b, s.v], ['Try', 7, 2, .5]);
  t.loadPreset(''); run(t); t.startOver(); run(t);
  assert.deepEqual([o.a, o.b, s.v], [7, 2, .5]);
});

test('a preset of the game\'s own that is on moves when the game brings out a new one, and what was changed on top of it stays', () => {
  const store = shelf(), s = { v: 0 }, o = { a: 1, b: 2, c: 3 };
  const open = (values) => { Object.assign(o, { a: 1, b: 2, c: 3 }); const t = new Tinker({ id: 't', store, raf: () => {}, presets: { Try: { values, plugins: {} } }, start: 'Try' }).add('G', o, { a: [0, 9], b: [0, 9], c: [0, 9] }).add('S', s, { v: [0, 1] }, { saved: true }); run(t); return t; };
  const first = { 'G/a': { to: 7 }, 'G/b': { to: 8 }, 'S/v': { from: 0, to: .5 } }, second = { 'G/a': { to: 6 }, 'G/b': { to: 4 }, 'G/c': { to: 9 }, 'S/v': { from: 0, to: .7 } };
  let t = open(first); row(t, 'G/b').edit(5); run(t);
  t = open(second);
  assert.deepEqual([o.a, o.b, o.c, s.v], [6, 5, 9, .7]);
  t.revert(); run(t); assert.deepEqual([o.b, t.edited], [4, false]);
  t = open(second); assert.deepEqual([o.a, o.b, o.c, s.v, t.edited], [6, 4, 9, .7, false], 'and stays so');
  t.loadPreset(''); run(t); open(first); assert.deepEqual([o.a, o.b, o.c, s.v], [1, 2, 3, 0], 'but nobody is moved who is not on it');
});

test('whoever began on the first Experimental, or was left off it, starts on the one there is now', async () => {
  const { PRESETS, START, rebase } = await import('../src/dev/tweaks.js');
  const now = PRESETS[START].values, to = (s) => Object.fromEntries(Object.entries(s.values).map(([k, v]) => [k, v.to])), all = to({ values: now });
  const old = Object.fromEntries(Object.entries(now).filter(([k]) => !/lampGlow|vmFov/.test(k)).map(([k, v]) => [k, { from: v.from, to: { 'Look/Picture/mist': 2, 'Look/Sky/Fog/mist': 2, 'Look/Sky/Fog/night': 1.004 }[k] ?? v.to }]));
  const go = (s) => { const kept = { values: {}, plugins: {}, presets: {}, preset: '', base: 3, started: true, ...s }; rebase(kept); return kept; };
  let s = go({ values: { ...old }, preset: START });
  assert.deepEqual(to(s), all);
  assert.ok(Object.entries(s.values).every(([k, v]) => !k.startsWith('Main menu') || v.due === 'over'), 'the menu is put back on, whatever the settings say');
  s = go({}); assert.deepEqual([s.preset, to(s)], [START, all]);
  s = go({ values: { ...old, 'Look/Picture/mist': { from: 1.25, to: 3 } }, preset: START }); assert.equal(s.values['Look/Picture/mist'].to, 3, 'their own change stays');
  for (const kept of [{ preset: 'Legacy', values: { 'Look/grade': { to: 0 } } }, { values: { 'Look/Picture/mist': { to: 3 } } }]) assert.deepEqual(go(kept).values, kept.values, 'nobody else is touched');
  // The page only loads any of this at the start if it has to: it goes by the same number.
  const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), n = /start: START, base: (\d+)/.exec(read('dev/tweaks.js'))[1];
  assert.ok(read('main.js').includes(`!s.includes('"base":${n}')`));
});
