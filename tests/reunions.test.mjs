// Finding whoever you knew before the outbreak: that every tie has a whole conversation to it, and that the quest keeps up with who has been found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REUNIONS, BONDS, reunionOf } from '../src/game/people/reunions.js';
import { stepsOf } from '../src/game/quests/queststeps.js';

test('each tie has its own reunion, all the way through', () => {
  assert.deepEqual(BONDS, ['Sibling', 'Partner', 'Childhood friend', 'Old friend']);
  const said = new Set();
  for (const [bond, R] of Object.entries(REUNIONS)) {
    assert.equal(R.turns.length, 2);
    for (const turn of R.turns) assert.ok(turn.length >= 3, bond);
    for (const [ask, reply] of [...R.turns.flat(), R.come, R.stay]) for (const s of [ask, reply]) {
      assert.ok(s.trim().length > 4 && !/[\u2014]/.test(s) && !/\{(?!(you|leader)\})/.test(s), s);
      assert.ok(reply.length < 230, reply);
    }
    for (const s of [R.open, ...R.turns.flat().map((t) => t[1])]) { assert.ok(!said.has(s), s); said.add(s); }
  }
  assert.equal(reunionOf('Neighbour'), REUNIONS['Old friend']);
});

test('the quest names everybody at once, ticks them in any order, and drops whoever is dead', () => {
  const j = { type: 'reunion', status: 'active', people: [{ name: 'Ana Reyes', bond: 'Partner' }, { name: 'Sam Cole', bond: 'Old friend', met: true }] };
  assert.deepEqual(stepsOf(j).map((s) => [s.text, s.done]), [['Find Ana Reyes, your partner', false], ['Find Sam Cole, your old friend', true]]);
  j.people[0].gone = true;
  assert.equal(stepsOf(j).length, 1);
});
