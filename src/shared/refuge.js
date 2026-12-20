// The new B.S.R.C., on trial along with the new Providence: the state's quarantine as it was worked out in the Mercer walkthrough, stood on
// the plots, gates and lanes it already has. Poured concrete under flat roofs, a reading room that takes admissions, a staff canteen that is
// the bar now, and a checkpoint at the south gate. What the two settlements have in common is in providence.js.
//   refitRefuge  goes over the finished plan, as refit does there
//   STATE        puts what is the state's own in the world
// The walk-ups, the demountables, the school and the kitchen are built elsewhere too, out of other things (see fitOut).
// Heights here count from the floor: y 0 is the floor itself, y 1 the first row above it.
import { M } from './materials.js';
import { LIE, barRoom, clinic, empty, frame, layYard, liftCar, makeBeds, nameGates, placer, seatBar, setTable, settleHome, skin, spread, ward, within } from './providence.js';
import { board, cabinetry, order, stock, tabletop } from './finishes.js';

// Rebuilt from the ground up, and how high each is (a walk-up by its floors). The towers, the wall, the yards and the flags stay the game's own.
const REBUILT = { stall: 7, commons: 12, bar: 8, rowhouse: 0, trailer: 6, school: 6, kitchen: 6, mechyard: 7, workshop: 9, table: 5 };
const ADDED = new Set(['bonfire', 'clinic', 'shelter', 'laundry', 'lights', 'flood']);
// A storey of a walk-up: a slab and five clear.
export const RISE = 6;

// A walk-up this big has a second bed to a floor, along the back wall past the stair.
export const twoBeds = (w, d) => w >= 11 && d >= 10;

// The sizes a walk-up works out for itself from its plot: its front wall, how wide its windows are, and where the one in the side goes.
function flatPlan(p) {
  const { w, d } = frame(p), front = d - 2, side = front % 2 ? 2 : 3;
  return { front, w, d, width: w >= 11 ? 3 : 2, side, sideZ: (front + 1 - side) / 2 };
}

export function refitRefuge(c, clear) {
  const ox = c.cx - 176, oz = c.cz - 160, hall = c.parts.find((p) => p.t === 'commons');
  // The west avenue ran into the back of the hall. It turns outside it now, and the stall that faced it there steps back with it, clear of
  // the end post of the one round the corner.
  const bend = c.lanes.find((l) => l.x0 === l.x1 && l.x0 >= hall.x0 && l.x0 <= hall.x1 && l.z1 >= hall.z0), was = bend.x0, by = hall.x0 - 5 - was;
  for (const l of c.lanes) { if (l.x0 === was) l.x0 += by; if (l.x1 === was) l.x1 += by; }
  spread(c, clear, ox, oz, (p) => (p.t === 'stall' && p.face === 'E' && p.x1 === was - 5 && p.z1 >= bend.z0 && p.z0 <= bend.z1 ? [by, -1] : [0, 0]));
  for (const p of c.parts) {
    const lx = p.x0 - ox, lz = p.z0 - oz;
    if (ADDED.has(p.t)) {
      p.refit = 'added'; p.kit = 'state';
      if (p.t === 'shelter') makeBeds(c, p); else if (p.t === 'clinic') ward(c, p);
      continue;
    }
    if (!(p.t in REBUILT)) continue;
    p.refit = true; p.kit = 'state'; p.h = REBUILT[p.t];
    const F = frame(p), place = placer(p);
    if (p.t !== 'stall' && p.t !== 'table') clear(p.x0, p.z0, p.x1, p.z1);
    if (p.t === 'commons') admissions(c, p, F, place);
    else if (p.t === 'bar') {
      const spot = seatBar(c, p), fire = c.fires.find((f) => f.hearth && within(p)({ x: f.x + .5, z: f.z + .5 }));
      // The stools are one along from where they were; those being served go between them.
      for (const q of c.bar.pois) if (q.kind === 'browse') q.x += 1;
      for (const x of [1, 13]) for (const a of [1, 3, 5]) spot(x + a, 19.5, 'sit', 0, 1, true);
      const glow = c.lights.filter((l) => l.r === 14 && within(p)({ x: l.x + .5, z: l.z + .5 })), [i, j] = F.at(18.5, 9.5).map(Math.floor);
      for (const q of [fire, ...glow]) { q.x = i; q.z = j; }
      p.far = M.CONCRETE; p.roof = M.ROOF_GRAVEL;
    } else fitOut(c, p, lx, lz);
  }
  liftCar(c);
  // The name over every gate, what it costs to be let in for good beside it, and the checkpoint inside the south one: a booth looking out
  // over the way in, and a barrier down either side of that.
  nameGates(c, { kit: 'state' }, true);
  const g = c.gates.find((q) => q.side === 'S'), x = g.x0 - 6, z = g.z0 - 14;
  const booth = { kit: 'state', sign: undefined, h: 6, far: M.CONCRETE_D, roof: M.STEEL_D, ways: [[x + 2, z, x + 2, z], [x + 5, z + 3, x + 5, z + 4]] };
  skin(c, 'booth', x, z, x + 6, z + 6, booth);
  for (const k of [1, 9]) skin(c, 'barrier', g.x0 + k, g.z0 - 12, g.x0 + k, g.z0 - 3, { kit: 'state', sign: undefined, h: 2, roof: M.JERSEY });
  // One of the two on the gate mans it, at its window.
  const watch = c.sentries.find((q) => q.x > x && q.x < x + 7 && q.z > z && q.z < z + 7);
  if (watch) Object.assign(watch, { x: x + 4.3, z: z + 3.5, yaw: Math.PI / 2 });
}

// The ordinary plots, whoever's they are: a stall, a picnic table, the mechanic's yard, a walk-up, a demountable, a house, a school, a kitchen.
// Their people's places and their ways in, and what they are made of seen from far off.
export function fitOut(c, p, lx, lz) {
  const { w, d } = frame(p), place = placer(p), add = (...q) => c.pois.push(place(...q)), state = p.kit === 'state', { F, open, doorstep } = doors(c, p);
  if (p.t === 'stall') p.tone = lx * 7 + lz;
  else if (p.t === 'table') setTable(p, lx, lz);
  else if (p.t === 'mechyard') layYard(c, p);
  else if (p.t === 'rowhouse') {
    const { front, side, sideZ } = flatPlan(p), at = F.at(p.door + p.dw / 2, d + 1.2);
    p.variant = (lx * 7 + lz) % 3; p.h = p.floors * RISE + (state ? 1 : 3);
    p.wall = p.far = (state ? [M.CONCRETE, M.PLASTER2, M.CONCRETE] : [M.BRICK_R, M.BRICK_B, M.BRICK_R2])[p.variant];
    p.roof = state ? M.CONCRETE_D : p.variant === 1 ? M.SHINGLE_R : M.SHINGLE;
    overhang(c, p, F, side, sideZ);
    empty(c, p);
    doorstep(at, at.map(Math.floor), 2);
    add(w - 2, front - LIE, 'sleep', 0, -1);
    if (twoBeds(w, d)) add(6 + LIE, 2, 'sleep', 1, 0);
    open([0, front - 1, 4, 3], [1, 5, 2, 1]);
  } else if (p.t === 'trailer') {
    const cx = (p.x0 + p.x1) >> 1;
    p.far = M.CLAP_W; p.roof = M.ROOF_TIN;
    empty(c, p);
    doorstep([cx + .5, p.z1 + 2.2], [cx, p.z1 + 1], w - 2);
    for (const x of cots(w)) add(x + 1, 1 + LIE, 'sleep', 0, 1);
    open([w - 4, d - 3, 4, 3]);
  } else if (p.t === 'school') {
    p.far = state ? M.CONCRETE : M.CLAP_G; p.roof = state ? M.ROOF_TIN : M.SHINGLE;
    empty(c, p);
    for (const z of [4, 7]) for (let x = 1; x < w - 4; x++) add(x + .5, z + .5, 'class', 0, -1, { seat: true });
    add(w / 2, 2.6, 'teach', 0, 1);
    // In between the desks, as ever, they squeeze past.
    open([1, 2, w - 2, d - 3], [w - 4, d - 2, 4, 3]);
  } else if (p.t === 'kitchen') {
    p.far = state ? M.CONCRETE : M.BRICK_B; p.roof = state ? M.ROOF_TIN : M.SHINGLE;
    // Where its counter looks straight at the back of a stall, the front is drawn in to leave a lane between them.
    const back = Math.min(...c.parts.filter((q) => q !== p && q.x0 <= p.x1 && q.x1 >= p.x0 && q.z0 > p.z1 && q.t !== 'lights').map((q) => q.z0)), cut = state ? 0 : Math.max(0, 4 - (back - p.z1));
    if (cut) {
      for (const q of [...c.pois, ...c.lights]) if (q.x >= p.x0 && q.x <= p.x1 + 1 && q.z >= p.z1 && q.z <= p.z1 + 2) q.z -= cut;
      p.z1 -= cut;
    }
    open([w - 4, d - cut - 3, 3, 3]);
  } else if (p.t === 'shack') settleHome(c, p, lx, lz);
}

// The clerk's way round the end of the desk to their place behind it, whatever the walking grid makes of a gap that narrow.
export function aroundDesk(c, p) { doors(c, p).open([(frame(p).w >> 1) - 4, 3, 3, 6]); }

// What every home needs doing at its door.
export function doors(c, p) {
  const F = frame(p), { d } = F;
  // Ways in that are always open, whatever the walking grid makes of a door one or two blocks wide.
  const open = (...ways) => { p.ways = ways.map(([x, z, a, l]) => { const [i, j, A, B] = F.rect(x, z, a, l); return [i, j, i + A - 1, j + B - 1]; }); };
  // Whoever stands about at the door, and the light over it, over to where the door is now.
  const doorstep = ([fx, fz], [lampX, lampZ], x) => {
    const q = c.pois.find((v) => v.kind === 'stand' && Math.hypot(v.x - fx, v.z - fz) < .1), l = c.lights.find((v) => v.x === lampX && v.z === lampZ);
    // (Nobody, where the place next door is too close.)
    if (q) { [q.x, q.z] = F.at(x, d + 1.2); if (c.parts.some((v) => v !== p && v.x0 < q.x + .4 && v.x1 + 1 > q.x - .4 && v.z0 < q.z + .4 && v.z1 + 1 > q.z - .4)) c.pois = c.pois.filter((v) => v !== q); }
    if (l) { const [i, j] = F.at(x, d + .5); l.x = Math.floor(i); l.z = Math.floor(j); }
  };
  return { F, open, doorstep };
}

// What of a walk-up can stand out over its neighbours' ground a block, with daylight left between (two walk-ups may both want to): its
// slabs down either side and at the back. And whether there is anything to see out of the windows in its sides.
function overhang(c, p, F, side, sideZ) {
  const S = p.face === 'S', r = { x0: p.x0, x1: p.x1, z0: p.z0, z1: p.z1 };
  for (const edge of ['x0', 'x1', S ? 'z0' : 'z1']) {
    const n = { ...r };
    n[edge] += edge[1] === '0' ? -1 : 1;
    const crowded = c.parts.some((q) => { const gap = q.t === 'rowhouse' ? 2 : 1; return q !== p && q.x0 - gap <= n.x1 && q.x1 + gap >= n.x0 && q.z0 - gap <= n.z1 && q.z1 + gap >= n.z0; });
    if (!crowded) r[edge] = n[edge];
  }
  p.sides = [];
  if (r.x0 < p.x0) p.sides.push(S ? -1 : F.w);
  if (r.x1 > p.x1) p.sides.push(S ? F.w : -1);
  p.rear = S ? r.z0 < p.z0 : r.z1 > p.z1;
  const free = (x, z, l) => { const [a, k, A, K] = F.rect(x, z, 1, l); return !c.parts.some((q) => q !== p && q.x0 < a + A && q.z0 < k + K && q.x1 >= a && q.z1 >= k); };
  p.living = free(F.w, sideZ, side); p.landing = free(-1, 1, 2);
}

// Where the beds stand along the back of the quarters.
const cots = (w) => (w >= 11 ? [1, Math.floor((w - 2) / 2), w - 3] : [1, w - 3]);

// The reading room's people: the clerk at the desk across the top of the aisle and the queue down it, readers at the tables and the stacks,
// and six beds along the walls between the two.
const BEDS = [11, 14, 17], TABLES = [21, 27], STACKS = [4, 9];
function admissions(c, p, F, place) {
  empty(c, p);
  const { w } = F, mid = w / 2, hall = (x, z, kind, dx, dz, extra) => c.hallPois.push(place(x, z, kind, dx, dz, { hall: true, ...extra }));
  p.far = M.CONCRETE; p.roof = M.CONCRETE;
  c.fires = c.fires.filter((f) => !(f.hearth && within(p)({ x: f.x + .5, z: f.z + .5 })));
  for (const z of BEDS) { c.pois.push(place(1 + LIE, z + 1, 'sleep', 1, 0)); c.pois.push(place(w - 1 - LIE, z + 1, 'sleep', -1, 0)); }
  const [dx, dz] = F.at(mid, 31.5);
  c.clerk = { ...place(mid, 4.2, 'stand', 0, 1), doorX: dx, doorZ: dz };
  c.spots.pulpit = place(10.2, 7.4, 'stand', 0, 1);
  c.spots.aisle = place(mid, 19, 'stand', 0, -1);
  c.hallPois = [];
  for (const x of [3, 19]) for (const z of TABLES) for (const k of [.9, 2.5, 4.1]) hall(x + k, z + 2.5, 'sit', 0, -1, { seat: true });
  for (const x of [2, 18]) { hall(x + 2, 5.8, 'work', 0, -1); hall(x + 5, 8.2, 'work', 0, 1); hall(x + 3.5, 20.3, 'work', 0, 1); }
  for (const [x, z] of [[6, 31.2], [20.5, 31.2], [8, 13], [19, 16], [8.2, 19], [19, 12.4]]) { hall(x - .8, z, 'talk', 1, 0); hall(x + .8, z + .2, 'talk', -1, 0); }
  c.hallQueue = [];
  for (let k = 0; k < 14; k++) { const q = place(mid + [0, .2, -.15][k % 3], 7.4 + k * 1.5, 'stand', 0, -1, { hall: true }); q.yaw = Math.atan2(c.clerk.x - q.x, c.clerk.z - q.z); c.hallQueue.push(q); }
}

// --- The buildings -----------------------------------------------------------------------------------------------------------------
export const STATE = { commons: library, bar: canteen, rowhouse: walkup, trailer: quarters, school, kitchen, clinic: ward2, gatename, fee, booth, barrier };

// Two to four storeys of poured concrete, the slab of every floor standing out past the walls in a darker pour, deep piers between paired
// windows, and a stair in the back corner that goes up in two flights with a level turn. One room to a floor, a bed by the front window and, where there is the
// room for it, another along the back.
// Carver Yard's are the old mill houses: the same rooms in brick under a pitched roof, stone sills to the windows, a timber hood over the
// door, and a bay standing out over the lane.
export function walkup(p, { b, w, d, pane, bed, table, top, lamps, roof }) {
  const { front, width, side, sideZ } = flatPlan(p), { variant, floors, wall } = p, state = p.kit === 'state', band = M.CONCRETE_D, slab = state ? M.CONCRETE : M.WOOD_FLOOR;
  b(0, 0, 0, w, 1, d, slab);
  for (let f = 0; f < floors; f++) {
    const y = RISE * f;
    b(1, y + 1, 1, w - 2, 5, front - 1, 0);
    for (const x of [0, w - 1]) b(x, y + 1, 0, 1, 5, front + 1, wall);
    for (const z of [0, front]) b(1, y + 1, z, w - 2, 5, 1, wall);
    b(0, y + 6, 0, w, 1, front + 1, state ? slab : wall); if (!state) b(1, y + 6, 1, w - 2, 1, front - 1, slab);
    // Each step of the stair laps the one before it.
    if (f < floors - 1) {
      b(1, y + 6, 1, 4, 1, 5, 0);
      b(1, y + 3, 1, 4, 1, 2, slab);
      for (let i = 0; i < 3; i++) { b(1, y + Math.max(1, i), 5 - i, 2, i ? 2 : 1, 1, slab); b(3, y + 3 + i, 3 + i, 2, 2, 1, slab); }
    }
    if (!f) { b(1, 1, front, 2, 3, 1, 0); b(0, 4, front + 1, 4, 1, 1, state ? M.BLOCK_STEEL : M.WOOD_D); if (!state) for (const x of [0, 3]) b(x, 1, front + 1, 1, 3, 1, M.WOOD_D); }
    for (const x of f ? [1, w - width - 1] : [w - width - 1]) {
      if (state) { pane(x, front, width, 0, y + 2); continue; }
      const bay = f && x === (variant === 1 ? 1 : w - width - 1) ? 1 : 0;
      if (bay) { b(x - 1, y, front + 1, width + 2, 6, 1, wall); b(x, y + 2, front, width, 3, 1, 0); } else b(x, y + 5, front + 1, width, 1, 1, wall);
      b(x, y + 1, front + 1, width, 1, 1, M.LIMESTONE);
      pane(x, front + bay, width, 0, y + 2);
    }
    if (w >= 10) pane(w - 4, 0, 2, 0, y + 3, 2);
    if (p.living) pane(w - 1, sideZ, side, 1, y + 2);
    if (p.landing) pane(0, 1, 2, 1, y + 4, 2);
    // The slab runs out at every storey but the street's, on uprights clear of the windows.
    if (state) for (const x of p.sides) {
      b(x, y + 6, 0, 1, 1, front + 1, band);
      if (f) { for (const k of [0, front]) b(x, y + 1, k, 1, 5, 1, band); if (variant === 1 && x === w) b(x, y + 1, sideZ - 1, 1, 5, 1, wall); }
    }
    if (state && p.rear) {
      b(0, y + 6, -1, w, 1, 1, band);
      if (f) {
        for (const x of [0, w - 1]) b(x, y + 1, -1, 1, 5, 1, band);
        if (w >= 10) { pane(2, 0, 2, 0, y + 4, 2); if (variant !== 2) b(w - 5, y + 1, -1, 1, 5, 1, wall); } else pane(w - 4, 0, 2, 0, y + 4, 2);
      }
    }
    if (state) {
      b(0, y + 6, front + 1, w, 1, 1, band);
      for (const x of [0, w - 1]) b(x, y + 1, front + 1, 1, 5, 1, band);
      if (w >= 10) b(width + 1, y + 1, front + 1, 1, 5, 1, slab);
    } else if (f) {
      if (p.living && p.sides.includes(w)) { b(w, y + 1, sideZ, 1, 1, side, M.LIMESTONE); b(w, y + 5, sideZ - 1, 1, 1, side + 2, wall); }
      if (p.rear && w >= 10) { b(w - 4, y + 2, -1, 2, 1, 1, M.LIMESTONE); b(w - 5, y + 5, -1, 4, 1, 1, wall); }
    }
    // Where the survivor wakes there is one bed, against the back wall with its foot to the window.
    const alone = f > 0 && f === p.wake;
    if (alone) bed(w - 3, 1, 'back', y + 1); else bed(w - 3, front - 4, 'front', y + 1);
    if (w >= 11) b(5, y + 1, 1, 1, 5, 4, state ? M.PLASTER : M.WOOD);
    if (!alone && twoBeds(w, d)) { bed(6, 1, 'left', y + 1); if (w > 12) { table(10, 1, 2, 2, y + 1); top(10, y + 2, 1, 2, 2, tabletop('notes')); } }
    lamps(1, y + 5, 6, w - 2, front - 6);
  }
  const y = floors * RISE;
  if (!state) {
    // The roof comes out past the walls at the eaves and over the front, each course of it lapping the one below.
    const courses = Math.ceil(w / 4);
    roof(y + 1, 0, front + 1, wall, p.roof);
    for (const x of p.sides) b(x, y, 0, 1, 1, front + 1, M.WOOD_D);
    for (const z of p.rear ? [-1, front + 1] : [front + 1]) {
      b(0, y, z, w, 1, 1, M.WOOD_D);
      for (let i = 0; i < courses; i++) { const a = Math.min(3, w - 4 * i); for (const x of [2 * i, w - 2 * i - a]) b(x, y + 1 + i, z, a, 1, 1, p.roof); }
    }
    b(w - 2, y + 1, 1, 1, courses + 1, 2, M.BRICK_B);
    return;
  }
  for (const z of [0, front]) b(0, y + 1, z, w, 1, 1, band);
  for (const x of [0, w - 1]) b(x, y + 1, 1, 1, 1, front - 1, band);
  if (variant === 1) b(1, y + 1, 1, 3, 1, 2, M.BLOCK_STEEL);
}

// Demountable housing: white board on a steel sill, a shelf to write at under the window, and a way across between it and the beds.
export function quarters(p, { b, w, d, pane, bed, table, lamps }) {
  const front = d - 2;
  b(0, 0, 0, w, 1, d, M.CONCRETE);
  b(1, 1, 1, w - 2, 5, front - 1, 0);
  for (const x of [0, w - 1]) b(x, 1, 0, 1, 5, front + 1, M.CLAP_W);
  for (const z of [0, front]) b(1, 1, z, w - 2, 5, 1, M.CLAP_W);
  b(0, 6, 0, w, 1, d, M.ROOF_TIN);
  b(0, 1, front, w, 1, 1, M.BLOCK_STEEL);
  b(w - 3, 1, front, 2, 3, 1, 0);
  pane(1, front, w - 5, 0, 3, 2);
  table(1, front - 1, w - 5, 1);
  for (const x of cots(w)) bed(x, 1);
  lamps(1, 5, 1, w - 2, front - 1);
}

// The back and sides of a service building, under tin: the state's concrete, or a board schoolroom and a brick kitchen with a gable on top.
function service(p, { b, w, d, roof }) {
  const state = p.kit === 'state';
  b(0, 0, 0, w, 1, d, state ? M.TILE : M.WOOD_FLOOR);
  b(1, 1, 1, w - 2, 5, d - 1, 0);
  b(0, 1, 0, w, 5, 1, p.far);
  for (const x of [0, w - 1]) b(x, 1, 1, 1, 5, d - 1, p.far);
  b(0, 6, 0, w, 1, d, M.ROOF_TIN);
  if (!state) roof(7, 0, d, p.far, M.SHINGLE);
}
export function school(p, L) {
  const { b, w, d, pane, table, lamps } = L;
  service(p, L);
  b(1, 1, d - 1, w - 2, 5, 1, p.far);
  b(w - 3, 1, d - 1, 2, 3, 1, 0);
  pane(1, d - 1, w - 5);
  b(2, 2, 0, w - 4, 3, 1, M.CONT_G); b(2, 1, 1, w - 4, 1, 1, M.WOOD);
  for (const z of [3, 6]) { table(1, z, w - 5, 1); b(1, 1, z + 1, w - 5, 1, 1, M.WOOD_D); }
  lamps(1, 5, 2, w - 2, d - 4);
}
export function kitchen(p, L) {
  const { b, w, d, panel, top, lamps } = L;
  service(p, L);
  b(1, 1, 1, w - 2, 2, 1, M.BLOCK_STEEL); panel(1, 1, 1, w - 2, 2, cabinetry('tools'));
  b(1, 1, d - 2, w - 4, 1, 1, M.WOOD); top(1, 1, d - 2, w - 4, 1, tabletop('meal'));
  b(1, 5, d - 1, w - 2, 1, 1, p.kit === 'state' ? M.STEEL_D : M.WOOD_D);
  lamps(1, 5, 2, w - 2, d - 4);
}

// The old reading room takes admissions. The desk looks down the aisle to the gate, the records are in steel along the back wall, and what
// is left of the books stands in the stacks either side.
function library(p, { b, w, pane, panel, lamps, top, bed, table }) {
  b(0, 0, 0, w, 1, 38, M.TILE);
  b(1, 1, 1, w - 2, 10, 32, 0);
  for (const x of [0, w - 1]) { b(x, 1, 0, 1, 10, 34, M.CONCRETE); for (const z of [4, 11, 18, 25]) pane(x, z, 4, 1, 4, 4); }
  for (const z of [0, 33]) b(1, 1, z, w - 2, 10, 1, M.CONCRETE);
  b(0, 11, 0, w, 1, 38, M.CONCRETE_D); b(0, 12, 0, w, 1, 38, M.CONCRETE);
  b(11, 1, 33, 5, 5, 1, 0);
  for (const x of [2, 7, 17, 22]) pane(x, 33, 3, 0, 3, 5);
  for (const x of [0, 5, 10, 16, 21, 26]) b(x, 1, 36, 1, 10, 2, M.CONCRETE_D);
  b(6, 7, 37, 15, 2, 1, M.STEEL_D); panel(6, 7, 37, 15, 2, board('READING ROOM', '#39434a', false));
  b(6, 9, 37, 15, 2, 1, M.CONCRETE_D);
  lamps(11, 10, 34, 5, 3);
  for (const z of [5, 15, 25]) { b(1, 10, z, w - 2, 1, 1, M.CONCRETE_D); lamps(1, 9, z, w - 2, 1, 2, 1); }
  for (const x of [2, 18]) for (const z of STACKS) { b(x, 1, z, 7, 4, 1, M.WOOD_D); panel(x, 1, z, 7, 4, stock('books', x + z)); }
  for (const x of [3, 19]) for (const z of TABLES) { table(x, z, 5, 2); top(x, 2, z, 5, 2, tabletop(z === 21 ? 'notes' : 'clear')); b(x, 1, z + 2, 5, 1, 1, M.WOOD_D); }
  for (const z of BEDS) { bed(1, z, 'left'); bed(w - 5, z, 'right'); }
  b(11, 1, 5, 5, 1, 1, M.WOOD);
  for (const x of [9, 17]) b(x, 1, 15, 1, 9, 1, M.CONCRETE_D);
  for (const x of [3, 17]) { b(x, 1, 1, 7, 4, 1, M.BLOCK_STEEL); panel(x, 1, 1, 7, 4, cabinetry('tools')); }
  pane(10, 0, 7, 0, 5);
}

// The staff canteen, under the same slab and piers: its serving counter is the bar now. Benches out front under the name.
function canteen(p, L) {
  const { b, panel, pane, lamps, w } = L;
  b(0, 0, 0, w, 1, 18, M.TILE);
  b(1, 1, 1, w - 2, 6, 13, 0);
  b(0, 1, 0, w, 6, 1, M.CONCRETE);
  for (const x of [0, w - 1]) { b(x, 1, 1, 1, 6, 14, M.CONCRETE); pane(x, 4, 3, 1); }
  b(1, 1, 14, w - 2, 6, 1, M.CONCRETE_D);
  b(8, 1, 14, 4, 4, 1, 0);
  for (const x of [2, 13]) pane(x, 14, 5);
  b(0, 7, 0, w, 1, 18, M.CONCRETE_D); b(0, 8, 0, w, 1, 15, M.ROOF_GRAVEL);
  for (const x of [0, 7, 12, 19]) b(x, 1, 17, 1, 6, 1, M.CONCRETE);
  b(4, 5, 17, 12, 2, 1, M.CONT_G); panel(4, 5, 17, 12, 2, board('THE CURFEW', '#40564f', false));
  for (const x of [3, 16]) b(x, 6, 16, 1, 1, 1, M.LAMP);
  for (const x of [1, 13]) { b(x, 1, 18, 6, 1, 2, M.WOOD); b(x, 2, 18, 6, 1, 1, M.CONT_G); }
  barRoom(L);
}

// The doctor's tent has a frame to its way in, and a skirt round the foot of the canvas: steel and blue, unless the town has its own.
export function ward2(p, L) {
  clinic(p, L);
  const { b } = L, skirt = p.skirt || M.TENT_B, post = p.post || M.BLOCK_STEEL;
  for (const x of [0, 15]) b(x, 1, 0, 1, 2, 12, skirt);
  for (const x of [0, 12]) b(x, 1, 11, 4, 2, 1, skirt);
  for (const x of [3, 12]) b(x, 1, 11, 1, 4, 1, post);
  b(3, 5, 11, 10, 1, 1, post); b(4, 4, 11, 8, 1, 1, skirt);
}

// --- The gates -----------------------------------------------------------------------------------------------------------------------
function gatename(p, { face, put }) {
  face(p.from[0], 9, p.from[1], p.side, 11, 2, board('BSRC', '#39464b', false));
  if (p.side === 'S') for (const x of [p.x0 + 1, p.x1 - 1]) put(x, 8, p.z0, 1, 1, 1, M.LAMP);
}
// (How much is the game's to say: items.js. It is put on the part before it is painted.)
function fee(p, { face }) { if (p.fee) face(p.from[0], 9, p.from[1], p.side, 24, 2, order(`CITIZENSHIP ${p.fee} SPADES`)); }

function booth({ x0: x, z0: z }, { put }) {
  put(x, 0, z, 6, 1, 7, M.CONCRETE);
  put(x, 1, z, 1, 5, 7, M.CONCRETE_D); put(x, 1, z + 6, 6, 5, 1, M.CONCRETE_D); put(x + 5, 1, z, 1, 5, 7, M.CONCRETE_D);
  put(x + 1, 2, z + 6, 4, 3, 1, M.GLASS_T); put(x + 5, 2, z + 2, 1, 3, 3, 0);
  put(x + 1, 1, z, 2, 5, 1, M.CONCRETE_D);
  put(x, 6, z, 7, 1, 7, M.STEEL_D);
  put(x + 2, 5, z + 3, 2, 1, 1, M.LAMP);
}
function barrier({ x0: x, z0: z }, { put }) { put(x, 1, z, 1, 2, 10, M.JERSEY); put(x, 3, z, 1, 1, 1, M.BLOCK_STEEL); }
