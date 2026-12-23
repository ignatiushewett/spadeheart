// A quest a step at a time, as the tracker and the quest log show it: the steps done so far, ticked, and the one you are on. The ones
// after it stay hidden until you get there, and the last is always where you are paid, or who you go back to. It is all worked out
// from the job as it stands, so a loaded save, or a guest in co-op, sees the same steps as the host. Wording that is picked at random
// is picked once, when the job is made, and kept on it as job.steps; anything without that (an old save) gets plain words instead.

import { settlingSteps } from './settling.js';

// A finished objective can still have a person to return to before the job is paid.
export const returningToNpc = j => j.status === 'done' && !!j.giver && !j.giverGone &&
  (j.payAt === 'giver' || !!j.favour);

// The opening quest, settlement by settlement: once you have introduced yourself, what the leader sends you to do, and how they put it.
export const WELCOME = {
  bryant: {
    step: 'Clear the {side} checkpoint',
    say: 'Registration is done, so now you are a resource, and resources get used. The dead are piling up against the {side} checkpoint again. Put down {need} of them, then take your chit to the Town Hall and they will pay you. After that there will be real work.',
  },
  battery: {
    step: 'Clear the {side} landing',
    say: 'Everyone on this dock pulls a rope. Yours is the {side} landing: there is a crowd of them nosing round it. Put down {need}, then see the Town Hall about your pay. Do that and I will know you are crew.',
  },
  wash: {
    step: 'Clear the {side} road for the carts',
    say: 'The Assembly does not hand out places. It asks what you can add. Today that is the {side} road, because the carts cannot get through. Put down {need} of them and the Town Hall will pay you. Then we can talk about what else you are good for.',
  },
  union: {
    step: 'Secure the {side} perimeter',
    say: 'You are not on my roster until I have seen you work. The {side} perimeter, {need} confirmed kills. Report to the Town Hall for your pay when it is done. Then you get a real assignment.',
  },
  sheep: {
    step: 'Clear the dead from the {side} fields',
    say: 'In Providence nobody eats who does not work. That is not cruelty, it is arithmetic. There are dead in the rows of the {side} fields. Put {need} of them down and the Town Hall will pay you. Then come back and be judged on something harder.',
  },
  morning: {
    step: 'Open the {side} ambulance road',
    say: 'We bring the wounded in by the {side} road, and right now we cannot. Put down {need} of them out there, then the Town Hall will pay you. And come back in one piece. I have enough patients.',
  },
  garvey: {
    step: 'Clear the {side} end of the block',
    say: 'Round here you are a neighbour when you have done something neighbourly. The {side} end of the block has dead in it again. Put down {need}, then go and see the Town Hall about your pay. After that, folk will know your face.',
  },
};
const WELCOME_ANY = {
  step: 'Clear the {side} approach',
  say: 'Then you can start by being useful. There are always a few of them outside the {side} gate. Put {need} of them down, then go to the Town Hall and they will pay you. After that, they will have real work for you.',
};
export const welcomeOf = (key) => WELCOME[key] || WELCOME_ANY;
export const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));

// ctx: camp(id) is a settlement's name, clerk(id) whoever keeps its Town Hall (or nothing), money(n) how an amount is written, clock(t)
// a time of day, cut(j) how much of the pay your companions take, and count(item) how many of something you carry. Any of them can be
// missing: the words manage without. Each step is { text, done, count, kind }: kind 'req' for the job's own steps, 'opt' for an extra
// you can skip, 'pay' for being paid once the job is done.
export function stepsOf(j, ctx = {}) {
  if (!j) return null;
  const camp = (id) => (ctx.camp && ctx.camp(id)) || 'the settlement';
  const hall = (id) => {
    const who = ctx.clerk && ctx.clerk(id);
    return who ? `${who} at the Town Hall` : `the ${camp(id).replace(/^the /i, '')} Town Hall`;
  };
  const money = (n) => (ctx.money ? ctx.money(n) : `${n} spades`);
  const cut = ctx.cut ? ctx.cut(j) : 0;
  const pay = j.reward ? ` (${money(j.reward)}${cut > 0 ? `, group\u2019s cut ${money(cut)}` : ''})` : '';
  const S = Array.isArray(j.steps) ? j.steps : [];
  const done = j.status && j.status !== 'active';
  const where = String(j.where || '').split(/,| · /)[0] || 'the place on your map';
  let all;
  // (Whoever you knew: in any order, so all of them are up at once.)
  if (j.type === 'reunion') return j.people.filter((p) => !p.gone).map((p) => ({ text: `Find ${p.name}, your ${p.bond.toLowerCase()}`, done: !!p.met, count: '', kind: 'req' }));
  // (Finding your feet: nothing in any order either.)
  if (j.type === 'settle') return settlingSteps(j, camp(j.campId));
  if (j.type === 'visit') all = [[j.leader ? `Introduce yourself to ${j.leaderName || 'whoever runs the place'}` : j.title, false]];
  else if (j.intro) {
    all = [[`Introduce yourself to ${j.leaderName || 'the leader'}`, true], [S[1] || `Clear the ${j.side || ''} approach`.replace('  ', ' '), done, `${j.got} / ${j.need}`],
      [`Collect your pay from ${hall(j.campId)}${pay}`, false]];
  } else if (j.type === 'kill' || j.type === 'fetch' || j.type === 'hold' || j.type === 'bounty') {
    const reached = !!j.reached || (j.type === 'kill' && j.got > 0) || (j.type === 'hold' && j.held > 0) || (j.type === 'bounty' && j.left < j.gang);
    const go = S[0] || (j.type === 'bounty' ? `Find ${j.boss || 'the'}${j.boss ? '\u2019s' : ''} crew` : j.type === 'fetch' ? `Find the ${j.cache || 'cache'}` : `Get to ${where}`);
    const act = S[1] || (j.type === 'kill' ? `Put down ${j.need} infected` : j.type === 'fetch' ? `Pick up the ${j.cache || 'cache'}` : j.type === 'hold' ? 'Keep the relay on the air' : `Deal with ${j.boss ? `${j.boss}\u2019s` : 'the'} crew`);
    const count = j.type === 'kill' ? `${j.got} / ${j.need}` : j.type === 'hold' ? `${Math.min(j.time, Math.floor(j.held || 0))} / ${j.time} s` : j.type === 'bounty' ? `${j.gang - j.left} / ${j.gang}` : '';
    // Asked face to face: who asked you comes first, already done (you have just spoken to them). Then the job, then anything optional, side by
    // side with whatever step you are on, and once the job itself is done, being paid: back with them, or at the Town Hall.
    if (j.ask) {
      const out = upTo([[`Talk to ${j.giver ? j.giver.name : 'them'}`, true], [go, reached || done], [act, done, count]]), x = j.extra;
      if (x) {
        const have = x.kind === 'kills' ? x.got : Math.min(x.need, ctx.count ? ctx.count(x.item) : 0), ok = !!x.paid || have >= x.need;
        out.push({ text: `${x.text} (optional, +${money(x.bonus)})`, done: ok, count: ok ? '' : `${have} / ${x.need}`, kind: 'opt' });
      }
      if (done) out.push({ text: j.payAt === 'giver' && !j.giverGone ? `Go back to ${j.giver.name}${pay}` : `Collect your pay from ${hall(j.campId)}${pay}`, done: false, kind: 'pay' });
      return out;
    }
    const last = j.favour ? `Return to ${j.giver || 'whoever asked'}` : j.type === 'fetch' ? `Bring it to ${hall(j.campId)}${pay}` : `Collect your pay from ${hall(j.campId)}${pay}`;
    all = [[go, reached || done], [act, done, count], [last, false]];
  } else if (j.type === 'migrate') {
    all = j.escort ? [[`Lead ${camp(j.fromId)}\u2019s people to ${camp(j.campId)}`, done], [`Collect your pay from ${hall(j.campId)}${pay}`, false]] : [[`Make it to ${camp(j.campId)}`, false]];
  } else if (j.type === 'courier') {
    all = [[`Be at the gate on your bike${ctx.clock && j.leave !== undefined ? ` by ${ctx.clock(j.leave)}` : ''}`, !!j.riding || done], [`Ride with the couriers to ${camp(j.toId)}${pay}`, done]];
  } else if (j.type === 'defended') all = [[`Collect your pay${j.op ? ` for Operation ${j.op}` : ''} from ${hall(j.campId)}${pay}`, false]];
  else return null;
  return upTo(all);
}

// Everything ticked so far, then the first one that is not. Nothing past it.
function upTo(all) {
  const out = [];
  for (const [text, ok, count] of all) {
    out.push({ text, done: !!ok, count: ok ? '' : count || '', kind: 'req' });
    if (!ok) break;
  }
  return out;
}

// A patrol or a night-shift contract, a day or a night at a time: what to do today, plainly, and when by. Its days are the squares in the
// box's head, so the steps are only about today. Besides what stepsOf takes, ctx has onShift(j), and the contract's hours and length:
// days, nights, patrolStart, nightStart, nightLen.
export function contractSteps(j, ctx = {}) {
  if (!j || (j.type !== 'patrol' && j.type !== 'night')) return null;
  const at = (t) => (ctx.clock && t !== undefined ? ` at ${ctx.clock(t)}` : ''), by = (t) => (ctx.clock && t !== undefined ? ` by ${ctx.clock(t)}` : '');
  const money = (n) => (ctx.money ? ctx.money(n) : `${n} spades`);
  const who = ctx.clerk && ctx.clerk(j.campId), camp = (ctx.camp && ctx.camp(j.campId)) || 'the settlement';
  const hall = who ? `${who} at the Town Hall` : `the ${camp.replace(/^the /i, '')} Town Hall`;
  let all;
  if (j.status !== 'active') {
    all = [[j.type === 'patrol' ? `Walk the round ${ctx.days || 3} days running` : `Hold the wall ${ctx.nights || 3} nights running`, true],
      [`Collect your pay from ${hall} (${money(j.reward ?? j.earned ?? 0)})`, false]];
  } else if (j.type === 'patrol') {
    const posts = j.posts || [];
    if (j.waiting) all = [[`Be ready to walk the round${at(ctx.patrolStart)}`, false]];
    else if (j.walked) all = [[`Check all ${posts.length} corners of the wall`, true], [`Rest until the next round${at(ctx.patrolStart)}`, false]];
    else all = posts.map((p, i) => [`Check the ${String(p.name).toLowerCase()}`, i < j.next, `Corner ${i + 1} of ${posts.length}${by(ctx.patrolStart)}`]);
  } else if (j.shiftDone) all = [[`Put down ${j.quota} infected near the walls`, true], [`Rest until the next shift${at(ctx.nightStart)}`, false]];
  else if (ctx.onShift && ctx.onShift(j)) all = [[`Put down ${j.quota} infected near the walls`, false, `${j.shiftKills} / ${j.quota}${by(ctx.nightStart + ctx.nightLen)}`]];
  else all = [[`Be at the wall for the night shift${at(ctx.nightStart)}`, false]];
  return upTo(all);
}

// The colours down the side of the quest boxes: a few that sit well with the rest of the HUD (amber, teal, blue, olive, rust and sand),
// all as bright as each other, and nothing pink or purple. Each quest keeps the one it was given (job.hue), which is one nobody else on
// the list has, if there is one free; a quest that never got one goes by its number.
export const SIDE_COLOURS = ['#e9c46a', '#5db8a6', '#6ea6cf', '#9fc26a', '#e38b4f', '#cdb68c'];
export const sideColour = (j) => SIDE_COLOURS[(j && j.hue !== undefined ? j.hue : (j && j.id) || 0) % SIDE_COLOURS.length];
// The first colour none of the others has; the least used, if all are taken.
export function freeHue(others) {
  const used = SIDE_COLOURS.map((_, k) => others.filter((o) => o && o.hue === k).length);
  return used.indexOf(Math.min(...used));
}
