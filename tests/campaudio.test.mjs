import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { Audio2 } from '../src/game/audio/audio.js';
import { CampAudio } from '../src/game/audio/campaudio.js';
import { CHATTER } from '../src/game/audio/campvoices.js';
import { SAYS, ASKS, ANSWERS } from '../src/game/audio/voicelines.js';
import { plainly } from '../src/game/people/people.js';

// As the game comes, only the traders are recorded. What is here about the rest is tested with it on, so it still works if it is put back;
// the last tests are about how the game comes, and about some of it on.
const COMES = { ...CHATTER };
Object.assign(CHATTER, { on: true, greet: true, vendors: true });

const dir = new URL('../assets/sounds/sfx/voice/', import.meta.url);
const TALK = [...SAYS, ...ASKS, ...ANSWERS];

// Enough of WebAudio to see what would be heard.
function rig() {
  const node = () => ({ connect() {}, disconnect() {} });
  const param = (value = 0) => ({ value, setTargetAtTime(v) { this.value = v; }, setValueAtTime(v) { this.value = v; } });
  const ctx = { currentTime: 10,
    createGain: () => ({ ...node(), gain: param(1) }),
    createStereoPanner: () => ({ ...node(), pan: param() }),
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param() }),
    createBuffer: (c, n, sampleRate) => { const d = new Float32Array(n); return { sampleRate, duration: n / sampleRate, getChannelData: () => d }; },
    createBufferSource: () => ({ ...node(), playbackRate: param(1), start() {}, stop(t) { this.stopped = t; } }) };
  const audio = new Audio2();
  Object.assign(audio, { ctx, master: node(), reverb: node(), samples: {} });
  const buf = { duration: 1 };
  for (const k of ['guitar', 'hammer', 'saw', 'wrench', 'coin', 'gate_whistle', ...[...TALK, 'what_can_i_do', 'thanks_so_much', 'thank_you_very_much', ...Array.from({ length: 10 }, (_, i) => `merchant_${i + 1}`)].map((c) => 'voice_' + c)]) audio.samples[k] = [buf];
  const camp = new CampAudio(audio);
  camp.voices.loading = true;
  return { audio, ctx, camp };
}

const levelAt = (key, d) => {
  const { camp, audio } = rig();
  audio.listener = { x: 0, y: 0, z: 0, yaw: 0 };
  camp.emit('s', key, { x: d, y: 0, z: 0 }, 0, 1);
  return [...camp.live][0].level.gain.value;
};

test('work, music and trade in a camp carry across it and die away before they stop', () => {
  // [what, where it used to be cut off, where it ends now]
  for (const [key, was, end] of [['guitar', 78, 160], ['hammer', 58, 150], ['saw', 58, 150], ['wrench', 48, 110], ['coin', 24, 50]]) {
    const near = levelAt(key, 2);
    let last = Infinity;
    for (let d = 2; d <= end; d += 2) { const g = levelAt(key, d); assert.ok(g <= last, `${key} louder at ${d}`); last = g; }
    assert.ok(levelAt(key, was) > near * .25, `${key} is still plain to hear where it used to stop`);
    assert.ok(levelAt(key, end - 1) < near * .02, `${key} has faded out by the end`);
  }
});

test('every line of conversation has its file, once, and is credited', async () => {
  const files = (await readdir(new URL('talk/', dir))).map((f) => f.replace('.mp3', ''));
  assert.deepEqual(files.sort(), [...TALK].sort());
  assert.equal(new Set(TALK).size, TALK.length);
  assert.deepEqual((await readdir(dir)).sort(), ['talk', 'thank_you_very_much.mp3', 'thanks_so_much.wav', 'what_can_i_do.wav', ...Array.from({ length: 10 }, (_, i) => `merchant_${i + 1}.mp3`)].sort(), 'and only the vendors besides');
  assert.ok(TALK.every((name) => /^[mf]\d+_/.test(name)));
  const credits = await readFile(new URL('../../CREDITS.md', dir), 'utf8');
  assert.match(credits, new RegExp(`${TALK.length} short lines from \\[GLOBE\\].*CC0 1\\.0`));
  assert.match(credits, /merchant_1\.mp3 to merchant_10\.mp3.*Holly Daniel.*CC BY 3\.0/);
});

test('it is in the right voice, and nothing comes round again soon', () => {
  const { camp, ctx } = rig(), g = town(0), heard = [];
  for (let i = 0; i < 8; i++) g.npcs.list.push(g.person(6 + i * 4, 40, { female: i % 3 === 0 }));
  const emit = camp.emit.bind(camp);
  camp.emit = (slot, key, at, ...rest) => { const ok = emit(slot, key, at, ...rest); if (ok && slot.startsWith('talk')) heard.push([key.slice(6), at, slot]); return ok; };
  step(camp, ctx, g, 1200);
  assert.ok(heard.length > 500, `only ${heard.length} in twenty minutes`);
  assert.ok(new Set(heard.map(([k]) => k)).size > TALK.length * .9, 'most of them get used');
  for (const [k, n] of heard) if (TALK.includes(k)) assert.equal(k[0], n.female ? 'f' : 'm', k);
  heard.forEach(([k], i) => assert.ok(!heard.slice(i + 1, i + 10).some((h) => h[0] === k), `${k} again within 10`));
});

test('a line is not heard again for five minutes while there is anything else to say, and then it is the longest unheard', () => {
  const { camp, ctx } = rig(), v = camp.voices, n = town(0).person(20, 55);
  const mine = [...SAYS, ...ASKS, ...ANSWERS].filter((k) => k[0] === 'm');
  for (const k of mine.slice(1)) { v.said(k); ctx.currentTime += .1; }
  for (let i = 0; i < 20; i++) assert.equal(v.any(n, 0), mine[0], 'the only one rested');
  ctx.currentTime += 30;
  v.said(mine[0]);
  ctx.currentTime += 60;
  assert.equal(v.any(n, 0), mine[1], 'none rested: the one said longest ago');
  ctx.currentTime += 220;
  for (let i = 0; i < 20; i++) assert.notEqual(v.any(n, 0), mine[0], 'five minutes on, the rest are rested again, but not the last one said');
});

test('the leader and the Town Hall clerk say no lines picked at random, to you or to anyone', () => {
  const { camp, ctx } = rig(), g = town(0), v = camp.voices;
  const boss = g.person(20, 40, { kind: 'boss' }), clerk = g.person(22, 41, { kind: 'clerk', female: true });
  g.npcs.list.push(boss, clerk, g.person(30, 40), g.person(31, 41));
  assert.equal(v.answer(g, boss), 0);
  assert.equal(v.answer(g, clerk), 0);
  assert.equal(v.bark(g, boss), false, 'the old blips for words over their heads');
  const heard = [], emit = camp.emit.bind(camp);
  camp.emit = (slot, key, at, ...rest) => { const ok = emit(slot, key, at, ...rest); if (ok) heard.push(at); return ok; };
  step(camp, ctx, g, 300);
  assert.ok(heard.length > 10, 'the others still talk');
  assert.ok(!heard.includes(boss) && !heard.includes(clerk));
});

test('a bar or a hall is full of talk, several conversations over one another, and it stops being so when you leave', () => {
  const talk = (x, z) => {
    const { camp, ctx } = rig(), g = town(0), heard = [];
    for (let i = 0; i < 16; i++) g.npcs.list.push(g.person(3 + (i % 8) * 4, i < 8 ? 8 : 11, { female: i % 2 === 0 }));
    Object.assign(g.player, { x, z });
    const emit = camp.emit.bind(camp);
    camp.emit = (slot, key, at, ...rest) => { const ok = emit(slot, key, at, ...rest); if (ok && slot.startsWith('talk')) heard.push([ctx.currentTime, slot, at]); return ok; };
    step(camp, ctx, g, 120);
    // Every clip in here lasts a second: how many are going at once, at the busiest.
    return { n: heard.length, slots: new Set(heard.map((h) => h[1])).size, most: Math.max(...heard.map(([t]) => heard.filter((h) => h[0] <= t && h[0] > t - 1).length)), near: Math.min(...heard.map(([, , p]) => Math.hypot(p.x - x, p.z - z))) };
  };
  const out = talk(18, 36), hall = talk(18, 18);
  assert.ok(out.slots === 2 && out.most <= 2, 'two at a time from outside');
  assert.ok(hall.slots === 5 && hall.most >= 4, `${hall.most} at once in the hall`);
  assert.ok(hall.n > out.n * 2.5, `${hall.n} in the hall, ${out.n} outside`);
  assert.ok(hall.near >= 2.5, 'not in your ear');
});

test('a vendor asks as the stall opens and says thanks if you bought something', () => {
  for (const [female, said] of [[false, [/^what_can_i_do$/, /^thanks_so_much$/]], [true, [/^merchant_\d+$/, /^thank_you_very_much$/]]]) for (const spend of [true, false]) {
    const { camp, ctx } = rig(), g = town(0), v = camp.voices, n = g.person(20, 58, { kind: 'vendor', female });
    step(camp, ctx, g, 1);
    g.ui.modal = 'trade'; g.ui.tradeNpc = n; step(camp, ctx, g, 3);
    if (spend) g.player.scrip--;
    g.ui.modal = null; step(camp, ctx, g, 1);
    const want = spend ? said : said.slice(0, -1);
    assert.equal(v.lately.length, want.length, v.lately.join());
    want.forEach((re, i) => assert.match(v.lately[i], re));
  }
});

test('words over a head are heard as a recorded line, for anyone but a child or you', () => {
  const { camp, ctx } = rig(), g = town(0), v = camp.voices, n = g.person(20, 55), random = Math.random;
  Math.random = () => 0;
  assert.equal(v.bark(g, n), true);
  assert.equal([...camp.live].filter((l) => l.at === n).length, 1);
  assert.ok(TALK.includes(v.lately[0]) && v.lately[0][0] === 'm');
  assert.equal(v.bark(g, n), true);
  assert.equal(v.lately.length, 1, 'not over themselves');
  for (let i = 0; i < 6; i++) v.bark(g, g.person(22 + i, 55));
  assert.equal(camp.live.size, 2, 'two at once');
  ctx.currentTime += 9;
  assert.equal(v.bark(g, g.person(20, 56, { kid: true })), false);
  assert.equal(v.bark(g, g.person(20, 56, { self: true })), false);
  g.settings.voices = false;
  assert.equal(v.bark(g, n), false);
  // Not every one of them, though: the rest are only read.
  g.settings.voices = true; Math.random = random;
  let heard = 0;
  for (let i = 0; i < 2000; i++) { ctx.currentTime += 9; v.lately.length = 0; v.bark(g, g.person(20, 55)); heard += v.lately.length; }
  assert.ok(heard > 2000 * .62 && heard < 2000 * .78, `${heard} of 2000 heard`);
});

test('talking to someone gets one line in their own voice, at once, and cuts off what they were saying', () => {
  const { camp, ctx } = rig(), g = town(0), v = camp.voices, used = new Set();
  const a = g.person(20, 40), b = g.person(22, 41, { female: true }), kid = g.person(20, 41, { kid: true });
  g.npcs.list.push(a, b);
  for (let i = 0; i < 400 && !(Object.values(v.chats).some(Boolean) && [...camp.live].some((l) => l.at === a)); i++) step(camp, ctx, g, .1);
  const mid = [...camp.live].filter((l) => l.at === a);
  assert.ok(mid.length && Object.values(v.chats).some(Boolean), 'they were talking to each other');
  for (let i = 0; i < 40; i++) {
    const n = i % 2 ? b : a, before = new Set(camp.live);
    assert.ok(v.answer(g, n) > 0);
    const now = [...camp.live].filter((l) => !before.has(l));
    assert.equal(now.length, 1);
    assert.equal([...camp.live].filter((l) => l.at === n).length, 1, 'never two lines at once from one person');
    assert.ok(!v.chats.talk?.pair.includes(n) && !v.chats.talk2?.pair.includes(n));
    assert.ok(!used.has(v.lately.at(-1)), 'a different one each time');
    used.add(v.lately.at(-1));
    if (TALK.includes(v.lately.at(-1))) assert.equal(v.lately.at(-1)[0], n.female ? 'f' : 'm');
  }
  // Right in front of you, they are far louder than anyone across the yard, who drop back while they speak.
  const loud = (l) => l.level.gain.value, far = g.person(20, 40 + 14);
  camp.audio.listener = { x: 20, y: 12, z: 38, yaw: 0 };
  camp.next = {}; camp.emit('talk', `voice_${TALK[0]}`, far, 1.9, 0);
  const other = [...camp.live].at(-1), was = loud(other);
  assert.ok(v.answer(g, a) > 0);
  assert.ok(loud([...camp.live].find((l) => l.at === a)) > loud(other) * 3);
  assert.ok(Math.abs(loud(other) / was - .35) < .01);
  ctx.currentTime += 5; camp.aim(other, ctx.currentTime);
  assert.ok(Math.abs(loud(other) / was - 1) < .01, 'and come back up after');
  assert.equal(v.answer(g, kid), 0);
  g.settings.voices = false;
  assert.equal(v.answer(g, a), 0);
});

test('switched off, the chatter is what it was and no voice is loaded or played', async () => {
  const { audio } = rig(), heard = [];
  audio.syllable = () => {};
  audio.out = (g) => { heard.push(g); return {}; };
  audio.voiceAt({}, 1, 0, 1);
  audio.voiceAt({}, 1, 0, 1, 'a', true);
  audio.recordedVoices = true;
  audio.voiceAt({}, 1, 0, 1);
  audio.voiceAt({}, 1, 0, 1, 'a', true);
  assert.ok(Math.abs(heard[0] / heard[1] - 1.15 / 1.8) < 1e-6);
  assert.ok(heard[2] < heard[0] * .75);
  assert.equal(heard[3], heard[1]);
  const { camp } = rig(), g = town();
  g.settings.voices = false;
  camp.voices.loading = false;
  camp.voices.load = () => assert.fail('loaded');
  camp.update(g, 0);
  assert.equal(camp.audio.recordedVoices, false);
  assert.equal(camp.live.size, 0);
});

// A camp with a hall and people in it, and you in the doorway.
function town(people = 4) {
  const person = (x, z, more) => ({ x, y: 12, z, yaw: 0, camp: 0, kind: 'resident', state: 4, female: false, name: 'Leon', barkT: 0, ...more });
  const said = [];
  return { settings: { voices: true }, player: { x: 20, y: 12, z: 60, alive: true, roofed: true, scrip: 5 }, tod: .5, weather: { rain: 0 }, said,
    layout: { camps: [{ id: 0, hall: { x0: 0, z0: 0, x1: 37, z1: 26 }, hallPois: [], bar: null }] },
    campSim: { state: [{ status: 'holding' }] },
    ui: { modal: null, floatSay: (n, text, s, voiced) => { assert.equal(voiced, true); said.push(text); } },
    npcs: { convos: [], list: Array.from({ length: people }, (_, i) => person(5 + i * 8, 10)), campPanic: () => 0, banned: () => false, hostileCamp: () => false }, person };
}
const step = (camp, ctx, g, s) => {
  for (let t = 0; t < s; t += .1) { ctx.currentTime += .1; g.time = ctx.currentTime; for (const n of g.npcs.list) if (n.kind === 'resident' && n.speakT > 0) n.speakT -= .1; camp.update(g, 0); }
};

test('there are nearly always people talking a little way off, and every line is answered', () => {
  const { camp, ctx } = rig(), g = town(0);
  // Two pairs, somebody on their own, somebody right beside you and a child.
  g.npcs.list.push(g.person(20, 40), g.person(23, 41, { kind: 'vendor', female: true }), g.person(5, 38, { kind: 'guard' }), g.person(6, 41),
    g.person(36, 40), g.person(21, 56, { yaw: Math.PI }), g.person(20, 45, { kid: true }));
  const heard = { talk: [], talk2: [] }, emit = camp.emit.bind(camp);
  camp.emit = (slot, key, at, ...rest) => { const ok = emit(slot, key, at, ...rest); if (ok && heard[slot]) heard[slot].push([ctx.currentTime, key, at]); return ok; };
  step(camp, ctx, g, 120);
  const all = [...heard.talk, ...heard.talk2].sort((p, q) => p[0] - q[0]), pairs = [[0, 1], [2, 3]].map((p) => p.map((k) => g.npcs.list[k]));
  assert.ok(all.length > 60, `only ${all.length} in two minutes`);
  for (const pair of pairs) assert.ok(pair.every((n) => all.some((h) => h[2] === n)));
  assert.ok(all.every((h) => pairs.flat().includes(h[2])), 'nobody talks to the air, or in your ear');
  for (const list of Object.values(heard)) list.forEach((h, i) => {
    const next = list[i + 1], last = list[i - 1], mate = pairs.find((p) => p.includes(h[2])).find((n) => n !== h[2]);
    const near = (o) => o && o[2] === mate && Math.abs(o[0] - h[0]) < 2.2;
    assert.ok(near(next) || near(last) || i === list.length - 1, 'a line with no answer');
  });
  assert.equal(g.said.length, 0, 'no words over their heads');
  assert.ok(g.npcs.list.every((n) => n.kind === 'resident' || !n.speakT), 'only residents count that timer down');
  all.length = heard.talk.length = heard.talk2.length = 0;
  g.npcs.campPanic = () => .9;
  step(camp, ctx, g, 1); heard.talk.length = heard.talk2.length = 0; step(camp, ctx, g, 20);
  assert.equal(heard.talk.length + heard.talk2.length, 0, 'silent in an attack');
});

test('about half of a settlement goes without its colours, always the same half, and never the watch', () => {
  const folk = Array.from({ length: 1000 }, (_, i) => ({ name: `Ana ${i}`, kind: i % 5 ? 'resident' : 'vendor', camp: i % 7, variant: 240 }));
  const bare = folk.filter((n) => plainly(n));
  assert.ok(bare.length > 440 && bare.length < 560, `${bare.length} of 1000`);
  assert.ok(folk.every((n) => plainly({ ...n, plain: undefined }) === plainly(n)));
  for (const kind of ['guard', 'sentry', 'boss', 'roamer', 'follower']) assert.ok(folk.every((n) => !plainly({ ...n, plain: undefined, kind })));
});

test('as the game comes, nobody says anything in a recording, not even the traders', () => {
  assert.deepEqual(COMES, { on: false, greet: false, vendors: false });
  Object.assign(CHATTER, COMES);
  try {
    const { camp, ctx } = rig(), g = town(0), v = camp.voices, n = g.person(20, 40);
    g.npcs.list.push(n, g.person(22, 41), g.person(30, 40), g.person(31, 41));
    assert.equal(v.answer(g, n), 0);
    assert.equal(v.bark(g, n), false, 'the old blips for words over heads');
    const heard = [], emit = camp.emit.bind(camp);
    camp.emit = (slot, key, at, ...rest) => { const ok = emit(slot, key, at, ...rest); if (ok) heard.push(slot); return ok; };
    step(camp, ctx, g, 120);
    assert.ok(!heard.some((s) => /^(talk|bark)/.test(s)), heard.join());
    const shop = g.person(20, 58, { kind: 'vendor' });
    g.ui.modal = 'trade'; g.ui.tradeNpc = shop; step(camp, ctx, g, 2);
    assert.deepEqual(v.lately, []);
    g.ui.modal = null; g.ui.tradeNpc = null; step(camp, ctx, g, 2);
    CHATTER.vendors = true;
    g.ui.modal = 'trade'; g.ui.tradeNpc = shop; step(camp, ctx, g, 2);
    assert.deepEqual(v.lately, ['what_can_i_do'], 'and with them turned on, they do');
  } finally { Object.assign(CHATTER, { on: true, greet: true, vendors: true }); }
});

test('with only the line said to you off, somebody you talk to leaves off what they were saying, and the traders keep theirs', () => {
  CHATTER.greet = false;
  try {
    const { camp, ctx } = rig(), g = town(0), v = camp.voices;
    for (let i = 0; i < 4; i++) g.npcs.list.push(g.person(16 + i * 3, 40));
    const talking = () => [...camp.live].find((x) => x.slot.startsWith('talk') && !x.done);
    for (let i = 0; i < 400 && !talking(); i++) step(camp, ctx, g, .1);
    const n = talking()?.at, lines = v.lately.length;
    assert.ok(n, 'somebody was in the middle of a line');
    assert.equal(v.answer(g, n), 0);
    assert.ok(![...camp.live].some((x) => x.at === n && /^(talk|bark|voice)/.test(x.slot)), 'they stop');
    assert.ok(!Object.values(v.chats).some((c) => c?.pair.includes(n)), 'and are not called on again');
    assert.equal(v.lately.length, lines, 'and say nothing to you');
    const shop = g.person(20, 58, { kind: 'vendor' });
    g.ui.modal = 'trade'; g.ui.tradeNpc = shop; step(camp, ctx, g, 2);
    assert.ok(v.lately.slice(lines).includes('what_can_i_do'));
  } finally { CHATTER.greet = true; }
});

test('with only the line said to you off, people around you are still heard', () => {
  CHATTER.greet = false;
  const random = Math.random;
  try {
    const { camp, ctx } = rig(), g = town(0), v = camp.voices, n = g.person(20, 55);
    assert.equal(v.answer(g, n), 0);
    Math.random = () => 0;
    assert.equal(v.bark(g, n), true, 'words over a head are heard');
    Math.random = random;
    for (let i = 0; i < 6; i++) g.npcs.list.push(g.person(8 + i * 3, 40));
    const heard = [], emit = camp.emit.bind(camp);
    camp.emit = (slot, key, at, ...rest) => { const ok = emit(slot, key, at, ...rest); if (ok) heard.push(slot); return ok; };
    step(camp, ctx, g, 120);
    assert.ok(heard.filter((s) => s.startsWith('talk')).length > 10, 'and so are people talking across the yard');
  } finally { Math.random = random; CHATTER.greet = true; }
});

test('voices turned on in the middle of a game are fetched then, once', async () => {
  const { camp } = rig(), v = camp.voices, got = [], real = globalThis.fetch;
  globalThis.fetch = async (url) => { got.push(url); return { ok: false }; };
  Object.assign(CHATTER, { on: false, greet: false, vendors: false });
  try {
    v.loading = false;
    assert.equal(v.due, false, 'nothing at all to begin with');
    CHATTER.vendors = true;
    await v.load();
    const traders = got.length;
    assert.ok(traders > 0 && got.every((u) => !u.includes('/talk/')), 'then only the traders');
    assert.equal(v.due, false);
    CHATTER.on = true;
    assert.equal(v.due, true);
    await v.load();
    assert.equal(got.length, traders + TALK.length);
    assert.equal(new Set(got).size, got.length, 'nothing twice');
    assert.equal(v.due, false);
  } finally { globalThis.fetch = real; Object.assign(CHATTER, { on: true, greet: true, vendors: true }); }
});
