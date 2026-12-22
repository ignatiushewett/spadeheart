// What people know of the world is what is near them. The places in what they say come from the map around where they live, the
// settlements a day's walk off, and not from a list of cities: {near} is the nearest settlement still standing, {near2} the next,
// {here} their own, {neardir} which way the nearest lies. And what they have heard of those places is what is really going on there.

const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

// The other settlements by distance from where someone lives (or stands, if they live nowhere), nearest first.
export function nearby(g, n) {
  const camps = g.layout && g.layout.camps;
  if (!camps) return [];
  const home = n && n.camp != null ? camps[n.camp] : null;
  const ox = home ? home.cx : n ? n.x : g.player.x, oz = home ? home.cz : n ? n.z : g.player.z;
  const sim = g.campSim;
  return camps.filter((c) => c !== home).map((c) => {
    const dx = c.cx - ox, dz = c.cz - oz;
    return { c, s: sim && sim.state[c.id], d: Math.hypot(dx, dz), dir: DIRS[Math.round(Math.atan2(dx, -dz) / (Math.PI / 4) + 8) % 8] };
  }).sort((a, b) => a.d - b.d);
}

export function fillPlaces(g, text, n) {
  if (!text || text.indexOf('{') < 0) return text;
  let near;
  const list = () => near || (near = nearby(g, n));
  const live = () => list().filter((o) => !o.s || o.s.status !== 'overrun');
  return text.replace(/\{(near2?|neardir|here)\}/g, (m, k) => {
    if (k === 'here') { const c = n && n.camp != null ? g.layout.camps[n.camp] : null; return c ? c.name : 'here'; }
    const l = live(), o = k === 'near2' ? l[1] || l[0] : l[0];
    if (!o) return k === 'neardir' ? 'up the road' : 'the next wall over';
    return k === 'neardir' ? o.dir : o.c.name;
  });
}

const pick = (a) => a[Math.floor(Math.random() * a.length)];

// What has come in by word of mouth about the places nearest: a fall, a raid, a wall in pieces, a settlement short of rounds, or
// nothing much, which is news too. Null if there is nowhere near to talk about.
export function wordFrom(g, n) {
  const l = nearby(g, n).filter((o) => o.s).slice(0, 2);
  if (!l.length) return null;
  const o = pick(l), s = o.s, x = o.c.name, d = o.dir;
  if (s.status === 'overrun') return pick([
    `Nobody has heard from ${x} since it went. Some of theirs made it here. They do not talk about it.`,
    `I knew people at ${x}. I keep thinking I will see them come up the road.`,
    `You can still see the smoke from ${x} some mornings, off to the ${d}.`,
  ]);
  if (s.status === 'resettling') return pick([
    `They are going back into ${x}. Clearing it room by room. I would not.`,
    `${x} is being lived in again. Barely. Somebody has to be first.`,
  ]);
  if (s.raid) return pick([
    `There is shooting over at ${x}. Not the dead. People.`,
    `Raiders are at ${x}, the radio says. Masks and trucks. They want the stores.`,
  ]);
  if (s.breaches && s.breaches.length) return pick([
    `${x} has a hole in its wall. They are holding it with bodies until they can fill it.`,
    `Word from ${x} is bad. The wall is open on one side.`,
  ]);
  if (s.wall < 70) return pick([
    `${x} took a beating. They are patching the wall with car doors.`,
    `Somebody came over from ${x} for nails. Every nail we had.`,
  ]);
  if (s.ammo < 45) return pick([
    `${x} is trading anything for rounds. They are counting them out by hand.`,
    `If you are going ${d}, take ammunition. ${x} will pay for it in tins.`,
  ]);
  return pick([
    `A trader came in from ${x} this morning. Says it is quiet out there. Says it like he does not believe it.`,
    `${x} is holding. That is all anybody says about anywhere now.`,
    `My cousin is at ${x}, off to the ${d}. We swap notes through the traders. Mostly about the weather.`,
    `They had a wedding at ${x} last week. Somebody walked the cake over. Most of it got there.`,
    `The road ${d} to ${x} is open, if you keep off it at night.`,
  ]);
}
