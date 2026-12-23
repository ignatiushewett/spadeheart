import test from 'node:test';
import assert from 'node:assert/strict';
import { stepsOf, WELCOME, welcomeOf } from '../src/game/quests/queststeps.js';
import { jobText } from '../src/game/quests/jobtext.js';

const ctx = { camp: (id) => ['B.S.R.C.', 'The Docks'][id], clerk: (id) => (id === 0 ? 'Marta' : ''), money: (n) => `$${n}` };
const texts = (j) => stepsOf(j, ctx).map((s) => `${s.done ? '[x]' : '[ ]'} ${s.text}`);
// Ticked ones, then exactly one that is not: never anything past the step you are on.
const shape = (steps) => steps.every((s, i) => s.done === (i < steps.length - 1));

test('the opening quest: introduce yourself, then the leader\'s job, then the pay', () => {
  const visit = { type: 'visit', leader: true, leaderName: 'Odalys Reyes', campId: 0, status: 'active', title: 'Welcome to B.S.R.C.' };
  assert.deepEqual(texts(visit), ['[ ] Introduce yourself to Odalys Reyes']);
  const job = { type: 'kill', intro: true, leaderName: 'Odalys Reyes', campId: 0, status: 'active', got: 4, need: 15, reward: 50, side: 'north',
    steps: ['Introduce yourself to Odalys Reyes', 'Clear the north checkpoint'] };
  assert.deepEqual(texts(job), ['[x] Introduce yourself to Odalys Reyes', '[ ] Clear the north checkpoint']);
  assert.equal(stepsOf(job, ctx)[1].count, '4 / 15');
  job.got = 15; job.status = 'done';
  assert.deepEqual(texts(job), ['[x] Introduce yourself to Odalys Reyes', '[x] Clear the north checkpoint', '[ ] Collect your pay from Marta at the Town Hall ($50)']);
  assert.equal(stepsOf(job, ctx)[1].count, '', 'no count once it is done');
});

test('every settlement has its own words for the leader\'s job, and the step names the gate', () => {
  for (const key of ['bryant', 'battery', 'wash', 'union', 'sheep', 'morning', 'garvey']) {
    const w = welcomeOf(key);
    assert.equal(w, WELCOME[key]);
    assert.match(w.step, /\{side\}/);
    assert.match(w.say, /\{side\}/);
    assert.match(w.say, /\{need\}/);
  }
  assert.equal(new Set(Object.values(WELCOME).map((w) => w.step)).size, 7);
  assert.ok(welcomeOf('nowhere').step, 'and something for anywhere else');
});

test('a commission: get there, do it, then be paid; the next step only once this one is done', () => {
  for (const [type, more, count] of [['kill', { got: 0, need: 20 }, '0 / 20'], ['fetch', { cache: 'insulin' }, ''], ['hold', { held: 0, time: 40 }, '0 / 40 s'], ['bounty', { gang: 4, left: 4, boss: 'Tamsin', spawned: true }, '0 / 4']]) {
    const j = { type, campId: 1, status: 'active', reward: 120, where: 'Kingsway & 4th, Flatbush', steps: ['Get there', 'Do it'], ...more };
    assert.deepEqual(texts(j), ['[ ] Get there']);
    j.reached = true;
    assert.deepEqual(texts(j), ['[x] Get there', '[ ] Do it']);
    assert.equal(stepsOf(j, ctx)[1].count, count);
    j.status = 'done';
    const s = stepsOf(j, ctx);
    assert.equal(s.length, 3);
    assert.ok(shape(s));
    assert.equal(s[2].text, type === 'fetch' ? 'Bring it to the Docks Town Hall ($120)' : 'Collect your pay from the Docks Town Hall ($120)');
  }
});

test('progress made out there ticks the first step even before you are counted as there', () => {
  assert.equal(stepsOf({ type: 'kill', status: 'active', got: 3, need: 10, campId: 0 }, ctx).length, 2);
  assert.equal(stepsOf({ type: 'hold', status: 'active', held: 2, time: 40, campId: 0 }, ctx).length, 2);
  assert.equal(stepsOf({ type: 'bounty', status: 'active', gang: 3, left: 2, campId: 0 }, ctx).length, 2);
  assert.equal(stepsOf({ type: 'fetch', status: 'active', campId: 0 }, ctx).length, 1);
});

test('the group\'s cut is on the pay step, when there is one', () => {
  const j = { type: 'kill', campId: 0, status: 'done', reward: 120, got: 9, need: 9, reached: true };
  assert.equal(stepsOf(j, { ...ctx, cut: () => 30 }).at(-1).text, 'Collect your pay from Marta at the Town Hall ($120, group\u2019s cut $30)');
  assert.equal(stepsOf(j, { ...ctx, cut: () => 0 }).at(-1).text, 'Collect your pay from Marta at the Town Hall ($120)');
});

test('a favour ends with going back to whoever asked, not the Town Hall', () => {
  const j = { type: 'fetch', favour: 'bryant_cable', giver: 'Rosa Diaz', campId: 0, status: 'done', reward: 340, reached: true, steps: ['Follow the route', 'Recover the box'] };
  assert.deepEqual(texts(j), ['[x] Follow the route', '[x] Recover the box', '[ ] Return to Rosa Diaz']);
});

test('jobs from an old save, with no steps written on them, still read', () => {
  const s = stepsOf({ type: 'kill', status: 'active', got: 0, need: 12, campId: 0, where: 'Kingsway & 4th, Flatbush', reached: true }, {});
  assert.deepEqual(s.map((x) => x.text), ['Get to Kingsway & 4th', 'Put down 12 infected']);
  assert.ok(s.every((x) => !/undefined|\{/.test(x.text)));
});

test('the other kinds of work: an escort, a courier run, money owed for an operation; contracts keep their own box', () => {
  assert.deepEqual(texts({ type: 'migrate', escort: true, campId: 1, fromId: 0, status: 'active', reward: 90 }), ['[ ] Lead B.S.R.C.\u2019s people to The Docks']);
  assert.deepEqual(texts({ type: 'courier', campId: 0, toId: 1, status: 'active', riding: true, reward: 60 }), ['[x] Be at the gate on your bike', '[ ] Ride with the couriers to The Docks ($60)']);
  assert.deepEqual(texts({ type: 'defended', campId: 0, status: 'done', reward: 300, op: 'Anvil' }), ['[ ] Collect your pay for Operation Anvil from Marta at the Town Hall ($300)']);
  for (const type of ['patrol', 'night', 'defend']) assert.equal(stepsOf({ type, status: 'active' }, ctx), null);
});

test('a commission\'s name says what it is and where or what, and its steps are filled in', () => {
  let s = 7;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const seen = { kill: new Set(), fetch: new Set(), hold: new Set(), bounty: new Set() };
  for (let i = 0; i < 400; i++) for (const type of Object.keys(seen)) for (const street of ['Kingsway', '']) {
    const t = jobText({ r, type, street, area: 'Flatbush', place: street ? 'Kingsway & 4th' : 'Flatbush', dir: 'north', camp: 'B.S.R.C', campName: 'B.S.R.C.', poster: 'Ruth', n: 14, gang: 4, boss: 'Tamsin', time: 40 });
    assert.ok(!/B\.S\.R\.C(?!\.)/.test(t.title), t.title);
    assert.ok(t.title.length <= 32, t.title);
    assert.match(t.title, type === 'fetch' ? /./ : /Kingsway|Flatbush|north|B\.S\.R\.C\.|Tamsin/, t.title);
    assert.equal(t.steps.length, 2);
    for (const x of [t.title, ...t.steps]) assert.ok(!/\{|undefined|  /.test(x), x);
    seen[type].add(t.title.replace(/Kingsway|Flatbush|north|B\.S\.R\.C\.|Tamsin/g, '_'));
  }
  for (const [type, names] of Object.entries(seen)) assert.ok(names.size >= 5, `${type}: only ${names.size} kinds of name`);
});

test('a patrol contract: today\'s corners one at a time, then rest until the next round, then the pay', async () => {
  const { contractSteps } = await import('../src/game/quests/queststeps.js');
  const c = { ...ctx, clock: (t) => (t === 5 / 24 ? '5:00 AM' : t === .875 ? '9:00 PM' : '5:00 AM'), days: 3, nights: 3, patrolStart: 5 / 24, nightStart: .875, nightLen: 1 / 3 };
  const posts = ['North-west corner', 'North-east corner', 'South-east corner', 'South-west corner'].map((name) => ({ name }));
  const j = { type: 'patrol', campId: 0, status: 'active', posts, next: 0, waiting: true, walked: false, streak: 0, earned: 0 };
  assert.deepEqual(texts2(contractSteps(j, c)), ['[ ] Be ready to walk the round at 5:00 AM']);
  j.waiting = false; j.next = 2;
  const s = contractSteps(j, c);
  assert.deepEqual(texts2(s), ['[x] Check the north-west corner', '[x] Check the north-east corner', '[ ] Check the south-east corner']);
  assert.equal(s[2].count, 'Corner 3 of 4 by 5:00 AM');
  j.walked = true; j.next = 0;
  assert.deepEqual(texts2(contractSteps(j, c)), ['[x] Check all 4 corners of the wall', '[ ] Rest until the next round at 5:00 AM']);
  Object.assign(j, { status: 'done', reward: 345 });
  assert.deepEqual(texts2(contractSteps(j, c)), ['[x] Walk the round 3 days running', '[ ] Collect your pay from Marta at the Town Hall ($345)']);
});

test('a night-shift contract: be at the wall, the night\'s quota with its count under it, then rest', async () => {
  const { contractSteps } = await import('../src/game/quests/queststeps.js');
  let on = false;
  const c = { ...ctx, clock: (t) => (t === .875 ? '9:00 PM' : '5:00 AM'), onShift: () => on, nights: 3, nightStart: .875, nightLen: 1 / 3 };
  const j = { type: 'night', campId: 1, status: 'active', quota: 40, shiftKills: 12, shiftDone: false, streak: 1, earned: 115 };
  assert.deepEqual(texts2(contractSteps(j, c)), ['[ ] Be at the wall for the night shift at 9:00 PM']);
  on = true;
  const s = contractSteps(j, c);
  assert.deepEqual(texts2(s), ['[ ] Put down 40 infected near the walls']);
  assert.equal(s[0].count, '12 / 40 by 5:00 AM');
  j.shiftDone = true;
  assert.deepEqual(texts2(contractSteps(j, c)), ['[x] Put down 40 infected near the walls', '[ ] Rest until the next shift at 9:00 PM']);
  assert.equal(contractSteps({ type: 'kill' }, c), null);
});

const texts2 = (steps) => steps.map((s) => `${s.done ? '[x]' : '[ ]'} ${s.text}`);

test('each quest gets a colour of its own from a set with nothing pink or purple in it', async () => {
  const { SIDE_COLOURS, sideColour, freeHue } = await import('../src/game/quests/queststeps.js');
  const hue = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  for (const c of SIDE_COLOURS) assert.ok(!(hue(c) > 260 && hue(c) < 345), `${c} is pink or purple`);
  assert.equal(freeHue([{ hue: 0 }, { hue: 1 }, { hue: 3 }]), 2);
  assert.equal(freeHue(SIDE_COLOURS.map((_, k) => ({ hue: k })).concat([{ hue: 0 }])), 1, 'all taken: the least used');
  assert.equal(sideColour({ hue: 2 }), SIDE_COLOURS[2]);
  assert.ok(SIDE_COLOURS.includes(sideColour({ id: 17 })), 'one with no colour given goes by its number');
});

test('asked face to face: talk to them is done at once, the extra sits above being paid, and paid only once the job is done', () => {
  const j = { type: 'fetch', ask: 'medicine', campId: 0, status: 'active', reward: 100, payAt: 'giver', giver: { name: 'Ellie Ward', pid: 'p:1:Ellie' },
    steps: ['Find the pharmacy at Ash Ave', 'Take the antibiotics'], extra: { kind: 'bring', item: 'bandage', need: 2, text: 'Bring two bandages as well', bonus: 30, got: 0 } };
  let held = 0;
  const c = { ...ctx, count: () => held };
  const kinds = (s) => s.map((x) => `${x.kind}${x.done ? '+' : '-'}`).join(' ');
  let s = stepsOf(j, c);
  assert.deepEqual(s.map((x) => x.text), ['Talk to Ellie Ward', 'Find the pharmacy at Ash Ave', 'Bring two bandages as well (optional, +$30)']);
  assert.equal(kinds(s), 'req+ req- opt-');
  assert.equal(s[2].count, '0 / 2');
  held = 2; j.reached = true;
  s = stepsOf(j, c);
  assert.equal(kinds(s), 'req+ req+ req- opt+', 'the extra done alongside, before the job is');
  j.status = 'done';
  s = stepsOf(j, c);
  assert.equal(kinds(s), 'req+ req+ req+ opt+ pay-');
  assert.equal(s.at(-1).text, 'Go back to Ellie Ward ($100)');
  j.giverGone = true;
  assert.equal(stepsOf(j, c).at(-1).text, 'Collect your pay from Marta at the Town Hall ($100)', 'if they are gone, the Town Hall settles it');
});

test('every request reads, whoever asks: a title that says what it is, their words, two steps, nothing left unfilled', async () => {
  const { REQUESTS, requestText, requestKind, STALL } = await import('../src/game/quests/requests.js');
  let s = 11;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const people = [{ kind: 'vendor', role: 'general' }, { kind: 'vendor', role: 'medic' }, { kind: 'resident', task: { kind: 'farm' } }, { kind: 'resident', patient: {} }, { kind: 'resident' }];
  const seen = new Set();
  for (let i = 0; i < 300; i++) for (const n of people) {
    const kind = requestKind(n, r, 60);   // (as somebody they trust, who is told everything)
    if (n.kind === 'vendor') assert.ok(kind === 'restock' || kind === 'thieves');
    if (n.patient) assert.equal(kind, 'medicine');
    seen.add(kind);
    const t = requestText({ r, kind, first: 'Ellie', role: n.role, place: 'Ash Ave & 3rd', area: 'Millrace', dir: 'north', boss: 'Wire', gang: 4, n: 12 }, n);
    for (const x of [t.title, t.say, ...t.steps, t.extra ? t.extra.text : '']) assert.ok(!/\{|\}|undefined|  /.test(x), `${kind}: ${x}`);
    assert.ok(t.title.length <= 34, t.title);
    assert.equal(t.payAt, REQUESTS[kind].payAt);
    assert.ok(/^[A-Z]/.test(t.title) && !/\.$/.test(t.title), `${kind}: a name, not a sentence: ${t.title}`);
    seen.add(`${kind}:${t.title}`);
  }
  for (const k of Object.keys(REQUESTS)) assert.ok(seen.has(k), `${k} turns up`);
  for (const k of Object.keys(REQUESTS)) assert.ok([...seen].filter((x) => x.startsWith(`${k}:`)).length >= 4, `${k} has a few names`);
});

test('finding your feet: everything up at once, in any order, and the job last', async () => {
  const { SETTLING, TRY, settled, settlingSay } = await import('../src/game/quests/settling.js');
  const j = { type: 'settle', campId: 1, status: 'active', people: 4, places: 4, met: [], seen: [], tried: {}, hired: false };
  assert.deepEqual(texts(j), ['[ ] Meet some of the people in The Docks', '[ ] See what there is here', ...Object.values(TRY).map((t) => `[ ] ${t} (optional)`)]);
  // Places before people, and something optional on the way.
  j.seen = ['bar', 'clinic', 'arms', 'well']; j.tried.trade = true; j.met = ['a'];
  assert.deepEqual(stepsOf(j, ctx).map((s) => [s.done, s.count]).slice(0, 3), [[false, '1 / 4'], [true, ''], [true, '']]);
  assert.equal(texts(j).some((t) => /needs a hand/.test(t)), false, 'the job waits for the rest');
  j.met = ['a', 'b', 'c', 'd'];
  assert.equal(texts(j)[2], '[ ] Find somebody who needs a hand, and take the job');
  assert.equal(settled(j), false);
  j.hired = true;
  assert.equal(settled(j), true, 'and nothing optional is needed for it');
  // A job taken on early counts, and does not end it by itself.
  const early = { ...j, met: [], seen: [] };
  assert.equal(settled(early), false);
  assert.equal(texts(early)[2], '[x] Find somebody who needs a hand, and take the job');
  assert.equal(new Set(['bryant', 'battery', 'wash', 'union', 'sheep', 'morning', 'garvey', 'nowhere'].map(settlingSay)).size, 8);
  assert.ok(SETTLING.title);
});

test('there is enough to come across in every settlement, wherever you start', async () => {
  globalThis.self ??= globalThis;
  const { buildLayout } = await import('../src/shared/layout.js');
  const { PLACES, STALLS, SETTLING, placeAt } = await import('../src/game/quests/settling.js');
  for (const c of buildLayout(1609, { newProvidence: true }).camps) {
    const kinds = new Set([...c.parts.map((p) => p.t).filter((t) => PLACES[t]), ...c.vendors.map((v) => v.role).filter((r) => STALLS[r])]);
    assert.ok(kinds.size >= SETTLING.places + 3, `${c.name}: ${[...kinds]}`);
    const p = c.parts.find((q) => q.t === 'clinic');
    assert.equal(placeAt(c, (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2), 'clinic', c.name);
    assert.notEqual(placeAt(c, (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2, ['clinic']), 'clinic');
  }
});

test('nobody asks you to go after raiders until they trust you', async () => {
  const { requestKind, BOUNTY_STANDING } = await import('../src/game/quests/requests.js');
  const { standingName } = await import('../src/game/people/dialogue.js');
  const trader = { kind: 'vendor', role: 'food' };
  for (let i = 0; i < 100; i++) assert.equal(requestKind(trader, () => i / 100, BOUNTY_STANDING - 1), 'restock');
  assert.equal(requestKind(trader, () => .9, BOUNTY_STANDING), 'thieves');
  assert.equal(standingName(BOUNTY_STANDING), 'Trusted');
  // Where you begin at home, the leader's job, finding your feet with everything tried, and the job that ends it: still not enough.
  const { SETTLING, TRY } = await import('../src/game/quests/settling.js');
  assert.ok(10 + 6 + SETTLING.standing + Object.keys(TRY).length + 6 < BOUNTY_STANDING);
});
