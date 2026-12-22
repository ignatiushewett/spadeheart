import test from 'node:test';
import assert from 'node:assert/strict';
import { NPCs } from '../src/game/people/npcs.js';
import { Dialogue } from '../src/game/people/dialogue.js';
import { civilianPhase, localExchange } from '../src/game/camps/camplife.js';
import { CAMP_TALK, CONVERSATIONS } from '../src/game/camps/camplore.js';

test('talk prompts reveal names per player after dialogue, except for leaders', () => {
  const ai = scene();
  const saved = [{ name: 'Lee Bell', personaSeed: 712, hp: 100 }];
  ai.followersFromSave(saved);
  const n = ai.followers[0], player = { dlg: { met: {} } }, guest = { dlg: { met: {} } };
  const dialogue = new Dialogue({ player });
  n.kind = 'wanderer';
  assert.equal(n.promptLabel(player), 'Talk');
  dialogue.greeting(n);
  assert.equal(n.promptLabel(player), 'Talk to Lee Bell');
  assert.equal(n.promptLabel(guest), 'Talk');
  ai.followersFromSave(saved);
  assert.equal(ai.followers[0].promptLabel(player), 'Talk to Lee Bell');
  n.loreId = 'testMerchant';
  n.role = 'arms';
  assert.equal(n.promptLabel(player), 'Talk');
  dialogue.greeting(n);
  assert.equal(n.promptLabel(player), 'Trade with Lee Bell');
  n.role = null;
  n.kind = 'boss';
  assert.equal(n.promptLabel(guest), 'Talk to Lee Bell');
});

function resident(kind, x = 0) {
  return { name: 'Lee Bell', camp: 0, kind: 'resident', x, y: 0, z: 0, phase: 0, variant: 0,
    arrived: true, task: { kind, poi: { yaw: .2 }, t: 20 } };
}

function scene(...list) {
  const camp = { id: 0, faction: [1, 1, 1], gates: [], poiBy: {} };
  const game = { actors: {}, layout: { camps: [camp] }, campSim: { state: [{ inside: 0 }] },
    director: { strength: () => 1 }, player: { x: 0, z: 0 }, time: 0, tod: .5,
    world: { los: () => true }, weather: { rain: 0 }, ui: { floatSay() {} } };
  const ai = new NPCs(game);
  ai.list = list;
  ai.crewT = 999;
  return ai;
}

test('day shift fills a vacant teaching spot and addresses a seated pupil', () => {
  const teacher = resident('work'), child = resident('class', 2);
  child.kid = true;
  child.state = 5;
  const ai = scene(teacher, child), camp = ai.g.layout.camps[0];
  ai.hunting = () => false;
  ai.scheduleKind = () => 'work';
  camp.poiBy.teach = [{ kind: 'teach', x: 0, z: 0, yaw: 0 }];
  ai.startTask(teacher, camp, true);
  assert.equal(teacher.task.kind, 'teach');
  assert.equal(teacher.task.poi.by, teacher);
  ai.updateChatter(2);
  assert.deepEqual(ai.convos[0].people, [teacher, child]);
  ai.updateChatter(.5);
  assert.equal(child.turn.pose, 1);
  assert.equal(child.state, 5);
  assert.ok(civilianPhase(child, child.turn.start + .4, 0) < -1);
  teacher.threat = true;
  ai.updateChatter(.1);
  assert.equal(ai.convos.length, 0);
  assert.equal(child.inConvo, false);
  assert.equal(teacher.turn, null);
});

test('walls block casual conversations', () => {
  const ai = scene(resident('farm'), resident('stand', 2));
  ai.g.world.los = () => false;
  ai.updateChatter(2);
  assert.equal(ai.convos.length, 0);
});

test('short exchanges release participants and never reserve bystanders', () => {
  const a = resident('warm'), b = resident('sit', 2), c = resident('work', 3);
  const ai = scene(a, b, c), heard = [];
  ai.g.ui.floatSay = (who, line) => heard.push([who, line]);
  ai.chatT = 99;
  ai.beginChat(ai.list, ['Hi, {name}.', 'Morning.']);
  assert.ok(!c.inConvo);
  for (let i = 0; i < 3; i++) { ai.g.time += 5; ai.updateChatter(5); }
  assert.deepEqual(heard, [[a, 'Hi, Lee.'], [b, 'Morning.']]);
  assert.ok(!a.inConvo && !b.inConvo && a.chatAfter > ai.g.time);
  assert.equal(a.yaw, a.task.poi.yaw);
});

test('stall exchanges belong to the right seller and shelter needs two people under cover', () => {
  const a = resident('browse'), b = resident('stand', 2), g = scene(a, b).g;
  b.kind = 'vendor';
  a.stall = {};
  assert.equal(localExchange(a, b, g), null);
  b.stall = a.stall;
  assert.ok(localExchange(a, b, g));
  b.kind = 'resident';
  a.task.kind = 'sit';
  g.weather.rain = .6;
  a.underRoof = true;
  assert.equal(localExchange(a, b, g), null);
  b.underRoof = true;
  assert.ok(localExchange(a, b, g));
});

test('a cold fire stops hand warming and walking restores stride', () => {
  const n = resident('warm');
  n.task.poi.fire = { out: false };
  assert.equal(Math.trunc(civilianPhase(n, 2, 0)), -4);
  n.task.poi.fire.out = true;
  assert.equal(civilianPhase(n, 2, 0), n.phase);
  n.task.kind = 'browse';
  assert.equal(Math.trunc(civilianPhase(n, 2, 0)), -3);
  n.arrived = false;
  assert.equal(civilianPhase(n, 2, 0), n.phase);
});

test('all settlements and daily topics play a full rotation, even over long sessions', () => {
  const ai = scene();
  const seen = new Set();
  for (const pool of [...Object.values(CAMP_TALK), ...Object.values(CONVERSATIONS)]) {
    for (let i = 0; i < pool.length; i++) {
      const lines = ai.nextExchange(pool);
      assert.ok(lines?.length >= 2 && lines.every(s => typeof s === 'string' && s.trim()));
      const text = lines.join('|');
      assert.ok(!seen.has(text), text);
      seen.add(text);
      ai.g.time += 45;
    }
  }
  // Every exchange there is. The abandoned sites, Tompkins and Tryon, have nobody left to talk: their 4 talks and 10 stories each went.
  assert.ok(seen.size >= 406);
});

test('a long stay beside one pair uses local stories and general talk before repeating', () => {
  const a = resident('stand'), b = resident('talk', 2);
  a.campKey = b.campKey = 'battery';
  const ai = scene(a, b), seen = new Set();
  const total = CONVERSATIONS.general.length + CAMP_TALK.battery.length;
  for (let i = 0; i < total; i++) {
    ai.g.time += 35;
    ai.updateChatter(2);
    const lines = ai.convos[0]?.lines;
    assert.ok(lines && !seen.has(lines));
    seen.add(lines);
    ai.endChat(0);
  }
  assert.equal(seen.size, total);
});

test('short topics stay quiet for 25 minutes after use', () => {
  const ai = scene(), pool = CAMP_TALK.morning;
  for (let i = 0; i < pool.length; i++) assert.ok(ai.nextExchange(pool));
  ai.g.time = 1499;
  assert.equal(ai.nextExchange(pool), null);
  ai.g.time++;
  assert.ok(ai.nextExchange(pool));
});
