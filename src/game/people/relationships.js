import { r3 } from '../../shared/rng.js';
import { lookOf } from './people.js';

export const contactId = n => n.loreId || n.personaId;

const now = g => g.day + (g.tod || 0);

// Track time apart in game days. Good standing slows the clock by up to half.
function timeApart(g, c, at) {
  const p = g.player;
  const goodwill = Math.max(0, p.rep || 0) + Math.max(0, p.campRep?.[c.camp] || 0);
  const elapsed = Math.max(0, at - (c.agedAt ?? c.last ?? at));
  return (c.apart || 0) + elapsed / (1 + Math.min(1, goodwill / 100));
}

// Bank elapsed days at midnight so reputation changes don't rewrite the whole history.
export function ageRelationships(g) {
  const crew = new Set(g.npcs.followers.map(contactId));
  for (const c of Object.values(g.player.dlg.contacts || {})) {
    c.apart = crew.has(c.id) ? 0 : timeApart(g, c, g.day);
    c.agedAt = g.day;
  }
}

function remaining(g, c) {
  if (g.npcs?.followers?.some(n => contactId(n) === c.id)) return c.points;
  // One quiet day is free. Each 24 points doubles the time to lose half
  // the bond, and the loss accelerates as the uninterrupted absence grows.
  const days = Math.max(0, timeApart(g, c, now(g)) - 1);
  const half = 3 * 2 ** ((c.points - 6) / 24);
  return c.points * 2 ** (-((days / half) ** 2));
}

function reinforce(g, c, gain) {
  c.points = Math.min(100, remaining(g, c) + gain);
  c.apart = 0;
  c.agedAt = now(g);
}

// Keep a snapshot with the player. Residents can leave simulation range between visits.
function snapshot(g, n) {
  const id = contactId(n), dlg = g.player.dlg;
  if (!id || !dlg) return;
  const book = dlg.contacts ??= {};
  const c = book[id] ??= { id, answers: {}, points: 0 };
  Object.assign(c, { name: n.name, title: n.title, camp: n.camp, campName: n.campName,
    variant: n.variant, look: lookOf(n), personaId: n.personaId, seed: n.personaSeed,
    female: n.female, kind: n.kind, role: n.role, loreId: n.loreId,
    resident: !n.hire && !n.kid && !n.patient && !n.part && (n.kind === 'vendor' || n.kind === 'resident') });
  return c;
}

export function rememberCrew(g, n) {
  const c = snapshot(g, n);
  if (!c) return;
  g.player.dlg.met[c.id] ||= 1;
  c.formerCrew = true;
  c.bond = n.bond || c.bond;
  // Starting companions may never have opened dialogue. Dismissal can't farm trust.
  c.points = Math.max(6, c.points);
  c.apart = 0;
  c.agedAt = now(g);
}

export function meet(g, n) {
  const c = snapshot(g, n);
  if (!c) return;
  // Reopening dialogue repeatedly in one sitting shouldn't buy loyalty.
  const time = now(g);
  if (c.last == null || time - c.last >= 1 / 24) {
    reinforce(g, c, 6);
    c.last = time;
  }
  return c;
}

export function remember(g, n, topic, answer) {
  if (!topic.ask || !answer || topic.recruit || topic.hire || topic.home || topic.dismiss ||
      topic.follow || topic.job || topic.pay || topic.give || topic.scrip || topic.food) return;
  const c = meet(g,n);
  if (!c) return;
  const key = topic.id || topic.ask;
  if (!Object.hasOwn(c.answers,key)) reinforce(g, c, 10);
  c.answers[key] = { ask:topic.ask, answer };
}

export function strength(g, c) {
  const player = g.player;
  if (!c) return 0;
  const damage = Math.min(0,player.rep || 0) + Math.min(0,player.campRep?.[c.camp] || 0);
  return Math.max(0, remaining(g, c) + damage*3) / 100;
}

export function giverOf(book, job) {
  if (!book) return;
  if (job.contactId) return book[job.contactId];
  const giver = job.giver || job.leaderName;
  if (!giver) return;
  if (typeof giver === 'object') return book[giver.loreId || giver.pid];
  return Object.values(book).find(c => c.camp === job.campId && c.name === giver);
}

// Whose quest it is, for the People page: whoever asked, or for the Town Hall's own work (which nobody in particular asks for) its clerk,
// the last of them you met there if there has been more than one.
export function askerOf(book, job) {
  const asked = giverOf(book, job), hall = !job.contactId && !job.leaderName && (!job.giver || ['defended', 'patrol', 'night'].includes(job.type));
  if (asked || !book || !hall || job.plan === 'commission' || job.type === 'migrate' || job.type === 'visit') return asked;
  return Object.values(book).filter((c) => c.kind === 'clerk' && c.camp === job.campId).sort((a, b) => (b.last || 0) - (a.last || 0))[0];
}

// A quest that is over stays with whoever it was for, however it ended: 'done', 'failed' or 'left' (you walked away from it). Saved with
// the rest of what you know of them. The latest hundred each, which is more than anyone but a clerk will ever see.
const QUESTS_KEPT = 100;
export function logQuest(g, job, end, note = '') {
  job.ended = end;   // (for its box on the screen: ticked as it goes, or not)
  const c = askerOf(g.player.dlg?.contacts, job);
  if (!c) return;
  const list = c.quests ??= [], q = { id: job.id, title: String(job.title || '').replace(/^Collect pay for /, ''), end, day: g.day };
  if (job.desc) q.text = job.desc;
  if (note) q.note = note;
  if (job.favour) q.favour = job.favour;
  if (end === 'done') { if (job.reward > 0) q.pay = job.reward; if (job.bonus) q.bonus = job.bonus; }
  // A favour can be dropped and picked up again: it is the one quest, and how it ended is how it ended last.
  c.quests = [...list.filter((o) => o.id !== q.id && !(q.favour && o.favour === q.favour)), q].slice(-QUESTS_KEPT);
  return q;
}

export function rewardConnection(g, job) {
  const c = giverOf(g.player.dlg?.contacts,job);
  if (c) reinforce(g, c, 25);
}

// Grow from the player. Every square needs its inward neighbours on both axes,
// so an uneven edge can never leave a hole or a detached portrait.
export function placeContacts(entries) {
  const crew = entries.filter(e => e.crew).sort((a,b) => a.joined - b.joined);
  const others = entries.filter(e => !e.crew).sort((a,b) => b.strength - a.strength);
  const ordered = [...crew, ...others];
  const filled = new Set(), edge = new Map(), cells = [];
  function offer(x, y) {
    const key = x + ',' + y;
    if (filled.has(key) || edge.has(key)) return;
    if (x && !filled.has((x - Math.sign(x)) + ',' + y)) return;
    if (y && !filled.has(x + ',' + (y - Math.sign(y)))) return;
    edge.set(key, {key, x, y, r:Math.hypot(x,y)});
  }
  function occupy({key, x, y}) {
    filled.add(key);
    edge.delete(key);
    offer(x-1,y); offer(x+1,y); offer(x,y-1); offer(x,y+1);
  }
  occupy({key:'0,0', x:0, y:0});
  for (const e of ordered) {
    let seed = 0;
    for (const ch of e.key) seed = Math.imul(seed,31) + ch.charCodeAt(0) | 0;
    const radius = Math.sqrt(cells.length / Math.PI);
    const spread = e.crew ? 0 : Math.max(0, radius - 1.3) * 2.8 * (1 - e.strength);
    let best, score = Infinity;
    for (const cell of edge.values()) {
      const cost = cell.r - (spread + .001) * r3(cell.x,cell.y,seed);
      if (cost < score) { best = cell; score = cost; }
    }
    occupy(best);
    cells.push(best);
  }
  // Rank the final shape so the irregular edge never pushes a friend past a stranger.
  cells.sort((a,b) => a.r - b.r);
  ordered.forEach((e,i) => { e.x = cells[i].x; e.y = cells[i].y; });
  return entries;
}
