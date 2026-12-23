// The new Providence, on trial: the settlement as it was worked out in the Mercer walkthrough, its buildings stood on the plots, gates and
// lanes it already has (see settlements.js).
//   refit  goes over the finished plan: spreads the southern rows, marks the parts that are rebuilt or added to, and moves the people's
//          places to suit the new rooms
//   BUILD  puts one of them in the world
// What all the new settlements have in common is here too; what is the others' own is in refuge.js, carver.js and outposts.js.
// Heights here count from the floor: y 0 is the floor itself, y 1 the first row above it.
import { STREET_Y } from './constants.js';
import { M } from './materials.js';
import { h2 } from './rng.js';
import { barTop, blackboard, boards, board, bottles, cabinetry, carEnd, carRoof, chair, chairSeat, coping, drape, gateName, handTools, joinery, linen, notice, noticeWidth, painted, pillars, plankEdge, produce, rollDoor, runner, sash, steelCase, stock, tabletop, tools, wheel, worktop } from './finishes.js';

const G0 = STREET_Y - 1;
// Rebuilt from the ground up, and how high each is. Everything not here or below (the wall, yards, fires, flags) keeps the game's own look.
const REBUILT = { stall: 7, commons: 17, bar: 13, cabin: 8, shack: 8, mechyard: 7, greenhouse: 10, workshop: 9, table: 5, school: 6, gatesign: 0, wallface: 0 };
// The game's own, with something changed on it once it is built: a new top on a tower, new beds in a tent.
const ADDED = new Set(['bonfire', 'tower', 'clinic', 'tent', 'bunk', 'shelter', 'garden', 'crops', 'lights', 'flood']);
const HOMES = ['cabin', 'shack', 'tent', 'bunk', 'shelter', 'rowhouse', 'trailer', 'stack', 'stable', 'lifeboat', 'hut', 'bunker', 'ambulance'];
// Every bed is two blocks by four. How far down one from its head the feet of whoever lies in it come: clear of the wall, with the head
// still on the pillow.
export const LIE = 3.3;
const frontOf = (p) => (p.t === 'hallchurch' ? 'E' : p.t === 'commons' ? { W: 'E', E: 'W', N: 'S', S: 'N' }[p.side] : p.t === 'table' ? (p.turned ? 'E' : 'S') : p.face || (p.fz ? 'N' : 'S'));

// A plot in its own terms: x along the front from the left as you stand inside looking out, z from the back wall out to the lane.
export function frame(p) {
  const W = p.x1 - p.x0 + 1, D = p.z1 - p.z0 + 1, turn = 'SENW'.indexOf(frontOf(p)), swapped = turn % 2;
  const w = swapped ? D : W, d = swapped ? W : D;
  // The mechanic's yard can be laid out the other way about, to keep its fence to the outside.
  const flip = p.t === 'mechyard' && !!p.fx !== (turn === 2);
  const at = (x, z) => { if (flip) x = w - x; return [[p.x0 + x, p.z0 + z], [p.x0 + z, p.z0 + D - x], [p.x0 + W - x, p.z0 + D - z], [p.x0 + W - z, p.z0 + x]][turn]; };
  const yaw = (dx, dz) => { if (flip) dx = -dx; const [a, b] = [[dx, dz], [dz, -dx], [-dx, -dz], [-dz, dx]][turn]; return Math.atan2(a, b); };
  // A stretch a by b from (x, z), as its near corner in the world and its size there.
  const rect = (x, z, a, b) => { const [i, j] = at(x, z), [u, v] = at(x + a, z + b); return [Math.min(i, u), Math.min(j, v), swapped ? b : a, swapped ? a : b]; };
  return { w, d, turn, swapped, flip, at, yaw, rect };
}

// The sizes a house works out for itself from its plot.
function homePlan(p) {
  const { w, d } = frame(p), variant = p.variant;
  return { variant, end: d - (variant === 1 && d >= 10 ? 3 : 2), entry: w % 2 ? 3 : 2, mirror: variant === 2 && w >= 9 };
}

// --- The plan --------------------------------------------------------------------------------------------------------------------
// How far south a plot goes to let the southern rows out into the strip inside the wall: each row a little further than the one before.
function drift(p, oz) {
  const z = p.z0 - oz;
  if (z < 163 || z >= 230) return 0;
  if (p.t === 'crops') return 7;
  if (p.t === 'mechyard' || p.t === 'wreck') return 5;
  if (p.t === 'lights' || p.t === 'stall') return z >= 207 ? 9 : z >= 196 ? 6 : z >= 185 ? 3 : 0;
  return z >= 203 ? 10 : z >= 191 ? 7 : z >= 175 ? 5 : 2;
}
// Which plots each kind of place belongs to: somebody's doorstep goes with the house, a seat with its table.
const OWNERS = {
  sleep: HOMES, stand: HOMES, sit: ['table', 'firepit', 'cabin'], farm: ['garden', 'crops'], browse: ['stall', 'mechyard'], class: ['school'], teach: ['school'],
  shop: ['kitchen'], work: ['kitchen', 'workshop', 'laundry'], talk: ['well'], light: [...HOMES, 'table', 'firepit', 'kitchen', 'workshop', 'stall', 'mechyard', 'lights'],
  fire: ['firepit', 'kitchen'], field: ['crops'],
};

// The sheets of metal between the plots come down, the plots that go somewhere else go there (shift: how far along x and z one does), and
// some of the tables are turned to lie the other way, each with everything that belongs to it.
export function spread(c, clear, ox, oz, shift) {
  for (const p of c.parts) if (p.t === 'divider') clear(p.x0, p.z0, p.x1, p.z1);
  c.parts = c.parts.filter((p) => p.t !== 'divider');
  const hold = new Map(), gap = (p, q) => Math.max(p.x0 - q.x, q.x - p.x1 - 1, p.z0 - q.z, q.z - p.z1 - 1, 0);
  const tie = (q, kind, reach) => {
    let best = null, bd = reach;
    for (const p of c.parts) if (OWNERS[kind].includes(p.t)) { const d = gap(p, q); if (d < bd) { bd = d; best = p; } }
    if (best) { if (!hold.has(best)) hold.set(best, []); hold.get(best).push(q); }
  };
  // Not the people and lamps along the wall, nor the bar's.
  for (const q of c.pois) if (OWNERS[q.kind] && !q.bar && q.z < c.z1 - 4) tie(q, q.kind, 3.5);
  for (const q of c.lights) if (q.z < c.z1 - 6) tie(q, 'light', 1.6);
  for (const q of c.fires) tie(q, 'fire', .5);
  for (const v of c.vendors) if (!v.yard) tie(v, 'browse', .5);
  if (c.spots.field) tie(c.spots.field, 'field', 3);
  const yard = c.mechYard, moved = [];
  for (const p of c.parts) {
    const [i, k] = shift(p);
    if (!i && !k) continue;
    clear(p.x0, p.z0, p.x1, p.z1);
    p.x0 += i; p.x1 += i; p.z0 += k; p.z1 += k; moved.push(p);
    for (const q of hold.get(p) || []) { q.x += i; q.z += k; }
    if (p.t === 'mechyard') {
      yard.z0 += k; yard.z1 += k;
      for (const q of new Set([...yard.bikes, ...yard.work, ...yard.chain, yard.bed, c.spots.yard, c.vendors.find((v) => v.yard === yard)])) q.z += k;
    }
  }
  for (const p of c.parts) {
    if (p.t !== 'table' || h2(p.x0 - ox, p.z0 - oz) % 3 !== 0) continue;
    const x0 = p.x0 + 2, z0 = p.z0 - 2, x1 = x0 + 4, z1 = z0 + p.x1 - p.x0;
    const near = (q, pad) => q.x0 <= x1 + pad && q.x1 >= x0 - pad && q.z0 <= z1 + pad && q.z1 >= z0 - pad;
    // Nor across anybody's doorstep.
    const shuts = (q) => HOMES.includes(q.t) && z0 > q.z1 && z0 < q.z1 + 4 && x0 < (q.x0 + q.x1) / 2 + 3 && x1 > (q.x0 + q.x1) / 2 - 3;
    if (c.parts.some((q) => q !== p && (near(q, 1) || shuts(q))) || c.lanes.some((q) => near(q, 4))) continue;
    clear(p.x0, p.z0, p.x1, p.z1);
    for (const q of hold.get(p) || []) {
      const a = q.x - p.x0, b = q.z - p.z0;
      q.x = x0 + b; q.z = z1 + 1 - a;
      if (q.yaw !== undefined) q.yaw = Math.atan2(Math.cos(q.yaw), -Math.sin(q.yaw));
    }
    Object.assign(p, { x0, z0, x1, z1, turned: true });
  }
  // The watch on the south gate and the patrol along the wall had open ground where the last of the stalls is now: a step further out.
  for (const q of [...c.sentries, ...c.pois.filter((v) => v.kind === 'patrol')]) {
    const p = moved.find((v) => q.x > v.x0 - .5 && q.x < v.x1 + 1.5 && q.z > v.z0 - .5 && q.z < v.z1 + 1.5);
    if (p) q.z = p.z1 + (q.kind ? 2.2 : 3.2);
  }
}

export const within = (p) => (q) => q.x > p.x0 && q.x < p.x1 + 1 && q.z > p.z0 && q.z < p.z1 + 1;
// Everybody's places in a building, and its lights, out of it.
export function empty(c, p) { const inside = within(p); c.pois = c.pois.filter((q) => !inside(q)); c.lights = c.lights.filter((l) => !inside({ x: l.x + .5, z: l.z + .5 })); }
// Somebody's place in a building, at (x, z) in its own terms and facing (dx, dz).
export const placer = (p) => { const F = frame(p); return (x, z, kind, dx, dz, extra) => { const [a, b] = F.at(x, z); return { x: a, z: b, kind, yaw: F.yaw(dx, dz), ...extra }; }; };

// The beds under canvas where its own are, and whoever sleeps in each a little further up it.
export function makeBeds(c, p) {
  p.cots = [];
  if (p.t === 'tent') p.cots.push(p.x0 + 3); else for (let x = p.x0 + 2; x < p.x1 - 1; x += 3) p.cots.push(x);
  for (const q of c.pois) if (q.kind === 'sleep' && within(p)(q)) q.z = p.z0 + 1 + LIE;
}

// A car where the old wreck stood, its nose to the south.
export function parkCar(p) { Object.assign(p, { x1: p.x0 + 2, z1: p.z0 + 7, h: 4, face: 'S' }); }
export function setTable(p, lx, lz) { p.tone = h2(lx, lz); p.setting = ['meal', 'cards', 'notes', 'map', 'tools', 'clear', 'clear', 'clear'][p.tone % 8]; }

// The places in the bar: on the stools and the benches, and stood about with a drink. Those being served, and the two serving, keep theirs.
export function seatBar(c, p) {
  const place = placer(p), bar = c.bar, keep = bar.pois.filter((q) => q.kind === 'browse');
  c.pois = c.pois.filter((q) => !q.bar || q.kind === 'browse');
  bar.pois = keep;
  const spot = (x, z, kind, dx, dz, seat) => { const q = place(x, z, kind, dx, dz, seat ? { bar: true, seat: true } : { bar: true }); bar.pois.push(q); c.pois.push(q); };
  for (let x = 4; x < 17; x += 2) spot(x + .5, 5.5, 'sit', 0, -1, true);
  // Two to a bench, at either end of each table.
  for (const x of [3, 12]) for (const z of [8.5, 10.5]) { spot(x - .5, z, 'sit', 1, 0, true); spot(x + 3.5, z, 'sit', -1, 0, true); }
  spot(16.6, 7.2, 'talk', 1, .6); spot(16.6, 11.8, 'talk', 1, -.6);
  spot(3.2, 12.8, 'talk', 1, 0); spot(4.8, 12.9, 'talk', -1, 0);
  spot(8.2, 9, 'talk', 1, 0); spot(9.8, 9.2, 'talk', -1, 0);
  return spot;
}

// A class out of doors: a chair to each child, in rows a block apart, and whoever is teaching them stood at the board. In among the chairs
// they squeeze past.
const rowsOf = (p) => { const { w, d } = frame(p), out = []; for (let z = 3; z < d - 1; z += 2) for (let x = 1; x < w - 1; x += 2) out.push([x, z]); return out; };
export function seatClass(c, p) {
  const { w, d, rect } = frame(p), place = placer(p), [x, z, a, l] = rect(0, 1, w, d - 1);
  empty(c, p);
  p.far = M.CONT_G; p.roof = M.TENT_B;
  for (const [i, j] of rowsOf(p)) c.pois.push(place(i + .5, j + .5, 'class', 0, -1, { seat: true }));
  c.pois.push(place(w / 2, 1.6, 'teach', 0, 1));
  p.ways = [[x, z, x + a - 1, z + l - 1]];
}

// The mechanic's round. The car is up on the lift and the two bikes stand out at the side of the shed, where it used to be. The way: from
// the cot to the front, across it past the car, up the far side to where the car is worked on, and out to one bike and then the other.
export function layYard(c, p) {
  const F = frame(p), place = placer(p), yard = c.mechYard, seller = c.vendors.find((v) => v.yard === yard);
  empty(c, p);
  p.roof = M.ROOF_TIN; p.far = M.BARN_R;
  const way = (x, z) => { const [a, b] = F.at(x, z); return { x: a, z: b }; };
  yard.bikes = [{ ...way(15.7, 6.6), yaw: yard.bikes[0].yaw }, { ...way(15.7, 10.4), yaw: yard.bikes[1].yaw }];
  const { kind, ...turn } = place(8.9, 5.2, 'work', -1, 0);
  yard.work = [{ ...way(15.8, 5), yaw: F.yaw(0, 1) }, { ...way(15.8, 8.8), yaw: F.yaw(0, 1) }, turn];
  yard.bed = place(2, 4 + LIE, 'sleep', 0, 1);
  yard.chain = [yard.bed, way(1.6, 11.6), way(10.6, 11.6), way(10.6, 5.4), yard.work[2], yard.work[0], way(13.3, 5), way(13.3, 8.8), yard.work[1]];
  Object.assign(seller, { x: yard.work[0].x, z: yard.work[0].z, yaw: yard.work[0].yaw });
  seller.browse = [[12.4, 6.6, 1], [12.4, 8, 1], [12.6, 10.4, 1]].map(([x, z, dx]) => place(x, z, 'browse', dx, 0));
  c.pois.push(...seller.browse);
}
// The car that stood in the yard, up on the lift. It is the same make as the one you came in, and like that one it is not made of blocks:
// game/world/startcar.js draws it, and keeps people from walking through it.
export function liftCar(c) {
  const yard = c.parts.find((p) => p.t === 'mechyard'), wreck = yard && c.parts.find((p) => p.t === 'wreck' && p.x0 >= yard.x0 && p.x1 <= yard.x1 && p.z0 >= yard.z0 && p.z1 <= yard.z1);
  if (!wreck) return;
  const [x, z, a, b] = frame(yard).rect(5, 3, 3, 8);
  Object.assign(wreck, { x0: x, z0: z, x1: x + a - 1, z1: z + b - 1, h: 4, face: frontOf(yard), refit: true, lifted: true });
}
// The names over the gates, and what it costs to be let in for good beside them, where that is for sale.
export function nameGates(c, extra, paid) {
  for (const g of c.gates) {
    const mx = g.x0 + 5, mz = g.z0 + 5;
    const [x, z, dx, dz] = { S: [g.x0, g.z1 + 1, 1, 0], N: [g.x1, g.z0 - 1, -1, 0], E: [g.x1 + 1, g.z1, 0, -1], W: [g.x0 - 1, g.z0, 0, 1] }[g.side];
    skin(c, 'gatename', x, z, x + dx * 10, z + dz * 10, { ...extra, tall: c.H, side: g.side, from: [x, z] });
    const i = dx ? mx + dx * 12 : x, j = dz ? mz + dz * 12 : z;
    if (paid) skin(c, 'fee', i, j, i + dx * 23, j + dz * 23, { ...extra, tall: c.H, side: g.side, from: [i, j] });
  }
}
// Something painted on the wall, or put up by it. Not on the map (that is what the sign is for: it has none).
export const skin = (c, t, x0, z0, x1, z1, extra) => c.parts.push({ t, x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), h: 0, sign: '-', refit: true, ...extra });

// clear(x0, z0, x1, z1) frees what the old building blocked, so that the way through the new one is read off it as built.
export function refit(c, clear) {
  const ox = c.cx - 176, oz = c.cz - 128;
  spread(c, clear, ox, oz, (p) => [0, drift(p, oz)]);
  for (const p of c.parts) {
    // Each plot's own roll, off where it stands in the settlement.
    const lx = p.x0 - ox, lz = p.z0 - oz;
    if (ADDED.has(p.t)) {
      p.refit = 'added';
      if (p.t === 'tent' || p.t === 'bunk' || p.t === 'shelter') makeBeds(c, p);
      else if (p.t === 'garden') p.across = h2(lx, lz) % 3 === 0;
      else if (p.t === 'crops') p.across = p.z0 > c.cz || p.x0 > c.cx + 60;
      else if (p.t === 'clinic') ward(c, p);
      continue;
    }
    if (!(p.t in REBUILT)) continue;
    p.refit = true; p.h = REBUILT[p.t];
    const F = frame(p), place = placer(p);
    if (p.t !== 'stall' && p.t !== 'table') clear(p.x0, p.z0, p.x1, p.z1);
    if (p.t === 'stall') p.tone = lx * 7 + lz;
    else if (p.t === 'table') setTable(p, lx, lz);
    else if (p.t === 'cabin' || p.t === 'shack') {
      settleHome(c, p, lx, lz);
    } else if (p.t === 'commons') {
      empty(c, p);
      const mid = F.w / 2, hall = (x, z, kind, dx, dz, extra) => c.hallPois.push(place(x, z, kind, dx, dz, { hall: true, ...extra }));
      p.far = M.WOOD; p.roof = M.SHINGLE_R;
      c.fires = c.fires.filter((f) => !(f.hearth && within(p)({ x: f.x + .5, z: f.z + .5 })));
      for (const x of [2, 6, 16, 20]) for (const z of [1, 8]) c.pois.push(place(x, z + LIE, 'sleep', 0, 1));
      // The clerk at the table across the top of the carpet, and the queue down it.
      const [dx, dz] = F.at(mid, F.d - 4);
      c.clerk = { ...place(mid, 3.1, 'stand', 0, 1), doorX: dx, doorZ: dz };
      c.spots.pulpit = place(8.6, 10.4, 'stand', 0, 1);
      c.spots.aisle = place(mid, F.d / 2, 'stand', 0, -1);
      c.hallPois = [];
      for (const x of [2, 15]) for (const z of [15, 22]) {
        // The bench with its back to the beds can only be got at from the carpet.
        for (const k of z === 15 ? (x === 2 ? [4.1, 5.3] : [.7, 1.9]) : [1, 3, 5]) hall(x + k, z - .5, 'sit', 0, 1, { seat: true });
        for (const k of [1, 3, 5]) hall(x + k, z + 2.5, 'sit', 0, -1, { seat: true });
      }
      for (const [x, z] of [[4.5, 25.6], [18.5, 25.6], [4.5, 19.4], [18.5, 19.4]]) for (const [a, b, u, v] of [[-.8, 0, 1, 0], [.8, .2, -1, 0]]) hall(x + a, z + b, 'talk', u, v);
      c.hallQueue = [];
      for (let k = 0; k < 9; k++) { const q = place(mid + [0, .2, -.15][k % 3], 6.4 + k * 1.5, 'stand', 0, -1, { hall: true }); q.yaw = Math.atan2(c.clerk.x - q.x, c.clerk.z - q.z); c.hallQueue.push(q); }
    } else if (p.t === 'bar') {
      seatPub(c, p);
      p.far = M.WOOD; p.roof = M.SHINGLE;
    } else if (p.t === 'mechyard') layYard(c, p);
    else if (p.t === 'school') seatClass(c, p);
    else if (p.t === 'greenhouse') {
      // Somebody at each row of beds.
      for (const [x, z, dx] of [[11.6, 5.5, -1], [11.6, 12.5, -1], [18.4, 5.5, 1], [18.4, 12.5, 1]]) c.pois.push(place(x, z, 'farm', dx, 0));
    }
  }
  liftCar(c);
  paintWall(c, 'PROVIDENCE', { S: ['TRADERS WELCOME', 'WATER INSIDE'], N: ['CALL OUT', 'WAIT FOR GUARD'], E: ['NO ENTRY AT NIGHT', 'MEDICS INSIDE'] });
}

// Where they sleep two to a shack however small it is.
const PACKED = new Set(['garvey', 'battery']);

// A house of one room, whoever's it is.
export function settleHome(c, p, lx, lz) {
  const F = frame(p), place = placer(p);
  p.variant = (p.seed + lx + 2 * lz) % 3;
  const { variant, end, mirror, entry } = homePlan(p), inside = within(p), bench = c.pois.find((q) => inside(q) && q.kind === 'sit');
  c.pois = c.pois.filter((q) => !inside(q));
  p.wall = p.t === 'cabin' ? M.LOG : variant === 0 ? M.WOOD : M.PLANK;
  if (p.t === 'shack') p.roof = variant === 2 ? M.SHINGLE : M.ROOF_TIN;
  p.far = p.wall;
  // A window in each side, in the middle of what wall there is between the chimney or the corner post and the front; none where a
  // neighbour stands against it, and over the top of whatever grows there.
  p.panes = [];
  const pane = (x, first) => {
    const span = end - first, width = span % 2 ? 3 : span >= 8 || first === 2 ? 4 : 2, z = first + (span - width) / 2;
    const [a, b, A, B] = F.rect(x ? F.w : -1, z, 1, width), by = c.parts.find((q) => q.x0 < a + A && q.x1 >= a && q.z0 < b + B && q.z1 >= b);
    if (!by || by.t === 'garden' || by.t === 'crops') p.panes.push([x, z, width, by ? 3 : 2]);
  };
  if (F.w < 10) pane(0, variant === 1 ? 1 : 2);
  pane(F.w - 1, 1);
  // A second bed past the table, where the room is deep enough for it and that leaves a way down the middle a person can take: two
  // blocks clear on the walking grid.
  let way = 0;
  for (let x = 3; x < F.w - 4; x++) if (((p.x0 + x - c.x0) & 1) === 0) way++;
  p.beds2 = F.w >= 10 && end >= 9 && way > 0;
  p.pair = !p.beds2 && p.t === 'shack' && PACKED.has(c.key);
  const one = mirror ? F.w - 2 : 2, two = F.w - one;
  c.pois.push(place(one, 1 + LIE, 'sleep', 0, 1));
  if (p.beds2 || p.pair) c.pois.push(place(two, (p.pair ? 1 : 3) + LIE, 'sleep', 0, 1));
  // The porch with benches on it, for the one there is.
  if (variant === 1) for (const x of bench ? [2, F.w - 2] : [2]) c.pois.push(place(x, F.d - .5, 'sit', 0, 1, { seat: true }));
  // Its door, and a step either side of it, is always a way in.
  const l = Math.floor((F.w - entry) / 2);
  p.way = [p.x0 + l - 1, p.z0 + end - 1, p.x0 + l + entry, p.z1 + 1];
}

// The places in a bar with a porch and a yard: the room's, the step of the porch, and the tables out front.
export function seatPub(c, p) {
  const spot = seatBar(c, p);
  for (const x of [2, 14]) for (const a of [.5, 2.5]) spot(x + a, 15.5, 'sit', 0, 1, true);
  for (const x of [2, 14]) { spot(x - .5, 18.5, 'sit', 1, 0, true); spot(x + 4.5, 20.5, 'sit', -1, 0, true); }
}

// What is painted on the wall itself, a run of it at a time, with what the gates have to say on the concrete either side of them, and the
// name over the south one.
export function paintWall(c, name, words) {
  const ox = c.cx - 176, oz = c.cz - 128, south = c.gates.find((g) => g.side === 'S');
  if (south) skin(c, 'gatesign', south.x0, south.z1 + 1, south.x1, south.z1 + 1, { tall: c.H, name });
  for (const [side, x, z, dx, dz] of [['S', c.x0, c.z1, 1, 0], ['N', c.x1, c.z0, -1, 0], ['E', c.x1, c.z1, 0, -1], ['W', c.x0, c.z0, 0, 1]]) {
    const length = dx ? c.x1 - c.x0 + 1 : c.z1 - c.z0 + 1, mid = length >> 1;
    for (const [from, to] of c.gates.some((g) => g.side === side) ? [[0, mid - 5], [mid + 6, length]] : [[0, length]]) {
      skin(c, 'wallface', x + dx * from - dz, z + dz * from + dx, x + dx * (to - 1) + dz, z + dz * (to - 1) - dx, { side, tall: c.H, words: words[side] && words[side][from === 0 ? 0 : 1], run: [x, z, dx, dz, from, to, length], tone: h2(x - ox + dx * from, z - oz + dz * from) });
    }
  }
}

// The doctor's tent: six beds, three either side of an aisle from the way in, their heads to the canvas. The patients, the two waiting on
// the bench by the door, and the doctor's round of them. He goes across the front and up the aisle, whose line is that of his first stop.
export function ward(c, p) {
  const at = (u, v) => ({ x: p.fx ? p.x1 + 1 - u : p.x0 + u, z: p.fz ? p.z1 + 1 - v : p.z0 + v }), ang = (du, dv) => Math.atan2(p.fx ? -du : du, p.fz ? -dv : dv);
  const spot = (u, v, du, dv, extra) => ({ ...at(u, v), yaw: ang(du, dv), ...extra }), k = c.clinic;
  const left = (v) => spot(1 + LIE, v, 1, 0, { kind: 'sleep' }), right = (v) => spot(15 - LIE, v, -1, 0, { kind: 'sleep' });
  k.lie = [left(2), right(2), left(8), right(5)];
  k.sit = [spot(14.5, 9.4, -1, 0), spot(14.5, 10.6, -1, 0)];
  k.desk = spot(10.2, 9.9, -1, 0);
  k.stops = [spot(13.3, 10, 1, 0), spot(5.7, 8, -1, 0), spot(10.3, 5, 1, 0), spot(5.7, 2, -1, 0), spot(10.3, 2, 1, 0)];
  const v = c.vendors.find((q) => q.clinic === k);
  if (v) Object.assign(v, { x: k.desk.x, z: k.desk.z, yaw: k.desk.yaw });
}

// --- The buildings -----------------------------------------------------------------------------------------------------------------
// What they are all built with, in the plot's own terms. box(x0, y0, z0, x1, y1, z1, id) is the generator's; paint, only on the main thread, is
// the sheet their painted faces go on.
export function toolkit(p, box, paint) {
  const { w, d, turn, swapped, flip, at, rect } = frame(p);
  const L = {
    w, d,
    b(x, y, z, a, h, l, id) { const [i, j, A, B] = rect(x, z, a, l); box(i, G0 + y, j, i + A - 1, G0 + y + h - 1, j + B - 1, id); },
    // Painted on a wall a by h, from its lower left as you face it. dir turns it from the front: 1 the right-hand side, 2 the back, 3 the left.
    panel(x, y, z, a, h, draw, dir = 0) {
      if (!paint) return;
      const [i, j] = at((flip && !(dir % 2) ? x + a - 1 : x) + .5, z + .5);
      paint.panel(Math.floor(i), G0 + y, Math.floor(j), 'SENW'[(turn + dir) % 4], a, h, draw);
    },
    top(x, y, z, a, l, draw) { if (!paint) return; const [i, j, A, B] = rect(x, z, a, l); paint.panel(i, G0 + y, j + B - 1, 'U', A, B, draw); },
    // The same two in the world's own terms, for what is not on a plot that faces anywhere.
    put(x, y, z, a, h, l, id) { box(x, G0 + y, z, x + a - 1, G0 + y + h - 1, z + l - 1, id); },
    face(x, y, z, side, a, h, draw) { if (paint) paint.panel(x, G0 + y, z, side, a, h, draw); },
    // A shutter that comes down there when the place is shut (see shutters.js): nothing is built, only its face made ready for it.
    shutter(x, y, z, a, h) {
      if (!paint) return;
      const [i, j, A, B] = rect(x, z, a, 1);
      paint.box(i, G0 + y, j, i + A - 1, G0 + y + h - 1, j + B - 1, M.SHUTTER);
      L.panel(x, y, z, a, h, rollDoor); L.panel(x + a - 1, y, z, a, h, rollDoor, 2);
    },
    // Two by four, the first row of it pillow: its head to the back or the front, or to the left or right across the plot. y: upstairs.
    bed(x, z, head = 'back', y = 1) {
      const front = head === 'front', back = front || head === 'back', a = back ? 2 : 4, l = back ? 4 : 2, right = head === 'right';
      L.b(x, y, z, a, 1, l, M.MATTRESS); L.b(right ? x + 3 : x, y, front ? z + 3 : z, back ? 2 : 1, 1, back ? 1 : 2, M.PILLOW);
      const made = [h2(p.x0 + x, p.z0 + z + (y - 1) * 37), back ? turn > 1 !== front : (turn === 1 || turn === 2) !== right, back ? swapped : !swapped], [i, j, A, B] = rect(x, z, a, l);
      L.top(x, y, z, a, l, linen(...made)); drape(L.face, i, y, j, A, B, ...made);
    },
    pane(x, z, a, side = 0, y = 2, h = 3) {
      L.b(x, y, z, side ? 1 : a, h, side ? a : 1, M.GLASS_T);
      L.panel(x, y, z + (side ? a - 1 : 0), a, h, sash(p.sash), side);
      L.panel(x + (side ? 0 : a - 1), y, z, a, h, sash(p.sash), side + 2);
    },
    table(x, z, a, l, y = 1) {
      L.b(x, y + 1, z, a, 1, l, M.WOOD);
      if (l === 1) for (const e of [x, x + a - 1]) L.b(e, y, z, 1, 1, 1, M.WOOD_D);
      else for (const e of [x, x + a - 1]) L.b(e, y, z, 1, 1, l, M.WOOD_D);
    },
    // Lamps against a ceiling, over a room whose first clear blocks are x and z: one, or pairs set in evenly from the walls.
    lamps(x, y, z, a, l, cols = 1, rows = 1) {
      const spans = (from, len, pair, wide) => {
        if (!pair) { const size = len % 2 === 0 ? 2 : 1; return [[from + (len - size) / 2, size]]; }
        const size = wide ? 2 : 1, inset = Math.round((len - 2 * size) / 4);
        return [[from + inset, size], [from + len - inset - size, size]];
      };
      for (const [i, A] of spans(x, a, cols === 2, true)) for (const [j, B] of spans(z, l, rows === 2, false)) L.b(i, y, j, A, 1, B, M.LAMP);
    },
    // A stepped gable roof over z from start for length, its ends boarded in.
    roof(y, start, length, wood, tin) {
      for (let i = 0; i < Math.ceil(w / 4); i++) {
        const a = w - 4 * i;
        for (const z of [start, start + length - 1]) L.b(i * 2, y + i, z, a, 1, 1, wood);
        for (const x of [i * 2, w - i * 2 - Math.min(a, 3)]) L.b(x, y + i, start, Math.min(a, 3), 1, length, tin);
      }
    },
    shell(end, h, wood, tin, entry = 3, crosswise = false) {
      L.b(0, 0, 0, w, 1, end + 1, M.WOOD_FLOOR);
      L.b(1, 1, 1, w - 2, h - 1, end - 1, 0);
      for (const z of [0, end]) L.b(0, 1, z, w, h, 1, wood);
      for (const x of [0, w - 1]) { L.b(x, 1, 0, 1, h, end + 1, wood); for (const z of [0, end]) L.b(x, 1, z, 1, h, 1, M.LOG); }
      L.b(Math.floor((w - entry) / 2), 1, end, entry, Math.min(4, h - 2), 1, 0);
      L.b(0, h, 0, w, 1, end + 1, M.WOOD_D);
      if (!crosswise) { L.roof(h + 1, 0, end + 1, wood, tin); return; }
      for (let i = 0; i <= Math.floor(end / 4); i++) {
        const span = end + 1 - 4 * i, lip = Math.min(3, span);
        for (const x of [0, w - 1]) L.b(x, h + 1 + i, 2 * i, 1, 1, span, wood);
        for (const z of [2 * i, end + 1 - 2 * i - lip]) L.b(0, h + 1 + i, z, w, 1, lip, tin);
      }
    },
  };
  return L;
}

export const BUILD = {
  stall, commons: grange, bar: taproom, cabin: house, shack: house, mechyard, wreck: car, greenhouse, workshop, table: picnic, school, gatesign, wallface,
  bonfire, tower, clinic, tent: bedding, bunk: bedding, shelter: bedding, garden: crops, crops, lights, flood, laundry, fee,
};

// Nine by six. The counter runs the whole width under a beam its shutter rolls up into; the keeper's way in is a door in the side, and
// their bed is in front of the shelves.
function stall(p, L, bedOf) {
  const { b, panel, top, bed, lamps, w, d } = L, cart = p.style === 'cart', farm = p.style === 'farmstand', yard = p.style === 'yard';
  // The state's is concrete between steel posts, under sheet steel with no patches in it. Where the town has colours of its own, they are on it.
  const seed = p.tone, state = p.kit === 'state', look = p.look;
  const timber = state ? M.BLOCK_STEEL : farm || yard ? M.LOG : M.WOOD_D, wall = state ? M.CONCRETE : look ? look.wall : cart ? M.CLAP_G : seed % 3 === 0 ? M.WOOD : M.PLANK;
  const kind = { general: 'market', food: 'bake', arms: 'tools', builder: 'tools', medic: 'clinic' }[p.role] || 'tools';
  b(0, 0, 0, w, 1, d, farm || yard ? M.GRAVEL : M.WOOD_FLOOR);
  b(0, 1, 0, w, 4, 1, wall);
  for (const x of [0, w - 1]) { b(x, 1, 1, 1, 4, d - 2, wall); for (const z of [0, d - 1]) b(x, 1, z, 1, 4, 1, timber); }
  // The bed and the door are where the rest of the game looks for them: at opposite ends of the stall. The door is one block wide, with a
  // post filling the left of the old opening as you face it from outside.
  const { pl } = bedOf(p, p.x0, p.z0, p.x1, p.z1), far = frontOf(p) === 'E' || frontOf(p) === 'N', along = (l) => (far ? w - 1 - l : l);
  const door = along(pl === 1 ? w - 1 : 0);
  b(door, 1, door ? 3 : 2, 1, 4, 1, timber); b(door, 1, door ? 2 : 3, 1, 3, 1, 0);
  b(1, 1, d - 1, w - 2, 1, 1, M.WOOD); b(1, 4, d - 1, w - 2, 1, 1, timber);
  panel(1, 1, d - 1, w - 2, 1, cabinetry(kind));
  top(1, 1, d - 1, w - 2, 1, worktop(kind));
  L.shutter(1, 2, d - 1, w - 2, 2);
  const height = p.role === 'food' ? 2 : 3, shelf = w - (cart ? 3 : 2);
  b(1, 1, 1, shelf, height, 1, M.SHELF);
  panel(1, 1, 1, shelf, height, kind === 'tools' ? tools : stock(kind, seed));
  if (along(pl) === 1) bed(1, 2, 'left'); else bed(w - 5, 2, 'right');
  // A single low roof, its overhang patched.
  const sheet = state ? M.STEEL_D : look ? look.roof : yard ? M.RUST : farm ? M.ROOF_TIN : M.ROOF_TAR;
  b(0, 5, 0, w, 1, d, cart ? M.CLAP_W : sheet);
  for (let x = 0; x < w; x++) {
    if (cart) { const stripe = x % 3 === 1 ? M.CLAP_W : look ? look.trim : M.CONT_G; b(x, 5, 0, 1, 1, d + 1, stripe); b(x, 4, d, 1, 1, 2, stripe); }
    else b(x, 5, d, 1, 1, 2, !state && (x + seed) % 5 === 0 ? (yard ? M.STEEL : M.RUST) : sheet);
  }
  if (farm) { b(0, 6, 0, w, 1, 2, M.ROOF_TIN); for (const x of [1, w - 2]) b(x, 1, d - 2, 1, 1, 1, M.HAY); }
  else if (cart) { b(w - 2, 1, 1, 1, 4, 1, M.IRON); b(w - 2, 6, 1, 1, 1, 1, M.IRON); }
  // Trays of produce, or a steel case, say what it sells: on boxes just behind the counter, where the shutter comes down clear of them.
  const show = (x, id, draw) => { b(x, 1, d - 2, 2, 1, 1, M.CRATE); b(x, 2, d - 2, 2, 1, 1, id); panel(x, 2, d - 2, 2, 1, draw); };
  if (p.role === 'food' || p.role === 'general') for (const x of [1, w - 3]) show(x, M.CRATE_OPEN, produce(x === 1));
  else if (p.role === 'arms' || yard) show(1, M.STEEL_D, steelCase);
  lamps(1, 4, 2, w - 2, 3);
}

// The Grange: one high room with a red carpet down the middle to the clerk's table, beds either side of it at the back, supper tables
// with benches nearer the door, and a covered porch.
function grange(p, { b, panel, top, bed, pane, table, lamps, shell, w, d }) {
  const end = d - 3;
  shell(end, 10, M.WOOD, M.SHINGLE_R, 5);
  for (const x of [3, 15]) pane(x, 0, 5, 0, 4, 4);
  for (const x of [2, 17]) { pane(x, end, 4); pane(x, end, 4, 0, 7); }
  for (const x of [0, w - 1]) for (const z of [4, 11, 18, 23]) pane(x, z, 3, 1);
  for (const x of [1, 7, 15, 21]) b(x, 1, end + 2, 1, 5, 1, M.LOG);
  b(0, 6, end + 1, w, 1, 2, M.SHINGLE);
  b(6, 7, end + 1, 11, 2, 1, M.CONT_G); panel(6, 7, end + 1, 11, 2, board('GRANGE', '#40564a'));
  for (const x of [8, 14]) b(x, 5, end + 2, 1, 1, 1, M.LAMP);
  top(9, 0, 3, 5, end - 3, runner);
  table(9, 4, 5, 1); top(9, 2, 4, 5, 1, worktop('books'));
  for (const x of [2, 15]) for (const z of [15, 22]) { table(x, z, 6, 2); top(x, 2, z, 6, 2, tabletop(z === 15 ? 'map' : 'meal', x)); for (const k of [z - 1, z + 2]) b(x, 1, k, 6, 1, 1, M.WOOD_D); }
  for (const x of [1, 5, 15, 19]) for (const z of [1, 8]) bed(x, z);
  for (const z of [4, 13, 22]) b(1, 8, z, w - 2, 1, 1, M.LOG);
  lamps(1, 9, 1, w - 2, end - 1, 2, 2);
}

// Log cabins and board houses, three ways: a chimney and a small hood over the door, a porch with benches, or the roof turned about.
function house(p, { b, top, bed, pane, table, lamps, shell, w, d }) {
  const { variant, end, entry, mirror } = homePlan(p), cover = p.roof;
  shell(end, 6, p.wall, cover, entry, variant === 2);
  // The posts of the hood stand in line with the door's own, clear of the windows.
  const inset = variant === 0 ? (w - entry) / 2 - 1 : 0;
  b(inset, 5, end + 1, w - 2 * inset, 1, d - end - 1, variant === 0 ? M.WOOD_D : cover);
  for (const x of [inset, w - 1 - inset]) b(x, 1, d - 1, 1, 4, 1, M.WOOD_D);
  if (variant === 1) { b(0, 0, end + 1, w, 1, d - end - 1, M.WOOD_FLOOR); for (const x of [1, w - 3]) b(x, 1, d - 1, 2, 1, 1, M.WOOD_D); }
  if (w >= 10) { const a = w >= 12 ? 3 : 2; for (const x of [1, w - 1 - a]) pane(x, end, a, 0, 2, variant === 1 ? 2 : 3); }
  for (const [x, z, a, sill] of p.panes) pane(x, z, a, 1, sill, 5 - sill);
  if (variant !== 1) { b(0, 1, 0, 1, 8, 2, M.STONE); b(0, 9, 0, 1, 1, 2, M.GRANITE); }
  bed(mirror ? w - 3 : 1, 1);
  if (p.pair) {
    // A bed in each back corner, and the table in the middle between them or, in a narrow one, a small one up by the door if there is the floor.
    bed(mirror ? 1 : w - 3, 1);
    const a = w % 2 ? 3 : 2, x = (w - a) / 2;
    if (w >= 10) { table(x, 1, a, 2); if (a === 3) top(x, 2, 1, a, 2, tabletop(['notes', 'clear', 'meal'][variant], p.seed)); }
    else if (end >= 8) table(mirror ? w - 2 : 1, end - 2, 1, 2);
  } else {
    const x = mirror ? 1 : w - 4;
    table(x, 1, 3, 2); top(x, 2, 1, 3, 2, tabletop(['notes', 'clear', 'meal'][variant], p.seed));
  }
  if (p.beds2) bed(mirror ? 1 : w - 3, 3);
  lamps(1, 5, 1, w - 2, end - 1);
}

// A table on narrow legs with a bench at either end.
function pubTable({ b, top, panel }, x, z, a, setting) {
  for (const i of [x, x + a - 1]) for (const k of [z, z + 2]) b(i, 1, k, 1, 1, 1, M.WOOD_D);
  b(x, 2, z, a, 1, 3, M.WOOD);
  top(x, 2, z, a, 3, tabletop(setting, x));
  for (const side of [0, 2]) panel(side ? x + a - 1 : x, 2, side ? z : z + 2, a, 1, plankEdge, side);
  for (const i of [x - 1, x + a]) b(i, 1, z, 1, 1, 3, M.WOOD_D);
}

function taproom(p, L) {
  const { b, panel, top, pane, shell } = L;
  shell(14, 7, M.WOOD, M.SHINGLE, 4, true);
  for (const x of [2, 14]) { pane(x, 14, 4); b(x, 1, 15, 4, 1, 1, M.LOG); }
  for (const x of [0, 19]) pane(x, 4, 3, 1);
  b(0, 5, 15, 20, 1, 2, M.RUST);
  for (const x of [1, 6, 13, 18]) b(x, 1, 16, 1, 4, 1, M.LOG);
  for (const x of [3, 16]) b(x, 4, 16, 1, 1, 1, M.LAMP);
  b(7, 4, 16, 6, 2, 1, M.WOOD_D); panel(7, 4, 16, 6, 2, board('BAR', '#67372b', false));
  top(6, 0, 7, 8, 6, runner);
  barRoom(L);
  for (const x of [2, 14]) pubTable(L, x, 18, 4, 'clear');
}

// A bar with a name to it: its walls and roof, the porch along the front on posts with the name over the way in, and what the town has put
// on that. p.pub: { name, ink, span, wall, roof, trim, post, floor, plain, awning, rail, bags }.
export function pub(p, L) {
  const { b, panel, top, pane, shell, w } = L, k = p.pub, at = (w - k.span) / 2;
  shell(14, 7, k.wall, k.roof, 4, true);
  b(0, 0, 15, w, 1, 7, k.floor);
  for (const x of [2, 14]) { pane(x, 14, 4); b(x, 1, 15, 4, 1, 1, M.LOG); }
  for (const x of [0, w - 1]) pane(x, 4, 3, 1);
  b(0, 6, 15, w, 1, 2, k.trim);
  for (const x of [1, 6, 13, 18]) b(x, 1, 16, 1, 5, 1, k.post);
  if (k.awning) {
    for (let x = 0; x < w; x++) b(x, 7, 16, 1, 1, 5, k.awning[x % k.awning.length]);   // one cover, right across the front
    for (const x of [0, 19]) b(x, 1, 20, 1, 6, 1, k.post);
  }
  if (k.bags) for (const x of [0, 18]) b(x, 1, 15, 2, 2, 2, M.SANDBAG);
  if (k.rail) for (const x of [0, 19]) b(x, 1, 17, 1, 1, 4, M.BLOCK_STEEL);
  for (const x of [3, 16]) b(x, 5, 15, 1, 1, 1, M.LAMP);
  b(at, 5, 16, k.span, 2, 1, M.WOOD_D); panel(at, 5, 16, k.span, 2, (k.plain ? board : painted)(k.name, k.ink, false));
  top(6, 0, 7, 8, 6, runner);
  barRoom(L);
  for (const x of [2, 14]) pubTable(L, x, 18, 4, 'clear');
}

// Everything in the room: the bar, the tables, the fire.
export function barRoom(L) {
  const { b, panel, top, lamps } = L;
  b(3, 3, 0, 14, 4, 1, M.WOOD_D); panel(3, 3, 0, 14, 4, bottles);
  // The bar, panelled all the way round.
  b(3, 1, 3, 14, 1, 1, M.WOOD_D); b(3, 2, 3, 14, 1, 1, M.WOOD);
  panel(3, 1, 3, 14, 2, joinery); panel(16, 1, 3, 14, 2, joinery, 2);
  panel(3, 1, 3, 1, 2, joinery, 3); panel(16, 1, 3, 1, 2, joinery, 1);
  top(3, 2, 3, 14, 1, barTop);
  for (let x = 4; x < 17; x += 2) b(x, 1, 5, 1, 1, 1, M.WOOD_D);
  pubTable(L, 3, 8, 3, 'cards'); pubTable(L, 12, 8, 3, 'meal');
  // The hearth in the right-hand wall. The flames over its log are the game's own, as at any other fire.
  b(19, 1, 8, 1, 7, 3, M.STONE); b(19, 8, 9, 1, 5, 1, M.STONE); b(19, 13, 9, 1, 1, 1, M.GRANITE);
  b(18, 1, 8, 1, 1, 3, M.STONE); for (const k of [8, 10]) b(18, 2, k, 1, 2, 1, M.STONE);
  b(18, 4, 8, 1, 1, 3, M.GRANITE); b(18, 1, 9, 1, 1, 1, M.LOG);
  for (const z of [6, 11]) { b(1, 6, z, 18, 1, 1, M.WOOD_D); lamps(1, 5, z, 18, 1, 2, 1); }
}

function workshop(p, { b, panel, table, lamps, roof, w, d }) {
  b(0, 0, 0, w, 1, d, M.CONCRETE);
  b(0, 1, 0, w, 5, 1, M.WOOD);
  for (const x of [0, w - 1]) for (const z of [1, d - 1]) b(x, 1, z, 1, 5, 1, M.LOG);
  b(0, 6, 0, w, 1, d, M.ROOF_TIN); roof(7, 0, d, M.WOOD, M.SHINGLE);
  b(1, 1, 1, w - 2, 3, 1, M.STEEL_D); panel(1, 1, 1, w - 2, 3, tools);
  table(1, 2, w - 2, 1); lamps(1, 5, 3, w - 2, d - 3, 2, 1);
}

// The mechanic's shed, open at the front and the sides: a bench along the back with a cabinet of tools over it, a lift with a car on it,
// the bed down the open side, and the tyres that pile up outside any garage, beside where the two bikes stand.
function mechyard(p, { b, panel, bed, lamps, w, d }) {
  b(0, 0, 0, w, 1, d, M.CONCRETE);
  b(0, 1, 0, 13, 6, 1, M.BARN_R); b(0, 7, 0, 13, 1, 12, M.ROOF_TIN); b(0, 6, 11, 13, 1, 1, M.BARN_R);
  for (const x of [0, 12]) { for (const z of [0, 11]) b(x, 1, z, 1, 6, 1, M.BLOCK_STEEL); b(x, 6, 1, 1, 1, 10, M.STEEL_D); }
  b(1, 1, 1, 11, 1, 1, M.WOOD_D); b(1, 2, 1, 11, 1, 1, M.WOOD);
  b(3, 3, 1, 7, 2, 1, M.BLOCK_STEEL); panel(3, 3, 1, 7, 2, handTools);
  // The arms of the lift reach in under the car, and it sits on them.
  for (const x of [3, 9]) { b(x, 1, 7, 1, 5, 1, M.CONT_B); b(x === 3 ? 4 : 7, 1, 7, 2, 1, 1, M.BLOCK_STEEL); }
  bed(1, 4);
  for (const z of [2, 3]) b(13, 1, z, 1, z, 1, M.TIRE);
  b(14, 1, 2, 1, 1, 1, M.CRATE_OPEN);
  for (const z of [3, 10]) lamps(1, 6, z, 11, 1, 2, 1);
}

// A saloon car, three wide and eight long, its nose to the front of the plot.
function car(p, { b, panel, top }) {
  if (p.lifted) return;
  b(0, 2, 0, 3, 1, 8, M.CAR_S); b(0, 3, 2, 3, 1, 4, M.CAR_GLASS); b(1, 1, 1, 1, 1, 6, M.IRON);
  for (const x of [0, 2]) {
    const side = x ? 1 : 3;
    for (const z of [1, 6]) { b(x, 1, z, 1, 1, 1, M.TIRE); panel(x, 1, z, 1, 1, wheel, side); }
    panel(x, 3, x ? 5 : 2, 4, 1, pillars, side);
  }
  panel(0, 2, 7, 3, 1, carEnd(false)); panel(2, 2, 0, 3, 1, carEnd(true), 2);
  top(0, 3, 2, 3, 4, carRoof);
}

// Four posts and a tarpaulin with a patch in it, a blackboard hung between the two at the back, and chairs. Nothing to write on: the children
// are too small to see over a table.
function school(p, { b, panel, top, lamps, w, d }) {
  for (const x of [0, w - 1]) for (const z of [0, d - 1]) b(x, 1, z, 1, 4, 1, M.WOOD_D);
  b(0, 5, 0, w, 1, d, M.TENT_B);
  const seed = h2(p.x0, p.z0), left = seed % 2 === 0;
  b(left ? 1 : w - 4, 5, d - 4, 3, 1, 2, M.CANVAS);
  b(1, 2, 0, w - 2, 3, 1, M.CONT_G); panel(1, 2, 0, w - 2, 3, blackboard(seed));
  lamps(1, 4, (d >> 1) + 1, w - 2, 1);   // far enough back that it hangs clear of the board from the seats
  for (const [x, z] of rowsOf(p)) {
    b(x, 1, z, 1, 1, 1, M.WOOD); top(x, 1, z, 1, 1, chairSeat);
    for (let side = 0; side < 4; side++) panel(x, 1, z, 1, 1, chair, side);
  }
}

function greenhouse(p, { b, pane, lamps, w, d }) {
  b(1, 1, 1, w - 2, 5, d - 2, 0);
  b(13, 0, 0, 4, 1, d, M.GRAVEL);   // the way through, door to door
  for (const z of [0, d - 1]) { b(0, 1, z, w, 5, 1, M.STEEL); for (const x of [1, 7, 18, 24]) pane(x, z, 5); b(13, 1, z, 4, 4, 1, 0); }
  for (const x of [0, w - 1]) { b(x, 1, 0, 1, 5, d, M.STEEL); for (const z of [1, 7, 13]) pane(x, z, 4, 1); }
  for (let i = 0; i < 5; i++) {
    const span = w - i * 6;
    for (const x of [i * 3, w - i * 3 - 4]) b(x, 6 + i, 0, 4, 1, d, M.GLASS_C);
    for (const z of [0, d - 1]) b(i * 3, 6 + i, z, span, 1, 1, M.GLASS_C);
    for (const z of [0, 6, 11, d - 1]) for (const x of [i * 3, w - i * 3 - 4]) b(x, 6 + i, z, 4, 1, 1, M.STEEL);
  }
  for (const x of [3, 8, 19, 24]) { b(x, 1, 2, 3, 1, d - 4, M.SOIL); for (let z = 2; z < d - 2; z += 2) b(x, 2, z, 3, 1, 1, M.WHEAT); }
  for (const z of [6, 11]) { b(4, 6, z, w - 8, 1, 1, M.STEEL); lamps(4, 5, z, w - 8, 1, 2, 1); }
}

// Out in the lanes: planks on two legs with a bench down either side, and a lamp on a post at the end of some of them.
function picnic(p, { b, top, w }) {
  for (const z of [0, 4]) b(0, 1, z, w, 1, 1, M.WOOD);
  for (const x of [1, w - 2]) b(x, 1, 2, 1, 1, 1, M.WOOD_D);
  b(0, 2, 1, w, 1, 3, M.WOOD); top(0, 2, 1, w, 3, tabletop(p.setting, p.tone));
  if (p.lamp) { b(w, 1, 2, 1, 5, 1, M.BLOCK_STEEL); b(w - 1, 5, 2, 1, 1, 1, M.LAMP); }
}

// --- Added to what the game builds ----------------------------------------------------------------------------------------------------
// Logs crossed round the fire in the square, open in the middle: the flames are the game's own.
function bonfire(p, { b, w, d }) {
  const x = w >> 1, z = d >> 1;
  for (const side of [-1, 1]) { b(x - 2, 1, z + 2 * side, 5, 1, 1, M.LOG); b(x + 2 * side, 2, z - 2, 1, 1, 5, M.LOG); }
}

// A sheltered lookout on the tower's own stair: log posts at the corners in steel shoes, boards either side of each, the middle of every
// face open to shoot from over a waist-high rail, a low hipped roof, and braces under the floor where it stands out.
function tower(p, { put }) {
  const large = p.x1 - p.x0 === 6, deck = p.h + 1, x = p.x0 - 1, z = p.z0 - 1, n = p.x1 - p.x0 + 3, shingle = large ? M.SHINGLE_R : M.SHINGLE;
  for (const i of [0, n - 1]) {
    put(x + i, deck + 1, z, 1, 1, n, M.WOOD); put(x, deck + 1, z + i, n, 1, 1, M.WOOD);
    for (const k of [0, n - 1]) {
      put(x + i, deck + 1, z + k, 1, 4, 1, M.LOG); put(x + i, deck + 1, z + k, 1, 1, 1, M.BLOCK_STEEL);
      put(x + (i ? i - 1 : 1), deck + 2, z + k, 1, 2, 1, M.PLANK); put(x + i, deck + 2, z + (k ? k - 1 : 1), 1, 2, 1, M.PLANK);
    }
    put(x + i, deck + 4, z, 1, 1, n, M.WOOD_D); put(x, deck + 4, z + i, n, 1, 1, M.WOOD_D);
    for (const k of [1, n - 2]) { put(x + i, deck - 1, z + k, 1, 1, 1, M.LOG); put(x + k, deck - 1, z + i, 1, 1, 1, M.LOG); }
  }
  // The lowest course is set out past the rails, and the next in from its edge, so the floodlights on the gate towers stand clear of it.
  put(x, deck + 5, z, n, 1, n, shingle); put(x + 1, deck + 6, z + 1, n - 2, 1, n - 2, shingle);
  if (large) put(x + 3, deck + 7, z + 3, n - 6, 1, n - 6, shingle);
}

// Six beds either side of an aisle in place of the row along the back, whose way out is laced up behind them, and the bench for those
// waiting up by the door. Nothing else stands by the beds but the doctor's table.
export function clinic(p, { put, face }) {
  const u0 = (u, a) => (p.fx ? p.x1 - u - a + 1 : p.x0 + u), v0 = (v, l) => (p.fz ? p.z1 - v - l + 1 : p.z0 + v);
  const T = (u, y, v, a, h, l, id) => put(u0(u, a), y, v0(v, l), a, h, l, id);
  T(1, 1, 1, 14, 3, 3, 0); T(1, 1, 6, 1, 3, 3, 0); T(14, 1, 5, 1, 1, 4, 0);
  T(13, 1, 0, 2, 3, 1, M.TENT_W);
  T(1, 1, 9, 1, 2, 2, 0); T(12, 3, 9, 1, 1, 1, 0);
  T(1, 1, 10, 2, 3, 1, 0); T(14, 1, 9, 1, 1, 2, M.PLANK);
  for (const u of [1, 11]) for (const v of [1, 4, 7]) {
    T(u, 1, v, 4, 1, 2, M.MATTRESS); T(u === 1 ? 1 : 14, 1, v, 1, 1, 2, M.PILLOW);
    const made = [h2(p.x0 + u, p.z0 + v), !!p.fx !== (u === 11), true, true];
    face(u0(u, 4), 1, v0(v, 2) + 1, 'U', 4, 2, linen(...made)); drape(face, u0(u, 4), 1, v0(v, 2), 4, 2, ...made);
  }
}

// Under canvas, the same beds as indoors, in whatever blankets there were.
function bedding(p, { put, face }) {
  for (const x of p.cots) {
    put(x, 1, p.z0 + 1, 2, 2, 6, 0); put(x, 1, p.z0 + 1, 2, 1, 4, M.MATTRESS); put(x, 1, p.z0 + 1, 2, 1, 1, M.PILLOW);
    face(x, 1, p.z0 + 4, 'U', 2, 4, linen(h2(x, p.z0))); drape(face, x, 1, p.z0 + 1, 2, 4, h2(x, p.z0));
  }
}

// Some of the beds and the far fields are planted in rows the other way.
function crops(p, { put }) {
  if (!p.across) return;
  const garden = p.t === 'garden', e = garden ? 1 : 0;
  for (let x = p.x0 + e; x <= p.x1 - e; x++) for (let z = p.z0 + e; z <= p.z1 - e; z++) {
    const row = (x - p.x0 - e) % 2 === 0, k = h2(x, z) % 100, tomato = p.kind === 'tomato' || (!garden && p.kind !== 'corn' && h2(x >> 3, z >> 3) % 2);
    put(x, 1, z, 1, 1, 1, row ? M.LEAF2 : 0);
    put(x, 2, z, 1, 1, 1, !row || k >= (garden ? 60 : 70) ? 0 : k < (garden ? 22 : 26) ? (tomato ? M.TOMATO : M.CORN) : M.LEAF);
  }
}

// The line without the tub that stood loose beside it.
function laundry(p, { put }) { put(p.x0 + 1, 1, p.z0 + 3, 1, 1, 1, 0); }

// The poles and frames that carry the lamps, in plain dark steel.
function lights(p, { put }) {
  const W = p.x1 - p.x0 + 1, D = p.z1 - p.z0 + 1;
  for (const [x, z] of [[p.x0, p.z0], [p.x1, p.z1]]) put(x, 1, z, 1, 7, 1, M.BLOCK_STEEL);
  put(p.x0, 8, p.z0, W, 1, D, M.BLOCK_STEEL);
}
function flood(p, { put }) {
  const x = p.x0 + 1, z = p.z0 + 1;
  if (!p.roof) put(x, p.h - 2, z, 1, 3, 1, M.BLOCK_STEEL);
  if (p.dx) put(x, p.h + 1, z - 1, 1, 2, 3, M.BLOCK_STEEL); else put(x - 1, p.h + 1, z, 3, 2, 1, M.BLOCK_STEEL);
}

// The name over the south gate, painted on the top of the wall there, and a lamp either side under it.
function gatesign(p, { b, panel, w }) {
  panel(0, p.tall - 1, 0, w, 2, gateName(p.name));
  for (const x of [1, w - 2]) b(x, p.tall - 2, 0, 1, 1, 1, M.LAMP);
}
// What it costs to be let in for good, where that is for sale. (How much is the game's to say: items.js. It is put on the part before it is
// painted.)
function fee(p, { face }) { if (p.fee) face(p.from[0], p.tall - 1, p.from[1], p.side, 24, 2, notice(`CITIZENSHIP ${p.fee} SPADES`)); }

// One run of the wall, from a corner or a gate to the next: its boards on both faces, and the concrete along the top of it. Only paint.
function wallface(p, { face }) {
  const [x, z, dx, dz, from, to, length] = p.run, H = p.tall, seed = p.tone, gateLast = from === 0, inner = { S: 'N', N: 'S', E: 'W', W: 'E' }[p.side];
  const lo = from + (from ? 5 : 3), hi = to - (to === length ? 3 : 5);
  face(x + dx * lo - dz, H - 1, z + dz * lo + dx, p.side, hi - lo, 2, coping(seed, false));
  face(x + dx * (hi - 1), H, z + dz * (hi - 1), inner, hi - lo, 1, coping(seed, true));
  face(x + dx * from, 1, z + dz * from, p.side, to - from, H - 2, boards(seed, false, gateLast));
  // The wall is two blocks deep, and the inside of it stops short of the corners.
  const a = Math.max(from, 2), b = Math.min(to, length - 2);
  face(x + dx * (b - 1) + dz, 1, z + dz * (b - 1) - dx, inner, b - a, H - 2, boards(seed, true, gateLast));
  if (!p.words) return;
  const span = noticeWidth(p.words), at = gateLast ? to - 6 - span : from + 6;
  face(x + dx * at - dz, H - 1, z + dz * at + dx, p.side, span, 2, notice(p.words));
}
