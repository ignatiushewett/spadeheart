// The new Docks, Concord, Fort Vigil and Triage, on trial: the four as they were worked out in the Mercer walkthrough, stood on the plots,
// gates and lanes they already have. They share their plans, for the hall and the homes, and each builds them in its own colours.
//   refitOutpost  goes over the finished plan, as the others' do
//   OUTPOST       puts what is their own in the world
// Heights here count from the floor: y 0 is the floor itself, y 1 the first row above it.
import { STREET_Y } from './constants.js';
import { M } from './materials.js';
import { h2 } from './rng.js';
import { LIE, empty, frame, liftCar, makeBeds, nameGates, parkCar, placer, pub, seatPub, spread, ward, within } from './providence.js';
import { RISE, aroundDesk, doors, fitOut, kitchen, quarters, school, ward2 } from './refuge.js';
import { board, cabinetry, painted, stock, tabletop } from './finishes.js';

// What each is built of, and the names over its hall and its pub. skirt: round the foot of the doctor's tent.
const LOOKS = {
  battery: { gate: 'THE DOCKS', hall: 'NET LOFT', wall: M.CLAP_B, roof: M.ROOF_TIN, post: M.BLOCK_STEEL, trim: M.CONT_R, ink: '#304b57', skirt: M.TENT_B, pub: { name: 'LOW TIDE', span: 10, rail: true } },
  wash: { gate: 'CONCORD', hall: 'PAVILION', wall: M.CLAP_W, roof: M.SHINGLE_R, post: M.LOG, trim: M.BARN_R, ink: '#773e32', skirt: M.CANVAS, pub: { name: 'THE PADDOCK', span: 14, awning: [M.CLAP_W, M.BARN_R] } },
  union: { gate: 'FORT VIGIL', hall: 'ROLL CALL', wall: M.CONT_G, roof: M.ROOF_TIN, post: M.STEEL_D, trim: M.CANVAS, ink: '#394438', skirt: M.CANVAS, plain: true, pub: { name: 'LAST POST', span: 12, floor: M.GRAVEL, bags: true } },
  morning: { gate: 'TRIAGE', hall: 'THE WARD', wall: M.CLAP_W, roof: M.SHINGLE_B, post: M.BLOCK_STEEL, trim: M.TENT_B, ink: '#36525a', skirt: M.TENT_B, pub: { name: 'NIGHT SHIFT', span: 14, awning: [M.TENT_B] } },
};
const HOMES = { stack: 13, stable: 10, lifeboat: 10, hut: 10, bunker: 7, ambulance: 6, tent: 9, bunk: 10 };
const REBUILT = { stall: 7, commons: 13, bar: 13, shack: 8, trailer: 7, school: 10, kitchen: 10, mechyard: 7, workshop: 9, table: 5, wreck: 4, bigtent: 9, ...HOMES };
const ADDED = new Set(['bonfire', 'tower', 'clinic', 'shelter', 'garden', 'crops', 'lights', 'flood', 'laundry', 'ferry']);

export function refitOutpost(c, clear) {
  const look = LOOKS[c.key], ox = c.cx - 176, oz = c.cz - (c.key === 'union' ? 160 : 128);
  spread(c, clear, ox, oz, () => [0, 0]);
  for (const p of c.parts) {
    const lx = p.x0 - ox, lz = p.z0 - oz;
    if (ADDED.has(p.t)) {
      p.refit = 'added'; p.kit = 'outpost';
      if (p.t === 'shelter') makeBeds(c, p);
      else if (p.t === 'garden') p.across = h2(lx, lz) % 3 === 0;
      else if (p.t === 'crops') p.across = p.z0 > c.cz || p.x0 > c.cx + 60;
      else if (p.t === 'clinic') { ward(c, p); p.skirt = look.skirt; p.post = look.post; }
      continue;
    }
    if (!(p.t in REBUILT)) continue;
    p.refit = true; p.kit = 'outpost'; p.h = REBUILT[p.t]; p.town = c.key;
    if (p.t !== 'stall' && p.t !== 'table') clear(p.x0, p.z0, p.x1, p.z1);
    if (p.t === 'stall') p.look = look;
    if (p.t === 'commons') assembly(c, p, look);
    else if (p.t === 'bar') { seatPub(c, p); p.pub = { floor: M.WOOD_FLOOR, ...look, plain: !!look.plain, ...look.pub }; p.far = look.wall; p.roof = look.roof; }
    else if (p.t === 'wreck') parkCar(p);
    else if (p.t === 'bigtent') marquee(c, p);
    else if (p.t in HOMES) settle(c, p, look);
    else fitOut(c, p, lx, lz);
  }
  liftCar(c);
  nameGates(c, { kit: 'outpost', name: look.gate, ink: look.ink, plain: !!look.plain }, c.key === 'union');
}

// --- Who is where --------------------------------------------------------------------------------------------------------------------
// The sizes a home works out for itself from its plot: its front wall, its door, and its beds (which way each one's head is).
function homePlan(p) {
  const { w, d } = frame(p), t = p.t, stack = t === 'stack', end = d - (stack ? 3 : 2), mid = w >> 1, beds = [];
  if (t === 'ambulance') beds.push([1, 1, 'left'], [0, 6, 'left']);
  else {
    if (!stack) beds.push([1, 1, 'back']);
    if (t !== 'tent') beds.push([w - 3, 1, 'back']);
    if (t === 'bunk' || (t === 'hut' && w >= 11)) beds.push([mid - 1, 1, 'back']);
  }
  return { w, d, end, mid, left: stack ? 1 : mid - 1, wide: stack ? 1 : w % 2 ? 3 : 2, beds };
}
// Whoever sleeps in one of them.
const lying = (place, [x, z, head]) => (head === 'left' ? place(x + LIE, z + 1, 'sleep', 1, 0) : head === 'right' ? place(x + 4 - LIE, z + 1, 'sleep', -1, 0)
  : head === 'front' ? place(x + 1, z + 4 - LIE, 'sleep', 0, -1) : place(x + 1, z + LIE, 'sleep', 0, 1));

function settle(c, p, look) {
  const { F, open, doorstep } = doors(c, p), place = placer(p), { w, d, end, left, wide, beds } = homePlan(p), cx = (p.x0 + p.x1) >> 1, t = p.t, van = t === 'ambulance';
  p.wall = t === 'bunker' ? M.SANDBAG : t === 'tent' ? (c.key === 'morning' ? M.TENT_W : M.CANVAS) : t === 'lifeboat' ? M.CLAP_W : p.mat ?? look.wall;
  p.cover = t === 'tent' ? p.wall : t === 'bunker' ? M.STEEL_D : t === 'lifeboat' ? p.mat : look.roof;
  p.far = van ? M.CAR_W : p.wall; p.roof = van ? M.TENT_W : p.cover; p.post = look.post;
  empty(c, p);
  if (!van) doorstep([cx + .5, p.z1 + 2.2], [cx, p.z1 + 1], left + wide / 2);
  for (const b of beds) c.pois.push(lying(place, b));
  open(van ? [4, 3, 3, 3] : [left - 1, end - 1, t === 'stack' ? 4 : wide + 2, 3]);
  // Somebody lives up in the top one of a stack.
  if (t === 'stack') p.loft = lying(place, [w - 5, 1, 'right']);
  // A window in the middle of each side, unless something stands against it.
  p.panes = [];
  const span = end - 1, width = span % 2 ? 3 : span >= 8 ? 4 : 2, z = 1 + (span - width) / 2;
  if (!van && t !== 'tent') for (const x of [0, w - 1]) {
    const [a, k, A, K] = F.rect(x ? w : -1, z, 1, width);
    if (!c.parts.some((q) => q !== p && q.x0 < a + A && q.x1 >= a && q.z0 < k + K && q.z1 >= k)) p.panes.push([x, z, width]);
  }
}

// The hall: the clerk at the desk across the top of the aisle and the queue down it, beds either side of that, and tables nearer the door,
// or at Triage more beds.
const DESK = 6, ROWS = [15, 21];
function assembly(c, p, look) {
  empty(c, p); aroundDesk(c, p);
  const { w, d, at } = frame(p), place = placer(p), mid = w / 2, end = d - 3, aid = c.key === 'morning';
  const hall = (x, z, kind, dx, dz, extra) => c.hallPois.push(place(x, z, kind, dx, dz, { hall: true, ...extra }));
  p.far = look.wall; p.roof = look.roof; p.look = look;
  c.fires = c.fires.filter((f) => !(f.hearth && within(p)({ x: f.x + .5, z: f.z + .5 })));
  p.cots = [];
  for (const x of [2, 5, w - 7, w - 4]) for (const z of aid ? [1, 8, ...ROWS] : [1, 8]) p.cots.push([x, z, 'back']);
  for (const b of p.cots) c.pois.push(lying(place, b));
  const [doorX, doorZ] = at(mid, d - .5);
  c.clerk = { ...place(mid, 5.2, 'stand', 0, 1), doorX, doorZ };
  c.spots.pulpit = place(w - 5.5, 6.6, 'stand', 0, 1);
  c.spots.aisle = place(mid, 14, 'stand', 0, 1);
  c.hallPois = [];
  if (aid) { for (const x of [2, w - 6]) for (const k of [.8, 2, 3.2]) hall(x + k, end - .5, 'sit', 0, -1, { seat: true }); }
  else for (const x of [2, w - 7]) for (const z of ROWS) for (const k of [.9, 2.5, 4.1]) { hall(x + k, z - .5, 'sit', 0, 1, { seat: true }); hall(x + k, z + 2.5, 'sit', 0, -1, { seat: true }); }
  for (const [x, z] of [[4, 12.9], [w - 4, 12.9], ...(aid ? [[4, 19.8], [w - 4, 19.8]] : [[4, end - 1.4], [w - 4, end - 1.4]])]) { hall(x - .8, z, 'talk', 1, 0); hall(x + .8, z + .2, 'talk', -1, 0); }
  // The benches out front, where the hall has them.
  if (aid || c.key === 'wash') for (const x of [1, w - 6]) for (const k of [1, 2.5, 4]) c.pois.push(place(x + k, end + 2.5, 'sit', 0, 1, { seat: true }));
  c.hallQueue = [];
  for (let z = 8; z <= end - 3; z += 1.5) { const k = c.hallQueue.length, q = place(mid + [0, .2, -.15][k % 3], z, 'stand', 0, -1, { hall: true }); q.yaw = Math.atan2(c.clerk.x - q.x, c.clerk.z - q.z); c.hallQueue.push(q); }
}

// The big tents: a ward of eight beds at Triage, the mess and the map room at Fort Vigil.
function marquee(c, p) {
  const { w, d } = frame(p), place = placer(p), aid = c.key === 'morning';
  p.far = p.roof = aid ? M.TENT_W : M.CANVAS; p.cots = [];
  if (aid) { for (const x of [2, 6, w - 8, w - 4]) for (const z of [1, d - 5]) p.cots.push([x, z, z > 1 ? 'front' : 'back']); for (const b of p.cots) c.pois.push(lying(place, b)); }
  else for (const x of [3, w - 11]) for (const z of [4, 10, 16]) for (const k of [1, 3, 5, 7]) { c.pois.push(place(x + k, z - .5, 'sit', 0, 1, { seat: true })); c.pois.push(place(x + k, z + 2.5, 'sit', 0, -1, { seat: true })); }
}

// The way up to the top room of a stack, as x, y, z triples: from the foot of the stair at the front, along and up it a step at a time, back
// over the deck and in at the door. (npcs.js)
export function loftWay(p) {
  const { w, d, at } = frame(p), end = d - 3, pts = [], pt = (x, z, y) => { const [i, j] = at(x, z); pts.push(i, STREET_Y + y, j); };
  pt(w - .5, end + 2.5, 0); pt(w - .5, end + 1.75, 1);
  for (let k = 1; k <= 5; k++) { pt(w - k + .14, end + 1.5, k); pt(w - k - .14, end + 1.5, k + 1); }
  pt(w - 5.5, end + 1.5, RISE); pt(w - 5.5, end - .5, RISE); pt(2, end - .5, RISE); pt(2, 3.5, RISE);
  return pts;
}

// --- The buildings -----------------------------------------------------------------------------------------------------------------
export const OUTPOST = {
  commons: hall, bar: pub, bigtent, trailer: quarters, school, kitchen, clinic: ward2, ferry: passengerDeck, gatename,
  ambulance, ...Object.fromEntries(['stack', 'stable', 'lifeboat', 'hut', 'bunker', 'tent', 'bunk'].map((t) => [t, home])),
};

// A rounded roof over the walls, every course of it lapping the one beside it.
function vault({ b, w }, end, y, rise, skin, wall) {
  for (let i = 0; i < rise; i++) {
    for (const x of [i, w - 1 - i]) b(x, y + i, 0, 1, 2, end + 1, skin);
    for (const z of [0, end]) b(i + 1, y + i, z, w - 2 * i - 2, 1, 1, wall);
  }
  b(rise - 1, y + rise, 0, w - 2 * rise + 2, 1, end + 1, skin);
}

// One room the width of the front, four windows evenly down each side: the net loft's north lights, the pavilion's gable, the drill hall's
// round tin roof or the ward's flat one over it, and a porch with the name on it.
function hall(p, L) {
  const { b, w, d, lamps, bed, pane, panel, top, table, roof } = L, t = p.look, key = p.town, mid = w >> 1, end = d - 3;
  const fort = key === 'union', dock = key === 'battery', fair = key === 'wash', aid = key === 'morning', h = dock ? 10 : fair ? 8 : fort ? 6 : 7;
  b(0, 0, 0, w, 1, d, fort || aid ? M.TILE : M.WOOD_FLOOR);
  b(1, 1, 1, w - 2, h, end - 1, 0);
  for (const z of [0, end]) b(0, 1, z, w, h, 1, t.wall);
  for (const x of [0, w - 1]) { b(x, 1, 1, 1, h, end - 1, t.wall); for (let k = 0; k < 4; k++) pane(x, ((end - 23) >> 1) + 7 * k, 3, 1, 3, fort ? 2 : 3); }
  b(mid - 2, 1, end, 5, 4, 1, 0);
  for (const x of [2, w - 6]) pane(x, end, 4);
  if (fort) vault(L, end, h + 1, 5, t.roof, t.wall);
  else if (dock) {
    for (let z = 0; z <= end; z++) { b(0, h + 1, z, w, 1, 1, t.roof); if (z % 7 < 4) b(0, h + 2, z, w, 1, 1, z % 7 === 3 ? M.GLASS_T : M.ROOF_TIN); }
    pane(mid - 2, end, 5, 0, 8, 2);
  } else if (fair) { roof(h + 1, 0, end + 1, t.wall, t.roof); pane(mid - 1, end, 3, 0, 9, 2); }
  else {
    b(0, h + 1, 0, w, 1, end + 1, t.roof); b(3, h + 2, 2, w - 6, 1, end - 3, M.CLAP_W); b(4, h + 3, 3, w - 8, 1, end - 5, t.roof);
    // The red cross on the roof, the same every way round.
    b(mid - 3, h + 3, 12, 7, 1, 3, M.AWN_R); b(mid - 1, h + 3, 10, 3, 1, 7, M.AWN_R);
  }
  for (const x of [0, mid - 4, mid + 4, w - 1]) b(x, 1, end + 2, 1, 5, 1, t.post);
  b(0, 6, end + 1, w, 1, 2, t.trim);
  b(mid - 6, 5, end + 2, 13, 2, 1, t.post); panel(mid - 6, 5, end + 2, 13, 2, (t.plain ? board : painted)(t.hall, t.ink, false));
  if (dock) { for (const x of [mid - 5, mid + 3]) b(x, 1, end + 1, 3, 5, 1, M.CONT_R); b(mid - 6, 6, end + 1, 13, 1, 1, M.BLOCK_STEEL); }   // its loading doors, slid back on their track
  else if (aid) { for (const x of [0, w - 7]) b(x, 6, end + 1, 7, 1, 2, M.TENT_W); }
  else if (fort) { for (const x of [0, w - 4]) b(x, 1, end + 1, 4, 1, 2, M.SANDBAG); }
  else for (let x = 0; x < w; x += 4) b(x, 6, end + 1, 2, 1, 1, M.CLAP_W);
  if (fair || aid) for (const x of [1, w - 6]) b(x, 1, end + 2, 5, 1, 1, M.WOOD);
  b(mid - 2, 1, DESK, 5, 1, 1, M.WOOD);
  b(mid - 2, 1, 1, 5, 3, 1, M.WOOD_D); panel(mid - 2, 1, 1, 5, 3, fort ? cabinetry('tools') : aid ? cabinetry('clinic') : stock('books', 7));
  for (const [x, z] of p.cots) bed(x, z);
  if (aid) { for (const x of [2, w - 6]) b(x, 1, end - 1, 4, 1, 1, M.WOOD_D); }
  else for (const x of [2, w - 7]) for (const z of ROWS) { table(x, z, 5, 2); top(x, 2, z, 5, 2, tabletop(dock ? 'tools' : fort ? 'map' : 'notes', x + z)); for (const k of [z - 1, z + 2]) b(x, 1, k, 5, 1, 1, M.WOOD_D); }
  const inset = Math.round(end / 6);
  for (const z of [inset, end >> 1, end - inset]) { b(1, h, z, w - 2, 1, 1, t.post); lamps(1, h - 1, z, w - 2, 1, 2, 1); }
}

// Long canvas on log posts, open at both ends.
function bigtent(p, { b, w, d, lamps, bed, table, top }) {
  const aid = p.town === 'morning', cloth = aid ? M.TENT_W : M.CANVAS, m = w >> 1, n = d >> 1;
  b(0, 0, 0, w, 1, d, M.PLANK);
  for (const x of [0, w - 1]) { b(x, 1, 0, 1, 4, d, cloth); for (const z of [0, n, d - 1]) b(x, 1, z, 1, 4, 1, M.LOG); }
  for (let i = 0; i < 4; i++) for (const x of [i, w - i - 1]) b(x, 4 + i, 0, 1, 2, d, cloth);
  b(4, 8, 0, w - 8, 1, d, cloth);
  if (aid) {
    // The red cross is sewn on over the top, so there is only canvas to see from a bed.
    b(m - 3, 9, n - 1, 7, 1, 3, M.AWN_R); b(m - 1, 9, n - 3, 3, 1, 7, M.AWN_R);
    for (const [x, z, head] of p.cots) bed(x, z, head);
    for (const x of [2, w - 7]) { table(x, 8, 5, 2); top(x, 2, 8, 5, 2, tabletop('notes', x)); }
  } else for (const x of [3, w - 11]) for (const z of [4, 10, 16]) { table(x, z, 8, 2); top(x, 2, z, 8, 2, tabletop(z === 4 ? 'map' : 'meal', x)); for (const k of [z - 1, z + 2]) b(x, 1, k, 8, 1, 1, M.WOOD_D); }
  lamps(4, 7, 1, w - 8, d - 2, 2, 2);
}

// An ambulance that never went out again: a stretcher across the back of it, a door cut in the side, and another under the fly out of that.
function ambulance(p, { b, bed, lamps }) {
  b(0, 0, 0, 11, 1, 9, M.GRAVEL);
  b(0, 1, 0, 11, 4, 5, M.CAR_W); b(0, 5, 0, 8, 1, 5, M.CAR_W);
  b(1, 1, 1, 6, 4, 3, 0);
  for (const k of [0, 4]) { b(0, 2, k, 8, 1, 1, M.AWN_R); b(8, 3, k, 2, 1, 1, M.CAR_GLASS); for (const i of [1, 9]) b(i, 1, k, 1, 1, 1, M.TIRE); }
  b(10, 3, 1, 1, 2, 3, M.CAR_GLASS);
  for (const k of [1, 3]) { b(10, 2, k, 1, 1, 1, M.HEADLIGHT); b(7, 6, k, 1, 1, 1, k === 1 ? M.AWN_R : M.AWN_B); }
  b(4, 1, 4, 3, 3, 1, 0);
  b(0, 5, 5, 8, 1, 4, M.TENT_W);
  for (const i of [0, 7]) b(i, 1, 8, 1, 4, 1, M.BLOCK_STEEL);
  for (const [x, z, head] of homePlan(p).beds) bed(x, z, head);
  lamps(2, 4, 5, 4, 4);
}

// Everything else people live in: containers off the quay with another on top, the showground's stables, the ferry's boats turned over, tin
// huts, dugouts, and canvas. One room, its door in the middle and the beds along the back.
function home(p, L) {
  const { b, w, d, bed, pane, table, lamps, roof } = L, t = p.t, { end, left, wide, beds } = homePlan(p), { wall, cover } = p;
  const stack = t === 'stack', fort = t === 'bunker', tent = t === 'tent';
  b(0, 0, 0, w, 1, d, fort ? M.CONCRETE : M.WOOD_FLOOR);
  b(1, 1, 1, w - 2, 5, end - 1, 0);
  for (const x of [0, w - 1]) b(x, 1, 0, 1, 5, end + 1, wall);
  for (const z of [0, end]) b(1, 1, z, w - 2, 5, 1, wall);
  b(left, 1, end, wide, 3, 1, 0);
  for (const [x, z, a] of p.panes) pane(x, z, a, 1, fort || stack ? 3 : 2, fort ? 1 : 2);
  if (!stack && !tent && w >= 10) for (const x of [1, w - 3]) pane(x, end, 2, 0, 2, 2);
  if (stack) {
    // A straight flight up the front to the deck, and the door of the one on top off that.
    const upper = p.mat2 ?? M.CONT_R;
    b(0, 6, 0, w, 1, end + 1, M.STEEL_D);
    for (let i = 0; i < 6; i++) b(w - 1 - i, 1, end + 1, 1, i + 1, 1, M.BLOCK_STEEL);
    b(1, 7, 1, w - 2, 5, 3, 0);
    for (const x of [0, w - 1]) b(x, 7, 0, 1, 5, 5, upper);
    for (const z of [0, 4]) b(1, 7, z, w - 2, 5, 1, upper);
    b(0, 12, 0, w, 1, 5, M.STEEL_D);
    b(1, 7, 4, 2, 3, 1, 0); pane(w - 4, 4, 2, 0, 8, 2);
    bed(w - 5, 1, 'right', 7); lamps(1, 11, 1, w - 2, 3);
    for (const x of [0, w - 1]) b(x, 7, 5, 1, 1, end - 4, M.BLOCK_STEEL);
    table(1, 1, 2, 2);
  } else if (t === 'hut' || t === 'lifeboat' || tent) {
    vault(L, end, 6, tent ? 2 : 3, cover, wall);
    if (t === 'lifeboat') { b(0, 6, end + 1, w, 1, 1, cover); for (const x of [0, w - 1]) b(x, 1, end + 1, 1, 5, 1, M.WOOD_D); }
    if (tent) table(w - 2, 1, 1, 2);
  } else if (fort) { b(0, 6, 0, w, 1, d, cover); for (const x of [0, w - 1]) b(x, 1, end + 1, 1, 3, 1, M.SANDBAG); }
  else {
    roof(6, 0, d, wall, cover);
    if (t === 'stable') { b(0, 5, end + 1, w, 1, 1, M.CLAP_W); for (const x of [0, w - 1]) b(x, 1, end + 1, 1, 4, 1, M.LOG); b(left, 4, end, wide, 1, 1, M.WOOD_D); }
  }
  for (const [x, z, head] of beds) bed(x, z, head);
  b(1, 5, end >> 1, w - 2, 1, 1, p.post); lamps(1, 4, end >> 1, w - 2, 1);
}

// The ferry keeps its hull and its mast. A passenger cabin you can walk into, a rail round the deck, and steps cut into the side up to it.
function passengerDeck(p, { b, lamps, pane }) {
  b(9, 6, 5, 28, 4, 10, 0);
  b(8, 10, 4, 30, 1, 12, M.CLAP_W);
  for (const z of [4, 15]) { b(8, 6, z, 30, 4, 1, M.CLAP_W); b(22, 6, z, 2, 3, 1, 0); for (const x of [10, 14, 18, 25, 29, 33]) pane(x, z, 3, 0, 7, 2); }
  for (const x of [10, 15, 20, 25, 30, 35]) for (const z of [6, 11]) { b(x, 6, z, 2, 1, 3, M.CONT_B); b(x, 7, z, 1, 1, 3, M.CLAP_B); }
  for (const x of [1, 44]) b(x, 6, 1, 1, 1, 18, M.STEEL_D);
  for (const z of [1, 18]) for (const x of [2, 25]) b(x, 6, z, 19, 1, 1, M.STEEL_D);
  for (let i = 0; i < 5; i++) { b(19 + i, 1, 0, 2, 5, 2, 0); b(19 + i, 1, 0, 1, i + 1, 2, M.PLANK); }
  b(24, 1, 0, 1, 5, 2, M.PLANK);
  lamps(9, 9, 5, 28, 10, 3, 1);
}

// The name over every gate, and a lamp either side of the south one.
function gatename(p, { face, put }) {
  face(p.from[0], p.tall - 1, p.from[1], p.side, 11, 2, (p.plain ? board : painted)(p.name, p.ink, false));
  if (p.side === 'S') for (const x of [p.x0 + 1, p.x1 - 1]) put(x, p.tall - 2, p.z0, 1, 1, 1, M.LAMP);
}
