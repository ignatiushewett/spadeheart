import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Audio2 } from '../src/game/audio.js';
import { CampAudio } from '../src/game/campaudio.js';
import { CLIPS } from '../src/game/campvoices.js';
import { SAYS, ASKS, ANSWERS } from '../src/game/voicelines.js';
import { plainly } from '../src/game/people.js';

const dir = new URL('../sounds/sfx/voice/', import.meta.url);
const TALK = [...SAYS, ...ASKS, ...ANSWERS];

// The voices as they were approved by ear, by their SHA-256 (sources in sounds/CREDITS.md).
const APPROVED = {
  aha: 'ef607bf371cca0d83d303a362c7212169d946e1fea58d26ddb547e16d8efc1fb',
  counter: '40b9d93467a914a5b155214a71e803b2b61c74bf3e52749abb7a12acc8f741c1',
  disagreement: 'ac8ce9963466c480160c63cead7adcca5e3aea029e37723a7ac3d91673a8ec61',
  good_morning: '7d1dd41d04224b7e835b1182f6b3e418c4e644adc316882828569df439861113',
  hello_laughing: 'c286be72e823e3b386d0f91dbcf4b409d35260ff90ebc71b3578ed2875ba4583',
  hello_level: '27f5ee0ff27904a69760079e1e73a7f4b4d3bc7e7bd2bbdaee2e0f907a4f060b',
  hello_soft: '1e98dee37c327e4f3261b70993884c6b7650e8cfe4300980a42ece8c177eaac3',
  hey_low: '226a5856986401b57ad340d4e7a0c6730de50fe9163a12a956d97249f2e37578',
  hey_quick: '7e353e901a6d2266089efde5d1e6d5f38eed1f2d7247200598b749646afd390b',
  hmm: '028c2480ad7d03bea0770d50171f7c19a73ff73829792b237964811e88b6bff1',
  huh: '17cc0edb45f4f8902eca4a5dda17a77c9e2e270cdb1882d9d6b86b962f044ecb',
  maybe: '480709a759fe50cfbaf5cb1be999842bc9c2d6c386c6b9a26d4cd330e5d253b3',
  mm_hm: '67f58df1fc8c6920cde82920e8af44d1a8599075cde5449dec2ee65fcba2956b',
  oh_hi: 'cb33783dde750b337ea1b682ea4fa5e7aa95afb0196cc4363ab731532be674cf',
  pretty_great: '9f8a58fc2ecb7d7c0882d177177ea874c9179fcd237e577547c8774edb239a66',
  second_thoughts: 'fd7e9016980854b0278f798f6d6b455425c64c0606a0dc212f29f89e224aa5a7',
  see_you_soon: '73adf07a5aa7e29db1f60a7647e7f4b087a0d759f0644bef89418984d6bccd80',
  thanks_so_much: '278ad0df5d24b359455ce562060352b3abd4943ba152977108696373225e7da4',
  thinking: '941443516aeb24f0b9b23f349098d5fce26c6ebc6cd286fdaa99474c695edcb6',
  um: 'd85dd769d6284a30bfa78c5e0b07424dd9af4ce84b5c5d45fc78bb1df0b337ee',
  what: 'b55e14a889b448c26ac25e2c6f4a60e316b3f5df2d9ec29d6ed3f538b0efa161',
  what_can_i_do: '8b50d404211bdc932c6142a537108853d88a1542da3543219e9624e9d91d3969',
  yeah_okay_good: '136f982f8ec8114818a836efe2591c457507d6f43b46b677bab5494649dbdff4',
  yeah_thats_good: '742d59617e37f652ca16210faf57fccfc3b29d54ca240cc10b093a7d949a54da',
};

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
  for (const k of ['guitar', 'hammer', 'saw', 'wrench', 'coin', 'gate_whistle', ...[...CLIPS, ...TALK].map((c) => 'voice_' + c)]) audio.samples[k] = [buf];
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

test('the voices are exactly the approved clips, and every one is used', async () => {
  const files = (await readdir(dir)).filter((f) => f !== 'talk').map((f) => f.replace('.wav', ''));
  assert.deepEqual(files.sort(), Object.keys(APPROVED).sort());
  assert.deepEqual([...CLIPS].sort(), Object.keys(APPROVED).sort());
  for (const name of files) assert.equal(createHash('sha256').update(await readFile(new URL(name + '.wav', dir))).digest('hex'), APPROVED[name], name);
});

test('every line of conversation has its file, once, and is credited', async () => {
  const files = (await readdir(new URL('talk/', dir))).map((f) => f.replace('.mp3', ''));
  assert.deepEqual(files.sort(), [...TALK].sort());
  assert.equal(new Set(TALK).size, TALK.length);
  assert.ok(TALK.every((name) => /^[mf]\d+_/.test(name)));
  assert.match(await readFile(new URL('../../CREDITS.md', dir), 'utf8'), /AMI Meeting Corpus.*CC BY 4\.0/);
});

test('it is conversation and hardly ever a greeting, in the right voice, and nothing comes round again soon', () => {
  const { camp, ctx } = rig(), g = town(0), heard = [];
  for (let i = 0; i < 8; i++) g.npcs.list.push(g.person(6 + i * 4, 40, { female: i % 3 === 0 }));
  const emit = camp.emit.bind(camp);
  camp.emit = (slot, key, at, ...rest) => { const ok = emit(slot, key, at, ...rest); if (ok && slot.startsWith('talk')) heard.push([key.slice(6), at, slot]); return ok; };
  step(camp, ctx, g, 1200);
  const hello = heard.filter(([k]) => /^(hey|hello|oh_hi|good_morning)/.test(k)).length;
  assert.ok(heard.length > 500, `only ${heard.length} in twenty minutes`);
  assert.ok(hello / heard.length < .06, `${hello} of ${heard.length} were greetings`);
  assert.ok(new Set(heard.map(([k]) => k)).size > TALK.length * .9, 'most of them get used');
  for (const [k, n] of heard) if (TALK.includes(k)) assert.equal(k[0], n.female ? 'f' : 'm', k);
  heard.forEach(([k], i) => assert.ok(!heard.slice(i + 1, i + 25).some((h) => h[0] === k), `${k} again within 25`));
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
  assert.ok(hall.slots === 6 && hall.most >= 5, `${hall.most} at once in the hall`);
  assert.ok(hall.n > out.n * 2.5, `${hall.n} in the hall, ${out.n} outside`);
  assert.ok(hall.near >= 2.5, 'not in your ear');
});

test('talking to someone gets one line in their own voice, at once, and cuts off what they were saying', () => {
  const { camp, ctx } = rig(), g = town(0), v = camp.voices, used = new Set();
  const a = g.person(20, 40), b = g.person(22, 41, { female: true }), kid = g.person(20, 41, { kid: true });
  g.npcs.list.push(a, b);
  step(camp, ctx, g, 3);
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
  camp.next = {}; camp.emit('talk', 'voice_counter', far, 1.9, 0);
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

test('men and women keep to their own voices, and a person says hello once', (t) => {
  t.mock.method(Math, 'random', () => .1);
  for (const [female, words] of [[false, 'Hey.'], [true, 'Hello.']]) {
    const { camp, ctx } = rig(), g = town(0);
    const n = g.person(20, 56, { female, yaw: 0 });
    g.npcs.list.push(n);
    step(camp, ctx, g, 100);
    assert.deepEqual(g.said, [words]);
    n.kid = true;
  }
  const { camp, ctx } = rig(), g = town(0);
  g.npcs.list.push(g.person(20, 56, { kid: true }), g.person(21, 56, { alarmed: true }), g.person(22, 56, { state: 7 }));
  step(camp, ctx, g, 60);
  assert.equal(g.said.length, 0);
});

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
