// Survivor settlements: walled towns packed tight as slums, each with its own look and flag.
// planCamp turns a definition into plain data; stampCamp turns that data into voxels chunk by chunk.
// Everything placed reserves its footprint first, so no two pieces of a camp can overlap.
import { STREET_Y, WX, WZ, G } from './constants.js';
import { M, CLOTH_OF, FLAG_OF, FLAGS, F_CLOTH, F_LEAF, F_MOVER, isBed, isLamp } from './materials.js';
import { h2, makeRng } from './rng.js';
import { drawPart, refit } from './settlements.js';

// A real bed, a block off the floor: headboard, pillows, the sheet turned down, then the blanket, and maybe a spare folded at the foot.
// set(row, col, y, id) puts it wherever and whichever way round the caller wants it. Row 0 is the head.
const BLANKETS = [M.BEDROLL, M.BLANKET_G, M.BLANKET_R, M.BLANKET_B, M.BLANKET_C];
function layBed(set, rows, cols, seed) {
  const h = Math.abs(Math.floor(seed)), blanket = BLANKETS[h % BLANKETS.length], spare = BLANKETS[(h >> 3) % BLANKETS.length];
  for (let c = 0; c < cols; c++) {
    set(0, c, STREET_Y, M.WOOD_D);
    set(0, c, STREET_Y + 1, M.WOOD_D);
    set(1, c, STREET_Y, M.PILLOW);
    set(2, c, STREET_Y, M.MATTRESS);
    for (let r = 3; r < rows; r++) set(r, c, STREET_Y, r === rows - 1 && spare !== blanket && h % 3 === 0 ? spare : blanket);
  }
}

const YB = STREET_Y;
const G0 = YB - 1;

const E = {
  dollar: ['..#.#..', '.#####.', '#.#.#..', '.#####.', '..#.#.#', '.#####.', '..#.#..'],
  anchor: ['...#...', '..###..', '...#...', '...#...', '#..#..#', '##.#.##', '.#####.'],
  arch: ['#######', '#######', '##...##', '##...##', '##...##', '##...##', '##...##'],
  star: ['...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'],
  leaf: ['...##..', '..####.', '.#####.', '.#####.', '..###..', '...#...', '...#...'],
  anarchy: ['..###..', '.#.#.#.', '#.#.#.#', '#.###.#', '##...##', '.#...#.', '..###..'],
  cross: ['..###..', '..###..', '#######', '#######', '#######', '..###..', '..###..'],
  fist: ['.#.#.#.', '#######', '#######', '#######', '.#####.', '..###..', '..###..'],
  tower: ['#.#.#.#', '#######', '.#####.', '.##.##.', '.##.##.', '.#####.', '#######'],
};

export const CAMP_DEFS = [
  { key: 'bryant', name: 'B.S.R.C.', blurb: 'The Ballarat State Refuge Community: the state\'s quarantine compound between the Old Quarter and the mills, kept running after the state stopped coming. Concrete walls, curfew, ration hours, the biggest market in the city, and a library that writes down every name that comes through the gate.', wall: 'qz', H: 10, door: M.STEEL_D, gates: 'NSEW', flag: [M.PAINT_Y, M.PAINT_K], emblem: null, kit: { outer: 'heavy', inner: 'qz', guard: 'qz' }, faction: [.78, .62, .14], wardrobe: ['civ', 'light', 'medium', 'civ', 'light'], stalls: ['general', 'arms', 'medic', 'junk', 'food', 'builder'], stallCount: 44, guardWeapons: ['rifle', 'shotgun', 'smg', 'rifle', 'sniper'], folkWeapons: ['pistol', 'smg', 'shotgun', 'rifle', 'smg', 'pistol'], folk: 590, mix: { block: 8, trailer: 4, shelter: 1, fire: 2, table: 3, kitchen: 1, workshop: 2, garden: 0, laundry: 1, well: 1, school: .4 } },
  { key: 'battery', name: 'The Docks', blurb: 'A ferry ran out of fuel at the pier in the third week with four hundred people aboard. They walled in the gangway with shipping containers, and every night they still light a lamp for the hospital ship that stopped answering.', wall: 'containers', H: 8, door: M.RUST, gates: 'NW', flag: [M.AWN_B, M.TENT_W], emblem: 'anchor', faction: [.2, .42, .72], wardrobe: ['scrap', 'civ'], stalls: ['general', 'junk', 'food', 'builder'], stallCount: 26, guardWeapons: ['rifle', 'shotgun', 'lmg', 'rifle'], folkWeapons: ['shotgun', 'pistol', 'axe', 'machete'], folk: 240, shackMats: [M.CONT_R, M.CONT_B, M.CONT_O, M.CONT_G], mix: { stack: 4, shack: 3, lifeboat: 2, shelter: 1, fire: 2, table: 2, kitchen: 1, workshop: 2, garden: 0, laundry: 2, well: 1, school: .3 } },
  { key: 'wash', name: 'Concord', blurb: 'A log palisade around the old showground and its arch. Every decision, from the night watch to the latrines, is argued out in the show pavilion and written down. It takes all morning.', wall: 'palisade', H: 7, door: M.LOG, gates: 'NSE', flag: [M.BARN_R, M.TENT_W], emblem: 'arch', faction: [.52, .27, .2], wardrobe: ['civ', 'civ', 'med'], stalls: ['general', 'medic', 'food', 'builder'], stallCount: 24, guardWeapons: ['rifle', 'crossbow', 'shotgun', 'crossbow'], folkWeapons: ['crossbow', 'bat', 'machete', 'pistol', 'spear'], folk: 280, mix: { stable: 3, trailer: 2, tent: 3, shelter: 1, fire: 3, table: 3, kitchen: 1, workshop: 1, garden: 3, laundry: 1, well: 1, school: 1 } },
  { key: 'union', name: 'Fort Vigil', blurb: 'A Guard company that kept its post when the orders stopped, and the civilians who came to the sandbags. Every evening everyone inside the wall answers to their name in the Quonset hut, the dead included.', wall: 'hesco', H: 7, door: M.STEEL_D, gates: 'NSE', flag: [M.CONT_G, M.TENT_W], emblem: 'star', faction: [.82, .82, .78], wardrobe: ['mil', 'mil', 'mil', 'civ'], stalls: ['arms', 'junk', 'food', 'builder'], stallCount: 20, guardWeapons: ['rifle', 'rifle', 'lmg', 'sniper', 'rifle'], folkWeapons: ['rifle', 'rifle', 'smg', 'pistol'], folk: 300, tentCols: [M.TENT_G, M.TENT_G, M.CANVAS], shackMats: [M.CONT_G, M.CONCRETE_D], mix: { hut: 4, bunker: 2, tent: 4, shack: 1, fire: 1, table: 2, kitchen: 1, workshop: 2, garden: 0, laundry: .5, well: 1, school: .2 } },
  { key: 'sheep', name: 'Providence', blurb: 'The old Grange hall and the fields around it, fenced in sheet steel. A judge keeps the law, the Grange keeps the calendar, and a hundred and forty kinds of seed are kept like money.', wall: 'sheet', H: 8, door: M.STEEL, gates: 'NSE', flag: [M.AWN_G, M.PAINT_Y], emblem: 'leaf', faction: [.26, .55, .24], wardrobe: ['civ', 'civ', 'mil'], stalls: ['general', 'arms', 'medic', 'food', 'builder'], stallCount: 28, guardWeapons: ['rifle', 'sniper', 'shotgun', 'rifle'], folkWeapons: ['shotgun', 'pistol', 'rifle', 'axe', 'bat'], folk: 380, shackMats: [M.PLANK, M.WOOD, M.TENT_W], mix: { cabin: 5, shack: 2, tent: .5, shelter: 1, fire: 2, table: 3, kitchen: 1, workshop: 1, garden: 5, laundry: 2, well: 1, school: 1 } },
  { key: 'morning', name: 'Triage', blurb: 'The last working clinic this side of the mountain, ringed by ambulances and white tents. Nobody is turned away, everybody is checked, and nobody on the Ward dies alone.', wall: 'white', H: 7, door: M.CAR_W, gates: 'NS', flag: [M.TENT_W, M.AWN_R], emblem: 'cross', faction: [.72, .14, .12], wardrobe: ['med', 'med', 'civ'], stalls: ['medic', 'general', 'food', 'builder'], stallCount: 24, guardWeapons: ['rifle', 'shotgun', 'smg', 'rifle'], folkWeapons: ['pistol', 'pistol', 'smg', 'bat'], folk: 280, tentCols: [M.TENT_W], shackMats: [M.TENT_W, M.CAR_W], mix: { ambulance: 2, trailer: 2, tent: 6, shack: 1, shelter: 1, fire: 1, table: 2, kitchen: 1, workshop: 1, garden: 1, laundry: 3, well: 1, school: .4 } },
  { key: 'garvey', lowCorners: true, clearCorners: 30, name: 'Carver Yard', blurb: 'Block captains, a church and a basketball court, in the old mill village down the valley from Esperance. The valley looks after its own.', wall: 'brick', H: 7, door: M.TAXI, gates: 'NSE', flag: [M.AWN_R, M.AWN_G], emblem: 'fist', faction: [.72, .42, .12], wardrobe: ['civ', 'civ', 'scrap'], stalls: ['arms', 'junk', 'general', 'food', 'builder'], stallCount: 28, guardWeapons: ['rifle', 'shotgun', 'sniper', 'lmg'], folkWeapons: ['shotgun', 'pistol', 'bat', 'rifle', 'smg'], folk: 430, shackMats: [M.BRICK_R, M.BRICK_B, M.PLANK, M.RUST], tentCols: [M.TENT_G, M.CANVAS, M.TENT_W, M.CANVAS], mix: { tenement: 5, wreck: .8, shack: 4, tent: 1, shelter: 2, fire: 4, table: 5, kitchen: 2, workshop: 1, garden: 1, laundry: 2, well: 1, school: 1 } },
];

// Uptown's brick, the same as the blocks outside the wall. These ones are lived in and patched up with whatever came to hand.
const ROW_STYLES = [
  { wall: M.BRICK_P, trim: M.BROWNSTONE, p: 4, w: 2 },
  { wall: M.BRICK_O, trim: M.CONCRETE_D, p: 3, w: 1, esc: true },
  { wall: M.BROWNSTONE, trim: M.BRICK_B, p: 4, w: 2 },
  { wall: M.BRICK_R, trim: M.BRICK_R2, p: 4, w: 2 },
  { wall: M.BRICK_R2, trim: M.BRICK_B, p: 3, w: 1, esc: true },
  // The Refuge's housing blocks: poured concrete, the floors banded dark, ribbon windows set back behind deep fins. The state built them.
  { wall: M.CONCRETE, trim: M.CONCRETE_D, p: 4, w: 2, brut: true },
  { wall: M.CONCRETE_D, trim: M.CONCRETE, p: 3, w: 2, brut: true },
];
const BRUT = ROW_STYLES.map((s, i) => (s.brut ? i : -1)).filter((i) => i >= 0);

// Even, centred window bays along a facade F blocks long, corner to corner: w wide on a pitch of p (window and pier), at least `end`
// solid at each corner, an odd block over going to a wider middle pier or a wider middle window, so the facade is the same end for end.
// [start, end] offsets of each window. (The voxel-design skill's scripts/bays.mjs, which shows it working.)
function bays(F, w, p, end = 1) {
  const g = Math.max(1, p - w);
  const n = Math.floor((F - 2 * end + g) / (w + g));
  if (n < 1) return [];
  let spare = F - (n * w + (n - 1) * g), midPier = 0, midWin = 0;
  if (spare % 2) { if (n % 2 === 0) midPier = 1; else midWin = 1; spare -= 1; }
  const out = []; let at = spare / 2;
  for (let k = 0; k < n; k++) {
    const ww = w + (midWin && k === (n - 1) / 2 ? 1 : 0);
    out.push([at, at + ww - 1]);
    at += ww + g + (midPier && k === n / 2 - 1 ? 1 : 0);
  }
  return out;
}
// Of a wall's bays, the ones clear of anything that has to stay wall (`bad` of a column), left out in mirror pairs so the wall stays the
// same end for end: the columns of the windows kept.
function keepPairs(B, bad) {
  const hit = ([s, e]) => { for (let a = s; a <= e; a++) if (bad(a)) return true; return false; }, out = new Set();
  B.forEach((b, k) => { if (!hit(b) && !hit(B[B.length - 1 - k])) for (let a = b[0]; a <= b[1]; a++) out.add(a); });
  return out;
}
// A walk-up's windows and door: its style's windows in even bays across the front (the same columns on every floor, and on the back),
// and the door, d to d + dw - 1, under the bay nearest the middle (of two middle ones, the seed says which): two wide under a window two
// wide, three under any other, so it lines up with the windows over it.
export function rowBays(W, pal, seed) {
  const S = ROW_STYLES[pal], B = bays(W, S.w, S.p, 1);
  if (!B.length) return { B, d: Math.max(1, (W >> 1) - 1), dw: 2 };
  const n = B.length, k = n % 2 ? (n - 1) >> 1 : n / 2 - (seed & 1), bw = B[k][1] - B[k][0] + 1, dw = bw === 2 ? 2 : 3;
  return { B, k, d: Math.max(1, Math.min(W - 1 - dw, B[k][0] + ((bw - dw) >> 1))), dw };
}

// Every camp's town hall stands on its square, its door onto it, the way the church does in Carver Yard: the place people sleep when
// they have nowhere else, wait to see the clerk, sit through whatever the camp gathers for, and get warm. What it was before depends
// on where the camp is and what it had to hand. side: which edge of the square it stands on; shift: along that edge, clear of a lane.
// D: front to back; Wd: across (odd, so the door has a middle).
export const HALLS = {
  // hours: when it gathers (time of day, 0 to 1): the evening register, the dusk watch, the morning assembly, and so on.
  bryant: { side: 'W', shift: 19, D: 38, Wd: 27, style: 'library', name: 'the Reading Room', hours: [.7, .88] },
  battery: { side: 'E', D: 30, Wd: 23, style: 'netloft', name: 'the Net Loft', hours: [.72, .92] },
  wash: { side: 'W', D: 30, Wd: 23, style: 'pavilion', name: 'the Pavilion', hours: [.375, .56] },
  union: { side: 'W', D: 32, Wd: 21, style: 'quonset', name: 'the Drill Hall', hours: [.74, .86] },
  sheep: { side: 'W', D: 30, Wd: 23, style: 'grange', name: 'the Grange', hours: [.5, .66] },
  morning: { side: 'W', D: 32, Wd: 23, style: 'ward', name: 'the Ward', hours: [.58, .75] },
};
// A hall's own terms: v from its front (0, out on the square) to its back wall (D - 1), u across it. The front wall is at v = 2.
// The middle of voxel (v, u) in the world, for a hall on the given side of the square; fractions run on in a straight line.
export function hallMap(p) {
  const { x0, z0, x1, z1, side } = p;
  if (side === 'W') return (v, u) => [x1 - v + .5, z0 + u + .5];
  if (side === 'E') return (v, u) => [x0 + v + .5, z1 - u + .5];
  if (side === 'N') return (v, u) => [x1 - u + .5, z1 - v + .5];
  return (v, u) => [x0 + u + .5, z0 + v + .5];
}
// Which way is which in the world, for a direction in the hall's terms: dv towards its back, du across.
export function hallYaw(side, dv, du) {
  const [x, z] = side === 'W' ? [-dv, du] : side === 'E' ? [dv, -du] : side === 'N' ? [-du, -dv] : [du, dv];
  return Math.atan2(x, z);
}

const ROLE_SIGN = { general: M.AWN_G, arms: M.AWN_R, medic: M.AWN_B, junk: M.CANVAS, food: M.CONT_O, builder: M.PLANK, mechanic: M.PAINT_Y };
// Nobody built these from the same plan. Each trade tends towards what suits it, and what they could get hold of.
// What each camp's stalls are built from, by trade (anything not listed falls back to STALL_STYLES): the Refuge's permanent booths
// under steel, the Docks' upturned boats, Concord's striped fair booths, the Guard's supply points, Providence's farm stands and
// Triage's white tents.
const CAMP_STALLS = {
  bryant: { general: ['booth', 'booth', 'kiosk'], arms: ['booth', 'container'], medic: ['booth'], junk: ['booth', 'container'], food: ['booth', 'cart', 'booth'], builder: ['booth', 'yard'] },
  battery: { general: ['hull', 'container', 'hull'], junk: ['container', 'hull'], food: ['hull', 'cart'], builder: ['container', 'yard'] },
  wash: { general: ['fair', 'fair', 'awning'], medic: ['fair'], food: ['fair', 'cart'], builder: ['yard', 'fair'] },
  union: { arms: ['supply', 'container'], junk: ['supply', 'tarp'], food: ['supply', 'cart'], builder: ['supply', 'yard'] },
  sheep: { general: ['farmstand', 'kiosk'], arms: ['kiosk', 'farmstand'], medic: ['kiosk'], food: ['farmstand', 'farmstand', 'cart'], builder: ['yard', 'farmstand'] },
  morning: { medic: ['medtent'], general: ['medtent', 'awning'], food: ['medtent', 'cart'], builder: ['yard', 'medtent'] },
};
// How big a stall is (half its length along the lane, its depth) and how far apart they stand. The Refuge's are bigger.
const STALL_SIZE = { bryant: { half: 6, depth: 6, gap: 14 } };
const STALL_STYLES = { general: ['awning', 'kiosk', 'tarp', 'awning'], arms: ['container', 'kiosk', 'container'], medic: ['awning', 'kiosk'], junk: ['tarp', 'container', 'tarp'], food: ['cart', 'awning', 'cart', 'kiosk'], builder: ['yard', 'tarp', 'yard'], mechanic: ['garage'] };
const WARM = 0, FIRE = 1, COOL = 2, AMBER = 4;
const GATE_WINCH = 2;   // how far either side of a gate's middle its two winches stand, on the platform over it
const WORK_KINDS = new Set(['work', 'shop', 'class', 'teach']);
const MIN_W = { bus: 22, ambulance: 12 };
// The drill: how many ranks and files fall in, and when. The Guard drills morning and evening; the Refuge and the parish every
// morning; everywhere else a handful, once, early.
const DRILL = { union: [4, 5], bryant: [3, 5], garvey: [2, 3], battery: [2, 3], wash: [2, 3], sheep: [2, 3], morning: [2, 2] };
const DRILL_HOURS = { union: [[.29, .355], [.64, .7]], bryant: [[.3, .36]] };
const HOME_KINDS = ['trailer', 'stack', 'lifeboat', 'stable', 'hut', 'bunker', 'cabin', 'bus', 'loft', 'ambulance'];
const HOMES = new Set(['shack', 'tenement', 'block', 'tent', 'shelter', ...HOME_KINDS]);   // plots whose doors are all on the alleys   // spots tucked in against a building, which a divider could shut off

// The bar, in its own terms (u along the front, v from the back wall out to the yard). It is lined up with the camp's 2x2 nav cells,
// which pair u and v as (0,1), (2,3) and so on, so the doorway and the gaps between things leave whole cells free.
const BAR_W = 20, BAR_D = 22;              // footprint, building and yard together
const BAR_PAD = 3;                         // blocks kept clear of other buildings all round
const BAR_FRONT = 14;                      // v of the front wall; the porch is the two rows past it, the yard beyond. A deep room.
const BAR_WALL_H = 6;                      // wall height; the roof starts on top
const BAR_ROOF_STEP = 3;                   // rows of roof to each step up: a low pitch
const BAR_DOOR = [8, 11], BAR_DOOR_H = 4;  // u range and height of the doorway
const BAR_WINDOWS = [[2, 5], [14, 17]];    // u ranges of the front windows
const BAR_COUNTER = [3, 16];               // u range of the counter, at v = 3
const BAR_STOOLS = [4, 6, 8, 10, 12, 14, 16]; // u of each stool, at v = 5: the length of the counter
const BAR_TABLES = [1];                    // u of each standing table, at v = 6, against a side wall
const BAR_HIGH_TABLES = [[5, 8], [14, 8], [10, 7], [5, 11], [13, 11], [10, 10]]; // u, v of the high tables in the room, clear of the row along the stools
const BAR_HEARTH_V = 9;                    // v of the fire, in the right-hand wall, halfway down the room
const BAR_BEAMS = [3, 6, 9, 12];           // v of the beams across under the roof
const BAR_LAMPS = [[5, 6], [14, 6], [5, 12], [14, 12]]; // u, v of the lamps hung under the beams
const BAR_POSTS = [1, 6, 13, 18];          // u of the porch posts, at v = BAR_FRONT + 2
const BAR_BENCHES = [[2, 5], [14, 17]];    // u ranges of the porch benches, at v = BAR_FRONT + 1
const BAR_YARD_V = 19;                     // v of the yard tables
const BAR_YARD_TABLES = [2, 16];           // u of the left end of each two-long yard table, a nav cell each

export function planCamp(def, id, r, ground, trial = false) {
  const rng = makeRng(9000 + id * 77);
  const c = {
    id, key: def.key, name: def.name, blurb: def.blurb, wall: def.wall, H: def.H, door: def.door, flag: def.flag, emblem: def.emblem, faction: def.faction,
    wardrobe: def.wardrobe, kit: def.kit || null, guardWeapons: def.guardWeapons, folkWeapons: def.folkWeapons, folk: def.folk,
    x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, cx: (r.x0 + r.x1) >> 1, cz: (r.z0 + r.z1) >> 1,
    parts: [], gates: [], guards: [], sentries: [], vendors: [], fires: [], pois: [], lights: [], floods: [], spots: {}, maxY: YB + def.H + 12,
  };
  const W = r.x1 - r.x0 + 1, D = r.z1 - r.z0 + 1;
  const occ = new Uint8Array(W * D);    // nothing else may be built here
  const solid = new Uint8Array(W * D);  // nobody can walk through here
  const inR = (x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
  const reserve = (x0, z0, x1, z1) => {
    for (let z = Math.max(r.z0, z0); z <= Math.min(r.z1, z1); z++) for (let x = Math.max(r.x0, x0); x <= Math.min(r.x1, x1); x++) occ[(x - r.x0) + (z - r.z0) * W] = 1;
  };
  const block = (x0, z0, x1, z1) => {
    for (let z = Math.max(r.z0, z0); z <= Math.min(r.z1, z1); z++) for (let x = Math.max(r.x0, x0); x <= Math.min(r.x1, x1); x++) solid[(x - r.x0) + (z - r.z0) * W] = 1;
  };
  const isFree = (x0, z0, x1, z1) => {
    if (x0 < r.x0 + 8 || z0 < r.z0 + 8 || x1 > r.x1 - 8 || z1 > r.z1 - 8) return false;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      if (occ[(x - r.x0) + (z - r.z0) * W] || ground[z * WX + x] === G.WATER) return false;
    }
    return true;
  };
  // Parts you can walk under or across say so; everything else is solid to the people who live here.
  const OPEN = { canopy: 1, hallchurch: 1, commons: 1, crops: 1, court: 1, graves: 1, bigtent: 1, cloister: 1, firepit: 1, table: 1, mechyard: 1, clinic: 1, bar: 1, lamp: 1, lights: 1, flag: 1, school: 1, range: 1, laundry: 1, garden: 1, kitchen: 1, nest: 1, well: 1 };
  const add = (t, x0, z0, x1, z1, h, extra = {}) => {
    c.parts.push({ t, x0, z0, x1, z1, h, ...extra });
    reserve(x0, z0, x1, z1);
    if (!OPEN[t]) block(x0, z0, x1, z1);
    if (YB + h + 2 > c.maxY) c.maxY = YB + h + 2;
  };
  const light = (x, z, rad, kind = WARM) => c.lights.push({ x, z, r: rad, k: kind });
  // Nearest open spot to where a landmark would like to be.
  const placeNear = (w, d, ox, oz, pad = 2) => {
    for (let rad = 0; rad < 130; rad += 3) for (let a = 0; a < 12; a++) {
      const x = Math.round(ox + Math.cos(a * .5236) * rad), z = Math.round(oz + Math.sin(a * .5236) * rad);
      if (isFree(x - pad, z - pad, x + w + pad - 1, z + d + pad - 1)) return { x, z };
    }
    return null;
  };
  for (const k of r.keep || []) { reserve(k.x0 - 3, k.z0 - 3, k.x1 + 3, k.z1 + 3); block(k.x0, k.z0, k.x1, k.z1); }

  // --- Gates, wall guards, towers ------------------------------------------------------------
  const hc = def.H - 1;
  c.hc = hc;
  const gateHalf = 5;
  // The gates stand where the roads outside meet the wall. The square is off to one side of that line, a different side in each camp,
  // so nobody walks in at a gate and sees straight through to the bonfire: the market lanes bend on their way in to it.
  const gx = r.plazaX ?? c.cx, gz = r.plazaZ ?? c.cz, orng = makeRng(5150 + id * 37);
  const off = () => (orng() < .5 ? -1 : 1) * (12 + Math.floor(orng() * 6) * 2);
  const px = gx + off(), pz = gz + off();
  // Carver Yard keeps its books in the old church, on the edge of the square.
  const harlem = def.key === 'garvey';
  // The way up into a watchtower: in off the wall walk, round and up a stair inside the shaft, and out through a hatch in the lookout
  // floor. `entry` are the cells cut through to get in, at walk height; the stair winds round the inside of the shaft from `start`.
  const towerClimb = (p, entry, start) => {
    const ix0 = p.x0 + 1, ix1 = p.x1 - 1, iz0 = p.z0 + 1, iz1 = p.z1 - 1, loop = [];
    for (let x = ix0; x < ix1; x++) loop.push([x, iz0]);
    for (let z = iz0; z < iz1; z++) loop.push([ix1, z]);
    for (let x = ix1; x > ix0; x--) loop.push([x, iz1]);
    for (let z = iz1; z > iz0; z--) loop.push([ix0, z]);
    const k = Math.max(0, loop.findIndex(([x, z]) => x === start[0] && z === start[1]));
    const inner = [];
    for (let z = iz0 + 1; z < iz1; z++) for (let x = ix0 + 1; x < ix1; x++) inner.push([x, z]);
    p.climb = { entry, ring: loop.slice(k).concat(loop.slice(0, k)), inner };
  };
  const mkGate = (side) => {
    const horiz = side === 'N' || side === 'S';
    const tc = horiz ? gx : gz;
    const base = side === 'N' ? r.z0 : side === 'S' ? r.z1 - 1 : side === 'W' ? r.x0 : r.x1 - 1;
    const g = horiz
      ? { side, x0: tc - gateHalf, x1: tc + gateHalf, z0: base, z1: base + 1 }
      : { side, x0: base, x1: base + 1, z0: tc - gateHalf, z1: tc + gateHalf };
    g.y0 = YB; g.y1 = YB + hc - 2; g.mat = def.wall === 'stone' || def.wall === 'qz' ? def.door : M.WOOD_D; g.horiz = horiz; g.tc = tc;
    g.cx = (g.x0 + g.x1) >> 1; g.cz = (g.z0 + g.z1) >> 1;
    c.gates.push(g);
    const inX = horiz ? 0 : (side === 'W' ? 1 : -1), inZ = horiz ? (side === 'N' ? 1 : -1) : 0;
    for (const s of [-1, 1]) {
      // Built out from the wall's outer face, which keeps the walkway behind it clear all the way past.
      const tx = horiz ? tc + s * (gateHalf + 3) : (side === 'W' ? r.x0 - 1 : r.x1 + 1);
      const tz = horiz ? (side === 'N' ? r.z0 - 1 : r.z1 + 1) : tc + s * (gateHalf + 3);
      const tw = { t: 'tower', x0: tx - 2, z0: tz - 2, x1: tx + 2, z1: tz + 2, h: def.H + 5, mat: def.wall };
      // In through the middle of its inner face, straight off the walk.
      towerClimb(tw, [[tx + inX * 2, tz + inZ * 2]], [tx + inX, tz + inZ]);
      c.parts.push(tw);
      reserve(tx - 3, tz - 3, tx + 3, tz + 3);
      const yaw = side === 'N' ? Math.PI : side === 'S' ? 0 : side === 'W' ? -Math.PI / 2 : Math.PI / 2;
      // Floodlights on the gate towers, aimed out across the approach.
      const outX = -inX, outZ = -inZ;
      // The watch stands a step back from the lamp housing, so nobody has their head in the light.
      c.guards.push({ x: tx + .5 + outX * 2, y: YB + def.H + 6, z: tz + .5 + outZ * 2, yaw, gate: true });   // up at the outer rail
      // Up on the roof's outer edge, over the heads of the watch and out of the way of the view.
      c.parts.push({ t: 'flood', x0: tx + outX * 3 - 1, z0: tz + outZ * 3 - 1, x1: tx + outX * 3 + 1, z1: tz + outZ * 3 + 1, h: def.H + 11, dx: outX, dz: outZ, roof: true });
      c.floods.push({ x: tx + outX * 4 + .5, y: YB + def.H + 11, z: tz + outZ * 4 + .5, dx: outX, dz: outZ });
    }
    light(g.cx - inX * 18, g.cz - inZ * 18, 36, COOL);
    // Gate watch on the ground: the two people you always pass on the way in.
    const inYaw = side === 'N' ? 0 : side === 'S' ? Math.PI : side === 'W' ? Math.PI / 2 : -Math.PI / 2;
    for (const s of [-1, 1]) {
      c.sentries.push({
        x: (horiz ? tc + s * 6 : base + inX * 9) + .5, z: (horiz ? base + inZ * 9 : tc + s * 6) + .5, yaw: inYaw + Math.PI,
      });
    }
    light(g.cx + inX * 6, g.cz + inZ * 6, 18);
    // The two who work the gate: up on the platform over it, each at a winch.
    const fixedLine = side === 'N' ? r.z0 : side === 'S' ? r.z1 : side === 'W' ? r.x0 : r.x1;
    for (const s of [-1, 1]) {
      c.guards.push({
        // The one facing in stands at the back of the platform; the one facing out two rows forward, at the edge of the door's slot.
        x: (horiz ? tc + s * GATE_WINCH : fixedLine + inX * (s < 0 ? 5 : 3)) + .5, y: YB + hc, z: (horiz ? fixedLine + inZ * (s < 0 ? 5 : 3) : tc + s * GATE_WINCH) + .5,
        // One watches the camp side, the other the road outside.
        yaw: s < 0 ? inYaw : inYaw + Math.PI, winch: { side, tc },
      });
    }
  };
  for (const s of def.gates) mkGate(s);
  // Two on watch in a corner tower, one in the middle of each side that faces out, right up at the rail: the stair comes up through the
  // floor further in. The second is marked, for what a tower does only once (its rockets: npcs.js).
  const cornerWatch = (tx, tz, half, y) => {
    const ox = Math.sign(tx - c.cx), oz = Math.sign(tz - c.cz);
    c.guards.push({ x: tx + .5 + ox * half, y, z: tz + .5, yaw: Math.atan2(ox, 0), sniper: true });
    c.guards.push({ x: tx + .5, y, z: tz + .5 + oz * half, yaw: Math.atan2(0, oz), sniper: true, second: true });
  };
  // Corner towers sit outside the corner, so the walkways on either side join up behind them.
  for (const [tx, tz] of [[r.x0 - 2, r.z0 - 2], [r.x1 + 2, r.z0 - 2], [r.x0 - 2, r.z1 + 2], [r.x1 + 2, r.z1 + 2]]) {
    // A corner tower only touches the walk at its inner corner, so the way in is cut through the top of the wall beside it: off the
    // walk onto the wall head, and in through the tower's side.
    const sx = tx < c.cx ? 1 : -1, sz = tz < c.cz ? 1 : -1, WX0 = sx > 0 ? r.x0 : r.x1, WZ0 = sz > 0 ? r.z0 : r.z1;
    const cornerClimb = (tw) => towerClimb(tw, [[WX0 + sx * 2, WZ0], [WX0 + sx, WZ0]], [WX0, WZ0]);
    // A humbler camp puts up something lower and narrower: a lookout, not a keep.
    if (def.lowCorners) {
      const lx = tx < c.cx ? r.x0 - 1 : r.x1 + 1, lz = tz < c.cz ? r.z0 - 1 : r.z1 + 1;
      const tw = { t: 'tower', x0: lx - 2, z0: lz - 2, x1: lx + 2, z1: lz + 2, h: def.H + 5, mat: def.wall, big: true };
      cornerClimb(tw);
      c.parts.push(tw);
      cornerWatch(lx, lz, 2, YB + def.H + 6);
      light(lx, lz, 16);
      continue;
    }
    const tw = { t: 'tower', x0: tx - 3, z0: tz - 3, x1: tx + 3, z1: tz + 3, h: def.H + 8, mat: def.wall, big: true };
    cornerClimb(tw);
    c.parts.push(tw);
    reserve(tx - 4, tz - 4, tx + 4, tz + 4);
    cornerWatch(tx, tz, 3, YB + def.H + 9);
    light(tx, tz, 22);
    if (def.wall === 'qz') {
      // The Refuge lights its corners too: a bank of floods on the roof looking out along each face.
      const ox = Math.sign(tx - c.cx), oz = Math.sign(tz - c.cz), fy = def.H + 14;
      c.parts.push({ t: 'flood', x0: tx + ox * 4 - 1, z0: tz + oz * 2 - 1, x1: tx + ox * 4 + 1, z1: tz + oz * 2 + 1, h: fy, dx: ox, dz: 0, roof: true });
      c.floods.push({ x: tx + ox * 5 + .5, y: YB + fy, z: tz + oz * 2 + .5, dx: ox, dz: 0 });
      c.parts.push({ t: 'flood', x0: tx + ox * 2 - 1, z0: tz + oz * 4 - 1, x1: tx + ox * 2 + 1, z1: tz + oz * 4 + 1, h: fy, dx: 0, dz: oz, roof: true });
      c.floods.push({ x: tx + ox * 2 + .5, y: YB + fy, z: tz + oz * 5 + .5, dx: 0, dz: oz });
    }
  }
  c.maxY = Math.max(c.maxY, YB + def.H + 14);
  const nearGate = (side, t) => c.gates.some((g) => g.side === side && Math.abs(g.tc - t) < gateHalf + 7);
  // People at work on the wall: right up against its inside face, under the walkway, hammering at the boards and the patches. The strip
  // along the inside of the wall is out of bounds to everyone else (see the block() calls below); a lane is opened in to each of these.
  const wallLanes = [];
  for (const side of ['N', 'S', 'W', 'E']) {
    const horiz = side === 'N' || side === 'S', a0 = horiz ? r.x0 : r.z0, a1 = horiz ? r.x1 : r.z1;
    const sideGates = c.gates.filter((g) => g.side === side), mid = (a0 + a1) >> 1;
    for (let t = a0 + 10; t < a1 - 10; t++) {
      if ((((t % 37) + 37) % 37) !== 2 || sideGates.some((g) => Math.abs(t - g.tc) < 8 + def.H + 4)) continue;
      // Clear of the stairs up to the walkway in the middle of a wall with no gate in it.
      if (!sideGates.length && Math.abs(t - mid) < def.H + 8) continue;
      const inX = side === 'W' ? 1 : side === 'E' ? -1 : 0, inZ = side === 'N' ? 1 : side === 'S' ? -1 : 0;
      const base = horiz ? (side === 'N' ? r.z0 : r.z1) : (side === 'W' ? r.x0 : r.x1);
      for (const k of [-2, 2]) {
        const u = t + k;
        // Not where one of the posts under the walkway stands in the way.
        if ([u - 1, u, u + 1].some((v) => ((v % 8) + 8) % 8 === 0)) continue;
        const x = horiz ? u + .5 : base + inX * 2.65, z = horiz ? base + inZ * 2.65 : u + .5;
        c.pois.push({ x, z, kind: 'work', yaw: Math.atan2(-inX, -inZ) });
        const r0 = base + (horiz ? inZ : inX) * 2, r1 = base + (horiz ? inZ : inX) * 7;
        wallLanes.push(horiz ? [u - 1, Math.min(r0, r1), u + 1, Math.max(r0, r1)] : [Math.min(r0, r1), u - 1, Math.max(r0, r1), u + 1]);
      }
    }
  }
  // The outer watch: a few posted just outside the wall, two to a side, looking out, wherever there is ground to stand on there (not in a
  // gateway, the water or someone's house).
  for (const side of ['N', 'S', 'W', 'E']) for (const f of [.3, .7]) {
    const horiz = side === 'N' || side === 'S', t = Math.round(horiz ? r.x0 + (r.x1 - r.x0) * f : r.z0 + (r.z1 - r.z0) * f);
    if (nearGate(side, t)) continue;
    const x = horiz ? t : side === 'W' ? r.x0 - 8 : r.x1 + 8, z = horiz ? (side === 'N' ? r.z0 - 8 : r.z1 + 8) : t;
    if (x < 2 || z < 2 || x >= WX - 2 || z >= WZ - 2) continue;
    const gr = ground[z * WX + x];
    if (gr === G.WATER || gr === G.LOT) continue;
    c.sentries.push({ x: x + .5, z: z + .5, yaw: side === 'N' ? Math.PI : side === 'S' ? 0 : side === 'W' ? -Math.PI / 2 : Math.PI / 2, outer: true });
  }
  const walkY = YB + hc;
  // A thin line on the wall itself: a few people walking each side of it. Most people here are down in the town. They walk the board
  // right behind the parapet (the wall's top block, which rises one above the walkway), close enough to see over it, not up on it.
  const EDGE_N = 1.6, EDGE_S = .6;   // from the wall's line: the first board in, which lies on the far side of it for S and E
  const POST = 3;   // one lookout per this many 13-voxel stretches
  let run = 0;
  for (let x = r.x0 + 14; x < r.x1 - 10; x += 13, run++) {
    if (run % POST === 0) {
      if (!nearGate('N', x)) c.guards.push({ x: x + .5, y: walkY, z: r.z0 + EDGE_N, yaw: Math.PI, beat: { side: 'N', axis: 'x', lo: r.x0 + 6, hi: r.x1 - 6 } });
      if (!nearGate('S', x)) c.guards.push({ x: x + .5, y: walkY, z: r.z1 - EDGE_S, yaw: 0, beat: { side: 'S', axis: 'x', lo: r.x0 + 6, hi: r.x1 - 6 } });
    }
    if (x % 39 < 13) { light(x, r.z0 + 5, 13); light(x, r.z1 - 5, 13); }
    c.pois.push({ x: x + .5, z: r.z0 + 9.5, kind: 'patrol', yaw: Math.PI }, { x: x + .5, z: r.z1 - 8.5, kind: 'patrol', yaw: 0 });
  }
  run = 0;
  for (let z = r.z0 + 14; z < r.z1 - 10; z += 13, run++) {
    if (run % POST === 0) {
      if (!nearGate('W', z)) c.guards.push({ x: r.x0 + EDGE_N, y: walkY, z: z + .5, yaw: -Math.PI / 2, beat: { side: 'W', axis: 'z', lo: r.z0 + 6, hi: r.z1 - 6 } });
      if (!nearGate('E', z)) c.guards.push({ x: r.x1 - EDGE_S, y: walkY, z: z + .5, yaw: Math.PI / 2, beat: { side: 'E', axis: 'z', lo: r.z0 + 6, hi: r.z1 - 6 } });
    }
    if (z % 39 < 13) { light(r.x0 + 5, z, 13); light(r.x1 - 5, z, 13); }
    c.pois.push({ x: r.x0 + 9.5, z: z + .5, kind: 'patrol', yaw: -Math.PI / 2 }, { x: r.x1 - 8.5, z: z + .5, kind: 'patrol', yaw: Math.PI / 2 });
  }

  // Ring road just inside the wall, and four avenues meeting at the plaza. The town grows between them.
  reserve(r.x0, r.z0, r.x1, r.z0 + 10); reserve(r.x0, r.z1 - 10, r.x1, r.z1);
  reserve(r.x0, r.z0, r.x0 + 10, r.z1); reserve(r.x1 - 10, r.z0, r.x1, r.z1);
  block(r.x0, r.z0, r.x1, r.z0 + 6); block(r.x0, r.z1 - 6, r.x1, r.z1);
  block(r.x0, r.z0, r.x0 + 6, r.z1); block(r.x1 - 6, r.z0, r.x1, r.z1);
  for (const [a, b, e, f] of wallLanes) for (let z = b; z <= f; z++) for (let x = a; x <= e; x++) if (inR(x, z)) solid[(x - r.x0) + (z - r.z0) * W] = 0;
  const AV = 4, PW = 24, PD = 20;
  // The market lanes, one in from each side to the square. From a gate it runs in straight, then a dog-leg across, partway, onto the
  // square's own line, and on in to it. A side with no gate has a lane straight out from the square to the road round the inside of the
  // wall. Each lane is a list of straight runs, nine wide.
  const lanes = [];
  const lane = (ax, az, bx, bz) => {
    const l = { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz), along: ax === bx ? 'z' : 'x' };
    lanes.push(l);
    reserve(l.x0 - AV, l.z0 - AV, l.x1 + AV, l.z1 + AV);
  };
  for (const side of ['N', 'S', 'W', 'E']) {
    if (harlem && side === 'W') continue;
    if (HALLS[def.key] && HALLS[def.key].side === side && !c.gates.some((q) => q.side === side)) continue;
    const ns = side === 'N' || side === 'S', g = c.gates.find((q) => q.side === side);
    const edge = side === 'N' ? r.z0 : side === 'S' ? r.z1 : side === 'W' ? r.x0 : r.x1;
    const inner = side === 'N' ? pz - PD : side === 'S' ? pz + PD : side === 'W' ? px - PW : px + PW;
    const at = ns ? px : pz;
    if (!g || g.tc === at) { if (ns) lane(at, edge, at, inner); else lane(edge, at, inner, at); continue; }
    const bend = Math.round(edge + (inner - edge) * (.35 + orng() * .25));
    if (ns) { lane(g.tc, edge, g.tc, bend); lane(g.tc, bend, at, bend); lane(at, bend, at, inner); }
    else { lane(edge, g.tc, bend, g.tc); lane(bend, g.tc, bend, at); lane(bend, at, inner, at); }
  }

  c.lanes = lanes;
  c.square = { x: px, z: pz, w: PW, d: PD };

  // --- Plaza: the heart of the place --------------------------------------------------------------
  reserve(px - PW, pz - PD, px + PW, pz + PD);
  c.boss = { x: px, z: pz - 13 };
  light(px, pz - 14, 12);
  add('bonfire', px - 4, pz - 3, px + 4, pz + 3, 3);
  c.fires.push({ x: px, z: pz, big: true });
  light(px, pz, 30, FIRE);
  // Long benches around the bonfire: this is where a camp sits together at night.
  orng(); orng();   // (two draws that once picked something to stand in for a bench: kept, so the lanes do not move)
  for (const [dx, dz, yaw] of [[-8, 0, Math.PI / 2], [8, 0, -Math.PI / 2], [0, -8, 0], [0, 8, Math.PI]]) {
    const hz = dx === 0;
    add('bench', px + dx - (hz ? 4 : 0), pz + dz - (hz ? 0 : 4), px + dx + (hz ? 4 : 0), pz + dz + (hz ? 0 : 4), 1);
    for (let k = -3; k <= 3; k += 1.5) c.pois.push({ x: px + dx + (hz ? k : 0) + .5, z: pz + dz + (hz ? 0 : k) + .5, kind: 'sit', yaw, seat: true });
  }
  add('flag', px + 16, pz - 16, px + 26, pz - 16, 26, { c1: def.flag[0], c2: def.flag[1] });
  add('flag', px - 26, pz - 16, px - 16, pz - 16, 26, { c1: def.flag[0], c2: def.flag[1] });
  c.maxY = Math.max(c.maxY, YB + 29);
  c.spots.plaza = { x: px + 12.5, z: pz + 10.5 };
  // Conversations in the open.
  const talkCluster = (x, z) => {
    const n = 3 + Math.floor(rng() * 2);
    for (let k = 0; k < n; k++) {
      const a = k / n * 6.283;
      c.pois.push({ x: x + Math.cos(a) * 1.5, z: z + Math.sin(a) * 1.5, kind: 'talk', yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) });
    }
  };
  talkCluster(px + 15, pz + 7); talkCluster(px - 15, pz - 7); talkCluster(px + 16, pz - 9);
  // And more of them about the rest of the square, out past the benches: it is where people stop and talk.
  for (const [dx, dz] of [[-18, 12], [5, 15], [-6, -15], [20, 2], [-20, -2], [12, -15], [-12, 16]]) talkCluster(px + dx, pz + dz);
  const first = c.gates[0];
  c.spots.gate = { x: first.cx + (first.horiz ? 12 : (first.side === 'W' ? 9 : -9)), z: first.cz + (first.horiz ? (first.side === 'N' ? 9 : -9) : 12) };

  if (harlem) {
    const D = 32, x1 = px - PW - 3, x0 = x1 - D + 1, z0 = pz - 11, z1 = pz + 11;
    add('hallchurch', x0, z0, x1, z1, 24, { roof: M.ROOF_TAR, far: M.BRICK_R, flag1: def.flag[0], flag2: def.flag[1] });
    // The church stands on its own: a clear way five wide round its back and both sides, running on past the front corners, so
    // nothing is built against it or squeezed up a crack beside it. Its front is the square.
    reserve(x0 - 5, z0 - 5, x1 + 3, z1 + 5);
    c.maxY = Math.max(c.maxY, YB + 32);
    c.clerk = { x: x1 - (D - 5) + .5, z: pz + .5, yaw: Math.PI / 2, doorX: x1 - 1.5, doorZ: pz + .5 };
    c.spots.hq = { x: x1 + 2.5, z: pz - 7.5 };
    // Where the Reverend preaches from: up at the altar end on the left side as you come in, facing down that side's pews to the door.
    // And the aisle, halfway down.
    c.spots.pulpit = { x: x1 - (D - 8) + .5, z: z1 - 6 + .5, yaw: Math.PI / 2 };
    c.spots.aisle = { x: x1 - 14 + .5, z: pz + .5, yaw: Math.PI / 2 };
    light(x1 - 2, pz, 15); light(x1 - 13, pz, 13); light(x1 - 24, pz, 13);
    for (let k = 0; k < 4; k++) c.pois.push({ x: x1 + 2.5, z: pz - 4.5 + k * 3, kind: 'stand', yaw: -Math.PI / 2 });
    // Only the walls, the sandbags and the table stop anyone. Everything between them is floor.
    const Wd = z1 - z0 + 1, mid = Wd >> 1;
    block(x0, z0, x1 - 3, z0); block(x0, z1, x1 - 3, z1); block(x0, z0, x0, z1);
    block(x1 - 3, z0, x1 - 3, pz - 3); block(x1 - 3, pz + 3, x1 - 3, z1);
    block(x1 - 1, z0, x1, pz - 4); block(x1 - 1, pz + 4, x1, z1);
    block(x1 - (D - 6), pz - 3, x1 - (D - 7), pz + 3);
    // The sides of the tower over the door come down to the floor now: a short passage in under it.
    block(x1 - 8, pz - 3, x1 - 4, pz - 3); block(x1 - 8, pz + 3, x1 - 4, pz + 3);
    // A queue down the aisle for the clerk, people waiting along what is left of the pews, and knots of them arguing by the walls.
    c.hallPois = [];
    const hallPoi = (v, u, kind, yaw, seat) => { const q = { x: x1 - v + .5, z: z0 + u + .5, kind, yaw, hall: true }; if (seat) q.seat = true; c.hallPois.push(q); };
    c.hallQueue = [];
    for (let v = D - 9; v >= 9.5; v -= 1.5) {
      const x = x1 - v + .5, z = z0 + mid - .5 + ((h2(v * 2, 7) % 3) - 1) * .2;
      c.hallQueue.push({ x, z, kind: 'stand', yaw: Math.atan2(c.clerk.x - x, c.clerk.z - z), hall: true });
    }
    for (let v = 11; v <= D - 10; v += 3) for (let u = 3; u <= Wd - 4; u += 2) if (Math.abs(u - mid) > 2 && h2(u, v) % 5) hallPoi(v, u, 'sit', -Math.PI / 2, true);
    for (const [v, u] of [[9, 3], [9, Wd - 4], [D - 9, 3], [D - 9, Wd - 4]]) {
      for (const [a, b, yaw] of [[0, 0, Math.PI / 2], [1, 1, 0], [-1, 1, Math.PI]]) hallPoi(v + a, u + b, 'talk', yaw);
    }
    // Cots in the two back corners either side of the tower, for whoever has nowhere else: feet at the foot of each, the head back on
    // the pillow by the side wall.
    for (const v of [5, 7]) {
      c.pois.push({ x: x1 - v + .5, z: z0 + 4.95, kind: 'sleep', yaw: 0 });
      c.pois.push({ x: x1 - v + .5, z: z0 + Wd - 4.95, kind: 'sleep', yaw: Math.PI });
    }
    // Everyone who could not face the queue: out front and along that side of the building, drifting from one spot to the next. The way to the door stays open.
    c.hallYard = [];
    for (let dx = 2; dx <= 11; dx += 3) for (let z = z0 - 3; z <= z1 + 4; z += 3) {
      if (Math.abs(z - pz) <= 3 && dx < 8) continue;
      const k = h2(dx, z);
      c.hallYard.push({ x: x1 + dx + .5 + (k % 3) * .5, z: z + .5, kind: k % 4 ? 'stand' : 'talk', yaw: (k % 8) * .785 - Math.PI });
    }
  }

  // --- The town hall on the square, for everywhere but Carver Yard (whose is the church) ------------------
  const HD = HALLS[def.key];
  c.hallName = harlem ? 'the church' : HD ? HD.name : 'the hall';
  c.serviceHours = HD ? HD.hours : [.375, .708];
  if (HD) {
    const { side, D, Wd } = HD, mid = Wd >> 1, sh = HD.shift || 0;
    let x0, z0, x1, z1;
    if (side === 'W') { x1 = px - PW - 3; x0 = x1 - D + 1; z0 = pz - mid + sh; z1 = z0 + Wd - 1; }
    else if (side === 'E') { x0 = px + PW + 3; x1 = x0 + D - 1; z0 = pz - mid + sh; z1 = z0 + Wd - 1; }
    else if (side === 'N') { z1 = pz - PD - 3; z0 = z1 - D + 1; x0 = px - mid + sh; x1 = x0 + Wd - 1; }
    else { z0 = pz + PD + 3; z1 = z0 + D - 1; x0 = px - mid + sh; x1 = x0 + Wd - 1; }
    const part = { x0, z0, x1, z1, side, style: HD.style, D, Wd, flag1: def.flag[0], flag2: def.flag[1] };
    const STYLE_LOOK = { library: [M.CONCRETE, M.ROOF_GRAVEL, 13], netloft: [M.CONT_B, M.RUST, 18], pavilion: [M.TENT_W, M.BARN_R, 16], quonset: [M.CONT_G, M.CONT_G, 14], grange: [M.BARN_R, M.SHINGLE, 22], shed: [M.RUST, M.ROOF_TIN, 12], ward: [M.PLASTER, M.ROOF_GRAVEL, 11], parish: [M.GRANITE, M.ROOF_TAR, 25] };
    const [far, roof, hh] = STYLE_LOOK[HD.style];
    add('commons', x0, z0, x1, z1, hh, { ...part, far, roof });
    // The stamp reads its cots and furniture off the part it was given, not the plan's copy: the same object, filled in below.
    const hallPart = c.parts[c.parts.length - 1];
    // A floor, not a field: nothing grows up through it.
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (ground[z * WX + x] !== G.WATER) ground[z * WX + x] = G.CAMP;
    reserve(x0 - 2, z0 - 2, x1 + 2, z1 + 2);
    // The forecourt: open ground the whole width of the front and a bit, out from the steps to the square, that nothing is ever built
    // on. Where the hall is centred on the square it is the square already; where it stands off to one side (out of a lane's way) it is
    // what keeps the doors from opening onto the back of somebody's trailer.
    const FC = 16, FS = 3;
    if (side === 'W') reserve(x1 + 1, z0 - FS, x1 + FC, z1 + FS);
    else if (side === 'E') reserve(x0 - FC, z0 - FS, x0 - 1, z1 + FS);
    else if (side === 'N') reserve(x0 - FS, z1 + 1, x1 + FS, z1 + FC);
    else reserve(x0 - FS, z0 - FC, x1 + FS, z0 - 1);
    c.hall = { x0, z0, x1, z1 };
    const at = hallMap(part), yaw = (dv, du) => hallYaw(side, dv, du);
    const pt = (v, u, kind, dv, du, extra = {}) => { const [x, z] = at(v, u); return { x, z, kind, yaw: yaw(dv, du), ...extra }; };
    c.clerk = { ...pt(D - 5, mid, 'stand', -1, 0), doorX: at(1, mid)[0], doorZ: at(1, mid)[1] };
    c.spots.hq = pt(-2, mid - 7, 'stand', 1, 0);
    // Where whoever keeps the hall speaks from: up at the back on the right as you come in, facing down the room to the door.
    c.spots.pulpit = pt(D - 8, Wd - 7, 'stand', -1, 0);
    c.spots.aisle = pt(D >> 1, mid, 'stand', -1, 0);
    for (const v of [4, D >> 1, D - 5]) { const [x, z] = at(v, mid); light(Math.floor(x), Math.floor(z), 14); }
    for (let k = 0; k < 4; k++) c.pois.push(pt(-2, mid - 5 + k * 3, 'stand', 1, 0));
    c.hallPois = [];
    const hallPoi = (v, u, kind, dv, du, seat) => { const q = pt(v, u, kind, dv, du, { hall: true }); if (seat) q.seat = true; c.hallPois.push(q); };
    const hv = D >> 1;
    // Beds first: most of the front half of every hall is cots, along both walls in from the door, pillow by the wall and feet out into
    // the room, for whoever has nowhere else. The ward has them down the whole of one side.
    const cots = [];
    for (let v = 4; v <= (HD.style === 'ward' ? D - 12 : hv - 4); v += 2) cots.push([v, 0]);
    for (let v = 4; v <= hv - 5; v += 2) cots.push([v, 1]);
    hallPart.cots = cots;
    for (const [v, sd] of cots) c.pois.push(sd ? pt(v, Wd - 4.95, 'sleep', 0, -1) : pt(v, 3.95, 'sleep', 0, 1));
    // Then, between the stove and the clerk's table, what the place is for, and only as much of it as it needs: the Refuge's reading
    // tables, the Docks' nets, Concord's horseshoe of benches round the floor, the Guard's cleaning bench and ranks, the Grange's supper
    // tables, the Exchange's free table and its sofas, the Ward's chairs by the beds, the parish's bingo. The aisle stays clear for the queue.
    const furn = [], taken = new Set();
    const F = (v, u, id, y = YB) => { furn.push([v, u, y, id]); if (y === YB) taken.add(v * 100 + u); };
    const sitAt = (v, u, id, dv, du) => { F(v, u, id); hallPoi(v, u, 'sit', dv, du, true); };
    const Z0 = hv + 2, Z1 = D - 10, L0 = 4, L1 = mid - 4, R0 = mid + 4, R1 = Wd - 5;
    // A table across the room with chairs both sides of it, and one along it with a bench down each side.
    const across = (v, u0, u1, top, chair, lamp) => {
      for (let u = u0; u <= u1; u++) F(v, u, top, YB + 1);
      F(v, u0, M.WOOD_D); F(v, u1, M.WOOD_D);
      for (let u = u0 + 1; u < u1; u += 2) { sitAt(v - 1, u, chair, 1, 0); sitAt(v + 1, u, chair, -1, 0); }
      if (lamp) F(v, (u0 + u1) >> 1, M.LAMP, YB + 2);
    };
    const along = (u, v0, v1, top, bench) => {
      for (let v = v0; v <= v1; v++) { F(v, u, top, YB + 1); F(v, u - 1, Array.isArray(bench) ? bench[h2(v, u) % bench.length] : bench); F(v, u + 1, Array.isArray(bench) ? bench[h2(v, u + 7) % bench.length] : bench); }
      F(v0, u, M.WOOD_D); F(v1, u, M.WOOD_D);
      for (let v = v0 + 1; v < v1; v += 2) { hallPoi(v, u - 1, 'sit', 0, 1, true); hallPoi(v, u + 1, 'sit', 0, -1, true); }
    };
    const work = (v, u, dv, du) => hallPoi(v, u, 'work', dv, du);
    // In from the cots on the right, before the stove: a table, or the Concord gallery's benches, or the Exchange's armchairs.
    const fv = hv - 1, fa = R0 - 1, fb = R1 + 1;
    switch (HD.style) {
      case 'library': across(fv, fa, fb, M.WOOD_D, M.WOOD, true); break;
      case 'netloft': across(fv, fa, fb, M.PLANK, M.CRATE_OPEN); break;
      case 'quonset': across(fv, fa, fb, M.STEEL, M.CONT_G); break;
      case 'grange': across(fv, fa, fb, M.WOOD, M.WOOD_D); break;
      case 'parish': across(fv, fa, fb, M.TENT_W, M.WOOD_D); break;
      case 'ward': across(fv, fa, fb, M.TENT_W, M.PLASTER); break;
      case 'pavilion':
        for (const v of [fv - 1, fv + 1]) for (let u = fa; u <= fb; u++) { if ((u - fa) % 2 === 0) sitAt(v, u, M.PLANK, 1, 0); else F(v, u, M.PLANK); }
        break;
      case 'shed': {
        const SO = [M.AWN_G, M.BLANKET_R, M.CAR_K, M.BLANKET_C];
        const g = fv - 1; F(g, fa + 2, M.CRATE_OPEN); F(g, fa + 3, M.CRATE_OPEN);
        [[g - 1, fa + 2, 1, 0, g - 2], [g - 1, fa + 3, 1, 0, g - 2], [g + 1, fa + 2, -1, 0, g + 2], [g + 1, fa + 3, -1, 0, g + 2]].forEach(([v, u, dv, du, bv], i) => {
          sitAt(v, u, SO[i], dv, du); F(bv, u, SO[i]); F(bv, u, SO[i], YB + 1);
        });
        break;
      }
    }
    switch (HD.style) {
      case 'library':
        for (const v of [Z0 + 1, Z0 + 5]) if (v + 1 <= Z1) { across(v, L0, L1, M.WOOD_D, M.WOOD, true); across(v, R0, R1, M.WOOD_D, M.WOOD, true); }
        work(Z0, 2, 0, -1); work(Z0 + 3, Wd - 3, 0, 1); work(Z0 + 7, 2, 0, -1);
        break;
      case 'netloft':
        // Nets heaped on the floor with their floats, people on crates round them mending, and others stood at them sorting.
        for (const uc of [L0 + 1, R1 - 2]) {
          for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) F(Z0 + 1 + a, uc + b, M.TENT_B);
          F(Z0 + 1, uc, M.CONT_O, YB + 1); F(Z0 + 2, uc + 1, M.CONT_O, YB + 1);
          sitAt(Z0 + 1, uc - 1, M.CRATE_OPEN, 0, 1); sitAt(Z0 + 2, uc + 2, M.CRATE_OPEN, 0, -1);
          work(Z0, uc + 1, 1, 0); work(Z0 + 3, uc, -1, 0);
        }
        // Oars and boathooks racked along the right-hand wall.
        for (let v = Z0; v <= Z1; v += 2) { F(v, Wd - 2, M.WOOD); F(v, Wd - 2, M.WOOD, YB + 1); }
        break;
      case 'pavilion':
        // The assembly sits in a horseshoe open to the back, where the recorder writes it all down: a row across, a row down each side.
        for (const [u0, u1] of [[L0, L1], [R0, R1]]) for (let u = u0; u <= u1; u++) { if ((u - u0) % 2 === 0) sitAt(Z0, u, M.PLANK, 1, 0); else F(Z0, u, M.PLANK); }
        for (let v = Z0 + 1; v <= Z1; v++) {
          if ((v - Z0) % 2) { sitAt(v, 3, M.PLANK, 0, 1); sitAt(v, Wd - 4, M.PLANK, 0, -1); } else { F(v, 3, M.PLANK); F(v, Wd - 4, M.PLANK); }
        }
        for (const [v, u, dv, du] of [[Z0 + 2, L1, 0, 1], [Z0 + 3, L1 - 1, 0, 1], [Z0 + 2, R0, 0, -1], [Z0 + 3, R0 + 1, 0, -1]]) hallPoi(v, u, 'talk', dv, du);
        break;
      case 'quonset':
        // A bench down the left to clean weapons at, the racks on the wall behind it; on the right, the ranks they stand in for roll call.
        along(L0 + 1, Z0, Z1, M.STEEL, M.CONT_G);
        for (let v = Z0; v <= Z1; v++) for (let y = YB; y <= YB + 2; y++) F(v, 1, y === YB ? M.WOOD_D : v % 2 ? M.IRON : M.WOOD_D, y);
        for (let v = Z0; v <= Z1; v += 2) for (let u = R0; u <= R1; u += 2) hallPoi(v, u, 'stand', 1, 0);
        break;
      case 'grange':
        // Two long supper tables, a bench down each side; the seed counter against the left-hand wall, jars on it.
        along(L0 + 2, Z0, D - 8, M.WOOD, M.WOOD_D); along(R1 - 2, Z0, Z1, M.WOOD, M.WOOD_D);
        for (let v = Z0; v <= Z1; v++) { F(v, 2, M.WOOD); F(v, 2, v % 2 ? M.GLASS_C : M.CANVAS, YB + 1); }
        work(Z0 + 1, 3, 0, -1); work(Z0 + 3, 3, 0, -1);
        break;
      case 'shed': {
        // The free table, made of doors, with whatever anyone sits on down it; across the aisle, sofas round a crate.
        along(L0 + 2, Z0, Z1, M.PLANK, [M.CAR_K, M.PLANK, M.AWN_B, M.RUST, M.WOOD]);
        const a = Z0, b = R0 + 1, SO = [M.AWN_R, M.BLANKET_B, M.CAR_K, M.BLANKET_G];
        for (const [dv, du] of [[0, 0], [1, 0], [0, 1], [1, 1]]) F(a + dv, b + du, M.CRATE_OPEN);
        [[-1, 0, 1, 0, -2, 0], [2, 0, -1, 0, 3, 0], [0, 2, 0, -1, 0, 3]].forEach(([sv, su, fv, fu, bv, bu], i) => {
          const col = SO[i];
          for (const k of [0, 1]) {
            const v = a + sv + (sv === -1 || sv === 2 ? 0 : k), u = b + su + (su === -1 || su === 2 ? 0 : k);
            sitAt(v, u, col, fv, fu);
            F(a + bv + (bv ? 0 : k), b + bu + (bu ? 0 : k), col); F(a + bv + (bv ? 0 : k), b + bu + (bu ? 0 : k), col, YB + 1);
          }
        });
        break;
      }
      case 'ward':
        // Chairs along the right-hand wall for the people waiting on someone, and the nurses' places at the beds across the way.
        for (let v = hv - 2; v <= Z1; v += 2) { sitAt(v, Wd - 3, M.PLASTER, 0, -1); F(v, Wd - 2, M.PLASTER); F(v, Wd - 2, M.PLASTER, YB + 1); }
        for (const v of [6, 12, 18]) if (v <= D - 12) work(v, 6, 0, -1);
        F(9, 7, M.STEEL_D); F(9, 7, M.TENT_W, YB + 1);
        break;
      case 'parish':
        // Bingo: tables with cloths on, folding chairs either side, the caller up by the lectern.
        across(Z0 + 1, L0 - 1, L1, M.TENT_W, M.WOOD_D); across(Z0 + 1, R0, R1 + 1, M.TENT_W, M.WOOD_D);
        work(hv - 1, 3, 0, -1);
        break;
    }
    hallPart.furn = furn;
    // Knots of people on the free floor in by the door, at the back by the clerk, and round the stove.
    for (const [v, u] of [[6, mid - 4], [6, mid + 3], [D - 9, 4]]) for (const [a, b, dv, du] of [[0, 0, 0, 1], [1, 1, -1, 0], [-1, 1, 1, 0]]) if (!taken.has((v + a) * 100 + u + b)) hallPoi(v + a, u + b, 'talk', dv, du);
    for (const [a, dv] of [[-2, 1], [2, -1]]) hallPoi(hv + a, 3, 'talk', dv, -1);
    hallPoi(hv, 4, 'talk', 0, -1);
    // The stove, in the left-hand wall halfway down: it burns like any fire in the camp.
    { const [x, z] = at(hv, 1); c.fires.push({ x: Math.floor(x), z: Math.floor(z), hearth: true }); light(Math.floor(x), Math.floor(z), 13, FIRE); }
    // A queue down the aisle for the clerk.
    c.hallQueue = [];
    for (let v = D - 9; v >= 9.5; v -= 1.5) c.hallQueue.push({ ...pt(v, mid - .5 + ((h2(v * 2, 7) % 3) - 1) * .2, 'stand', 0, 0), hall: true });
    for (const q of c.hallQueue) q.yaw = Math.atan2(c.clerk.x - q.x, c.clerk.z - q.z);
    // Out front, people stopping on the steps and the square before going in. The way to the door stays open.
    c.hallYard = [];
    for (let v = -2; v >= -11; v -= 3) for (let u = -3; u <= Wd + 3; u += 3) {
      if (Math.abs(u - mid) <= 3 && v > -8) continue;
      const k = h2(v + 40, u + 40), q = pt(v, u + (k % 3) * .5, k % 4 ? 'stand' : 'talk', 0, 0);
      q.yaw = (k % 8) * .785 - Math.PI;
      c.hallYard.push(q);
    }
  }

  // --- Where the bar goes, before the market fills the lanes --------------------------------------------
  // On the square or a market lane, its yard opening straight onto it, as close to the bonfire as there is room: the first place anyone
  // passes on their way across town. Only the spot is chosen here; it is built further down, with everything in it.
  // The doctor's tent goes the same way, on whatever frontage the bar left: its open side onto the way, so you walk straight in off it.
  // A block of BW by BD, its front (the far end of v) opening onto the square's north or south edge or an east-west run of a lane, as close
  // to the bonfire as there is room. Lined up with the 2x2 cells people find their way by.
  const frontOnto = (BW, BD, PAD) => {
    const lines = [{ x0: px - PW, x1: px + PW, z: pz - PD, half: 0 }, { x0: px - PW, x1: px + PW, z: pz + PD, half: 0 }];
    for (const l of lanes) if (l.along === 'x') lines.push({ x0: l.x0, x1: l.x1, z: l.z0, half: AV });
    let best = Infinity, at = null;
    for (const ln of lines) for (const north of [true, false]) {
      // North of the line the front faces south onto it (fz 0); south of it, north (fz 1).
      let z0 = north ? ln.z - ln.half - 1 - (BD - 1) : ln.z + ln.half + 1;
      z0 += north ? -((z0 - r.z0) & 1) : ((z0 - r.z0) & 1);
      const z1 = z0 + BD - 1;
      for (let x0 = ln.x0 - BW + 4; x0 <= ln.x1 - 4; x0 += 2) {
        const ax = x0 + ((x0 - r.x0) & 1), ax1 = ax + BW - 1;
        // Clear all round but the front, which opens onto the way.
        if (!isFree(ax - PAD, north ? z0 - PAD : z0, ax1 + PAD, north ? z1 : z1 + PAD)) continue;
        const d = Math.hypot(ax + BW / 2 - px, (z0 + z1) / 2 - pz);
        if (d < best) { best = d; at = { x: ax, z: z0, fx: ((ax + BW / 2) < px) ? 1 : 0, fz: north ? 0 : 1 }; }
      }
    }
    if (at) reserve(at.x - PAD, at.z - PAD, at.x + BW - 1 + PAD, at.z + BD - 1 + PAD);
    return at;
  };
  const barAt = frontOnto(BAR_W, BAR_D, BAR_PAD);
  const clinicAt = frontOnto(16, 12, 2);

  // --- Market: stalls shoulder to shoulder along the avenues ------------------------------------------
  // Stalls face onto the lanes from both sides, all along each run, round the bends as well.
  const stallSlots = [];
  const SZ = STALL_SIZE[def.key] || { half: 4, depth: 5, gap: 11 };
  for (const l of lanes) {
    if (l.along === 'z') { for (let z = l.z0 + 5; z <= l.z1 - 5; z += SZ.gap) for (const s of [-1, 1]) stallSlots.push({ x: l.x0 + s * (AV + 1), z, face: s < 0 ? 'E' : 'W' }); }
    else for (let x = l.x0 + 5; x <= l.x1 - 5; x += SZ.gap) for (const s of [-1, 1]) stallSlots.push({ x, z: l.z0 + s * (AV + 1), face: s < 0 ? 'S' : 'N' });
  }
  stallSlots.sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz));
  let stalls = 0, hasDoctor = true;
  for (const s of stallSlots) {
    if (stalls >= def.stallCount) break;
    const horizontalFront = s.face === 'E' || s.face === 'W';
    // Stall footprint: 9 along the street, 6 deep, opening onto it.
    const b = horizontalFront
      ? { x0: s.face === 'E' ? s.x - SZ.depth : s.x, x1: s.face === 'E' ? s.x : s.x + SZ.depth, z0: s.z - SZ.half, z1: s.z + SZ.half }
      : { x0: s.x - SZ.half, x1: s.x + SZ.half, z0: s.face === 'S' ? s.z - SZ.depth : s.z, z1: s.face === 'S' ? s.z : s.z + SZ.depth };
    if (!isFree(b.x0, b.z0, b.x1, b.z1)) continue;
    // A gap in the row now and then, where somebody has left their stock in the way.
    if (!harlem && hasDoctor && stalls > 3 && rng() < .1) {
      add('goods', b.x0 + 2, b.z0 + 2, b.x1 - 2, b.z1 - 2, 3, { seed: b.x0 * 7 + b.z0 });
      continue;
    }
    // The first and best spot on the market is the camp's doctor.
    const doctor = false;
    const role = doctor ? 'medic' : stalls < def.stalls.length ? def.stalls[stalls] : def.stalls[Math.floor(rng() * def.stalls.length)];
    const styles = (CAMP_STALLS[def.key] && CAMP_STALLS[def.key][role]) || STALL_STYLES[role];
    const style = doctor ? 'clinic' : styles[Math.floor(rng() * styles.length)];
    add('stall', b.x0, b.z0, b.x1, b.z1, 7, { sign: ROLE_SIGN[role], face: s.face, role, style });
    const cx = (b.x0 + b.x1 + 1) / 2, cz = (b.z0 + b.z1 + 1) / 2;
    const yaw = { E: Math.PI / 2, W: -Math.PI / 2, N: Math.PI, S: 0 }[s.face];
    // Right behind the counter, with nothing between you and them but the counter itself.
    const bx = horizontalFront ? (s.face === 'E' ? b.x1 - .5 : b.x0 + 1.5) : cx, bz = horizontalFront ? cz : (s.face === 'S' ? b.z1 - .5 : b.z0 + 1.5);
    const ox = horizontalFront ? (s.face === 'E' ? b.x1 + 1.8 : b.x0 - .8) : cx, oz = horizontalFront ? cz : (s.face === 'S' ? b.z1 + 1.8 : b.z0 - .8);
    // Room for a small knot of people along the counter, looking over what is on it.
    const browse = [];
    for (const k of SZ.half > 4 ? [-5, -3, -1, 1, 3, 5] : [-3, -1, 1, 3]) {
      const p = { x: ox + (horizontalFront ? 0 : k), z: oz + (horizontalFront ? k : 0), kind: 'browse', yaw: yaw + Math.PI };
      browse.push(p);
      c.pois.push(p);
    }
    c.vendors.push({ role, x: bx, z: bz, yaw, browse, doctor });
    light(cx, cz, 9);
    if (doctor) hasDoctor = true; else stalls++;
  }
  c.spots.market = { x: px + AV + .5, z: pz + PD + 6.5 };

  // Strings of bulbs over the avenues, so the town can be seen from the wall at night.
  // Strings of bulbs across the avenues, except where one would run through the front of the church.
  const string = (x0, z0, x1, z1, lx, lz) => {
    if (c.parts.some((q) => (q.t === 'hallchurch' || q.t === 'commons') && x1 >= q.x0 - 3 && x0 <= q.x1 + 3 && z1 >= q.z0 - 3 && z0 <= q.z1 + 3)) return;
    c.parts.push({ t: 'lights', x0, z0, x1, z1, h: 7 });
    light(lx, lz, 11);
  };
  // Each string crosses in a gap between two stalls, its poles in line with the stall fronts: nothing stands in the walkway or at a counter.
  for (const l of lanes) {
    const so = 5 + (SZ.gap >> 1), sp = SZ.gap * 2;
    if (l.along === 'z') { for (let z = l.z0 + so; z <= l.z1 - 8; z += sp) if (z > r.z0 + 13 && z < r.z1 - 13) string(l.x0 - AV - 1, z, l.x0 + AV + 1, z, l.x0, z); }
    else for (let x = l.x0 + so; x <= l.x1 - 8; x += sp) if (x > r.x0 + 13 && x < r.x1 - 13) string(x, l.z0 - AV - 1, x, l.z0 + AV + 1, x, l.z0);
  }

  // --- Signature buildings --------------------------------------------------------------------------
  const sig = (t, w, d, ox, oz, h, extra = {}, pad = 2) => {
    const s = placeNear(w, d, px + ox * .82, pz + oz * .82, pad);
    if (!s) return null;
    add(t, s.x, s.z, s.x + w - 1, s.z + d - 1, h, extra);
    return s;
  };
  const hall = (ox, oz, w, d, h, mat, roof, name = 'hq') => {
    const s = sig('hall', w, d, ox, oz, h, { mat, roof, emblem: def.emblem, c1: def.flag[0], c2: def.flag[1] });
    if (s && name === 'hq') c.hall = { x0: s.x, z0: s.z, x1: s.x + w - 1, z1: s.z + d - 1 };
    if (s) {
      c.spots[name] = { x: s.x + (w >> 1) + .5, z: s.z + d + 4.5 };
      light(s.x + (w >> 1), s.z + d + 2, 14);
      for (let k = 0; k < 3; k++) c.pois.push({ x: s.x + 4 + k * 5, z: s.z + d + 5, kind: 'stand', yaw: 0 });
    }
    return s;
  };
  const cropField = (ox, oz, w, d, kind) => {
    const s = sig('crops', w, d, ox, oz, 2, { kind });
    if (!s) return;
    for (let k = 0; k < Math.min(14, w * d / 40); k++) c.pois.push({ x: s.x + 1 + rng() * (w - 2), z: s.z + 1 + rng() * (d - 2), kind: 'farm', yaw: rng() * 6.28 });
    c.spots.field = { x: s.x + (w >> 1) + .5, z: s.z + d + 1.5 };
  };
  switch (def.key) {
    case 'bryant':
      // The administration block, poured concrete under a gravel roof, with the state's trucks parked up in front of it.
      sig('humvee', 5, 9, -56, -14, 5);
      sig('humvee', 5, 9, -46, -14, 5);
      break;
    case 'battery':
      sig('crane', 42, 17, 40, 48, 60);
      sig('ferry', 46, 20, -70, 56, 13);
      sig('racks', 20, 9, 40, -44, 4);
      break;
    case 'wash':
      sig('arch', 27, 9, -13, -60, 28, {}, 1);
      cropField(34, -56, 30, 18, 'mixed');
      break;
    case 'union':
      sig('bigtent', 30, 20, -60, -58, 7, { col: M.TENT_G, tables: true });
      sig('bigtent', 30, 20, 30, -58, 7, { col: M.TENT_G });
      sig('humvee', 5, 9, -68, 30, 5);
      sig('humvee', 5, 9, -58, 30, 5);
      sig('humvee', 5, 9, 58, 30, 5);
      sig('range', 32, 14, 30, 44, 4);
      break;
    case 'sheep':
      cropField(-82, -110, 56, 40, 'tomato');
      cropField(-22, -110, 50, 40, 'corn');
      cropField(36, -110, 44, 40, 'mixed');
      cropField(-82, 70, 44, 36, 'corn');
      sig('greenhouse', 30, 18, 44, 72, 6);
      sig('windmill', 5, 5, -48, -56, 32);
      sig('windmill', 5, 5, 48, -56, 32);
      sig('tank', 9, 9, 60, -30, 14);
      break;
    case 'morning':
      for (let k = 0; k < 4; k++) sig('bigtent', 27, 18, -70 + k * 36, -62, 7, { col: M.TENT_W, cross: true });
      sig('graves', 30, 20, 44, 56, 3, { n: 60 });
      break;
    case 'garvey':
      {
        // The court, with a little firing range on its west half; the walls and posts on it are kept clear by anyone walking across.
        const at = sig('court', 38, 22, 26, -60, 6, { range: true });
        if (at) for (const [a, b] of courtRangeCells()) block(at.x + a, at.z + b, at.x + a, at.z + b);
      }
      sig('smokers', 22, 7, -24, 46, 4);
      sig('tank', 9, 9, 50, 40, 18);
      break;
  }
  if (!c.spots.hq) c.spots.hq = { x: px + 18.5, z: pz - 12.5 };
  if (!c.spots.field) c.spots.field = { x: px - 20.5, z: pz + 22.5 };

  // The strings of bulbs across the avenues are not built on, but nothing should be built through them either: hold their poles and
  // the line between them clear before the yard and the tent look for ground.
  for (const q of c.parts) if (q.t === 'lights') reserve(q.x0 - 1, q.z0 - 1, q.x1 + 1, q.z1 + 1);

  // --- The mechanic's yard: tucked into a corner of the town ------------------------------------------
  // A fenced corner with a bench, tyres and drums, a cot under a tarp, and two bikes: one in pieces that the mechanic is always at, and
  // one going that is for sale. Laid out the same everywhere, turned so the fence runs along the outside wall and it opens onto the town.
  {
    const YW = 18, YD = 13;
    // A corner of the town, but drawn a good way in towards the middle of it (not as far as the doctor's tent).
    const inward = (cx, cz) => [Math.round(cx + (px - cx) * .3), Math.round(cz + (pz - cz) * .3)];
    const corners = [[...inward(r.x0 + 11, r.z0 + 11), 0, 0], [...inward(r.x1 - 11 - YW, r.z0 + 11), 1, 0], [...inward(r.x0 + 11, r.z1 - 11 - YD), 0, 1], [...inward(r.x1 - 11 - YW, r.z1 - 11 - YD), 1, 1]];
    for (let i = corners.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [corners[i], corners[j]] = [corners[j], corners[i]]; }
    let at = null;
    for (const [tx, tz, fx, fz] of corners) {
      const s = placeNear(YW, YD, tx, tz, 1);
      if (s && Math.hypot(s.x - tx, s.z - tz) < 34) { at = { ...s, fx, fz }; break; }
    }
    if (!at) {
      const [tx, tz, fx, fz] = corners[0];
      const s = placeNear(YW, YD, tx, tz, 1);
      if (s) at = { ...s, fx, fz };
    }
    if (at) {
      const x0 = at.x, z0 = at.z, x1 = x0 + YW - 1, z1 = z0 + YD - 1, fx = at.fx, fz = at.fz;
      c.yardCorner = `${fx}${fz}`;
      // Local (u along x, v along z) to the world, with the fence sides (u = 0, v = 0) against the outside wall.
      const wx = (u) => (fx ? x1 + 1 - u : x0 + u), wz = (v) => (fz ? z1 + 1 - v : z0 + v);
      const cell = (u, v) => [Math.floor(wx(u + .5)), Math.floor(wz(v + .5))];
      add('mechyard', x0, z0, x1, z1, 5, { fx, fz });
      // It is open ground to walk about in (see OPEN); only the fence, the bench, the cot and the stacks get in anyone's way.
      const solidCell = (u, v) => { const [a, b] = cell(u, v); block(a, b, a, b); };
      for (let v = 0; v <= 5; v++) solidCell(0, v);
      for (let u = 0; u <= 11; u++) solidCell(u, 0);
      const solids = [[1, 1], [1, 2], [1, 3], [4, 1], [5, 1], [12, 1], [12, 2], [6, 4], [2, 10], [13, 8], [13, 9]];
      for (let u = 7; u <= 10; u++) solids.push([u, 1]);
      for (const [u, v] of solids) solidCell(u, v);
      const ang = (du, dv) => Math.atan2(fx ? -du : du, fz ? -dv : dv);
      const bikeYaw = Math.PI / 2;
      const yard = {
        x0, z0, x1, z1,
        // Stood a little askew, each its own way, not lined up like a showroom.
        bikes: [{ x: wx(8.5), z: wz(5.5), yaw: bikeYaw + .2 }, { x: wx(8.5), z: wz(8.5), yaw: bikeYaw - .26 }],
        // Down beside each one: facing the bike in pieces from the bench side, the other from between the two.
        work: [{ x: wx(8.6), z: wz(3.9), yaw: ang(0, 1) }, { x: wx(8.6), z: wz(6.9), yaw: ang(0, 1) }],
        // Where the feet go: a sleeper lies back from there, the way they face, so the head ends up on the pillow by the fence.
        bed: { x: wx(1.5), z: wz(3.95), yaw: ang(0, 1), kind: 'sleep' },
      };
      // The way round: bed to the near bike, out along the open side past the stands, and in to the far one. Never through a stand.
      yard.chain = [yard.bed, yard.work[0], { x: wx(11.6), z: yard.work[0].z }, { x: wx(11.6), z: yard.work[1].z }, yard.work[1]];
      // And the car pulled up at the far side: a place beside it to work on that as well, on from the bike for sale.
      const carSpot = { x: wx(13.3), z: wz(6), yaw: ang(1, 0) };
      yard.work.push(carSpot);
      yard.chain.push(carSpot);
      c.mechYard = yard;
      c.spots.yard = { x: wx(YW + 1.5), z: wz(7) };
      // Where the curious stand and talk bikes with whoever is working: by the open side, looking in.
      const browse = [];
      for (const [u, v] of [[12.2, 5.6], [12.4, 7.4], [11.2, 9.2]]) {
        const p = { x: wx(u), z: wz(v), kind: 'browse', yaw: ang(-1, 0) };
        browse.push(p);
        c.pois.push(p);
      }
      c.vendors.push({ role: 'mechanic', x: yard.work[0].x, z: yard.work[0].z, yaw: yard.work[0].yaw, browse, yard });
      // A car in for work as well, pulled up at the far side of the yard.
      { const [ax, az] = cell(14, 2), [bx, bz] = cell(17, 10); add('wreck', Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), 5, { kind: 1, dir: 0 }); }
      light(Math.floor(wx(2.5)), Math.floor(wz(10.5)), 10);
    }
  }

  // --- The doctor's tent: a field hospital in another corner ------------------------------------------
  // A long white tent with a red cross on the end, open at the front: a row of cots along the back with people laid up in them, a bench of
  // those waiting to be seen, shelves of whatever medicine there is, and the doctor's table by the way in. The doctor goes round them.
  {
    const CW2 = 16, CD = 12;
    // As near the middle of the town as there is clear ground, before the houses fill in round it: nothing that matters is moved.
    let at = clinicAt;
    const s0 = at ? null : placeNear(CW2, CD, px - (CW2 >> 1), pz - (CD >> 1), 1);
    if (s0) {
      // The way in faces the square; the red cross end faces whichever way it is away from the middle.
      const tx = s0.x + CW2 / 2, tz = s0.z + CD / 2;
      at = { ...s0, fx: tx < px ? 1 : 0, fz: tz > pz ? 1 : 0 };
    }
    if (at) {
      const x0 = at.x, z0 = at.z, x1 = x0 + CW2 - 1, z1 = z0 + CD - 1, fx = at.fx, fz = at.fz;
      const wx = (u) => (fx ? x1 + 1 - u : x0 + u), wz = (v) => (fz ? z1 + 1 - v : z0 + v);
      const cell = (u, v) => [Math.floor(wx(u + .5)), Math.floor(wz(v + .5))];
      add('clinic', x0, z0, x1, z1, 6, { fx, fz });
      const solidCell = (u, v) => { const [a, b] = cell(u, v); block(a, b, a, b); };
      for (let v = 0; v < CD; v++) { solidCell(0, v); solidCell(15, v); }
      for (let u = 0; u < CW2; u++) { if (u < 13 || u > 14) solidCell(u, 0); if (u < 4 || u > 11) solidCell(u, 11); }
      for (const u of [2, 4, 6, 8, 10, 12]) for (let v = 1; v <= 3; v++) solidCell(u, v);
      for (let v = 5; v <= 8; v++) solidCell(14, v);
      for (let v = 6; v <= 8; v++) solidCell(1, v);
      for (const [u, v] of [[11, 9], [12, 9], [1, 9], [1, 10], [5, 1]]) solidCell(u, v);
      const ang = (du, dv) => Math.atan2(fx ? -du : du, fz ? -dv : dv);
      // The cots run back to front, the pillow end against the back wall.
      // Feet at the foot of each cot, the head back on the pillow against the tent wall.
      const cots = [2, 4, 6, 8, 10, 12].map((u) => ({ x: wx(u + .5), z: wz(3.95), yaw: ang(0, 1), kind: 'sleep' }));
      const clinic = {
        x0, z0, x1, z1,
        // Who is laid up (some of the cots), and who sits waiting on the bench.
        lie: [cots[0], cots[1], cots[3], cots[5]],
        sit: [{ x: wx(14.5), z: wz(5.5), yaw: ang(-1, 0) }, { x: wx(14.5), z: wz(7.5), yaw: ang(-1, 0) }],
        // The doctor's rounds: the foot of each occupied cot, and the table.
        desk: { x: wx(11.5), z: wz(8.1), yaw: ang(0, 1) },
        stops: [2, 4, 8, 12].map((u) => ({ x: wx(u + .5), z: wz(4.4), yaw: ang(0, -1) })),
      };
      clinic.stops.push({ x: wx(12.6), z: wz(6.5), yaw: ang(1, 0) });
      c.clinic = clinic;
      c.spots.clinic = { x: wx(8), z: wz(CD + 1.5) };
      const browse = [];
      for (const [u, v] of [[7.5, 10.1], [8.6, 10.2]]) {
        const p = { x: wx(u), z: wz(v), kind: 'browse', yaw: ang(0, -1) };
        browse.push(p);
        c.pois.push(p);
      }
      c.vendors.push({ role: 'medic', x: clinic.desk.x, z: clinic.desk.z, yaw: clinic.desk.yaw, browse, doctor: true, clinic });
      light(Math.floor(wx(8)), Math.floor(wz(6)), 13);
    }
  }
  // Nowhere for a tent: the doctor takes the first stall on the market, the way it used to be.
  if (!c.clinic) { const v = c.vendors.find((q) => q.role !== 'mechanic'); if (v) { v.role = 'medic'; v.doctor = true; } }

  // --- The bar: a timber pub in a corner the yard did not take -----------------------------------------
  // Somewhere to drink and sit out the evening. A long counter with the barkeep behind it and bottles on the back wall, stools along it,
  // a pitched tin roof, lit windows either side of the door, a covered porch with benches, and a yard out front with barrels to stand at.
  // The hired guns drink here, and wait for someone to pay them. Nothing is built right up against it, so it stands in a bit of space.
  // Its own random numbers, so that building it moves nothing that was planned with the camp's.
  {
    const BW = BAR_W, BD = BAR_D, PAD = BAR_PAD, brng = makeRng(31337 + id * 131);
    // Well in from its corner, over towards the square and the lanes, where people pass it.
    const inward = (cx, cz) => [Math.round(cx + (px - cx) * .6), Math.round(cz + (pz - cz) * .6)];
    const corners = [[...inward(r.x0 + 11, r.z0 + 11), 0, 0], [...inward(r.x1 - 11 - BW, r.z0 + 11), 1, 0], [...inward(r.x0 + 11, r.z1 - 11 - BD), 0, 1], [...inward(r.x1 - 11 - BW, r.z1 - 11 - BD), 1, 1]]
      .filter(([, , fx, fz]) => `${fx}${fz}` !== c.yardCorner);
    for (let i = corners.length - 1; i > 0; i--) { const j = Math.floor(brng() * (i + 1)); [corners[i], corners[j]] = [corners[j], corners[i]]; }
    let at = barAt;
    // Nowhere on the square or a lane: a corner of the town, as it used to be. A block bigger than it needs: room for the margin round it,
    // and to line it up with the 2x2 cells people find their way by, so every doorway and gap inside is a whole cell.
    if (!at) for (const [tx, tz, fx, fz] of corners) {
      const s = placeNear(BW + 1 + PAD * 2, BD + 1 + PAD * 2, tx - PAD, tz - PAD, 1);
      if (!s || Math.hypot(s.x - tx, s.z - tz) >= 40) continue;
      const ax = s.x + PAD, az = s.z + PAD;
      at = { x: ax + ((ax - r.x0) & 1), z: az + ((az - r.z0) & 1), fx, fz };
      break;
    }
    if (at) {
      const x0 = at.x, z0 = at.z, x1 = x0 + BW - 1, z1 = z0 + BD - 1, fx = at.fx, fz = at.fz;
      // Local u along the front and v from the back wall (v = 0, towards the camp wall) out to the yard.
      const wx = (u) => (fx ? x1 + 1 - u : x0 + u), wz = (v) => (fz ? z1 + 1 - v : z0 + v);
      const cell = (u, v) => [Math.floor(wx(u + .5)), Math.floor(wz(v + .5))];
      add('bar', x0, z0, x1, z1, BAR_WALL_H + 7, { fx, fz });
      reserve(x0 - PAD, z0 - PAD, x1 + PAD, z1 + PAD);
      const solidCell = (u, v) => { const [a, b] = cell(u, v); block(a, b, a, b); };
      const F = BAR_FRONT;
      for (let v = 0; v <= F; v++) { solidCell(0, v); solidCell(BW - 1, v); }
      for (let u = 0; u < BW; u++) { solidCell(u, 0); if (u < BAR_DOOR[0] || u > BAR_DOOR[1]) solidCell(u, F); }
      for (let u = BAR_COUNTER[0]; u <= BAR_COUNTER[1]; u++) solidCell(u, 3);
      for (const u of BAR_STOOLS) solidCell(u, 5);
      for (const u of BAR_TABLES) solidCell(u, 6);
      for (const u of BAR_POSTS) solidCell(u, F + 2);
      for (const [a, b] of BAR_BENCHES) for (let u = a; u <= b; u++) solidCell(u, F + 1);
      for (const u of BAR_YARD_TABLES) { solidCell(u, BAR_YARD_V); solidCell(u + 1, BAR_YARD_V); }
      for (const [u, v] of BAR_HIGH_TABLES) solidCell(u, v);
      for (let v = BAR_HEARTH_V - 1; v <= BAR_HEARTH_V + 1; v++) solidCell(BW - 2, v);
      const ang = (du, dv) => Math.atan2(fx ? -du : du, fz ? -dv : dv);
      const bar = { x0, z0, x1, z1, fx, fz, pois: [] };
      const spot = (u, v, kind, du, dv) => { const p = { x: wx(u), z: wz(v), kind, yaw: ang(du, dv), bar: true }; bar.pois.push(p); return p; };
      // Sat on a stool at the counter, facing it, the way people sit on the benches at the camp's tables.
      for (const u of BAR_STOOLS) spot(u + .5, 5.5, 'sit', 0, -1).seat = true;
      // Leaning on the tables against the side walls, and stood about in the room with a drink.
      for (const u of BAR_TABLES) { const side = u < BW / 2 ? 1 : -1; spot(u + .5 + side * 1.1, 6.3, 'talk', -side, 0); spot(u + .5 + side * 1.1, 7.6, 'talk', -side, 0); }
      // Round the high tables in the room, and stood by the fire.
      for (const [u, v] of BAR_HIGH_TABLES) { spot(u - .6, v + .5, 'talk', 1, 0); spot(u + 1.6, v + .5, 'talk', -1, 0); spot(u + .5, v + 1.6, 'talk', 0, -1); }
      spot(BW - 3.4, BAR_HEARTH_V - 1.4, 'talk', 1, 0); spot(BW - 3.4, BAR_HEARTH_V + 2.2, 'talk', 1, 0);
      // On the porch benches, back to the wall, looking out over the yard.
      for (const [a, b] of BAR_BENCHES) for (let u = a; u <= b; u += 2) spot(u + .5, F + 1.5, 'sit', 0, 1).seat = true;
      // At the tables in the yard.
      // At the tables in the yard: one at each end. Most of the drinking goes on indoors.
      for (const u of BAR_YARD_TABLES) { spot(u - .6, BAR_YARD_V + .5, 'talk', 1, 0); spot(u + 2.6, BAR_YARD_V + .5, 'talk', -1, 0); }
      // At the counter, being served, in the gaps between the stools: two bartenders, each with their own end of it.
      const browseA = [spot(5.5, 4.15, 'browse', 0, -1), spot(7.5, 4.15, 'browse', 0, -1)];
      const browseB = [spot(13.5, 4.15, 'browse', 0, -1), spot(15.5, 4.15, 'browse', 0, -1)];
      c.pois.push(...bar.pois);
      bar.keep = { x: wx(6.5), z: wz(1.9), yaw: ang(0, 1) };
      bar.keep2 = { x: wx(13.5), z: wz(1.9), yaw: ang(0, 1) };
      c.vendors.push({ role: 'bar', x: bar.keep.x, z: bar.keep.z, yaw: bar.keep.yaw, browse: browseA });
      c.vendors.push({ role: 'bar', x: bar.keep2.x, z: bar.keep2.z, yaw: bar.keep2.yaw, browse: browseB });
      c.bar = bar;
      c.spots.bar = { x: wx(BW / 2), z: wz(BAR_FRONT + 3.5) };
      c.spots.barYard = { x: wx(BW / 2), z: wz(BD + 1.5) };
      // The room takes its colour from the fire: firelight across it, strongest at the hearth, warm lamplight out in the yard.
      light(Math.floor(wx(BW / 2)), Math.floor(wz(BAR_FRONT / 2)), 18, FIRE);
      light(Math.floor(wx(BW / 2)), Math.floor(wz(BAR_YARD_V)), 12);
      light(Math.floor(wx(BW - 2)), Math.floor(wz(BAR_HEARTH_V)), 14, FIRE);
      // The fire in the hearth burns like any other in the camp, flames and all; it is under a roof, so the rain never gets it.
      c.fires.push({ x: Math.floor(wx(BW - 1.5)), z: Math.floor(wz(BAR_HEARTH_V + .5)), hearth: true });
    }
  }

  // --- The town itself: plot after plot, with alleys just wide enough to push through -------------------
  const shackMats = def.shackMats || [M.PLANK, M.RUST, M.CONT_O, M.BRICK_B, M.WOOD_D];
  const tentCols = def.tentCols || [M.TENT_G, M.TENT_W, M.TENT_B, M.CANVAS];
  const mixEntries = Object.entries(def.mix);
  const mixTotal = mixEntries.reduce((a, [, v]) => a + v, 0);
  const pickModule = () => {
    let v = rng() * mixTotal;
    for (const [k, w] of mixEntries) { v -= w; if (v <= 0) return k; }
    return 'shack';
  };
  const bed = (x, z) => c.pois.push({ x, z, kind: 'sleep', yaw: 0 });
  const seat = (x, z, yaw) => c.pois.push({ x, z, kind: 'sit', yaw, seat: true });
  const placeModule = (kind, x, z, w, rowD) => {
      const x1 = x + w - 1, z1 = z + rowD - 1;
      const cx = (x + x1) >> 1, cz = (z + z1) >> 1;
      switch (kind) {
        case 'wreck': {
          // Where it stopped, with people making use of it: a burnt-out car, or a cab somebody lives next to.
          const car = [6, 0, 6, 1, 6][Math.floor(rng() * 5)], a = x + Math.floor(rng() * Math.max(1, w - 4));
          add('wreck', a, z, a + 3, z + 8, 5, { kind: car, dir: 0 });
          c.pois.push({ x: a + 5.5 > x1 ? a - 1 : a + 5.5, z: z + 4.5, kind: 'talk', yaw: a + 5.5 > x1 ? Math.PI / 2 : -Math.PI / 2 });
          reserve(x, z, x1, z1);
          break;
        }
        case 'block':
        case 'tenement': {
          // An old walk-up someone kept standing. Its door is on the alley to the south or the north, whichever it happened to have.
          // A block is the Refuge's: concrete, two to four storeys, all alike.
          const blk = kind === 'block', face = rng() < .7 ? 'S' : 'N', f = rng();
          const floors = blk ? (f < .25 ? 2 : f < .65 ? 3 : 4) : f < .45 ? 2 : 3, pal = blk ? BRUT[Math.floor(rng() * BRUT.length)] : def.rowPals ? def.rowPals[Math.floor(rng() * def.rowPals.length)] : Math.floor(rng() * (ROW_STYLES.length - BRUT.length)), seed = x * 31 + z * 7;
          const beds = w >= 10 ? [2, 4] : [2], rd = rowBays(w, pal, seed);
          add('rowhouse', x, z, x1, z1, floors * 5, { face, floors, pal, door: rd.d, dw: rd.dw, sd: 1, seed, lit: seed % 5 < 3, mat: ROW_STYLES[pal].wall, roof: blk ? M.ROOF_GRAVEL : M.ROOF_TAR, far: ROW_STYLES[pal].wall });
          c.maxY = Math.max(c.maxY, YB + floors * 5 + 11);
          const at = (u, back) => (face === 'S' ? [x + u, z + back] : [x1 + 1 - u, z1 + 1 - back]);
          for (const b of beds) { const [a, d] = at(b, 5.6); c.pois.push({ x: a, z: d, kind: 'sleep', yaw: face === 'S' ? 0 : Math.PI }); }
          const [sx, sz] = at(rd.d + rd.dw / 2, rowD + 1.2);
          c.pois.push({ x: sx, z: sz, kind: 'stand', yaw: face === 'S' ? 0 : Math.PI });
          light(Math.floor(sx), Math.floor(sz), 6);
          break;
        }
        case 'shack': {
          const two = rng() < .22;
          add('shack', x, z, x1, z1, two ? 8 : 4 + Math.floor(rng() * 2), { mat: rng.pick(shackMats), roof: rng() < .5 ? M.RUST : M.ROOF_TAR, two, lit: rng() < .55, seed: x * 31 + z });
          // Beds along the back wall with their feet to the door.
          for (const b of [cx - 2, cx + 2]) if (b > x && b + 1 < x1) bed(b + 1, z + 5.6);
          c.pois.push({ x: cx + .5, z: z1 + 2.2, kind: 'stand', yaw: 0 });
          light(cx, z1 + 1, 6);
          break;
        }
        case 'tent': {
          if (w >= 11) {
            // Longhouse: one big canvas over a row of bedrolls.
            add('bunk', x, z, x1, z + 8, 5, { col: rng.pick(tentCols), cross: def.key === 'morning' });
            for (let b = x + 2; b < x1 - 1; b += 3) bed(b + 1, z + 5.6);
            light(cx, z + 8, 7);
            reserve(x, z, x1, z1);
            break;
          }
          const n = 1 + Math.floor((w - 7) / 7);
          for (let k = 0; k < Math.max(1, n); k++) {
            const tx = x + k * 7;
            if (tx + 6 > x1) break;
            add('tent', tx, z, tx + 6, z + 6, 3, { col: rng.pick(tentCols), cross: def.key === 'morning' });
            bed(tx + 4, z + 5.6);
          }
          reserve(x, z, x1, z1);
          break;
        }
        case 'shelter': {
          add('shelter', x, z, x1, z + 7, 4, { col: rng.pick(tentCols), seed: x + z });
          for (let b = x + 2; b < x1 - 1; b += 3) bed(b + 1, z + 5.6);
          reserve(x, z, x1, z1);
          break;
        }
        case 'fire': {
          add('firepit', cx - 4, cz - 4, cx + 4, cz + 4, 2, def.key === 'garvey' ? {} : { style: def.key });
          c.fires.push({ x: cx, z: cz });
          light(cx, cz, 19, FIRE);
          for (const [dx, dz, yaw] of [[-3, 0, Math.PI / 2], [3, 0, -Math.PI / 2], [0, -3, 0], [0, 3, Math.PI]]) {
            for (const k of [-1, 1]) seat(cx + dx + (dx ? 0 : k) + .5, cz + dz + (dz ? 0 : k) + .5, yaw);
          }
          reserve(x, z, x1, z1);
          break;
        }
        case 'table': {
          const tw = Math.min(w, 9);
          add('table', x, z, x + tw - 1, z + 4, 4, { lamp: rng() < .7, ...(def.key === 'garvey' ? {} : { style: def.key }) });
          light(x + (tw >> 1), z + 2, 9);
          for (let k = 1; k < tw - 1; k += 2) { seat(x + k + .5, z + .5, 0); seat(x + k + .5, z + 4.5, Math.PI); }
          reserve(x, z, x1, z1);
          break;
        }
        case 'kitchen': {
          add('kitchen', x, z, x1, z1, 5);
          light(cx, cz, 13, FIRE);
          c.fires.push({ x: cx, z: z + 2, small: true });
          c.pois.push({ x: x + 2.5, z: z + 4.5, kind: 'work', yaw: Math.PI }, { x: x1 - 2, z: z + 4.5, kind: 'work', yaw: Math.PI });
          for (let k = 0; k < 4; k++) c.pois.push({ x: x + 2 + k * 2, z: z1 + 1.5, kind: 'shop', yaw: Math.PI });
          break;
        }
        case 'workshop': {
          add('workshop', x, z, x1, z + 7, 5, { seed: x + z });
          light(cx, z + 4, 8);
          c.pois.push({ x: x + 2.5, z: z + 3.5, kind: 'work', yaw: Math.PI }, { x: x1 - 2, z: z + 3.5, kind: 'work', yaw: Math.PI });
          reserve(x, z, x1, z1);
          break;
        }
        case 'garden': {
          add('garden', x, z, x1, z1, 2, { kind: rng() < .5 ? 'tomato' : 'mixed' });
          c.pois.push({ x: x + 2, z: cz + .5, kind: 'farm', yaw: 0 }, { x: x1 - 1, z: cz + .5, kind: 'farm', yaw: Math.PI });
          break;
        }
        case 'laundry': {
          add('laundry', x, z, x1, z + 3, 5, { seed: x * 3 + z });
          // An arm's length from the washing, which hangs over the second row.
          c.pois.push({ x: cx + .5, z: z + 2.65, kind: 'work', yaw: Math.PI });
          reserve(x, z, x1, z1);
          break;
        }
        case 'well': {
          add('well', cx - 2, cz - 2, cx + 2, cz + 2, 4);
          c.pois.push({ x: cx - 3.5, z: cz + .5, kind: 'talk', yaw: Math.PI / 2 }, { x: cx + 4, z: cz + .5, kind: 'talk', yaw: -Math.PI / 2 }, { x: cx + .5, z: cz + 4, kind: 'talk', yaw: Math.PI });
          reserve(x, z, x1, z1);
          break;
        }
        case 'trailer': case 'stack': case 'lifeboat': case 'stable': case 'hut': case 'bunker': case 'cabin': case 'bus': case 'loft': case 'ambulance': {
          // Homes out of whatever each place had standing about when it began: the state's trailers, the quay's containers, the ferry's
          // boats, the showground's sheds and caravans, the Guard's huts, the woodlot's logs, a dead bus, the cannery's scaffold.
          const seed = x * 31 + z * 7, lit = rng() < .55, beds = [], pick = (a) => a[Math.floor(rng() * a.length)];
          if (kind !== 'bus' && kind !== 'ambulance') for (const b of [cx - 2, cx + 2]) if (b > x && b + 1 < x1) beds.push([b, z + 1, 'z']);
          let h = 6;
          const o = { seed, lit };
          switch (kind) {
            case 'trailer': o.mat = M.CAR_W; o.roof = M.ALUM; o.band = def.key === 'bryant' ? M.PAINT_Y : def.key === 'morning' ? M.AWN_R : pick([M.AWN_B, M.BARN_R, M.CLAP_G, M.AWN_G, M.CLAP_Y]); o.awn = def.key === 'morning' ? M.TENT_W : pick([M.AWN_R, M.AWN_B, M.AWN_G, M.CANVAS]); break;
            case 'stack': h = 11; o.mat = pick(shackMats); o.mat2 = pick(shackMats); o.roof = o.mat; break;
            case 'lifeboat': o.mat = pick([M.CONT_O, M.CONT_O, M.TENT_W, M.CONT_B]); o.roof = o.mat; break;
            case 'stable': h = 9; o.mat = pick([M.BARN_R, M.BARN_R, M.WOOD, M.CLAP_W]); o.roof = M.ROOF_TIN; o.curtain = pick(tentCols); break;
            case 'hut': h = 9; o.mat = M.ROOF_TIN; o.roof = M.ROOF_TIN; o.end = pick([M.PLANK, M.CONT_G, M.WOOD_D]); o.far = M.ROOF_TIN; break;
            case 'bunker': o.mat = M.SANDBAG; o.roof = M.STEEL_D; break;
            case 'cabin': h = 11; o.mat = M.LOG; o.roof = pick([M.SHINGLE, M.ROOF_TIN, M.SHINGLE_B]); seat(x + 1.5, z1 + .5, 0); break;
            case 'bus': o.mat = M.PAINT_Y; o.roof = M.PAINT_Y; beds.push([x + 3, z1 - 3, 'x+'], [x1 - 5, z1 - 3, 'x-']); break;
            case 'loft': h = 10; o.mat = pick(shackMats); o.roof = pick([M.TENT_B, M.CANVAS, M.TENT_G]); break;
            case 'ambulance': o.mat = M.CAR_W; o.roof = M.TENT_W; beds.push([x + 1, z + 1, 'x+'], [x1 - 1, z + 6, 'x-']); break;
          }
          add(kind, x, z, x1, z1, h, { ...o, beds });
          for (const [bx, bz, ax] of beds) c.pois.push(ax === 'z' ? { x: bx + 1, z: bz + 4.6, kind: 'sleep', yaw: 0 } : ax === 'x+' ? { x: bx + 4.6, z: bz + 1, kind: 'sleep', yaw: Math.PI / 2 } : { x: bx - 3.6, z: bz + 1, kind: 'sleep', yaw: -Math.PI / 2 });
          c.pois.push({ x: cx + .5, z: z1 + 2.2, kind: 'stand', yaw: 0 });
          light(cx, z1 + 1, 6);
          break;
        }
        case 'school': {
          add('school', x, z, x1, z1, 5);
          for (let row = 3; row < rowD - 1; row += 2) for (let k = 1; k < w - 1; k += 2) c.pois.push({ x: x + k + .5, z: z + row + .5, kind: 'class', yaw: Math.PI, seat: true });
          c.pois.push({ x: cx + .5, z: z + 1.5, kind: 'teach', yaw: 0 });
          break;
        }
      }
  };

  // A side street from each of them to the nearest market lane, held open before the houses go up: the way people actually walk there.
  for (const k of ['clinic', 'barYard', 'yard']) {
    const sp = c.spots[k];
    if (!sp) continue;
    const x = Math.floor(sp.x), z = Math.floor(sp.z);
    let best = null, bd = 1e9;
    for (const l of lanes) {
      const lx = Math.max(l.x0, Math.min(l.x1, x)), lz = Math.max(l.z0, Math.min(l.z1, z)), d = Math.abs(lx - x) + Math.abs(lz - z);
      if (d < bd) { bd = d; best = [lx, lz]; }
    }
    if (!best) continue;
    reserve(Math.min(x, best[0]) - 2, z - 2, Math.max(x, best[0]) + 2, z + 2);
    reserve(best[0] - 2, Math.min(z, best[1]) - 2, best[0] + 2, Math.max(z, best[1]) + 2);
  }
  // Sheets of metal stood on end between one plot and the next, three high: somebody's idea of a property line.
  const frng = makeRng(4242 + id * 53);
  for (let z = r.z0 + 11; z < r.z1 - 18; ) {
    const rowD = harlem ? 10 + Math.floor(rng() * 3) : 9 + Math.floor(rng() * 3);
    let prevPlot = null;
    for (let x = r.x0 + 11; x < r.x1 - 14; ) {
      const w = 8 + Math.floor(rng() * 6);
      if (!isFree(x, z, x + w - 1, z + rowD - 1)) { x += 2; continue; }
      let kind = pickModule(), ww = w;
      const mw = MIN_W[kind];
      if (mw && w < mw) { if (x + mw - 1 < r.x1 - 14 && isFree(x, z, x + mw - 1, z + rowD - 1)) ww = mw; else kind = 'shack'; }
      placeModule(kind, x, z, ww, rowD);
      const fence = (fx) => { if (isFree(fx, z, fx, z + rowD - 1)) add('divider', fx, z, fx, z + rowD - 1, 3, { seed: fx * 7 + z * 3 }); };
      // Between two homes side by side, a sheet wall the whole depth of the plot: their doors are on the alleys, so the gap between them
      // is nobody's way anywhere. And a garden is fenced in down both sides, open front and back.
      if (prevPlot && prevPlot.x1 + 4 === x && HOMES.has(prevPlot.kind) && HOMES.has(kind) && frng() < .6) fence(x - 2);
      if (kind === 'garden') { fence(x - 2); fence(x + ww + 1); }
      prevPlot = { kind, x1: x + ww - 1 };
      x += ww + 3;
    }
    z += rowD + 3;
  }
  // Along the church's north side, the row that would have backed onto it lost its plots to the way round it. What is left between that
  // way and the row behind is built up again with shacks a plot shallower, their doors onto the way, so the church stands in a lane and
  // not in a field. They roll their own dice, so nothing else in the place comes out differently for them.
  if (harlem) {
    const ch = c.parts.find((q) => q.t === 'hallchurch'), drng = makeRng(7177 + id * 31), zf = ch.z0 - 6;
    for (let x = ch.x0 - 5; x < ch.x1 + 3; ) {
      const w = 8 + Math.floor(drng() * 5), x1 = x + w - 1;
      let dd = 9;
      while (dd >= 8 && !isFree(x, zf - dd + 1, x1, zf)) dd--;
      if (dd < 8 || x1 > ch.x1 + 3) { x += 2; continue; }
      const z = zf - dd + 1, cx = (x + x1) >> 1, two = drng() < .22;
      add('shack', x, z, x1, zf, two ? 8 : 4 + Math.floor(drng() * 2), { mat: drng.pick(shackMats), roof: drng() < .5 ? M.RUST : M.ROOF_TAR, two, lit: drng() < .55, seed: x * 31 + z });
      for (const b of [cx - 2, cx + 2]) if (b > x && b + 1 < x1) bed(b + 1, z + 5.6);
      c.pois.push({ x: cx + .5, z: zf + 2.2, kind: 'stand', yaw: 0 });
      light(cx, zf + 1, 6);
      x += w + 3;
    }
  }

  // A divider that ended up against somewhere people work (the plot beside it was filled in after it went up) comes down again.
  c.parts = c.parts.filter((q) => {
    if (q.t !== 'divider' || !c.pois.some((p) => WORK_KINDS.has(p.kind) && Math.abs(p.x - q.x0 - .5) < 6 && p.z > q.z0 - 3 && p.z < q.z1 + 4)) return true;
    for (let z = q.z0; z <= q.z1; z++) solid[(q.x0 - r.x0) + (z - r.z0) * W] = 0;
    return false;
  });

  // Nothing has driven through here in weeks. The old roads have gone the same colour as everything else.
  if (harlem) {
    for (let z = r.z0 + 2; z <= r.z1 - 2; z++) for (let x = r.x0 + 2; x <= r.x1 - 2; x++) {
      const i = z * WX + x;
      if (ground[i] === G.ROAD || ground[i] === G.WALK) ground[i] = G.CAMP;
    }
  }

  // A shelter on the square: a stretch of patched tarp on log posts along the side of the square across from the hall (or the church
  // that serves as one), its open front to the fire, a step higher at the back. Somewhere to stand out of the rain and watch the square.
  // No post stands in a lane.
  const hallSide = (() => {
    const h = c.hall || c.parts.find((q) => q.t === 'hallchurch');   // (Carver Yard's is the old church)
    if (!h) return 'N';
    const hx = (h.x0 + h.x1) / 2 - px, hz = (h.z0 + h.z1) / 2 - pz;
    return Math.abs(hx) > Math.abs(hz) ? (hx < 0 ? 'W' : 'E') : (hz < 0 ? 'N' : 'S');
  })();
  {
    let x0, x1, z0, z1;
    const front = { W: 'W', E: 'E', N: 'N', S: 'S' }[hallSide];   // the tarp's open front faces back toward the hall, over the fire
    if (hallSide === 'W') { x0 = px + PW - 8; x1 = px + PW - 2; z0 = pz - 12; z1 = pz + 14; }
    else if (hallSide === 'E') { x0 = px - PW + 2; x1 = px - PW + 8; z0 = pz - 12; z1 = pz + 14; }
    else if (hallSide === 'N') { x0 = px - 14; x1 = px + 14; z0 = pz + PD - 8; z1 = pz + PD - 2; }
    else { x0 = px - 14; x1 = px + 14; z0 = pz - PD + 2; z1 = pz - PD + 8; }
    const onLane = (x, z) => lanes.some((l) => x >= l.x0 - AV - 1 && x <= l.x1 + AV + 1 && z >= l.z0 - AV - 1 && z <= l.z1 + AV + 1);
    const along = (a, b) => { const o = []; for (let k = a; k < b; k += 7) o.push(k); o.push(b); return o; };
    const posts = [];
    if (front === 'N' || front === 'S') { for (const x of along(x0, x1)) for (const z of [z0, z1]) if (!onLane(x, z)) posts.push([x, z]); }
    else for (const z of along(z0, z1)) for (const x of [x0, x1]) if (!onLane(x, z)) posts.push([x, z]);
    for (const [x, z] of posts) block(x, z, x, z);
    add('canopy', x0, z0, x1, z1, 7, { posts, front, cols: def.tentCols || [M.CANVAS, M.TENT_W, M.CANVAS] });
  }

  // The alarm post: out on the plaza where everyone can hear it. The first spot with nothing in the way and nobody's business on it.
  // Placed last, and with no dice, so it cannot move anything else in the camp.
  c.post = { x: px + .5, y: YB + 8.5, z: pz + .5 };
  // First choice: just out in front of the hall, by one end of it, where the people who run the place can get to it.
  const byHall = [];
  const hallAt = c.hall || c.parts.find((q) => q.t === 'hallchurch');
  if (hallAt) {
    const h = hallAt;
    if (hallSide === 'W') byHall.push([h.x1 + 3, h.z0 + 3], [h.x1 + 3, h.z1 - 3]);
    else if (hallSide === 'E') byHall.push([h.x0 - 3, h.z0 + 3], [h.x0 - 3, h.z1 - 3]);
    else if (hallSide === 'N') byHall.push([h.x0 + 3, h.z1 + 3], [h.x1 - 3, h.z1 + 3]);
    else byHall.push([h.x0 + 3, h.z0 - 3], [h.x1 - 3, h.z0 - 3]);
  }
  for (const [x, z] of [...byHall, ...[[18, 13], [21, 7], [-20, 8], [18, -8], [-18, -8], [12, 17], [-22, 12], [22, -3], [-22, -3]].map(([dx, dz]) => [px + dx, pz + dz])]) {
    let clear = inR(x - 1, z - 1) && inR(x + 1, z + 1);
    for (let b = z - 1; clear && b <= z + 1; b++) for (let a = x - 1; a <= x + 1; a++) {
      if (solid[(a - r.x0) + (b - r.z0) * W] || ground[b * WX + a] === G.WATER) clear = false;
    }
    if (!clear || c.pois.some((p) => Math.abs(p.x - x - .5) < 3 && Math.abs(p.z - z - .5) < 3)) continue;
    add('alarm', x - 1, z - 1, x + 1, z + 1, 9);
    c.post = { x: x + .5, y: YB + 8.5, z: z + .5 };
    break;
  }

  // The town hall. Most camps built one along with everything else. Those that did not get one on whatever ground is left: last, and with
  // no dice, so it cannot move anything else in the camp.
  if (!c.hall && !c.clerk) hall(-30, 30, 22, 12, 6, M.BRICK_R, M.ROOF_TAR);
  // The clerk stands behind the table with the board at their back, facing the door.
  if (c.clerk) {
    // Already settled: the church.
  } else if (c.hall) {
    const cx = (c.hall.x0 + c.hall.x1) >> 1;
    c.clerk = { x: cx + .5, z: c.hall.z0 + 2.5, yaw: 0, doorX: cx + .5, doorZ: c.hall.z1 + 1.5 };
  } else {
    c.clerk = { x: c.spots.hq.x, z: c.spots.hq.z, yaw: 0, doorX: c.spots.hq.x, doorZ: c.spots.hq.z };
  }

  // The gate watch stands where it stands. Nobody else's errands take them onto the same spot.
  // A few places at the foot of the last row of crosses at Triage.
  for (const p of c.parts) if (p.t === 'graves') {
    for (let x = p.x0 + 1; x < p.x1; x += 6) c.pois.push({ kind: 'mourn', x: x + .5, z: p.z1 + .5, yaw: Math.PI });
  }
  c.pois = c.pois.filter((p) => !c.sentries.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 3.5));
  // Where a survivor comes to: the top floor of a walk-up on the far side of the place from the church, so the first thing they do is walk
  // the length of it to the clerk; of those, one out at the edge, its front to the wall, as high as any and towards a corner, so its front
  // windows look out over the wall at the country beyond. They wake in the bed in the corner of the room, against
  // the side wall, feet to the front, and get up to stand at the window nearest it, in the gap between the beds and the front wall.
  if (harlem) {
    const corner = (x, z) => Math.min(Math.hypot(x - c.x0, z - c.z0), Math.hypot(x - c.x1, z - c.z0), Math.hypot(x - c.x0, z - c.z1), Math.hypot(x - c.x1, z - c.z1));
    const rows = (p) => Math.min(6, p.z1 - p.z0 + 1 - p.sd - 3);
    const score = (p) => (p.face === 'N' ? p.z0 - c.z0 : c.z1 - p.z1) - 25 * p.floors + .05 * corner((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2);
    const from = (p) => Math.hypot((p.x0 + p.x1) / 2 - c.clerk.doorX, (p.z0 + p.z1) / 2 - c.clerk.doorZ);
    const homes = c.parts.filter((p) => p.t === 'rowhouse' && (p.face === 'N' || p.face === 'S') && p.floors > 1 && ROW_STYLES[p.pal].w === 2 && !ROW_STYLES[p.pal].brut && rows(p) >= 5);
    const reach = Math.max(0, ...homes.map(from)), far = Math.max(110, reach * .7);
    const home = homes.filter((p) => from(p) >= Math.min(far, reach)).sort((a, b) => score(a) - score(b))[0];
    if (home) {
      const N = home.face === 'N', W = home.x1 - home.x0 + 1, D = home.z1 - home.z0 + 1, f = home.floors - 1;
      // The window nearest the corner bed (the beds are across the plan from u 1), and the middle of it.
      const b = rowBays(W, home.pal, home.seed).B[0];
      if (b) {
        const u = (b[0] + b[1] + 1) / 2, v = (home.sd + D - rows(home)) / 2;   // halfway between the front wall and the foot of the beds
        home.wake = f;
        c.wakeBed = N
          ? { x: home.x1 - 1, y: YB + 5 * f, z: home.z1 - 4.6, feet: -1, kind: 'sleep', yaw: Math.PI, standX: home.x1 + 1 - u, standZ: home.z0 + v, lookYaw: -.12, lookPitch: .02 }
          : { x: home.x0 + 2, y: YB + 5 * f, z: home.z0 + 5.6, feet: 1, kind: 'sleep', yaw: 0, standX: home.x0 + u, standZ: home.z1 + 1 - v, lookYaw: Math.PI - .12, lookPitch: .02 };
      }
    }
  }

  // The new settlements, on trial: their buildings and their people's places changed over, now that everything has its plot.
  const clear = (x0, z0, x1, z1) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (inR(x, z)) solid[(x - r.x0) + (z - r.z0) * W] = 0; };
  if (trial) refit(c, clear);

  // One flag to a settlement. The square is laid out round a pair of them, so the second comes down now that is done, and the alarm post
  // stands on its foot instead, as big across and on the square where everybody can hear it.
  const second = c.parts.filter((p) => p.t === 'flag')[1], post = c.parts.find((p) => p.t === 'alarm');
  if (second) {
    const { x0: x, x1, z0: z } = second;
    c.parts.splice(c.parts.indexOf(second), 1);
    clear(x - 1, z - 1, x1, z + 1);
    if (post) { clear(post.x0, post.z0, post.x1, post.z1); Object.assign(post, { x0: x - 1, z0: z - 1, x1: x + 1, z1: z + 1 }); c.post = { x: x + .5, y: YB + 8.5, z: z + .5 }; }
    if (c.hallYard) c.hallYard = c.hallYard.filter((q) => Math.abs(q.x - x - .5) > 1.8 || Math.abs(q.z - z - .5) > 1.8);
  }

  // The ground floor as it is actually built. The whole camp is stamped once, and every solid block at foot or body height blocks the
  // way; leaves and crops do not. Homes, tents and halls are no longer solid right through: their walls are, their doorways are not,
  // and the floor inside is as walkable as the street, so people go in at the door instead of through the wall.
  const walls = trial ? new Uint8Array(W * D) : null, high = trial ? new Uint8Array(W * D) : null, sills = [];
  {
    const HOUSES = new Set(['shack', 'hall', 'rowhouse', 'tent', 'bunk', 'shelter', ...HOME_KINDS]);
    for (const p of c.parts) if (HOUSES.has(p.t)) {
      for (let z = Math.max(r.z0, p.z0); z <= Math.min(r.z1, p.z1); z++) for (let x = Math.max(r.x0, p.x0); x <= Math.min(r.x1, p.x1); x++) solid[(x - r.x0) + (z - r.z0) * W] = 0;
    }
    const layer = new Uint8Array(W * D * 2);
    const at = (x, y, z) => (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1 || (y !== YB && y !== YB + 1)) ? -1 : (x - r.x0) + (z - r.z0) * W + (y - YB) * W * D;
    stampCamp(c, {
      ox: r.x0 - 16, oy: 0, oz: r.z0 - 16, CS: 1 << 14, ground, car: () => {}, letterAt: () => false,
      put: (x, y, z, id) => { const i = at(x, y, z); if (i >= 0) layer[i] = id; },
      box: (x0, y0, z0, x1, y1, z1, id) => {
        for (let y = Math.max(y0, YB); y <= Math.min(y1, YB + 1); y++) for (let z = Math.max(z0, r.z0); z <= Math.min(z1, r.z1); z++) for (let x = Math.max(x0, r.x0); x <= Math.min(x1, r.x1); x++) layer[at(x, y, z)] = id;
      },
    });
    // The car up on the mechanic's lift is not made of blocks, but it is in the way as if it were.
    for (const p of c.parts) if (p.lifted) for (let z = p.z0; z <= p.z1; z++) for (let x = p.x0; x <= p.x1; x++) for (const y of [YB, YB + 1]) { const i = at(x, y, z); if (i >= 0) layer[i] = M.CAR_S; }
    // Crops are walked through: that is where the farm hands work.
    const blocks = (id) => id && !(FLAGS[id] & F_LEAF) && id !== M.CORN && id !== M.TOMATO;
    // What is in the way at the height of their chest, whatever the grid is told about it below: see navHigh.
    if (high) for (let i = 0; i < W * D; i++) { const id = layer[i + W * D]; high[i] = id && !(FLAGS[id] & (F_LEAF | F_MOVER)) ? 1 : 0; }
    // Whoever works at something, or waits at a counter, stands right up to it, wherever it came out as built: the places are given out
    // before that is known, and some were left two paces short of the stove or the wall they are meant to be working on.
    {
      const REACH = .6, FAR = 3.4;
      const ahead = (q, yaw) => {
        const dx = Math.sin(yaw), dz = Math.cos(yaw);
        for (let s = 0; s < FAR; s += .05) {
          const i = at(Math.floor(q.x + dx * s), YB, Math.floor(q.z + dz * s));
          if (i < 0) break;
          if (q.kind === 'farm' ? layer[i] || layer[i + W * D] : blocks(layer[i]) || blocks(layer[i + W * D])) return s;
        }
        return Infinity;
      };
      const stepUp = (q, turns) => {
        let yaw = q.yaw, d = ahead(q, yaw);
        // Nothing there: whichever way there is something, nearest first.
        if (d === Infinity && turns) for (const k of [1, 2, 3]) { const e = ahead(q, q.yaw + k * Math.PI / 2); if (e < d) { d = e; yaw = q.yaw + k * Math.PI / 2; } }
        if (d === Infinity) return false;
        q.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
        if (d > REACH) { q.x += Math.sin(yaw) * (d - REACH); q.z += Math.cos(yaw) * (d - REACH); }
        return true;
      };
      const washing = (q) => c.parts.some((p) => p.t === 'laundry' && q.x > p.x0 && q.x < p.x1 + 1 && q.z > p.z0 && q.z < p.z1 + 1);
      for (const q of new Set([...c.pois, ...(c.hallPois || [])])) if ((q.kind === 'work' || q.kind === 'farm') && !washing(q)) stepUp(q, true);
      // Nobody waits to be served in front of the doorway beside the counter.
      c.pois = c.pois.filter((q) => q.kind !== 'shop' || stepUp(q, false));
      if (c.bar) for (const q of [c.bar.keep, c.bar.keep2, ...c.vendors.filter((v) => v.role === 'bar')]) stepUp(q, false);
    }
    // Plots people work inside, over their low edges and between the beds and desks: those are left as walkable as they were.
    const YARDS = new Set(['garden', 'crops', 'school']);
    for (const p of c.parts) if (YARDS.has(p.t) && p.refit !== true) for (let z = Math.max(r.z0, p.z0); z <= Math.min(r.z1, p.z1); z++) for (let x = Math.max(r.x0, p.x0); x <= Math.min(r.x1, p.x1); x++) { const i = (x - r.x0) + (z - r.z0) * W; layer[i] = 0; layer[i + W * D] = 0; }
    for (let i = 0; i < W * D; i++) if (blocks(layer[i]) || blocks(layer[i + W * D])) solid[i] = 1;
    if (walls) for (let i = 0; i < W * D; i++) walls[i] = blocks(layer[i + W * D]) ? 2 : blocks(layer[i]) ? 1 : 0;
    // Where somebody can sit on each bed while nobody is in it, read off the beds as built: on the foot end, or on either side halfway
    // up, wherever it is mattress under them and open floor where their legs go.
    {
      const idAt = (x, z, up) => { const i = at(Math.floor(x), YB + up, Math.floor(z)); return i < 0 ? -1 : layer[i]; };
      const clear = (x, z) => idAt(x, z, 0) === 0 && idAt(x, z, 1) === 0;
      for (const p of c.pois) {
        if (p.kind !== 'sleep' || p.bar) continue;
        const yw = p.yaw || 0, fx = Math.sin(yw), fz = Math.cos(yw), sx = fz, sz = -fx, seats = [];
        for (const k of walls ? [.6, .3] : [.9, .3]) {
          const x = p.x + fx * k, z = p.z + fz * k;
          if (isBed(idAt(x, z, 0)) && clear(x + fx, z + fz)) { seats.push({ x, z, yaw: yw }); break; }
        }
        for (const sg of [-1, 1]) {
          const x = p.x - fx * .8 + sx * sg * .45, z = p.z - fz * .8 + sz * sg * .45;
          if (isBed(idAt(x, z, 0)) && clear(x + sx * sg * .85, z + sz * sg * .85)) seats.push({ x, z, yaw: Math.atan2(sx * sg, sz * sg) });
        }
        if (seats.length) p.seats = seats;
      }
    }
    // Every home's doorway is a way in, and the step either side of it, whatever the walking grid makes of a door one or two blocks
    // wide: otherwise half of them fall between its cells and the people who live there are shut out.
    const open = (x, z) => {
      if (!inR(x, z)) return;
      const i = (x - r.x0) + (z - r.z0) * W;
      solid[i] = 0;
      if (high && !high[i]) sills.push(i);
    };
    for (const p of c.parts) {
      const ways = p.ways || (p.way && [p.way]);
      if (ways) { for (const [a, b, e, f] of ways) for (let z = b; z <= f; z++) for (let x = a; x <= e; x++) open(x, z); }
      else if (p.t === 'shack' || p.t === 'hall' || HOME_KINDS.includes(p.t)) {
        const cx = (p.x0 + p.x1) >> 1;
        for (let x = cx - 1; x <= cx + 1; x++) for (let z = p.z1 - 1; z <= p.z1 + 1; z++) open(x, z);
      } else if (p.t === 'rowhouse') {
        const S = p.face === 'S', fz = S ? p.z1 - p.sd : p.z0 + p.sd;
        for (let u = p.door - 1; u <= p.door + (p.dw || 2); u++) { const x = S ? p.x0 + u : p.x1 - u; for (let k = -1; k <= 1; k++) open(x, fz + k); }
      }
    }
  }

  // Walkable grid for the people who live here: 2-voxel cells, 1 means blocked.
  const NW = Math.ceil(W / 2), ND = Math.ceil(D / 2);
  const nav = new Uint8Array(NW * ND);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const wx = r.x0 + x, wz = r.z0 + z;
    if (solid[x + z * W] || ground[wz * WX + wx] === G.WATER) nav[(x >> 1) + (z >> 1) * NW] = 1;
  }
  // The floor of a doorway is open even where the door post shares its cell: navHigh has the post.
  for (const i of sills) nav[((i % W) >> 1) + (Math.floor(i / W) >> 1) * NW] = 0;
  // The new settlements' rooms are furnished, which leaves odd cells between a bed and a wall that nothing joins to the rest. They are no
  // use to anybody: whoever is bound for one goes to the nearest floor there is a way to, and the last step from that.
  if (trial) {
    const way = new Uint8Array(NW * ND), todo = [];
    for (let R = 0, u = (c.square.x - r.x0) >> 1, v = (c.square.z - r.z0) >> 1; R < 8 && !todo.length; R++) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const k = u + i + (v + j) * NW;
      if (!todo.length && !nav[k]) { todo.push(k); way[k] = 1; }
    }
    while (todo.length) {
      const k = todo.pop(), u = k % NW;
      for (const n of [u ? k - 1 : -1, u < NW - 1 ? k + 1 : -1, k - NW, k + NW]) if (n >= 0 && n < nav.length && !nav[n] && !way[n]) { way[n] = 1; todo.push(n); }
    }
    for (let k = 0; k < nav.length; k++) if (!way[k]) nav[k] = 1;
    // And for every bit of floor that is in no open cell, which one it is reached from without going through a wall: the nearest as the
    // crow flies is as often as not in the street outside. Kept as steps of a cell across and down, packed in a byte; 0 for none.
    const via = new Uint8Array(W * D), open = (x, z) => !nav[(x >> 1) + (z >> 1) * NW];
    let edge = [];
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) if (open(x, z)) { via[x + z * W] = 0x88; edge.push(x + z * W); }
    for (let far = 0; far < 14 && edge.length; far++) {
      const next = [];
      for (const k of edge) {
        const x = k % W, z = (k - x) / W, cu = (x >> 1) + (via[k] >> 4) - 8, cv = (z >> 1) + (via[k] & 15) - 8;
        for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const u = x + i, v = z + j, n = u + v * W;
          if (u < 0 || v < 0 || u >= W || v >= D || via[n] || walls[n] > 1) continue;
          via[n] = ((cu - (u >> 1) + 8) << 4) | (cv - (v >> 1) + 8);
          next.push(n);
        }
      }
      edge = next;
    }
    c.navVia = via;
    // Some of the open cells have a wall or a desk in part of them, where a doorway falls across two. Which quarters of each are taken, a
    // bit each (the near left, the near right, the far left, the far right), so that a path crosses between cells where there is a gap.
    c.navHigh = new Uint8Array(NW * ND);
    for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) if (high[x + z * W]) c.navHigh[(x >> 1) + (z >> 1) * NW] |= 1 << ((x & 1) + 2 * (z & 1));
    // Nobody is sent to a place there is no way to at all, or to stand about up to the shins in the foot of a flagpole.
    c.pois = c.pois.filter((q) => { const k = Math.floor(q.x) - r.x0 + (Math.floor(q.z) - r.z0) * W; return q.kind === 'sleep' || q.bar || (via[k] && !(q.kind === 'talk' && walls[k])); });
  }
  c.nav = nav; c.navW = NW; c.navD = ND;
  // The drill ground: open floor on or by the square, clear of the hall's steps, the ranks two and a half apart facing whoever calls it.
  {
    const [rows, cols] = DRILL[def.key] || [2, 2], SP = 2.5, w = Math.ceil(cols * SP) + 2, d = Math.ceil(rows * SP) + 6, h = c.hall;
    const open = (x0, z0) => {
      for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) if (!inR(x, z) || solid[(x - r.x0) + (z - r.z0) * W]) return false;
      return true;
    };
    let best = null, bd = 1e9;
    for (let dz = -90; dz <= 90; dz += 2) for (let dx = -90; dx <= 90; dx += 2) {
      const x0 = px + dx - (w >> 1), z0 = pz + dz - (d >> 1), mx = x0 + w / 2, mz = z0 + d / 2, dd = Math.hypot(mx - px, mz - pz);
      if (dd < 34 + w / 2 || dd >= bd) continue;
      if (h && mx > h.x0 - 16 && mx < h.x1 + 16 && mz > h.z0 - 16 && mz < h.z1 + 16) continue;
      if (!open(x0, z0)) continue;
      best = [x0, z0]; bd = dd;
    }
    if (best) {
      const [x0, z0] = best;
      c.drill = { cmd: { x: x0 + w / 2, z: z0 + 1.5, yaw: 0, kind: 'drillcmd' }, ranks: [], hours: DRILL_HOURS[def.key] || [[.32, .37]] };
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) c.drill.ranks.push({ x: x0 + 1 + SP * (j + .5), z: z0 + 6 + SP * i, yaw: Math.PI, kind: 'drill' });
    }
  }
  return c;
}

// --- Voxels ---------------------------------------------------------------------------------------------------
// Every camp builds its wall the same way now, out of what there is: upright timbers, two blocks to a column, in whatever shade of wood each one
// happened to be, under a band of grey concrete along the top.
const WALL_WOOD = [M.PLANK, M.WOOD, M.WOOD_D, M.PLANK, M.WOOD, M.WOOD_D, M.WOOD];
function wallVoxel(style, t, h, row, H) {
  // The Refuge: the state built this one. Poured concrete panels on a footing of road barriers, a steel post at every joint, and a dark
  // concrete cap. Nothing patched, nothing borrowed.
  if (style === 'qz') {
    if (h < 2) return M.JERSEY;
    if (h >= H - 2) return M.CONCRETE_D;
    if (t % 6 === 0) return M.STEEL_D;
    return h % 4 === 3 ? M.CONCRETE_D : M.CONCRETE;
  }
  if (style !== 'stone') {
    if (h >= H - 2) return ((t >> 2) + h) % 4 ? M.CONCRETE : M.CONCRETE_D;
    return WALL_WOOD[((Math.imul(t >> 1, 2654435761) >>> 0) >>> 7) % WALL_WOOD.length];
  }
  const seg = (n) => Math.floor(t / n);
  switch (style) {
    case 'cabs': {
      const layer = Math.floor(h / 3), s = h2(seg(10) + layer * 7, 5);
      const body = s % 5 === 0 ? M.BUS : s % 5 === 1 ? M.CAR_R : s % 5 === 2 ? M.CAR_S : M.TAXI;
      if (h % 3 === 2) return row === 0 && t % 10 > 2 && t % 10 < 7 ? M.CAR_GLASS : body;
      if (h % 3 === 0) return t % 10 === 0 || t % 10 === 9 ? M.TIRE : M.STEEL_D;
      return body;
    }
    case 'containers': {
      const layer = Math.floor(h / 3), s = h2(seg(14) + layer * 31, 3);
      const col = [M.CONT_R, M.CONT_B, M.CONT_O, M.CONT_G, M.RUST][s % 5];
      return t % 14 === 0 ? M.RUST : col;
    }
    case 'palisade':
      return t % 3 === 2 ? M.WOOD_D : M.LOG;
    case 'hesco':
      if (h < 3) return M.JERSEY;
      return (Math.floor(t / 4) + Math.floor(h / 2)) % 2 ? M.SANDBAG : M.CONT_G;
    case 'sheet':
      if (h === 0 || h === H - 1 || t % 16 === 0) return M.WOOD_D;
      return t % 4 < 2 ? M.STEEL : M.ALUM;
    case 'scrap': {
      const s = h2(seg(4), Math.floor(h / 2));
      return [M.CONT_R, M.RUST, M.CONT_G, M.PLANK, M.RUST, M.CONT_O, M.BRICK_B, M.PAINT_K][s % 8];
    }
    case 'white':
      if (h === 3 || h === 4) return t % 22 < 5 ? M.AWN_R : M.CAR_W;
      return h < 3 ? M.JERSEY : M.CAR_W;
    case 'brick':
      if (h >= H - 2) return M.CONCRETE;
      return t % 30 < 11 && h > 1 ? (h === 4 ? M.CAR_GLASS : M.TAXI) : M.BRICK_R;
    case 'stone':
      return h2(seg(3), Math.floor(h / 2)) % 4 === 0 ? M.SCHIST : M.GRANITE;
  }
  return M.CONCRETE;
}

// Every glowing block in the camp that no hand-placed light already covers gets a light of its own. The blocks are found by stamping the
// whole camp once and noting where they went, so nothing that glows can be missed. One light per light-map cell is plenty.
const GLOW = new Map([
  [M.LAMP, { r: 14, k: 0, i: .7 }], [M.LAMP_AMBER, { r: 14, k: AMBER, i: .7 }], [M.FIRE, { r: 14, k: 1, i: .7 }], [M.WIN_LIT, { r: 10, k: 0, i: .55 }],
  [M.NEON_R, { r: 9, k: 3, i: .55 }], [M.NEON_P, { r: 9, k: 3, i: .55 }], [M.NEON_C, { r: 9, k: 2, i: .55 }], [M.NEON_Y, { r: 9, k: 1, i: .55 }], [M.NEON_G, { r: 9, k: 2, i: .55 }], [M.NEON_W, { r: 9, k: 2, i: .55 }],
]);
// Whether a lamp hangs on an upper floor of one of the blocks, where the flat map of the lights cannot have it.
export function upstairs(c) {
  const brut = c.parts.filter((p) => (p.t === 'rowhouse' && (ROW_STYLES[p.pal].brut || p.refit === true)) || (p.t === 'stack' && p.refit === true));
  return (x, y, z) => y > YB + 4 && brut.some((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1);
}
export function glowLights(c, ground) {
  const cells = new Map();
  // The lights on the upper floors of the Refuge's blocks are kept out of the map: it lights everything in its column, so they would
  // light the blocks from outside, all the way up. They are kept as room lamps instead, which light only the room they hang in.
  // (The new settlements' other walk-ups, and the rooms up on their stacks, the same.)
  const rooms = new Map(), upper = upstairs(c);
  c.roomLamps = [];
  const room = (x, y, z) => { const k = `${x},${y},${z}`; if (!rooms.has(k)) { rooms.set(k, 1); c.roomLamps.push({ x: x + .5, y: y + .2, z: z + .5 }); } };
  const note = (x, z, id) => {
    const g = GLOW.get(id);
    if (!g) return;
    const key = (x >> 2) + (z >> 2) * 4096, old = cells.get(key);
    if (!old || g.r > old.r) cells.set(key, { x: x + .5, z: z + .5, r: g.r, k: g.k, i: g.i });
  };
  stampCamp(c, {
    ox: c.x0 - 16, oy: 0, oz: c.z0 - 16, CS: 1 << 14, ground, car: () => {}, letterAt: () => false,
    put: (x, y, z, id) => {
      if (isLamp(id) && upper(x, y, z)) { room(x, y, z); return; }
      note(x, z, id);
    },
    box: (x0, y0, z0, x1, y1, z1, id) => { if (isLamp(id) && upper(x0, y0, z0)) room((x0 + x1) / 2, y0, (z0 + z1) / 2); else if (GLOW.has(id)) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) note(x, z, id); },
  });
  return [...cells.values()].filter((g) => !c.lights.some((l) => Math.hypot(l.x - g.x, l.z - g.z) < l.r * .45));
}

// A flagpole, block by block, from the foot up: a concrete footing, the pole, and the flag in the yard's two colours.
export function flagCells(p) {
  const out = [], pole = p.x0, z = p.z0, h = p.h;
  for (let b = z - 1; b <= z + 1; b++) for (let a = pole - 1; a <= pole + 1; a++) out.push([a, YB, b, M.CONCRETE]);
  for (let y = YB + 1; y <= YB + h; y++) out.push([pole, y, z, M.ALUM]);
  for (let y = YB + h - 6; y <= YB + h - 1; y++) for (let k = 1; k <= 9; k++) { const col = y >= YB + h - 3 ? p.c2 : p.c1; out.push([pole + k, y, z, FLAG_OF[col] || CLOTH_OF[col] || col]); }
  return out;
}

// The alarm post, block by block: a hazard-striped pole on a concrete foot with a red beacon on top. Nothing else. The bottom comes first.
export function alarmPostCells(x0, z0, x1, z1) {
  const out = [], x = (x0 + x1) >> 1, z = (z0 + z1) >> 1;
  for (let b = z0; b <= z1; b++) for (let a = x0; a <= x1; a++) out.push([a, YB, b, M.CONCRETE]);
  // Galvanised up top, so the beacon has something to light: black iron just swallowed it.
  for (let k = 1; k <= 7; k++) out.push([x, YB + k, z, k <= 4 ? (k % 2 ? M.PAINT_Y : M.PAINT_K) : M.STEEL]);
  out.push([x, YB + 8, z, M.NEON_R], [x, YB + 9, z, M.IRON]);
  return out;
}

const WALL_EMBLEMS = false;

export function stampCamp(c, ctx) {
  const { ox, oy, oz, CS, ground, car, letterAt } = ctx;
  // A settlement with amber lamps has them everywhere, whoever hung them.
  const box = c.amber ? (a, b, e, f, g, i, id) => ctx.box(a, b, e, f, g, i, id === M.LAMP ? M.LAMP_AMBER : id) : ctx.box;
  const put = c.amber ? (x, y, z, id) => ctx.put(x, y, z, id === M.LAMP ? M.LAMP_AMBER : id) : ctx.put;
  const { x0, x1, z0, z1, H, hc, wall } = c;
  const bitmap = E[c.emblem] || E.star;
  // The new settlements' walls have signs painted along the top (see providence.js), so the concrete there is laid all of one kind.
  const plain = wall !== 'qz' && c.parts.some((p) => p.refit), skin = (t, h, row) => { const id = wallVoxel(wall, t, h, row, H); return plain && id === M.CONCRETE_D ? M.CONCRETE : id; };

  const side = (fixed, inward, horiz, sideKey) => {
    const a0 = horiz ? x0 : z0, a1 = horiz ? x1 : z1;
    const lo = Math.max(a0, (horiz ? ox : oz) - 1), hi = Math.min(a1, (horiz ? ox : oz) + CS);
    const gates = c.gates.filter((g) => g.side === sideKey);
    const P = (t, y, row, id) => (horiz ? put(t, y, fixed + inward * row, id) : put(fixed + inward * row, y, t, id));
    const baseRow = (t, row) => { const wx = horiz ? t : fixed + inward * row, wz = horiz ? fixed + inward * row : t; return ground[wz * WX + wx] === G.WATER ? 3 : G0; };
    for (let t = lo; t <= hi; t++) {
      const gate = gates.find((g) => t >= g.tc - 5 && t <= g.tc + 5);
      for (let row = 0; row < 2; row++) {
        const by = baseRow(t, row);
        for (let y = by; y < YB + H; y++) {
          if (y < oy || y >= oy + CS) continue;
          const h = y - YB;
          if (gate && y >= YB && h <= hc - 2) { P(t, y, row, wall === 'stone' || wall === 'qz' ? c.door : M.WOOD_D); continue; }
          // Over the door, its slot: open from the top of the doorway to the top of the wall, so the door goes up through it and
          // nothing else, between the steel guides either side.
          if (gate && wall !== 'stone' && h > hc - 2) continue;
          if (y < YB) { P(t, y, row, M.CONCRETE_D); continue; }
          // The top band is set a block out (see below), so on the inside it gives way to the walkway: boards at its foot, open above.
          if (row === 1 && h >= H - 2) { if (h === H - 2) P(t, y, row, M.PLANK); continue; }
          P(t, y, row, skin(t + fixed * 7, h, row));
        }
      }
      // The top of the wall stands out a block past the face below it, all the way along and over the gates: a coping two blocks wide,
      // set a block further out than the wall it sits on, which you can see from the road.
      for (let h = H - 2; h < H; h++) if (YB + h >= oy && YB + h < oy + CS) P(t, YB + h, -1, skin(t + fixed * 7, h, 0));
      for (let row = 2; row <= 4; row++) P(t, YB + hc - 1, row, M.PLANK);
      // Posts under the walkway, but none by a gate, where the gatehouse and the tower over it stand on their own.
      if (t % 8 === 0 && !c.gates.some((g) => g.side === sideKey && Math.abs(t - g.tc) < 12)) for (let y = YB; y < YB + hc - 1; y++) P(t, y, 4, M.WOOD_D);
      const clearOfGate = !c.gates.some((g) => g.side === sideKey && Math.abs(t - g.tc) < 9);
      if (clearOfGate && t > a0 + 7 && t < a1 - 7 && t % 3 === 0 && ground[(horiz ? fixed - inward * 3 : t) * WX + (horiz ? t : fixed - inward * 3)] !== G.WATER) {
        // A stake leaning out at the road: its top bends out a block at the knee rather than balancing on a corner.
        for (let y = YB; y < YB + 3; y++) P(t, y, -3, M.LOG);
        P(t, YB + 2, -4, M.LOG); P(t, YB + 3, -4, M.LOG);
      }
      // Faction banners hang off the outside of the wall, large enough to read from down the street.
      // (The settlement's emblem painted along its walls: off. The plain wall reads better.)
      if (WALL_EMBLEMS && c.emblem && clearOfGate && t > a0 + 12 && t < a1 - 12) {
        const u = ((t % 56) + 56) % 56;
        if (u < 9) {
          const top = YB + H - 1;
          for (let k = 0; k < 8; k++) {
            const col = u < 1 || u > 7 || k === 0 ? c.flag[1] : (bitmap[k - 1][u - 1] === '#' ? c.flag[1] : c.flag[0]);
            P(t, top - k, -2, col);
          }
        }
      }
    }
    // Stairs up to the walkway: one each way from every gate, and a pair in the middle of any wall without one.
    // A flight that would run into the corner is left out. There is always another.
    const flight = (start, dir) => {
      const end = start + dir * (hc - 1);
      if (Math.min(start, end) < a0 + 10 || Math.max(start, end) > a1 - 10) return;
      for (let k = 1; k <= hc; k++) {
        const t = start + dir * (hc - k);
        for (const row of [5, 6]) for (let y = YB; y < YB + k; y++) P(t, y, row, M.PLANK);
      }
    };
    for (const g of gates) {
      // The gatehouse platform over it: a steel rail along its inner edge from one stair head to the other, and a winch either side,
      // each a drum on an iron frame, that the gate hands wind it up and down by.
      // The hand on the one side faces in over the camp, with the winch in front of them on the rail; the other faces out over the road,
      // with theirs in front of them on that side.
      for (let t = g.tc - 7; t <= g.tc + 7; t++) if (t >= lo && t <= hi) {
        const inner = t === g.tc - GATE_WINCH, outer = t === g.tc + GATE_WINCH;
        P(t, YB + hc, 6, inner ? M.IRON : M.STEEL_D);
        if (inner) P(t, YB + hc + 1, 6, M.WOOD_D);
        if (outer) { P(t, YB + hc, 2, M.IRON); P(t, YB + hc + 1, 2, M.WOOD_D); }
      }
      flight(g.tc + 8, 1); flight(g.tc - 8, -1);
      // Over the gate, the two flights meet: planks across from the top of one to the top of the other, so you can cross at the
      // height you came up at instead of stepping back onto the walkway. Nothing holds it up in the gateway itself.
      for (let t = g.tc - 7; t <= g.tc + 7; t++) for (const row of [5, 6]) P(t, YB + hc - 1, row, M.PLANK);
    }
    if (!gates.length) { const mid = (a0 + a1) >> 1; flight(mid + 3, 1); flight(mid - 3, -1); }
  };
  if (oz <= z0 + 8 && oz + CS >= z0 - 6) side(z0, 1, true, 'N');
  if (oz <= z1 + 6 && oz + CS >= z1 - 8) side(z1, -1, true, 'S');
  if (ox <= x0 + 8 && ox + CS >= x0 - 6) side(x0, 1, false, 'W');
  if (ox <= x1 + 6 && ox + CS >= x1 - 8) side(x1, -1, false, 'E');

  for (const p of c.parts) {
    if (p.x1 + 2 < ox || p.x0 - 2 >= ox + CS || p.z1 + 2 < oz || p.z0 - 2 >= oz + CS) continue;
    // The new settlements' (see settlements.js): some plots built their way, others the game's with something added.
    if (p.refit !== true) stampPart(p, c, box, put, car, letterAt);
    if (p.refit) drawPart(p, box, stallBed);
  }
  // The gates' steel, last of all, so nothing else built there (a tower's braces) ends up through it: a frame up each side of the
  // opening, standing a little proud of the wall on both faces, the door running in it; above the wall, the guides carried on as high as
  // the door goes, all the way up; and a rail along both faces of it at that height, from one guide to the other.
  if (wall !== 'stone') for (const g of c.gates) {
    const fixed = g.side === 'N' ? z0 : g.side === 'S' ? z1 : g.side === 'W' ? x0 : x1, inward = g.side === 'N' || g.side === 'W' ? 1 : -1;
    const S = (t, y, row, id) => (g.horiz ? put(t, y, fixed + inward * row, id) : put(fixed + inward * row, y, t, id));
    const peak = YB + 2 * hc - 3;
    for (const t of [g.tc - 6, g.tc + 6]) {
      for (let row = -1; row <= 2; row++) for (let y = YB; y <= YB + hc - 1; y++) S(t, y, row, M.STEEL_D);
      for (let y = YB + hc; y <= peak; y++) for (const row of [-1, 2]) S(t, y, row, M.STEEL_D);
    }
    for (let t = g.tc - 5; t <= g.tc + 5; t++) for (const row of [-1, 2]) S(t, peak, row, M.STEEL_D);
  }
}

// A little firing range on one half of a basketball court: a plain concrete backstop along the long side with three target boards in
// front of it, and well back from them a firing line of three makeshift sandbag nests, each a ring of bags open at the back, piled
// one or two high where they happened to land. Cells relative to the court's corner (x0, z0).
const COURT_RANGE = {
  wall: [2, 18, 1],                          // x from, x to, z: the backstop, five high, sandbagged along its foot
  targets: [[6, 4], [10, 4], [14, 4]],      // each a board on two legs: cream, a red middle
  line: 17,                                  // z of the front of the nests: thirteen back from the boards
};
// One nest, round the shooter at (cx, line + .5): a curved front of three, the sides coming back two each, open behind.
const rangeNest = (cx, L) => [[cx - 1, L], [cx, L], [cx + 1, L], [cx - 2, L + 1], [cx + 2, L + 1], [cx - 2, L + 2], [cx + 2, L + 2]];
export const courtRangeCells = () => {
  const R = COURT_RANGE, out = [];
  for (const [x, z] of R.targets) out.push([x - 1, z], [x + 1, z]);
  for (let x = R.wall[0]; x <= R.wall[1]; x++) out.push([x, R.wall[2]], [x, R.wall[2] + 1]);
  for (const [x] of R.targets) out.push(...rangeNest(x, R.line));
  return out;
};

// A town hall on the square (see HALLS). One plan inside, the same in every camp so everyone knows where things are: cots in by the
// door, benches down to the clerk's table at the back, the keeper's lectern up on the right, a stove in the left-hand wall. Around it,
// whatever building the camp had: the Refuge's old public library, the Docks' container loft, Concord's fairground pavilion, the Guard's
// Quonset drill hall, Providence's Grange, Triage's health centre.
const COMMONS = {
  library: { WH: 9, roof: 'flat', top: M.ROOF_GRAVEL, rim: M.LIMESTONE, floor: M.TILE, aisle: M.CARPET, bench: M.WOOD_D, glass: M.GLASS_T,
    wall: (a, y) => (y === YB || y === YB + 4 ? M.CONCRETE_D : y === YB + 8 ? M.LIMESTONE : M.CONCRETE), wa: [2, 4], wy: (y) => y >= YB + 1 && y <= YB + 6 && y !== YB + 4 },
  netloft: { WH: 7, roof: 'shallow', top: M.RUST, floor: M.WOOD_FLOOR, aisle: M.PLANK, bench: M.WOOD, glass: M.GLASS_K,
    wall: (a, y) => (y === YB + 3 ? M.RUST : [M.CONT_R, M.CONT_B, M.CONT_O, M.CONT_G][(Math.floor(a / 6) + (y > YB + 3 ? 2 : 0)) % 4]), wa: [1, 6], wy: (y) => y === YB + 2 },
  pavilion: { WH: 6, roof: 'stripe', top: M.BARN_R, floor: M.WOOD_FLOOR, aisle: M.PLANK, bench: M.PLANK, glass: M.GLASS_T,
    wall: (a, y) => (a % 4 === 0 ? M.LOG : y <= YB + 2 ? M.PLANK : M.TENT_W), wa: null, wy: () => false },
  quonset: { WH: 5, roof: 'arch', top: M.CONT_G, floor: M.CONCRETE, aisle: M.CONCRETE_D, bench: M.WOOD_D, glass: M.GLASS_K,
    wall: (a) => (a % 4 === 0 ? M.STEEL_D : M.CONT_G), wa: [1, 4], wy: (y) => y === YB + 2 },
  grange: { WH: 6, roof: 'gable', top: M.SHINGLE, ridge: M.WOOD_D, floor: M.WOOD_FLOOR, aisle: M.WOOD_D, bench: M.WOOD_D, glass: M.GLASS_T,
    wall: (a, y) => (y === YB ? M.WOOD_D : M.BARN_R), wa: [2, 5], wy: (y) => y >= YB + 2 && y <= YB + 3 },
  shed: { WH: 7, roof: 'saw', top: M.ROOF_TIN, floor: M.CONCRETE_D, aisle: M.CONCRETE, bench: M.PLANK, glass: M.GLASS_K,
    wall: (a, y) => (y === YB ? M.BRICK_B : a % 3 === 0 ? M.RUST : M.CONT_R), wa: [2, 4], wy: (y) => y === YB + 5 },
  ward: { WH: 6, roof: 'flat', top: M.ROOF_GRAVEL, rim: M.CONCRETE, floor: M.TILE, aisle: M.TILE, bench: M.WOOD, glass: M.GLASS_T,
    wall: (a, y) => (y === YB ? M.CONCRETE : M.PLASTER), wa: [3, 4], wy: (y) => y >= YB + 2 && y <= YB + 3 },
  parish: { WH: 7, roof: 'gable', top: M.ROOF_TAR, ridge: M.SCHIST, floor: M.WOOD_FLOOR, aisle: M.GRANITE, bench: M.WOOD_D, glass: M.GLASS_T,
    wall: (a, y) => (a % 7 === 0 || y === YB ? M.SCHIST : M.GRANITE), wa: [1, 5], wy: (y) => y >= YB + 2 && y <= YB + 5 },
};
function stampCommons(p, put) {
  const { x0, z0, x1, z1, side, D, Wd } = p, S = COMMONS[p.style], mid = Wd >> 1, WH = S.WH, hv = D >> 1;
  const L = side === 'W' ? (v, y, u, id) => put(x1 - v, y, z0 + u, id) : side === 'E' ? (v, y, u, id) => put(x0 + v, y, z1 - u, id)
    : side === 'N' ? (v, y, u, id) => put(x1 - u, y, z1 - v, id) : (v, y, u, id) => put(x0 + u, y, z0 + v, id);
  // How high the roof is over each line across, for the roofs that slope; the arch is its own wall.
  const R = mid + .5, inArch = (u, y) => Math.hypot(u - mid, y - YB) <= R;
  const roofY = (u, v) => {
    const k = Math.min(u + 1, Wd - u);
    if (S.roof === 'flat') return YB + WH;
    if (S.roof === 'shallow') return YB + WH + Math.floor(k / 3);
    if (S.roof === 'stripe') return YB + WH + Math.floor(k * .55);
    if (S.roof === 'gable') return YB + WH + Math.min(u, Wd - 1 - u);
    if (S.roof === 'saw') return YB + WH + Math.floor(((v - 2) % 6) * .6);
    return YB + Math.floor(Math.sqrt(Math.max(0, R * R - (u - mid) ** 2)));
  };
  const door = (v, u, y) => v === 2 && Math.abs(u - mid) <= (p.style === 'shed' || p.style === 'netloft' ? 3 : 2) && y <= YB + (p.style === 'library' || p.style === 'shed' ? 5 : 4);
  // The floor, the porch out front, and the walls.
  for (let v = 0; v < D; v++) for (let u = 0; u < Wd; u++) L(v, G0, u, v < 2 ? (p.style === 'library' ? M.LIMESTONE : p.style === 'shed' || p.style === 'ward' ? M.CONCRETE_D : M.PLANK) : Math.abs(u - mid) <= 2 ? S.aisle : S.floor);
  if (S.roof === 'arch') {
    // The Quonset: one curve of corrugated sheet from the ground over to the ground, its ribs dark; the two ends boarded up flat.
    for (let v = 2; v < D; v++) for (let u = 0; u < Wd; u++) for (let y = YB; y <= YB + mid + 1; y++) {
      if (!inArch(u, y)) continue;
      const edge = !inArch(u - 1, y) || !inArch(u + 1, y) || !inArch(u, y + 1);
      const end = v === 2 || v === D - 1;
      if (end) { if (!door(v, u, y)) L(v, y, u, Math.abs(u - mid) >= 5 && Math.abs(u - mid) <= 6 && y >= YB + 3 && y <= YB + 4 ? S.glass : M.CONT_G); }
      else if (edge) L(v, y, u, S.wall(v, y));
    }
    // Sandbags either side of the door.
    for (let u = 0; u < Wd; u++) if (Math.abs(u - mid) > 3) for (let v = 0; v <= 1; v++) { L(v, YB, u, M.SANDBAG); if (h2(u, v) % 2) L(v, YB + 1, u, M.SANDBAG); }
  } else {
    // The windows (wa: how wide, and how far apart): even bays centred along each wall, kept clear of the door in the front, the clerk's
    // board in the back and the stove down the sides, and left out in pairs where they would not be, so each wall is the same end for end.
    const wins = (a0, a1, bad) => (S.wa ? keepPairs(bays(a1 - a0 + 1, S.wa[0], S.wa[1], 2).map(([s, e]) => [a0 + s, a0 + e]), bad) : new Set());
    const winF = wins(0, Wd - 1, (u) => Math.abs(u - mid) <= 4), winB = wins(0, Wd - 1, (u) => Math.abs(u - mid) <= 7);
    const winS = wins(2, D - 1, (v) => v <= 3 || v >= D - 2 || Math.abs(v - hv) <= 2);
    for (let v = 2; v < D; v++) for (let u = 0; u < Wd; u++) {
      const sideWall = u === 0 || u === Wd - 1, endWall = v === 2 || v === D - 1;
      if (!sideWall && !endWall) continue;
      const a = endWall ? u : v, top = endWall ? roofY(u, v) - 1 : YB + WH - 1 + (S.roof === 'saw' ? roofY(u, v) - YB - WH : 0);
      for (let y = YB; y <= top; y++) {
        if (door(v, u, y)) continue;
        const corner = sideWall && endWall;
        const glassOk = !corner && y < YB + WH && S.wy(y) && (endWall ? (v === 2 ? winF : winB) : winS).has(a);
        L(v, y, u, glassOk ? S.glass : corner && p.style !== 'pavilion' ? (p.style === 'parish' ? M.SCHIST : p.style === 'grange' ? M.WOOD_D : S.wall(0, y)) : S.wall(a, y));
      }
    }
    // The roof, a block out past the walls at the eaves (the flat ones end at a parapet instead).
    const flat = S.roof === 'flat';
    for (let v = flat ? 2 : 1; v <= (flat ? D - 1 : D); v++) for (let u = flat ? 0 : -1; u <= (flat ? Wd - 1 : Wd); u++) {
      const uu = Math.max(0, Math.min(Wd - 1, u)), y = u < 0 || u >= Wd ? YB + WH - 1 : roofY(uu, Math.max(2, Math.min(D - 1, v)));
      let id = S.top;
      if (S.roof === 'stripe') id = ((v >> 1) & 1) ? M.BARN_R : M.TENT_W;
      if (S.roof === 'gable' && uu === mid) id = S.ridge;
      L(v, y, u, id);
      if (S.roof === 'saw' && (v - 2) % 6 === 0 && v > 2) for (let g = y + 1; g <= YB + WH + 3; g++) L(v, g, u, u < 0 || u >= Wd ? S.top : S.glass);
      if (flat && (u === 0 || u === Wd - 1 || v === 2 || v === D - 1)) L(v, y + 1, u, S.rim);
    }
  }
  // Inside. Cots along both walls in by the door: pillow at the wall, mattress, blanket. The ward has a row of them down one side.
  const quilts = [M.BLANKET_R, M.BLANKET_B, M.BLANKET_C, M.BLANKET_G, M.BEDROLL];
  for (const [v, sd] of p.cots || []) {
    const q = quilts[h2(v + sd * 3, sd ? Wd : D) % quilts.length];
    if (sd) { L(v, YB, Wd - 3, M.PILLOW); L(v, YB, Wd - 4, M.MATTRESS); L(v, YB, Wd - 5, q); } else { L(v, YB, 2, M.PILLOW); L(v, YB, 3, M.MATTRESS); L(v, YB, 4, q); }
  }
  const furnAt = new Set((p.furn || []).filter((f) => f[2] === YB).map((f) => f[0] * 100 + f[1]));
  // Along the walls: the library's shelves, books and all; everyone else's whatever people left here to keep.
  for (let v = 10; v <= D - 9; v++) for (const u of [1, Wd - 2]) {
    if ((u === 1 && (Math.abs(v - hv) <= 2 || p.style === 'ward')) || furnAt.has(v * 100 + u)) continue;
    if (p.style === 'library') { for (let y = YB; y <= YB + 3; y++) L(v, y, u, y === YB + 3 ? M.WOOD_D : M.SHELF); continue; }
    const k = h2(v, u) % 7;
    if (k < 2) L(v, YB, u, M.CRATE);
    else if (k === 2) { L(v, YB, u, M.WOOD_D); L(v, YB + 1, u, M.CANVAS); }
  }
  // The stove in the left-hand wall: a surround, the logs (the flames are the camp's own fire), and its flue up through the roof.
  const stone = p.style === 'parish' ? M.SCHIST : p.style === 'library' ? M.LIMESTONE : M.BRICK_R;
  for (const dv of [-1, 1]) for (let y = YB; y <= YB + 2; y++) L(hv + dv, y, 1, stone);
  L(hv, YB, 1, M.LOG); L(hv, YB + 1, 1, 0); L(hv, YB + 2, 1, stone);
  for (let dv = -1; dv <= 1; dv++) { L(hv + dv, YB + 3, 1, M.WOOD_D); L(hv + dv, YB + 3, 2, M.WOOD_D); }
  const flueTop = S.roof === 'arch' ? roofY(1, hv) + 3 : roofY(0, hv) + 3;
  for (let y = YB; y <= flueTop; y++) L(hv, y, S.roof === 'arch' ? 1 : 0, y > YB + 3 && S.roof === 'arch' ? M.IRON : stone);
  // What the room is for, as the plan laid it out: tables, benches, nets, sofas, chairs.
  for (const [v, u, y, id] of p.furn || []) L(v, y, u, id);
  // The clerk's table, and the board behind it with the day's work pinned up; shelves either side.
  for (let v = D - 7; v <= D - 6; v++) for (let u = mid - 3; u <= mid + 3; u++) L(v, YB, u, M.WOOD);
  for (let u = mid - 5; u <= mid + 5; u++) for (let y = YB + 1; y <= YB + 4; y++) L(D - 2, y, u, (u + mid) % 2 && y % 2 ? M.TENT_W : M.PLANK);
  for (const u of [mid - 7, mid - 6, mid + 6, mid + 7]) for (let y = YB; y <= YB + 2; y++) L(D - 2, y, u, M.SHELF);
  // The camp's colours hung on the back wall either side, and the keeper's lectern.
  for (const sg of [-1, 1]) for (let y = YB + 2; y <= YB + Math.min(5, WH - 1); y++) L(D - 2, y, mid + sg * 9, y > YB + 3 ? p.flag2 : p.flag1);
  L(D - 9, YB, Wd - 7, M.WOOD_D); L(D - 9, YB + 1, Wd - 7, M.PLANK);
  // Lamps on iron brackets off both walls, and down the middle of the library's high room.
  const ly = S.roof === 'arch' ? YB + 3 : YB + WH - 2;
  for (const v of [7, hv + 4, D - 5]) { L(v, ly, 1, M.IRON); L(v, ly, 2, M.LAMP); L(v, ly, Wd - 2, M.IRON); L(v, ly, Wd - 3, M.LAMP); }
  if (p.style === 'library') for (const v of [9, 18, 27]) { L(v, YB + 8, mid, M.IRON); L(v, YB + 7, mid, M.LAMP); }
  // What makes each one what it is from the outside.
  const top = roofY(mid, 2);
  switch (p.style) {
    case 'library': {
      // A portico of four columns under a stone lintel, broad steps, and the Refuge's colours hung between the columns.
      for (const u of [mid - 8, mid - 4, mid + 4, mid + 8]) for (let y = YB; y <= YB + 7; y++) L(0, y, u, M.LIMESTONE);
      for (let v = 0; v <= 1; v++) for (let u = mid - 9; u <= mid + 9; u++) L(v, YB + 8, u, M.LIMESTONE);
      for (let k = 0; k <= 2; k++) for (let u = mid - 7 + k * 2; u <= mid + 7 - k * 2; u++) L(1, YB + 9 + k, u, k === 2 ? M.CONCRETE_D : M.LIMESTONE);
      for (const u of [mid - 6, mid + 6]) for (let y = YB + 3; y <= YB + 7; y++) L(0, y, u, y > YB + 5 ? p.flag2 : p.flag1);
      break;
    }
    case 'netloft': {
      // A canvas flap rolled up over the wide door, and the signal lamp up a mast off the back of the roof, lit every night.
      for (let u = mid - 3; u <= mid + 3; u++) L(2, YB + 5, u, M.CANVAS);
      for (let y = roofY(mid, D - 4); y <= YB + 16; y++) L(D - 4, y, mid, M.IRON);
      L(D - 4, YB + 17, mid, M.LAMP);
      for (const dv of [-1, 1]) { L(D - 4 + dv, YB + 17, mid, M.IRON); L(D - 4, YB + 17, mid + dv, M.IRON); }
      L(D - 4, YB + 18, mid, M.RUST);
      break;
    }
    case 'pavilion': {
      // Pennants on poles at the peak of each gable.
      for (const v of [2, D - 1]) { for (let y = top; y <= top + 3; y++) L(v, y, mid, M.IRON); L(v, top + 3, mid + 1, p.flag1); L(v, top + 2, mid + 1, p.flag2); }
      break;
    }
    case 'grange': {
      // A covered porch on posts, and a little louvred cupola on the ridge.
      for (const u of [mid - 6, mid + 6]) for (let y = YB; y <= YB + 3; y++) L(0, y, u, M.WOOD_D);
      for (let v = 0; v <= 1; v++) for (let u = mid - 7; u <= mid + 7; u++) L(v, YB + 4, u, M.ROOF_TIN);
      for (let v = hv - 1; v <= hv + 1; v++) for (let u = mid - 1; u <= mid + 1; u++) { L(v, top + 1, u, (u + v) % 2 ? M.WOOD : M.PLANK); L(v, top + 2, u, M.PLANK); L(v, top + 3, u, M.SHINGLE); }
      L(hv, top + 4, mid, M.WOOD_D);
      L(0, YB, 1, M.HAY); L(0, YB, 2, M.HAY); L(1, YB, 1, M.HAY);
      break;
    }
    case 'shed': {
      // The loading apron in front of the big door, a lamp over it.
      L(2, YB + 6, mid, M.LAMP);
      break;
    }
    case 'ward': {
      // A white awning over the door on two poles, and the red cross up on the front parapet.
      for (let v = 0; v <= 1; v++) for (let u = mid - 3; u <= mid + 3; u++) L(v, YB + 4, u, M.TENT_W);
      for (const u of [mid - 3, mid + 3]) for (let y = YB; y <= YB + 3; y++) L(0, y, u, M.IRON);
      for (let y = YB + 7; y <= YB + 9; y++) L(2, y, mid, M.AWN_R);
      for (const du of [-1, 1]) L(2, YB + 8, mid + du, M.AWN_R);
      break;
    }
    case 'parish': {
      // A bellcote on the front gable, the bell hung in its opening.
      for (let u = mid - 1; u <= mid + 1; u++) for (let y = top + 1; y <= top + 4; y++) if (!(u === mid && y >= top + 2 && y <= top + 3)) L(2, y, u, M.GRANITE);
      L(2, top + 3, mid, M.IRON);
      for (let u = mid - 1; u <= mid + 1; u++) L(2, top + 5, u, M.ROOF_TAR);
      break;
    }
  }
}

// --- Homes made of what each place had standing about when it started --------------------------------------------------------------
// All of them face the alley to the south (z1) with the door in the middle of the front, like a shack, and their beds (laid out by the
// plan, which put the sleeping spots on them) along the back or, in the vehicles, end to end down the inside.
// The windows either side of a doorway from d0 to d1, in a wall from a0 to a1 (its corners): one each side, mirrored about the door so
// the front is the same either side of it: w wide where the narrower stretch of wall between the corner and the door leaves a block of
// wall between the window and the door (the corner is wall already), narrower where it does not.
function flankWins(a0, a1, d0, d1, w = 2) {
  const L = Math.min(d0 - a0 - 1, a1 - d1 - 1), ww = Math.min(w, L - 1);
  if (ww < 1) return [];
  const gap = Math.max(1, (L - ww) >> 1);
  return [[d0 - gap - ww, d0 - gap - 1], [d1 + gap + 1, d1 + gap + ww]];
}
function stampHome(p, box, put) {
  const { x0, x1, z0, z1 } = p, cx = (x0 + x1) >> 1, cz = (z0 + z1) >> 1, s = p.seed || 0;
  const lit = p.lit ? M.WIN_LIT : M.GLASS_K;
  const doorway = (zf, top = YB + 2) => box(cx - 1, YB, zf, cx + 1, top, zf, 0);
  switch (p.t) {
    case 'trailer': {
      // A mobile home off a dealer's lot or a state contract: white sheet on a steel skirt, a band of colour round it, the wheels still
      // on, an awning over the door and the air unit on the roof that has not run since.
      box(x0, YB, z0, x1, YB + 3, z1, p.mat);
      box(x0 + 1, YB, z0 + 1, x1 - 1, YB + 3, z1 - 1, 0);
      box(x0, YB + 4, z0, x1, YB + 4, z1, p.roof);
      for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) put(a, YB + 4, b, 0);
      for (let a = x0; a <= x1; a++) for (const b of [z0, z1]) { put(a, YB, b, M.STEEL_D); put(a, YB + 1, b, p.band); }
      for (let b = z0; b <= z1; b++) for (const a of [x0, x1]) { put(a, YB, b, M.STEEL_D); put(a, YB + 1, b, p.band); }
      for (const a of [x0 + 2, x1 - 2]) { put(a, YB, z1, M.TIRE); put(a, YB, z0, M.TIRE); }
      for (const [a, b] of flankWins(x0, x1, cx - 1, cx + 1)) { box(a, YB + 2, z1, b, YB + 2, z1, lit); box(a, YB + 2, z0, b, YB + 2, z0, M.GLASS_K); }
      put(x0, YB + 2, cz, M.GLASS_K); put(x1, YB + 2, cz, M.GLASS_K);
      doorway(z1);
      box(cx - 2, YB + 3, z1 + 1, cx + 2, YB + 3, z1 + 2, p.awn);
      box(x0 + 2, YB + 5, z0 + 2, x0 + 3, YB + 5, z0 + 3, M.STEEL_D);
      if (p.lit) put(cx, YB + 3, cz, M.LAMP);
      break;
    }
    case 'stack': {
      // Two boxes off the quay welded side by side with the wall between cut out, a third craned up on top for whoever drew the short
      // straw: a rail round the deck it leaves, the washing out along it, a ladder up the front, and the lamp that is lit every night.
      box(x0, YB, z0, x1, YB + 4, z1, p.mat);
      box(x0 + 1, YB, z0 + 1, x1 - 1, YB + 3, z1 - 1, 0);
      box(x0, YB + 4, cz, x1, YB + 4, cz, M.STEEL_D);
      for (const a of [x0, x1]) for (const b of [z0 + 2, z1 - 2]) box(a, YB, b, a, YB + 3, b, M.IRON);
      for (const [a, b] of flankWins(x0, x1 - 1, cx - 1, cx + 1)) box(a, YB + 1, z1, b, YB + 2, z1, lit);   // (clear of the ladder)
      for (let y = YB; y <= YB + 4; y += 2) put(x1 - 1, y, z1, M.IRON);
      doorway(z1);
      const u0 = x0 + (s & 1 ? 0 : 2), u1 = u0 + (x1 - x0) - 2;
      box(u0, YB + 5, z0, u1, YB + 9, z0 + 4, p.mat2);
      box(u0 + 1, YB + 5, z0 + 1, u1 - 1, YB + 8, z0 + 3, 0);
      for (const b of [z0 + 1, z0 + 3]) { box(u0, YB + 5, b, u0, YB + 8, b, M.IRON); box(u1, YB + 5, b, u1, YB + 8, b, M.IRON); }
      box(u0 + 2, YB + 5, z0 + 4, u0 + 3, YB + 7, z0 + 4, 0);
      put(u1 - 2, YB + 7, z0 + 4, lit);
      for (let a = x0; a <= x1; a++) put(a, YB + 5, z1, M.IRON);
      for (let b = z0 + 5; b <= z1; b++) { put(x0, YB + 5, b, M.IRON); put(x1, YB + 5, b, M.IRON); }
      // The line's two posts stand on the roof, and the washing hangs all along it, end to end, so it holds together between them.
      for (const a of [x0 + 1, x1 - 1]) box(a, YB + 5, z1 - 1, a, YB + 7, z1 - 1, M.WOOD_D);
      const WASH = [M.TENT_W, M.BLANKET_B, M.AWN_R, M.BLANKET_G, M.TENT_W, M.CANVAS];
      for (let a = x0 + 2; a <= x1 - 2; a++) put(a, YB + 7, z1 - 1, WASH[h2(a, s) % WASH.length]);
      put(x1 - 1, YB + 8, z1 - 1, M.LAMP);
      break;
    }
    case 'lifeboat': {
      // One of the ferry's own lifeboats, never launched, turned over on timber and lived under: canvas and boards down the sides, the
      // keel for a ridge, a white band where the gunwale is.
      for (const a of [x0, x1]) for (const b of [z0, z1]) box(a, YB, b, a, YB + 2, b, M.WOOD_D);
      box(x0 + 1, YB, z0, x1 - 1, YB + 2, z0, M.CANVAS);
      box(x0, YB, z0 + 1, x0, YB + 2, z1 - 1, M.PLANK); box(x1, YB, z0 + 1, x1, YB + 2, z1 - 1, M.PLANK);
      box(x0 + 1, YB, z1, x1 - 1, YB + 1, z1, M.CANVAS);
      for (let a = x0 + 1; a < x1; a += 3) put(a, YB + 2, z1, M.CANVAS);
      doorway(z1);
      const xm = (x0 + x1 + 1) / 2, zm = (z0 + z1 + 1) / 2, half = (z1 - z0 + 1) / 2, L = (x1 - x0 + 1) / 2 + 1;
      const bwAt = (a) => { const t = Math.abs(a + .5 - xm) / L; return half * (t < .55 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - .55) / .45) ** 2))); };
      // How high the hull is over a spot, or nothing if it is not over it.
      const topAt = (a, b) => { const bw = bwAt(a), d = Math.abs(b + .5 - zm); return a < x0 - 1 || a > x1 + 1 || b < z0 || b > z1 || bw < .8 || d > bw ? null : YB + 5 - Math.round((d / bw) ** 2 * 2); };
      // Down to the lowest of its neighbours, so where the curve steps down the planks overlap and the hull is one piece.
      const lowAt = (a, b) => {
        const yt = topAt(a, b); if (yt === null) return null;
        if (Math.abs(b + .5 - zm) > bwAt(a) - 1.2) return YB + 3;
        return Math.min(yt, ...[topAt(a - 1, b), topAt(a + 1, b), topAt(a, b - 1), topAt(a, b + 1)].filter((v) => v !== null));
      };
      for (let a = x0 - 1; a <= x1 + 1; a++) {
        const bw = bwAt(a);
        if (bw < .8) continue;
        for (let b = z0; b <= z1; b++) {
          const d = Math.abs(b + .5 - zm), yt = topAt(a, b);
          if (yt === null) continue;
          const edge = d > bw - 1.2;
          for (let y = lowAt(a, b); y <= yt; y++) put(a, y, b, d < .6 ? M.WOOD_D : edge && y === YB + 3 ? M.TENT_W : p.mat);
        }
      }
      // The lamp hangs from the keel on a short chain.
      if (p.lit) { put(cx, YB + 3, cz, M.LAMP); for (let y = YB + 4; y < (lowAt(cx, cz) ?? YB + 4); y++) put(cx, y, cz, M.IRON); }
      break;
    }
    case 'stable': {
      // A bay of the showground's livestock sheds: board walls, a partition between the stalls, half-doors along an open front under a
      // tin roof that rises to the eave, hay still up in the rafters and canvas hung where the animals' heads used to come over.
      const ry = (b) => YB + 5 + Math.floor(Math.max(0, b - z0) / 4);
      box(x0, YB, z0, x1, YB + 4, z0, p.mat);
      for (let b = z0; b <= z1; b++) for (const a of [x0, x1]) box(a, YB, b, a, ry(b) - 1, b, p.mat);
      box(x0 + 1, YB, z1, x1 - 1, YB + 1, z1, M.WOOD);
      for (let a = x0 + 4; a < x1; a += 4) if (Math.abs(a - cx) > 1) box(a, YB, z1, a, YB + 4, z1, M.WOOD_D);
      box(x0, YB + 4, z1, x1, YB + 4, z1, M.WOOD_D);
      if (ry(z1) - 1 >= YB + 5) box(x0, YB + 5, z1, x1, ry(z1) - 1, z1, p.mat);
      for (let a = x0 + 1; a < x1; a++) if (h2(a, s) % 3 === 0) put(a, YB + 3, z1, p.curtain);
      box(cx, YB, z0 + 1, cx, YB + 1, z0 + 5, M.WOOD_D);
      box(x0 + 1, YB + 4, z0 + 1, x1 - 1, YB + 4, z0 + 2, M.HAY);
      for (let b = z0; b <= z1 + 1; b++) box(x0, ry(b), b, x1, ry(b), b, p.roof);
      for (let a = x0 + 2; a < x1; a += 4) put(a, YB + 4, z1, M.TENT_W);
      doorway(z1);
      if (p.lit) put(cx, YB + 4, z1 - 1, M.LAMP);
      break;
    }
    case 'hut': {
      // A Quonset hut off the Guard's own trucks: ribbed tin bent over in a half-round, a board end wall at each end with the door and
      // two windows in the front one, a stovepipe through the top, a footlocker by the door.
      const xm = (x0 + x1) / 2, R = (x1 - x0) / 2 + .8;
      const top = (a) => YB + Math.max(2, Math.round(6 * Math.sqrt(Math.max(0, 1 - ((a - xm) / R) ** 2))));
      for (let a = x0; a <= x1; a++) {
        const t = top(a), lo = a === x0 || a === x1 ? YB : Math.min(t, top(a < xm ? a - 1 : a + 1) + 1);
        for (let b = z0; b <= z1; b++) for (let y = lo; y <= t; y++) put(a, y, b, (b - z0) % 3 === 0 && y === t ? M.STEEL_D : p.mat);
        for (const b of [z0, z1]) for (let y = YB; y < lo; y++) put(a, y, b, p.end);
      }
      for (const [a, b] of flankWins(x0, x1, cx - 1, cx + 1)) box(a, YB + 1, z1, b, YB + 2, z1, lit);
      doorway(z1);
      box(cx - 1, YB + 3, z1, cx + 1, YB + 3, z1, M.WOOD_D);
      const sp = x1 - 2;
      box(sp, top(sp) + 1, z0 + 2, sp, top(sp) + 2, z0 + 2, M.IRON);
      put(x0 + 1, YB, z1 - 1, M.CONT_G);
      // The lamp hangs on a chain from the top of the arch.
      if (p.lit) { put(cx, YB + 4, cz, M.LAMP); for (let y = YB + 5; y < top(cx); y++) put(cx, y, cz, M.IRON); }
      break;
    }
    case 'bunker': {
      // Sandbags three high round the floor, steel plate over, more bags on the plate and a scrap of camouflage net on those; slits to
      // see out of and a timber lintel over the way in.
      box(x0, YB, z0, x1, YB + 2, z1, M.SANDBAG);
      box(x0 + 1, YB, z0 + 1, x1 - 1, YB + 2, z1 - 1, 0);
      box(x0, YB + 3, z0, x1, YB + 3, z1, M.STEEL_D);
      for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) if (a === x0 || a === x1 || b === z0 || b === z1 || h2(a * 3, b + s) % 4 === 0) put(a, YB + 4, b, M.SANDBAG);
      for (let a = x0 + 1; a < x1; a++) for (let b = z0 + 1; b < z1; b++) if (h2(a + s, b * 5) % 3 === 0) put(a, h2(a * 3, b + s) % 4 === 0 ? YB + 5 : YB + 4, b, M.TENT_G);   // draped over the bags, or on the plate between them
      for (let d = 3; cx - d > x0 && cx + d < x1; d += 3) { put(cx - d, YB + 2, z1, 0); put(cx + d, YB + 2, z1, 0); }
      doorway(z1);
      box(cx - 2, YB + 3, z1, cx + 2, YB + 3, z1, M.WOOD_D);
      put(x0 + 1, YB, z1 - 1, M.CONT_G);
      if (p.lit) put(x1 - 1, YB + 2, z1 - 1, M.LAMP);
      break;
    }
    case 'cabin': {
      // Logs off the woodlot with the chinking showing between them, notched at the corners; a pitched roof brought down over a porch
      // along the front with a chair on it; a fieldstone chimney up the end.
      const zf = z1 - 1;
      for (let y = YB; y <= YB + 3; y++) box(x0, y, z0, x1, y, zf, (y - YB) % 2 ? M.PLANK : M.LOG);
      box(x0 + 1, YB, z0 + 1, x1 - 1, YB + 3, zf - 1, 0);
      for (const [a, b] of [[x0, z0], [x1, z0], [x0, zf], [x1, zf]]) box(a, YB, b, a, YB + 3, b, M.LOG);
      const zA = z0 - 1, zB = z1, half = Math.ceil((zB - zA + 1) / 2);
      let ridge = YB + 4;
      for (let k = 0; k < half; k++) {
        const y = YB + 4 + k; ridge = y;
        box(x0 - 1, y, zA + k, x1 + 1, y, zA + k, p.roof); box(x0 - 1, y, zB - k, x1 + 1, y, zB - k, p.roof);
        for (let b = zA + k + 1; b < zB - k; b++) { put(x0, y, b, M.PLANK); put(x1, y, b, M.PLANK); }
      }
      box(x0 - 1, ridge, zA + half - 1, x1 + 1, ridge, zB - half + 1, M.WOOD_D);
      for (const a of [x0, x1]) box(a, YB, z1, a, YB + 3, z1, M.LOG);
      put(x0 + 1, YB, z1, M.WOOD_D);
      for (const [a, b] of flankWins(x0, x1, cx - 1, cx + 1)) box(a, YB + 1, zf, b, YB + 2, zf, lit);
      put(x0, YB + 2, cz, M.GLASS_K);
      box(x1, YB, cz, x1, ridge + 1, cz, M.STONE);
      doorway(zf);
      // The lamp hangs on a chain from the roof over it.
      if (p.lit) { put(cx, YB + 3, cz, M.LAMP); for (let y = YB + 4; y < YB + 4 + Math.min(cz - zA, zB - cz, half - 1); y++) put(cx, y, cz, M.IRON); }
      break;
    }
    case 'bus': {
      // The school bus that brought the last of them in, stood on its rims where it ran dry: the seats out, the broken windows boarded or
      // blanketed, a door cut in its side, the yard behind fenced in with what was left over and a sofa under a tarp there.
      const xs = x0 + 1, xe = x1 - 1, zb = z1 - 4;
      box(xs, YB, zb, xe - 3, YB + 4, z1, M.PAINT_Y);
      box(xs + 1, YB, zb + 1, xe - 4, YB + 4, z1 - 1, 0);
      box(xs, YB + 5, zb + 1, xe - 3, YB + 5, z1 - 1, M.PAINT_Y);
      for (let a = xs; a <= xe - 3; a++) for (const b of [zb, z1]) {
        put(a, YB, b, M.STEEL_D); put(a, YB + 1, b, M.PAINT_K);
        if (a > xs && a < xe - 3 && (a - xs) % 3) for (let y = YB + 2; y <= YB + 3; y++) {
          const k = h2(a * 5 + y, b + s) % 9;
          put(a, y, b, k === 0 ? M.PLANK : k === 1 ? M.BLANKET_R : k === 2 && p.lit ? M.WIN_LIT : M.CAR_GLASS);
        }
      }
      for (let b = zb + 1; b < z1; b++) { box(xe - 3, YB + 2, b, xe - 3, YB + 3, b, M.CAR_GLASS); box(xs, YB + 2, b, xs, YB + 3, b, M.CAR_GLASS); }
      box(xe - 2, YB, zb, xe, YB + 2, z1, M.PAINT_Y);
      put(xe, YB + 1, zb + 1, M.HEADLIGHT); put(xe, YB + 1, z1 - 1, M.HEADLIGHT); box(xe, YB + 1, zb + 2, xe, YB + 1, z1 - 2, M.IRON);
      for (const a of [xs + 2, xe - 2]) { put(a, YB, zb, M.TIRE); put(a, YB, z1, M.TIRE); }
      doorway(z1);
      box(x0, YB, z0, x1, YB + 1, z0, M.RUST);
      for (const a of [x0, x1]) box(a, YB, z0 + 1, a, YB + 1, zb - 1, M.PLANK);
      box(xs, YB + 4, z0 + 1, xe - 3, YB + 4, zb - 1, M.CANVAS);
      for (const a of [xs, xe - 3]) box(a, YB, z0 + 1, a, YB + 3, z0 + 1, M.WOOD_D);
      box(xs + 3, YB, z0 + 2, xs + 5, YB, z0 + 2, M.AWN_R); box(xs + 3, YB + 1, z0 + 1, xs + 5, YB + 1, z0 + 1, M.AWN_R);
      put(xs + 7, YB, z0 + 2, M.IRON);
      box(x1 - 2, YB, z0 + 1, x1 - 2, YB + 2, z0 + 1, M.TIRE);
      if (p.lit) put(cx + 3, YB + 4, cz + 2, M.LAMP);
      break;
    }
    case 'loft': {
      // Scaffold left up on the cannery when the work stopped, boarded in at the bottom with whatever sheet was going and lived in all the
      // way up: a plank deck, tarps for walls and a roof, a rail, a mattress up there, a ladder up the front.
      box(x0, YB, z0, x1, YB + 3, z1, p.mat);
      box(x0 + 1, YB, z0 + 1, x1 - 1, YB + 3, z1 - 1, 0);
      for (let a = x0; a <= x1; a++) for (let y = YB; y <= YB + 3; y++) if (h2(a * 7 + y, s) % 5 === 0) { put(a, y, z1, M.RUST); put(a, y, z0, M.PLANK); }
      box(x0, YB + 4, z0, x1, YB + 4, z1, M.PLANK);
      for (const a of [x0, cx, x1]) for (const b of [z0, z1]) box(a, YB, b, a, YB + 9, b, M.IRON);
      box(x0, YB + 5, z1, x1, YB + 5, z1, M.IRON);
      for (let a = x0; a <= x1; a++) for (let y = YB + 5; y <= YB + 7; y++) {
        if (h2(a, y + s) % 4) put(a, y, z0, p.roof);
        if (y > YB + 5 && h2(a + 9, y + s) % 3 === 0) put(a, y, z1, p.roof);
      }
      for (let b = z0 + 1; b < z1; b++) for (let y = YB + 5; y <= YB + 7; y++) { if (h2(b, y * 3 + s) % 3) put(x0, y, b, p.roof); if (h2(b + 5, y * 3 + s) % 3) put(x1, y, b, p.roof); }
      box(x0 + 1, YB + 8, z0 + 1, x1 - 1, YB + 8, z1 - 1, p.roof);
      box(x0 + 1, YB + 5, z0 + 1, x0 + 2, YB + 5, z0 + 5, M.MATTRESS); put(x0 + 1, YB + 5, z0 + 1, M.PILLOW); put(x0 + 2, YB + 5, z0 + 1, M.PILLOW);
      for (let y = YB; y <= YB + 4; y += 2) put(x1 - 1, y, z1, M.IRON);
      for (const [a, b] of flankWins(x0, x1, cx - 1, cx + 1)) box(a, YB + 1, z1, b, YB + 2, z1, lit);
      doorway(z1);
      if (p.lit) put(cx, YB + 7, z0 + 1, M.LAMP);
      break;
    }
    case 'ambulance': {
      // An ambulance that came in with a patient and never went out again: its stretcher a bed, a door cut in its side, and a canvas fly
      // off that side over a cot for whoever is getting better.
      const xb = x0 + 10, za = z0, zc = z0 + 4;
      box(x0, YB, za, xb - 3, YB + 4, zc, p.mat);
      box(x0 + 1, YB, za + 1, xb - 4, YB + 3, zc - 1, 0);
      box(xb - 2, YB, za, xb, YB + 3, zc, p.mat);
      for (let b = za + 1; b < zc; b++) { put(xb, YB + 2, b, M.CAR_GLASS); put(xb, YB + 3, b, M.CAR_GLASS); }
      put(xb - 1, YB + 2, za, M.CAR_GLASS); put(xb - 1, YB + 2, zc, M.CAR_GLASS);
      put(xb, YB + 1, za + 1, M.HEADLIGHT); put(xb, YB + 1, zc - 1, M.HEADLIGHT);
      put(xb - 1, YB + 4, za + 1, M.AWN_R); put(xb - 1, YB + 4, zc - 1, M.AWN_B);
      for (let a = x0; a <= xb; a++) { put(a, YB + 2, za, a >= xb - 1 ? M.CAR_GLASS : M.AWN_R); if (a < xb - 1) put(a, YB + 2, zc, M.AWN_R); }
      box(x0 + 2, YB + 4, za + 2, x0 + 6, YB + 4, za + 2, M.AWN_R); box(x0 + 4, YB + 4, za + 1, x0 + 4, YB + 4, za + 3, M.AWN_R);
      for (const a of [x0 + 1, xb - 1]) { put(a, YB, za, M.TIRE); put(a, YB, zc, M.TIRE); }
      box(x0, YB + 1, za + 1, x0, YB + 3, zc - 1, 0);
      box(x0 + 3, YB, zc, x0 + 5, YB + 2, zc, 0);
      for (let b = zc + 1; b <= z1; b++) box(x0, b === z1 ? YB + 3 : YB + 4, b, x1, b === z1 ? YB + 3 : YB + 4, b, p.roof);
      for (const [a, b] of [[x0, z1], [x1, z1], [x1, zc + 1]]) box(a, YB, b, a, YB + 2, b, M.WOOD_D);
      box(x1 - 7, YB, z0 + 6, x1 - 7, YB + 2, z0 + 6, M.IRON);
      put(x0 + 1, YB, z1 - 1, M.CRATE_OPEN);
      if (p.lit) put(x0 + 5, YB + 3, za + 2, M.LAMP);
      break;
    }
  }
  for (const [bx, bz, ax] of p.beds || []) layBed((row, col, y, id) => (ax === 'z' ? put(bx + col, y, bz + row, id) : ax === 'x+' ? put(bx + row, y, bz + col, id) : put(bx - row, y, bz + col, id)), 6, 2, bx * 7 + bz * 13);
}

// The fire and the long table everywhere but the Yard: the same places to sit, made of what each camp has to sit on.
const FIRE_LOOK = {
  bryant: { ring: M.CONCRETE_D, seat: M.WOOD, back: M.IRON, pole: true },
  battery: { ring: M.IRON, seat: M.CRATE_OPEN, back: 0, drum: true, oars: true },
  wash: { ring: M.STONE, seat: M.PLANK, back: M.WOOD_D },
  union: { ring: M.SANDBAG, seat: M.CONT_G, back: 0, pole: true },
  sheep: { ring: M.STONE, seat: M.HAY, back: 0, wheel: true },
  morning: { ring: M.STONE, seat: M.PLASTER, back: M.PLASTER },
};
function stampFire(p, box, put, cx, cz) {
  const L = FIRE_LOOK[p.style] || FIRE_LOOK.wash, SOFAS = [M.AWN_R, M.BLANKET_B, M.CAR_K, M.BLANKET_G, M.AWN_G];
  for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) put(cx + a, YB, cz + b, L.ring);
  if (L.drum) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(cx + a, YB, cz + b, L.ring);
  put(cx, YB, cz, M.FIRE);
  [[-3, 0], [3, 0], [0, -3], [0, 3]].forEach(([dx, dz], i) => {
    const sofa = L.seat === 'sofa', seat = sofa ? SOFAS[h2(cx + i, cz) % SOFAS.length] : L.seat, back = sofa ? seat : L.back;
    const ox = Math.sign(dx), oz = Math.sign(dz);
    for (let k = -1; k <= 1; k++) {
      const a = cx + dx + (dx ? 0 : k), b = cz + dz + (dz ? 0 : k);
      put(a, YB, b, seat);
      if (back) box(a + ox, YB, b + oz, a + ox, YB + 1, b + oz, back);
    }
  });
  if (L.pole) { box(cx + 4, YB, cz - 4, cx + 4, YB + 4, cz - 4, M.IRON); put(cx + 3, YB + 4, cz - 4, M.IRON); put(cx + 3, YB + 3, cz - 4, M.LAMP); }
  if (L.oars) { box(cx + 4, YB, cz + 4, cx + 4, YB + 3, cz + 4, M.WOOD); box(cx - 4, YB, cz + 4, cx - 4, YB + 2, cz + 4, M.WOOD); put(cx - 4, YB + 3, cz + 4, M.LAMP); }
  if (L.wheel) box(cx + 4, YB, cz + 4, cx + 4, YB + 2, cz + 4, M.TIRE);
}
// Anywhere without its own: a cloth over a plain board, on dark legs.
const TABLE_PLAIN = { top: M.TENT_W, leg: M.WOOD_D, bench: M.WOOD_D };
const TABLE_LOOK = {
  bryant: { top: M.STEEL, leg: M.STEEL_D, bench: M.STEEL_D, canopy: M.ROOF_TIN, post: M.IRON },
  battery: { top: M.CONT_B, leg: M.IRON, bench: M.CRATE_OPEN },
  wash: { top: [M.AWN_B, M.TENT_W], leg: M.WOOD_D, bench: M.WOOD_D, bunting: true },
  union: { top: M.STEEL, leg: M.CONT_G, bench: M.CONT_G, canopy: M.TENT_G, post: M.WOOD_D },
  sheep: { top: [M.AWN_R, M.TENT_W], leg: M.WOOD_D, bench: M.WOOD },
  morning: { top: M.TENT_W, leg: M.STEEL_D, bench: M.PLASTER },
};
function stampTable(p, box, put) {
  const { x0, x1, z0 } = p, L = TABLE_LOOK[p.style] || TABLE_PLAIN, BEN = [M.CAR_K, M.PLANK, M.AWN_B, M.RUST, M.WOOD];
  put(x0 + 1, YB, z0 + 2, L.leg); put(x1 - 1, YB, z0 + 2, L.leg);
  for (let a = x0; a <= x1; a++) for (let b = z0 + 1; b <= z0 + 3; b++) put(a, YB + 1, b, Array.isArray(L.top) ? L.top[(a + b) & 1] : L.top);
  for (let a = x0; a <= x1; a++) for (const b of [z0, z0 + 4]) put(a, YB, b, L.bench === 'mixed' ? BEN[h2(a, b) % BEN.length] : L.bench);
  if (L.canopy) {
    for (const [a, b] of [[x0, z0], [x1, z0], [x0, z0 + 4], [x1, z0 + 4]]) box(a, YB, b, a, YB + 4, b, L.post);
    box(x0, YB + 5, z0, x1, YB + 5, z0 + 4, L.canopy);
  }
  if (L.bunting) {
    for (const a of [x0, x1]) box(a, YB + 2, z0 + 2, a, YB + 4, z0 + 2, M.WOOD_D);
    const FL = [M.AWN_R, M.TENT_W, M.AWN_B, M.PAINT_Y];
    for (let a = x0 + 1; a < x1; a++) put(a, YB + 4, z0 + 2, FL[(a - x0) % FL.length]);
  }
  if (p.lamp) { box(x1 + 1, YB, z0 + 2, x1 + 1, YB + 3, z0 + 2, M.IRON); put(x1, YB + 4, z0 + 2, M.LAMP); put(x1 + 1, YB + 4, z0 + 2, M.IRON); }
}

function stampPart(p, c, box, put, car, letterAt) {
  const { x0, x1, z0, z1, h } = p;
  const w = x1 - x0 + 1;
  const cxm = (x0 + x1) >> 1, czm = (z0 + z1) >> 1;
  switch (p.t) {
    case 'canopy': {
      // The tarp: patches of the camp's canvas a few blocks across, a step higher at the back than over the front, a hem hanging
      // along the open front, and a log post holding it up at each corner and along both edges.
      const cols = p.cols, fr = p.front || 'N', deep = fr === 'N' || fr === 'S' ? z1 - z0 : x1 - x0;
      const fromFront = (x, z) => (fr === 'N' ? z - z0 : fr === 'S' ? z1 - z : fr === 'W' ? x - x0 : x1 - x);
      const roofAt = (x, z) => YB + 5 + (fromFront(x, z) > deep / 2 ? 1 : 0);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        put(x, roofAt(x, z), z, cols[h2(Math.floor(x / 3) * 7 + 3, Math.floor(z / 3) * 11 + 5) % cols.length]);
        if (fromFront(x, z) === 0 && (x + z) % 2 === 0) put(x, roofAt(x, z) - 1, z, cols[(h2(x, z) >> 3) % cols.length]);
      }
      for (const [x, z] of p.posts) for (let y = YB; y < roofAt(x, z); y++) put(x, y, z, M.LOG);
      break;
    }
    case 'flood': {
      // A pole off the side of the tower and a bank of lamps looking out.
      const cx = x0 + 1, cz = z0 + 1;
      if (!p.roof) box(cx, YB + h - 3, cz, cx, YB + h - 1, cz, M.IRON);
      for (let k = -1; k <= 1; k++) {
        if (p.dx) { put(cx + p.dx, YB + h, cz + k, M.LAMP); put(cx, YB + h, cz + k, M.IRON); put(cx, YB + h + 1, cz + k, M.IRON); }
        else { put(cx + k, YB + h, cz + p.dz, M.LAMP); put(cx + k, YB + h, cz, M.IRON); put(cx + k, YB + h + 1, cz, M.IRON); }
      }
      break;
    }
    case 'divider': {
      // One sheet thick and three high, dull steel with the odd darker panel.
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) for (let y = 0; y < 3; y++) put(x, YB + y, z, (z + x + p.seed) % 5 === 0 ? M.STEEL_D : M.STEEL);
      break;
    }
    case 'tower': {
      // Timber towers on log legs, braced every few blocks, to go with the timber walls; stone walls get stone.
      const mat = p.mat === 'stone' ? M.GRANITE : p.mat === 'qz' ? M.CONCRETE_D : M.WOOD_D;
      if (p.mat === 'stone' || p.mat === 'qz') {
        box(x0, YB, z0, x1, YB + h - 1, z1, mat);
      } else {
        for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) box(a, YB, b, a, YB + h - 1, b, M.LOG);
        for (let y = 4; y < h - 1; y += 4) { box(x0, YB + y, z0, x1, YB + y, z0, M.WOOD_D); box(x0, YB + y, z1, x1, YB + y, z1, M.WOOD_D); box(x0, YB + y, z0, x0, YB + y, z1, M.WOOD_D); box(x1, YB + y, z0, x1, YB + y, z1, M.WOOD_D); }
      }
      box(x0 - 1, YB + h, z0 - 1, x1 + 1, YB + h, z1 + 1, M.PLANK);
      for (let a = x0 - 1; a <= x1 + 1; a++) { put(a, YB + h + 1, z0 - 1, mat); put(a, YB + h + 1, z1 + 1, mat); }
      for (let b = z0 - 1; b <= z1 + 1; b++) { put(x0 - 1, YB + h + 1, b, mat); put(x1 + 1, YB + h + 1, b, mat); }
      for (const [a, b] of [[x0 - 1, z0 - 1], [x1 + 1, z0 - 1], [x0 - 1, z1 + 1], [x1 + 1, z1 + 1]]) box(a, YB + h + 1, b, a, YB + h + 4, b, M.WOOD_D);
      box(x0 - 1, YB + h + 5, z0 - 1, x1 + 1, YB + h + 5, z1 + 1, p.big || p.mat === 'qz' ? M.RUST : M.CANVAS);
      // The lamp hangs up against the roof, well over anyone's head.
      put(cxm, YB + h + 4, czm, M.LAMP);
      if (p.climb) {
        // The stair inside: a step a block higher every cell round the shaft from the walk to the lookout floor, each one built solid
        // down to the walk so nobody goes under it, and the floor left open over the last few so you come up through it.
        const fy = YB + c.hc - 1, top = YB + h, N = top - fy, frame = p.mat !== 'stone' && p.mat !== 'qz';
        const { ring, entry, inner } = p.climb;
        ring.forEach(([x, z], k) => {
          const col = k <= N ? k : 0;
          for (let y = fy; y < top; y++) put(x, y, z, y <= fy + col ? M.PLANK : 0);
          // Stepping up needs a block more than standing does: open over every step that comes within four of the floor.
          if (k >= N - 5 && k < N) put(x, top, z, 0);
        });
        // In the open frames, a post up the middle so there is no drop down the well to the ground.
        if (frame) for (const [x, z] of inner) for (let y = fy; y < top; y++) put(x, y, z, M.WOOD_D);
        for (const [x, z] of entry) { put(x, fy, z, M.PLANK); for (let y = fy + 1; y <= fy + 3; y++) put(x, y, z, 0); }
        // In a frame tower the way in is the whole width of that face between its corner posts at that height, not a gap cut in a brace.
        if (frame) for (const [x, z] of entry) {
          if (x === x0 || x === x1) { for (let b = z0 + 1; b < z1; b++) for (let y = fy + 1; y <= fy + 3; y++) put(x, y, b, 0); }
          else if (z === z0 || z === z1) { for (let a = x0 + 1; a < x1; a++) for (let y = fy + 1; y <= fy + 3; y++) put(a, y, z, 0); }
        }
      }
      break;
    }
    case 'bonfire': {
      for (let k = 0; k < 16; k++) {
        const a = k / 16 * 6.283;
        put(Math.round(cxm + Math.cos(a) * 3.4), YB, Math.round(czm + Math.sin(a) * 3.4), M.STONE);
      }
      box(cxm - 1, YB, czm - 1, cxm + 1, YB, czm + 1, M.FIRE);
      put(cxm, YB + 1, czm, M.FIRE);
      for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) put(cxm + a, YB, czm + b, M.LOG);
      break;
    }
    case 'bench':
      box(x0, YB, z0, x1, YB, z1, M.LOG);
      break;
    case 'mechyard': {
      // In the yard's own terms: u along x and v along z from the corner against the wall, mirrored to suit whichever corner it is in.
      const U = (u) => (p.fx ? x1 - u : x0 + u), V = (v) => (p.fz ? z1 - v : z0 + v);
      const T = (u, y, v, id) => put(U(u), YB + y, V(v), id);
      const W2 = x1 - x0 + 1, D2 = z1 - z0 + 1;
      // The ground is the town's own, except a pad of concrete where the bikes stand, black with oil under each.
      for (let u = 5; u <= 12; u++) for (let v = 3; v <= 9; v++) T(u, -1, v, (v === 5 || v === 8) && u >= 7 && u <= 9 ? M.CONCRETE_D : M.CONCRETE);
      // A plank fence, waist high, on posts: behind the cot and the bench only, so the yard is open to walk into from three sides.
      for (let v = 0; v <= 5; v++) { const post = v % 3 === 0; T(0, 0, v, post ? M.WOOD_D : M.PLANK); T(0, 1, v, post ? M.WOOD_D : M.PLANK); }
      for (let u = 1; u <= 11; u++) { const post = u % 3 === 0; T(u, 0, 0, post ? M.WOOD_D : M.PLANK); T(u, 1, 0, post ? M.WOOD_D : M.PLANK); }
      // A small lean-to over the cot and the drums in the corner, on the fence posts and one more; everything else is open sky.
      for (const [u, v] of [[0, 0], [0, 3], [3, 0], [6, 0]]) for (let y = 2; y < 4; y++) T(u, y, v, M.WOOD_D);
      for (let y = 0; y < 4; y++) T(6, y, 4, M.WOOD_D);
      for (let u = 0; u <= 6; u++) for (let v = 0; v <= 4; v++) T(u, 4, v, u === 4 ? M.ROOF_TIN : (u === 2 && v >= 1 && v <= 2) ? M.PLANK : M.RUST);
      // The yellow sign on two posts over the bench, a black spanner painted across it.
      for (const u of [7, 10]) T(u, 2, 0, M.WOOD_D);
      for (let u = 7; u <= 10; u++) T(u, 3, 0, u === 8 || u === 9 ? M.PAINT_K : M.PAINT_Y);
      // The bench: a plank top on iron legs, crates of parts under it, a vice at one end, a red toolbox, and a cylinder head being worked on.
      T(7, 0, 1, M.IRON); T(10, 0, 1, M.IRON);
      T(8, 0, 1, M.CRATE_OPEN);
      for (let u = 7; u <= 10; u++) T(u, 1, 1, M.PLANK);
      T(7, 2, 1, M.STEEL_D); T(9, 2, 1, M.CAR_R); T(10, 2, 1, M.ALUM);
      // Oil drums, blue and red, under the lean-to, and tyres stacked by the fence.
      T(4, 0, 1, M.CAR_B); T(4, 1, 1, M.CAR_B); T(5, 0, 1, M.CAR_R);
      for (let y = 0; y < 3; y++) T(12, y, 1, M.TIRE);
      T(12, 0, 2, M.TIRE);
      // What piles up by the open corner: a few crates.
      T(13, 0, 9, M.CRATE); T(13, 1, 9, M.CRATE); T(13, 0, 8, M.CRATE_OPEN);
      // The cot, made up, in the corner against the fence.
      T(1, 0, 1, M.PILLOW); T(1, 0, 2, M.MATTRESS); T(1, 0, 3, M.BLANKET_G);
      // A lamp on a pole on the patch of grass in front of the lean-to, for working late.
      for (let y = 0; y < 3; y++) T(2, y, 10, M.WOOD_D);
      T(2, 3, 10, M.LAMP);
      break;
    }
    case 'bar': {
      const U = (u) => (p.fx ? x1 - u : x0 + u), V = (v) => (p.fz ? z1 - v : z0 + v);
      const T = (u, y, v, id) => put(U(u), YB + y, V(v), id);
      const W2 = x1 - x0 + 1, D2 = z1 - z0 + 1, F = BAR_FRONT, H = BAR_WALL_H;
      // Board walls on a dark skirting, on log corner posts. Now and then a board of a slightly different wood, nothing louder.
      const wall = (u, y, v) => (y < 2 ? M.WOOD_D : (((u + v) * 2654435761 >>> 0) % 9 === 0 ? M.WOOD : M.PLANK));
      // Boards underfoot, inside and on the porch.
      for (let v = 1; v < F; v++) for (let u = 1; u < W2 - 1; u++) T(u, -1, v, M.WOOD_FLOOR);
      for (let u = BAR_DOOR[0]; u <= BAR_DOOR[1]; u++) T(u, -1, F, M.WOOD_FLOOR);
      for (let v = F + 1; v <= F + 2; v++) for (let u = 0; u < W2; u++) T(u, -1, v, M.PLANK);
      for (let y = 0; y < H; y++) {
        for (let v = 0; v <= F; v++) { T(0, y, v, wall(0, y, v)); T(W2 - 1, y, v, wall(W2 - 1, y, v)); }
        for (let u = 0; u < W2; u++) {
          T(u, y, 0, wall(u, y, 0));
          if (y < BAR_DOOR_H && u >= BAR_DOOR[0] && u <= BAR_DOOR[1]) continue;
          T(u, y, F, wall(u, y, F));
        }
      }
      for (const [u, v] of [[0, 0], [W2 - 1, 0], [0, F], [W2 - 1, F]]) for (let y = 0; y < H; y++) T(u, y, v, M.LOG);
      // Lit windows either side of the door and down each side (the right-hand side has the fireplace).
      for (const [a, b] of BAR_WINDOWS) for (let u = a; u <= b; u++) for (let y = 2; y <= 3; y++) T(u, y, F, M.GLASS_C);
      const sideB = bays(F + 1, 2, 4, 2);   // down the sides, front corner to back, in even bays
      for (const v of keepPairs(sideB, () => false)) for (let y = 2; y <= 3; y++) T(0, y, v, M.GLASS_C);
      for (const v of keepPairs(sideB, (v) => Math.abs(v - BAR_HEARTH_V) <= 1)) for (let y = 2; y <= 3; y++) T(W2 - 1, y, v, M.GLASS_C);
      // A low-pitched roof of rusted sheet: a step in every few rows up to a dark ridge, gable ends boarded in.
      for (let k = 0; ; k++) {
        const va = k * BAR_ROOF_STEP, vb = F - k * BAR_ROOF_STEP;
        if (va > vb) break;
        const top = vb - va < BAR_ROOF_STEP * 2;
        for (let v = va; v <= vb; v++) for (let u = 0; u < W2; u++) {
          const edge = v - va < BAR_ROOF_STEP || vb - v < BAR_ROOF_STEP;
          T(u, H + k, v, top ? M.WOOD_D : edge ? M.RUST : (u === 0 || u === W2 - 1 ? M.PLANK : M.RUST));
        }
        if (top) break;
      }
      // The fireplace, set into the right-hand wall: a brick surround and mantel, the fire in the hearth, and its chimney up the outside.
      const hv = BAR_HEARTH_V;
      // Grey stone, the mantel a shade darker than the rest.
      for (let y = 0; y < H; y++) for (let v = hv - 1; v <= hv + 1; v++) T(W2 - 1, y, v, M.STONE);
      // Logs on the hearth; the flames over them are the real thing, drawn like any camp fire's.
      for (let v = hv - 1; v <= hv + 1; v++) { T(W2 - 2, 0, v, v === hv ? M.LOG : M.STONE); T(W2 - 2, 1, v, v === hv ? 0 : M.STONE); T(W2 - 2, 2, v, M.GRANITE); }
      for (let y = H; y <= H + 4; y++) T(W2 - 1, y, hv, M.STONE);
      // The porch: its own roof just under the eaves, on log posts, two lamps under its edge and the sign hung over the door.
      for (let v = F + 1; v <= F + 2; v++) for (let u = 0; u < W2; u++) T(u, H - 1, v, M.RUST);
      for (const u of BAR_POSTS) for (let y = 0; y < H - 1; y++) T(u, y, F + 2, M.LOG);
      for (const u of [3, W2 - 4]) T(u, H - 2, F + 2, M.LAMP);
      const sx = BAR_DOOR[0] - 1;
      [M.WOOD_D, M.AWN_R, M.PAINT_Y, M.PAINT_Y, M.AWN_R, M.WOOD_D].forEach((id, k) => T(sx + k, H - 2, F + 2, id));
      // Benches along the porch, under the windows.
      for (const [a, b] of BAR_BENCHES) for (let u = a; u <= b; u++) T(u, 0, F + 1, M.LOG);
      // The counter, two high, a plank top on dark wood. Behind it, shelves set into the back wall, dark panelling between and above.
      for (let u = BAR_COUNTER[0]; u <= BAR_COUNTER[1]; u++) {
        T(u, 0, 3, M.WOOD_D); T(u, 1, 3, M.PLANK);
        T(u, 1, 0, M.SHELF); T(u, 2, 0, M.WOOD_D); T(u, 3, 0, M.SHELF);
        T(u, 4, 0, M.WOOD_D);
      }
      // A poster either end of the back wall.
      T(1, 3, 0, M.AD_RED); T(W2 - 2, 3, 0, M.AD_CREAM);
      for (const u of BAR_STOOLS) T(u, 0, 5, M.WOOD_D);
      for (const u of BAR_TABLES) { T(u, 0, 6, M.WOOD_D); T(u, 1, 6, M.PLANK); }
      // High tables in the middle of the room, on a rug.
      for (let v = 6; v <= F - 2; v++) for (let u = 5; u <= W2 - 6; u++) T(u, -1, v, M.CARPET);
      for (const [u, v] of BAR_HIGH_TABLES) { T(u, 0, v, M.WOOD_D); T(u, 1, v, M.PLANK); }
      // Beams across under the roof, and the lamps hung from them.
      for (const v of BAR_BEAMS) for (let u = 1; u < W2 - 1; u++) T(u, H - 1, v, M.WOOD_D);
      for (const [u, v] of BAR_LAMPS) T(u, H - 2, v, M.LAMP);
      // Tables in the yard: a plank top on legs.
      for (const u of BAR_YARD_TABLES) { T(u, 0, BAR_YARD_V, M.WOOD_D); T(u + 1, 0, BAR_YARD_V, M.WOOD_D); T(u, 1, BAR_YARD_V, M.PLANK); T(u + 1, 1, BAR_YARD_V, M.PLANK); }
      break;
    }
    case 'clinic': {
      const U = (u) => (p.fx ? x1 - u : x0 + u), V = (v) => (p.fz ? z1 - v : z0 + v);
      const T = (u, y, v, id) => put(U(u), YB + y, V(v), id);
      const W2 = x1 - x0 + 1, D2 = z1 - z0 + 1;
      // The tent's height along it: low at the back and front, up to a ridge down the middle.
      const roofY = (v) => 4 + (v >= 2 && v <= 9 ? 1 : 0) + (v >= 4 && v <= 7 ? 1 : 0);
      // Boards on the ground inside, to keep the mud off.
      for (let u = 0; u < W2; u++) for (let v = 0; v < D2; v++) T(u, -1, v, M.PLANK);
      // Weathered canvas, patched where it tore, mud splashed up the bottom.
            const cv = (u, y, v) => { const k = ((u * 73856093) ^ (y * 19349663) ^ (v * 83492791) ^ x0) >>> 0; return y === 0 && k % 3 === 0 ? M.TENT_W_DIRTY : k % 9 === 0 ? M.TENT_W_DIRTY : M.TENT_W; };
      // The canvas: the two ends up to the roof, the back wall, and the front, its way in wide open with the flaps tied back.
      for (let v = 0; v < D2; v++) for (let y = 0; y < roofY(v); y++) { T(0, y, v, cv(0, y, v)); T(15, y, v, cv(15, y, v)); }
      for (let u = 1; u < W2 - 1; u++) for (let y = 0; y < 4; y++) { if (!(u >= 13 && u <= 14 && y < 3)) T(u, y, 0, cv(u, y, 0)); if (u < 4 || u > 11 || y === 3) T(u, y, 11, cv(u, y, 11)); }
      for (let y = 0; y < 3; y++) { T(3, y, 11, M.TENT_W_DIRTY); T(12, y, 11, M.TENT_W_DIRTY); }
      for (let u = 0; u < W2; u++) for (let v = 0; v < D2; v++) T(u, roofY(v), v, cv(u, 9, v));
      // A red cross along the ridge, for anyone looking down from the wall.
      for (let u = 6; u <= 9; u++) for (const v of [5, 6]) T(u, 6, v, M.AWN_R);
      for (const u of [7, 8]) for (const v of [4, 7]) T(u, 6, v, M.AWN_R);
      // A red cross on the end facing the town, as tall as it is wide.
      for (const a of [3, 4]) for (let v = 4; v <= 7; v++) T(15, a, v, M.AWN_R);
      for (const a of [2, 5]) for (const v of [5, 6]) T(15, a, v, M.AWN_R);
      // The cots, made up, along the back: pillow, mattress, blanket.
      const blankets = [M.BLANKET_G, M.BLANKET_B, M.BLANKET_C, M.BLANKET_G, M.BLANKET_R, M.BLANKET_B];
      [2, 4, 6, 8, 10, 12].forEach((u, i) => { T(u, 0, 1, M.PILLOW); T(u, 0, 2, M.MATTRESS); T(u, 0, 3, blankets[i]); });
      // A drip stand by one bed.
      T(5, 0, 1, M.IRON); T(5, 1, 1, M.IRON); T(5, 2, 1, M.ALUM);
      // The bench by the far wall, for those waiting.
      for (let v = 5; v <= 8; v++) T(14, 0, v, M.PLANK);
      // Shelves against the back end, white boxes and bottles on them, and medical crates by the door.
      for (let v = 6; v <= 8; v++) { T(1, 0, v, M.SHELF); T(1, 1, v, v % 2 ? M.TENT_W : M.ALUM); T(1, 2, v, M.SHELF); }
      T(1, 0, 9, M.CRATE_MED); T(1, 0, 10, M.CRATE_MED); T(1, 1, 9, M.CRATE_MED);
      // The doctor's table: a plank top on trestles, with a lamp and a white case on it.
      T(11, 0, 9, M.WOOD_D); T(12, 0, 9, M.WOOD_D); T(11, 1, 9, M.PLANK); T(12, 1, 9, M.PLANK); T(12, 2, 9, M.TENT_W);
      // Lamps hung from the ridge.
      T(4, 5, 5, M.LAMP); T(11, 5, 6, M.LAMP);
      break;
    }
    case 'flag': {
      for (const [a, y, b, id] of flagCells(p)) put(a, y, b, id);
      break;
    }
    case 'alarm': {
      for (const [a, y, b, id] of alarmPostCells(x0, z0, x1, z1)) put(a, y, b, id);
      break;
    }
    case 'firepit': {
      if (p.style) { stampFire(p, box, put, cxm, czm); break; }
      for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) put(cxm + a, YB, czm + b, M.STONE);
      put(cxm, YB, czm, M.FIRE);
      // Four logs to sit on, set back from the heat.
      box(cxm - 3, YB, czm - 1, cxm - 3, YB, czm + 1, M.LOG);
      box(cxm + 3, YB, czm - 1, cxm + 3, YB, czm + 1, M.LOG);
      box(cxm - 1, YB, czm - 3, cxm + 1, YB, czm - 3, M.LOG);
      box(cxm - 1, YB, czm + 3, cxm + 1, YB, czm + 3, M.LOG);
      break;
    }
    case 'table': {
      if (p.style) { stampTable(p, box, put); break; }
      // A real table: two trestles, a plank top, a bench down each side.
      box(x0 + 1, YB, z0 + 2, x0 + 1, YB, z0 + 2, M.WOOD_D);
      box(x1 - 1, YB, z0 + 2, x1 - 1, YB, z0 + 2, M.WOOD_D);
      box(x0, YB + 1, z0 + 1, x1, YB + 1, z0 + 3, M.WOOD);
      box(x0, YB, z0, x1, YB, z0, M.WOOD_D);
      box(x0, YB, z0 + 4, x1, YB, z0 + 4, M.WOOD_D);
      if (p.lamp) { box(x1 + 1, YB, z0 + 2, x1 + 1, YB + 3, z0 + 2, M.IRON); put(x1, YB + 4, z0 + 2, M.LAMP); put(x1 + 1, YB + 4, z0 + 2, M.IRON); }
      break;
    }
    case 'stall': {
      // Built facing the street. l runs along the front, d runs back from it.
      const face = p.face || 'S';
      const hz = face === 'E' || face === 'W';
      const lenL = hz ? z1 - z0 : x1 - x0, depth = hz ? x1 - x0 : z1 - z0;
      const T = (l, d, y, id) => {
        const lx = hz ? (face === 'E' ? x1 - d : x0 + d) : x0 + l;
        const lz = hz ? z0 + l : (face === 'S' ? z1 - d : z0 + d);
        put(lx, y, lz, id);
      };
      const style = p.style || 'awning', role = p.role || 'general', sd = h2(x0, z0), sign = p.sign;
      const cont = [M.CONT_R, M.CONT_B, M.CONT_O, M.CONT_G, M.RUST][sd % 5], tarp = [M.TENT_B, M.TENT_G, M.CANVAS, M.TENT_W][sd % 4];
      const paint = [M.PAINT_C, M.PAINT_Y, M.AWN_R, M.AWN_G][sd % 4];
      const S = {
        awning: { wall: M.CANVAS, post: M.WOOD_D, a: sign, b: M.TENT_W, top: M.WOOD, trim: M.TENT_W },
        kiosk: { wall: [M.PLANK, M.WOOD, M.BARRICADE][sd % 3], post: M.WOOD_D, a: M.RUST, b: M.ROOF_TAR, top: M.WOOD_D, trim: M.WOOD_D },
        container: { wall: cont, post: cont, a: cont, b: cont, top: M.STEEL_D, trim: M.STEEL_D },
        tarp: { wall: M.WOOD, post: M.IRON, a: tarp, b: tarp, top: M.PLANK, trim: M.CANVAS },
        cart: { wall: paint, post: M.TENT_W, a: paint, b: M.TENT_W, top: M.ALUM, trim: M.TENT_W },
        yard: { wall: M.PLANK, post: M.LOG, a: M.RUST, b: M.RUST, top: M.PLANK, trim: M.LOG },
        clinic: { wall: M.TENT_W, post: M.ALUM, a: M.TENT_W, b: M.TENT_W, top: M.ALUM, trim: M.AWN_R },
        garage: { wall: M.ROOF_TIN, post: M.IRON, a: M.ROOF_TIN, b: M.RUST, top: M.STEEL_D, trim: M.PAINT_K },
        // The Refuge's market booths: poured concrete and steel, put up by the state as a ration point, a roller shutter over the counter.
        booth: { wall: M.CONCRETE_D, post: M.STEEL_D, a: M.STEEL, b: M.STEEL_D, top: M.CONCRETE, trim: M.STEEL_D },
        // A rowing boat turned over on posts for a roof, its hull painted the harbour's blue and white.
        hull: { wall: M.PLANK, post: M.LOG, a: M.AWN_B, b: M.TENT_W, top: M.WOOD, trim: M.CANVAS },
        // A showground booth: candy-striped canvas over a board counter.
        fair: { wall: M.TENT_W, post: M.WOOD_D, a: M.BARN_R, b: M.TENT_W, top: M.PLANK, trim: M.BARN_R },
        // A supply point: a counter of ammunition boxes behind sandbags, under a green tent.
        supply: { wall: M.SANDBAG, post: M.WOOD_D, a: M.TENT_G, b: M.TENT_G, top: M.CRATE_AMMO, trim: M.TENT_G },
        // A farm stand: rough boards, a tin roof, produce in open crates on the counter.
        farmstand: { wall: M.PLANK, post: M.LOG, a: M.ROOF_TIN, b: M.RUST, top: M.CRATE_OPEN, trim: M.WOOD },
        // Car doors and bonnets bolted together, a counter of tyres.
        scrapbox: { wall: [M.CAR_R, M.CAR_B, M.CAR_S, M.RUST][sd % 4], post: M.IRON, a: M.CAR_R, b: M.RUST, top: M.TIRE, trim: M.STEEL_D },
        // A white tent with its front rolled up, a red stripe round it.
        medtent: { wall: M.TENT_W, post: M.ALUM, a: M.TENT_W, b: M.TENT_W, top: M.ALUM, trim: M.AWN_R },
        // A church fete stall: stone sides, a shingled roof, a board counter.
        fete: { wall: M.GRANITE, post: M.WOOD_D, a: M.SHINGLE, b: M.SHINGLE_B, top: M.WOOD_D, trim: M.PLANK },
      }[style];
      // A striped awning is all cloth, whatever colour its stripes are: a stripe in the stall's sign colour is the cloth of that colour,
      // or the canvas stripes either side of it would be held still by it and only the ends would move in the wind.
      const cl = (id) => CLOTH_OF[id] || id;
      const clothRoof = !!((FLAGS[S.a] | FLAGS[S.b]) & F_CLOTH), clothTrim = !!(FLAGS[S.trim] & F_CLOTH);
      const RA = clothRoof ? cl(S.a) : S.a, RB = clothRoof ? cl(S.b) : S.b, VS = clothTrim ? cl(sign) : sign;
      // Every one works the same way at the front, however it was built. A counter one block high, the seller right behind it,
      // and a valance hanging down over it: you can see straight in, and you can't climb up and stand on the goods.
      for (let l = 1; l < lenL; l++) {
        T(l, 0, YB, l % 3 === 1 ? (h2(l + x0, z0) % 2 ? M.CRATE_OPEN : sign) : S.top);
        T(l, 0, YB + 3, l % 2 ? S.trim : VS);
      }
      for (const l of [0, lenL]) {
        for (let y = YB; y < YB + 4; y++) T(l, 0, y, S.post);
        // Solid down the sides and across the back, so the only way to the goods is across the counter.
        for (let d = 1; d <= depth; d++) for (let y = YB; y < YB + 4; y++) T(l, d, y, y === YB + 3 && d === depth ? S.post : S.wall);
      }
      for (let l = 1; l < lenL; l++) for (let y = YB; y < YB + 4; y++) T(l, depth, y, S.wall);
      // A floor inside, not the bare ground: boards under most, steel in a container, concrete in a garage, gravel in a yard.
      if (style !== 'clinic') {
        const fl = { kiosk: M.WOOD_FLOOR, container: M.STEEL_D, garage: M.CONCRETE, yard: M.GRAVEL, booth: M.CONCRETE, scrapbox: M.CONCRETE_D, medtent: M.TILE, fete: M.GRANITE, farmstand: M.GRAVEL }[style] || M.PLANK;
        for (let l = 0; l <= lenL; l++) for (let d = 0; d <= depth; d++) T(l, d, G0, fl);
      }
      // The roof.
      const roofTo = depth;
      for (let l = 0; l <= lenL; l++) for (let d = 0; d <= roofTo; d++) T(l, d, YB + 4, style === 'scrapbox' ? [M.CAR_R, M.CAR_B, M.RUST, M.ROOF_TIN, M.CAR_S][h2(l + x0, d + z0) % 5] : l % 2 ? RA : RB);
      if (style === 'awning' || style === 'cart' || style === 'fair') {
        // Out over the street on a slope, so whoever is buying stands in the shade of it. The step down is lapped, a block under the
        // upper edge, so the lower edge hangs off the cloth above it and not off a corner: on a corner alone it comes down at a touch.
        for (let l = 0; l <= lenL; l++) { T(l, -1, YB + 4, l % 2 ? RA : RB); T(l, -1, YB + 3, l % 2 ? RA : RB); T(l, -2, YB + 3, l % 2 ? RA : RB); }
      } else if (style !== 'container') {
        // Every stall keeps its customers dry: something run out over the front, whatever it was made of. Patched, not matched.
        const over = { kiosk: [M.ROOF_TAR, M.RUST], tarp: [tarp, M.CANVAS], yard: [M.RUST, M.STEEL], clinic: [M.TENT_W, M.CANVAS], garage: [M.ROOF_TIN, M.RUST], booth: [M.STEEL, M.ALUM], hull: [M.AWN_B, M.TENT_W], supply: [M.TENT_G, M.CANVAS], farmstand: [M.ROOF_TIN, M.RUST], scrapbox: [M.RUST, M.CAR_S], medtent: [M.TENT_W, M.TENT_W], fete: [M.ROOF_TAR, M.SHINGLE] }[style] || [S.a, S.b];
        for (let l = 0; l <= lenL; l++) { const q = h2(l + x0, z0 + 7) % 5 ? 0 : 1; T(l, -1, YB + 4, over[q]); T(l, -2, YB + 4, over[(l + q) % 2]); }
      } else if (style === 'kiosk') {
        // A proper pitched roof and a board across the front.
        for (let l = 0; l <= lenL; l++) {
          for (let d = 1; d < depth; d++) T(l, d, YB + 5, S.a);
          for (let d = 2; d < depth - 1; d++) T(l, d, YB + 6, S.b);
        }
        for (let l = 2; l <= lenL - 2; l++) T(l, 0, YB + 5, sign);
      } else if (style === 'container') {
        // The side of a shipping container, cut out and propped up as a shutter.
        for (let l = 0; l <= lenL; l++) { T(l, -1, YB + 4, cont); T(l, -2, YB + 4, cont); T(l, depth, YB + 3, cont); }
        for (const l of [0, lenL]) T(l, -1, YB + 3, M.IRON);
        for (let l = 0; l <= lenL; l += 2) T(l, depth, YB + 1, M.STEEL_D);
      } else if (style === 'tarp') {
        // Whatever they could tie down.
        for (const l of [0, lenL]) for (const d of [0, depth]) T(l, d, YB + 5, S.post);
        for (let d = 0; d <= depth; d++) if (d % 2) T(lenL >> 1, d, YB + 5, tarp);
      } else if (style === 'clinic') {
        // White canvas, a red cross on the roof where it can be seen from the wall, and somewhere to lie down.
        const mid = lenL >> 1, md = depth >> 1;
        for (let k = -1; k <= 1; k++) { T(mid + k, md, YB + 5, M.AWN_R); T(mid, md + k, YB + 5, M.AWN_R); }
        for (let k = -1; k <= 1; k++) { T(mid + k, depth, YB + 2, M.AWN_R); T(mid, depth, YB + 2 + k, M.AWN_R); }
        for (let l = 0; l <= lenL; l++) for (let d = 0; d <= depth; d++) T(l, d, G0, M.TILE);
        for (const l of [1, lenL - 1]) { T(l, 2, YB, M.PILLOW); T(l, 3, YB, M.MATTRESS); T(l, 4, YB, M.BLANKET_G); }
        T(2, 4, YB, M.IRON); T(2, 4, YB + 1, M.IRON); T(2, 4, YB + 2, M.ALUM);
        T(lenL - 2, 4, YB, M.SHELF); T(lenL - 2, 4, YB + 1, M.ALUM);
      }
      if (style === 'booth') {
        // A roller shutter's housing over the counter, a lit sign board on top, and a steel kerb along the roof.
        for (let l = 0; l <= lenL; l++) { T(l, 0, YB + 5, M.SHUTTER); T(l, depth, YB + 5, M.STEEL_D); }
        for (let l = 2; l <= lenL - 2; l++) T(l, 1, YB + 5, l === 2 || l === lenL - 2 ? M.STEEL_D : sign);
        for (let l = 3; l <= lenL - 3; l += 3) T(l, 1, YB + 6, M.LAMP);
      } else if (style === 'hull') {
        // The boat's own curve over the roof: gunwales along both sides, rising to the keel down the middle.
        const md = depth >> 1;
        for (let l = 0; l <= lenL; l++) for (let d = 1; d < depth; d++) { const k = Math.abs(d - md); if (k <= 1) T(l, d, YB + 5, k ? M.AWN_B : M.WOOD_D); }
        T(0, md, YB + 6, M.WOOD_D); T(lenL, md, YB + 6, M.WOOD_D);
      } else if (style === 'fair') {
        // Pennants on the corner posts.
        for (const l of [0, lenL]) { T(l, 0, YB + 5, S.post); T(l, 0, YB + 6, sd % 2 ? M.PAINT_Y : M.AWN_B); }
      } else if (style === 'supply') {
        // The tent's ridge, a step higher down the middle.
        for (let l = 0; l <= lenL; l++) for (let d = 1; d < depth; d++) T(l, d, YB + 5, M.TENT_G);
      } else if (style === 'farmstand') {
        // A lean-to roof, higher at the back, and a hay bale at each end of the counter.
        for (let l = 0; l <= lenL; l++) for (let d = depth >> 1; d <= depth; d++) T(l, d, YB + 5, d === depth ? M.RUST : M.ROOF_TIN);
        T(1, 1, YB, M.HAY); T(lenL - 1, 1, YB, M.HAY);
      } else if (style === 'medtent') {
        // A red cross on the roof.
        const mid = lenL >> 1, md = depth >> 1;
        for (let k = -1; k <= 1; k++) { T(mid + k, md, YB + 5, M.AWN_R); T(mid, md + k, YB + 5, M.AWN_R); }
      } else if (style === 'fete') {
        // A pitched shingle roof, a board on top with the stall's colour.
        for (let l = 0; l <= lenL; l++) { for (let d = 1; d < depth; d++) T(l, d, YB + 5, S.a); for (let d = 2; d < depth - 1; d++) T(l, d, YB + 6, S.b); }
        for (let l = 2; l <= lenL - 2; l++) T(l, 0, YB + 5, sign);
      }
      // What they are selling, along the back and in the corners.
      const back = depth - 1;
      if (style !== 'clinic') for (let l = 1; l < lenL; l++) {
        const q = h2(l + x0, z0 + 3);
        if (role === 'arms') {
          T(l, back, YB, q % 3 ? M.CONT_G : M.CRATE_OPEN);
          T(l, back, YB + 1, M.STEEL_D);
          T(l, back, YB + 2, l % 2 ? M.IRON : M.STEEL);
        } else if (role === 'junk') {
          const heap = [M.RUST, M.ALUM, M.TIRE, M.CAR_S, M.PAINT_C][q % 5];
          for (let y = 0; y <= q % 3; y++) T(l, back, YB + y, y ? heap : M.RUST);
        } else if (role === 'food') {
          T(l, back, YB, M.CRATE_OPEN);
          T(l, back, YB + 1, [M.TOMATO, M.CORN, M.BRICK_O, M.AWN_G][q % 4]);
        } else if (role === 'builder') {
          const stack = [M.PLANK, M.BLOCK_CONC, M.BRICK_R, M.BLOCK_WOOD][q % 4];
          for (let y = 0; y < 2 + q % 2; y++) T(l, back, YB + y, stack);
        } else if (role === 'mechanic') {
          // Tyres stacked up, oil drums, a bench with an engine half out on it, and the tools hung over it.
          const k = q % 4;
          if (k === 0) for (let y = 0; y < 3; y++) T(l, back, YB + y, M.TIRE);
          else if (k === 1) { T(l, back, YB, [M.AWN_R, M.PAINT_C, M.RUST][q % 3]); T(l, back, YB + 1, [M.AWN_R, M.PAINT_C, M.RUST][q % 3]); }
          else { T(l, back, YB, M.IRON); T(l, back, YB + 1, k === 2 ? M.ALUM : M.STEEL_D); T(l, back, YB + 2, M.PAINT_K); }
        } else if (role === 'medic') {
          T(l, back, YB, M.SHELF);
          T(l, back, YB + 1, l % 2 ? M.TENT_W : M.ALUM);
          T(l, back, YB + 2, M.SHELF);
        } else {
          T(l, back, YB, M.SHELF);
          T(l, back, YB + 1, [M.CRATE_OPEN, M.CONT_O, M.AWN_G, M.TENT_W, M.AWN_B][q % 5]);
          T(l, back, YB + 2, M.SHELF);
        }
      }
      if (style === 'cart') {
        // A stove going in the corner, the flue through the roof, and dinner hanging up where the customers can look at it.
        for (let y = YB + 5; y < YB + 8; y++) T(lenL - 1, back, y, M.IRON);
        T(lenL - 1, back, YB, M.IRON); T(lenL - 1, back, YB + 1, M.FIRE); T(lenL - 1, back, YB + 2, M.IRON); T(lenL - 1, back, YB + 3, M.IRON); T(lenL - 1, back, YB + 4, M.IRON);
        // (Dried cobs, hay-coloured: the corn crop's own block is a plant, and a plant hung from a roof has nothing to hold it.)
        for (let l = 1; l < lenL - 1; l += 2) T(l, 2, YB + 3, [M.BRICK_R, M.HAY, M.BRICK_P][(l + sd) % 3]);
      }
      T(lenL >> 1, 2, YB + 3, M.LAMP);
      // A way in for whoever keeps the stall: a narrow doorway toward the back of one side, a step in front of the stock, out into the
      // gap next door.
      { const l = (sd >> 2) % 2 ? 0 : lenL; for (let y = YB; y < YB + 3; y++) T(l, back - 1, y, 0); }
      // A cot on the floor in front of the shelf at the back, at the far end from that doorway: where the stall keeper sleeps when the
      // shutter is down. (stallBed works out the same place for the game.)
      if (style !== 'clinic' && depth >= 4) { const b = stallBed(p, x0, z0, x1, z1); T(b.pl, depth - 2, YB, M.PILLOW); T(b.ml, depth - 2, YB, M.MATTRESS); T(b.fl, depth - 2, YB, M.MATTRESS); }
      break;
    }
    case 'goods': {
      // Somebody's stock, stacked in a gap in the row.
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const q = h2(x + (p.seed | 0), z);
        if (q % 5 === 0) continue;
        const mat = [M.CRATE_OPEN, M.PLANK, M.CONT_O, M.TIRE, M.SANDBAG, M.RUST][q % 6];
        for (let y = 0; y <= q % 3; y++) put(x, YB + y, z, mat);
      }
      break;
    }
    case 'tent': {
      const col = p.col;
      for (let k = 0; k < 3; k++) {
        box(x0 + k, YB + k, z0, x0 + k, YB + k, z1, col);
        box(x1 - k, YB + k, z0, x1 - k, YB + k, z1, col);
      }
      box(x0 + 3, YB + 3, z0, x1 - 3, YB + 3, z1, col);
      box(x0 + 1, YB, z0, x1 - 1, YB + 2, z0, col);
      // A bed under the ridge, foot at the opening.
      layBed((row, col, y, id) => put(x0 + 3 + col, y, z0 + 1 + row, id), 6, 2, x0 * 7 + z0 * 13);
      if (p.cross) { box(x0 + 3, YB + 3, z0 + 2, x0 + 3, YB + 3, z0 + 4, M.AWN_R); }
      break;
    }
    case 'bunk': {
      for (const [a, b] of [[x0, z1], [x1, z1]]) box(a, YB, b, a, YB + 2, b, M.WOOD_D);
      // Each step of the roof laps the one below it by a block, so the canvas hangs together and not off its corners.
      for (let k = 0; k < 3; k++) { const y0 = YB + 2 + (k ? k : 1); box(x0, y0, z0 + k, x1, YB + 3 + k, z0 + k, p.col); box(x0, y0, z1 - k, x1, YB + 3 + k, z1 - k, p.col); }
      box(x0, YB + 5, z0 + 3, x1, YB + 5, z1 - 3, p.col);
      box(x0, YB, z0, x1, YB + 2, z0, p.col);
      for (let a = x0; a <= x1; a += x1 - x0) box(a, YB, z0, a, YB + 2, z0 + 3, p.col);
      for (let b = x0 + 2; b < x1 - 1; b += 3) layBed((row, col, y, id) => put(b + col, y, z0 + 1 + row, id), 6, 2, b * 7 + z0 * 13);
      if (p.cross) box(cxm - 1, YB + 5, czm, cxm + 1, YB + 5, czm, M.AWN_R);
      break;
    }
    case 'shelter': {
      // Lean-to: a sloped sheet over a row of bedrolls, open along the front.
      // Low against the back wall, rising to a tall open front you can see into.
      // Where it steps up, the higher run starts a block lower too, lapping the run before it, so the sheet is all one piece.
      for (let d = 0; d <= z1 - z0; d++) { const y = YB + 2 + Math.floor(d / 3); box(x0, d && d % 3 === 0 ? y - 1 : y, z0 + d, x1, y, z0 + d, p.col); }
      const frontTop = YB + 1 + Math.floor((z1 - z0) / 3);
      for (let a = x0; a <= x1; a += x1 - x0) { box(a, YB, z0, a, YB + 1, z0, M.WOOD_D); box(a, YB, z1, a, frontTop, z1, M.WOOD_D); }
      box(x0, YB, z0, x1, YB + 1, z0, M.PLANK);
      for (let b = x0 + 2; b < x1 - 1; b += 3) layBed((row, col, y, id) => put(b + col, y, z0 + 1 + row, id), 6, 2, b * 7 + z0 * 13);
      break;
    }
    case 'bigtent': {
      for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) box(a, YB, b, a, YB + 3, b, M.WOOD_D);
      // Each step of the canvas laps the one below by a block (the ridge too), so it hangs together and not off its corners.
      for (let k = 0; k < 5; k++) {
        const lo = YB + 2 + (k ? k : 1), hi = Math.min(YB + 3 + k, YB + 7);
        box(x0 + k, lo, z0, x0 + k, hi, z1, p.col);
        box(x1 - k, lo, z0, x1 - k, hi, z1, p.col);
      }
      box(x0 + 4, YB + 7, z0, x1 - 4, YB + 7, z1, p.col);
      put(cxm, YB + 6, czm, M.LAMP);
      if (p.cross) { box(cxm - 3, YB + 7, czm, cxm + 3, YB + 7, czm, M.AWN_R); box(cxm, YB + 7, czm - 3, cxm, YB + 7, czm + 3, M.AWN_R); for (let z = z0 + 3; z < z1 - 3; z += 4) { layBed((row, col, y, id) => put(x0 + 1 + row, y, z + col, id), 6, 2, z * 7 + x0); layBed((row, col, y, id) => put(x1 - 1 - row, y, z + col, id), 6, 2, z * 11 + x1); } }
      if (p.tables) for (let z = z0 + 3; z < z1 - 2; z += 5) box(x0 + 4, YB, z, x1 - 4, YB, z, M.WOOD);
      break;
    }
    case 'shack':
    case 'hall': {
      // The town hall is plain timber: boards on a dark skirting, log posts at the corners. A shack is whatever it was put together from.
      if (p.t === 'hall') {
        box(x0, YB, z0, x1, YB + 1, z1, M.WOOD_D);
        box(x0, YB + 2, z0, x1, YB + h - 1, z1, M.PLANK);
        for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) box(a, YB, b, a, YB + h - 1, b, M.LOG);
      } else box(x0, YB, z0, x1, YB + h - 1, z1, p.mat);
      box(x0 + 1, YB, z0 + 1, x1 - 1, YB + h - 2, z1 - 1, 0);
      box(x0, YB + h, z0, x1, YB + h, z1, p.roof);
      const cx = (x0 + x1) >> 1;
      box(cx - 1, YB, z1, cx + 1, YB + 2, z1, 0);
      // A window either side of the door, and the same over them upstairs in the ones with a loft.
      if (p.t !== 'hall') for (const [a, b] of flankWins(x0, x1, cx - 1, cx + 1)) { box(a, YB + 1, z1, b, YB + 2, z1, p.lit ? M.WIN_LIT : M.GLASS_K); if (h > 6) box(a, YB + 5, z1, b, YB + 6, z1, p.lit ? M.WIN_LIT : M.GLASS_K); }
      if (p.t === 'hall') {
        // Proper windows, two across and two high, in tinted glass: along the front either side of the door, down both sides, and along the
        // back clear of the clerk's board.
        for (let a = x0 + 3; a + 1 < x1 - 1; a += 6) {
          if (a + 1 < cx - 3 || a > cx + 3) box(a, YB + 2, z1, a + 1, YB + 3, z1, M.GLASS_T);
          if (a + 1 < cx - 6 || a > cx + 6) box(a, YB + 2, z0, a + 1, YB + 3, z0, M.GLASS_T);
        }
        for (let b = z0 + 3; b + 1 < z1 - 1; b += 5) { box(x0, YB + 2, b, x0, YB + 3, b + 1, M.GLASS_T); box(x1, YB + 2, b, x1, YB + 3, b + 1, M.GLASS_T); }
        const lo = Math.max(x0 + 1, cx - 3), hi = Math.min(x1 - 1, cx + 3);
        box(lo, YB + 3, z1 + 1, hi, YB + 3, z1 + 3, M.CANVAS);
        box(lo, YB, z1 + 3, lo, YB + 2, z1 + 3, M.WOOD_D); box(hi, YB, z1 + 3, hi, YB + 2, z1 + 3, M.WOOD_D);
        box(x0 + 2, YB, z0 + 2, x0 + 2, YB + 1, z1 - 2, M.SHELF);
        box(cx - 3, YB, z0 + 3, cx + 3, YB, z0 + 4, M.WOOD);
        // The board behind the clerk, with the day's work pinned to it.
        box(cx - 5, YB + 1, z0 + 1, cx + 5, YB + 3, z0 + 1, M.PLANK);
        for (let a = cx - 4; a <= cx + 4; a += 2) put(a, YB + 2 + (a & 2 ? 1 : 0), z0 + 1, M.TENT_W);
        put(cx, YB + h - 2, (z0 + z1) >> 1, M.LAMP);
        put(x1 - 2, YB, z0 + 2, M.CRATE);
        // The camp's mark, above the door.
        const bm = E[p.emblem] || E.star;
        if (p.emblem) for (let k = 0; k < 7; k++) for (let a = 0; a < 7; a++) {
          if (YB + h + 7 - k < YB + 3) continue;
          put(cx - 3 + a, YB + h + 7 - k, z1, bm[k][a] === '#' ? p.c2 : p.c1);
        }
        if (p.emblem) {
          box(cx - 4, YB + h + 1, z1, cx - 4, YB + h + 7, z1, M.WOOD_D);
          box(cx + 4, YB + h + 1, z1, cx + 4, YB + h + 7, z1, M.WOOD_D);
        }
      } else {
        // Two sleeping spots, a lamp and a shelf: someone's whole life.
        const b1 = cx - 2, b2 = cx + 2;
        for (const b of [b1, b2]) if (b > x0 && b + 1 < x1) layBed((row, col, y, id) => put(b + col, y, z0 + 1 + row, id), 6, 2, b * 7 + z0 * 13);
        put(x1 - 1, YB, z0 + 1, M.WOOD);
        if (p.lit) put(x1 - 1, YB + 1, z0 + 1, M.LAMP);
        if (p.two) box(x0 + 1, YB + 4, z0 + 1, x1 - 1, YB + 4, z1 - 1, M.PLANK);
      }
      break;
    }
    case 'kitchen': {
      for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) box(a, YB, b, a, YB + 3, b, M.WOOD_D);
      box(x0, YB + 4, z0, x1, YB + 4, z1, M.CANVAS);
      box(x0 + 1, YB, z0 + 1, x1 - 1, YB, z0 + 2, M.STONE);
      for (let a = x0 + 2; a < x1 - 1; a += 3) { put(a, YB + 1, z0 + 1, M.FIRE); put(a, YB + 1, z0 + 2, M.IRON); put(a, YB + 2, z0 + 2, M.ALUM); }
      box(x0 + 1, YB, z1 - 1, x1 - 1, YB, z1 - 1, M.WOOD);
      for (let a = x0 + 2; a < x1 - 1; a += 2) put(a, YB + 1, z1 - 1, M.ALUM);
      put(cxm, YB + 3, czm, M.LAMP);
      break;
    }
    case 'workshop': {
      for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) box(a, YB, b, a, YB + 3, b, M.WOOD_D);
      box(x0, YB + 4, z0, x1, YB + 4, z1, M.RUST);
      box(x0, YB, z0, x1, YB + 3, z0, M.PLANK);
      box(x0 + 1, YB, z0 + 1, x1 - 1, YB, z0 + 1, M.WOOD);
      for (let a = x0 + 1; a < x1; a += 2) put(a, YB + 1, z0 + 1, h2(a, p.seed || 0) % 2 ? M.STEEL_D : M.CRATE_OPEN);
      put(cxm, YB + 3, z0 + 1, M.LAMP);
      break;
    }
    case 'garden': {
      box(x0, G0, z0, x1, G0, z1, M.SOIL);
      for (let z = z0 + 1; z < z1; z += 2) for (let x = x0 + 1; x < x1; x++) {
        const k = h2(x, z) % 100;
        put(x, YB, z, M.LEAF2);
        if (k < 60) put(x, YB + 1, z, k < 22 ? (p.kind === 'tomato' ? M.TOMATO : M.CORN) : M.LEAF);
      }
      for (let a = x0; a <= x1; a++) { put(a, YB, z0, M.WOOD_D); put(a, YB, z1, M.WOOD_D); }
      for (let b = z0; b <= z1; b++) { put(x0, YB, b, M.WOOD_D); put(x1, YB, b, M.WOOD_D); }
      break;
    }
    case 'laundry': {
      box(x0, YB, z0 + 1, x0, YB + 4, z0 + 1, M.WOOD_D); box(x1, YB, z0 + 1, x1, YB + 4, z0 + 1, M.WOOD_D);
      const cloth = [M.TENT_W, M.AWN_B, M.AWN_R, M.CANVAS, M.TENT_G];
      for (let a = x0 + 1; a < x1; a++) {
        put(a, YB + 4, z0 + 1, M.IRON);
        if (a % 2) { put(a, YB + 3, z0 + 1, cloth[(a + (p.seed || 0)) % 5]); if (a % 4 === 1) put(a, YB + 2, z0 + 1, cloth[(a + (p.seed || 0)) % 5]); }
      }
      put(x0 + 1, YB, z0 + 3, M.ALUM);
      break;
    }
    case 'well': {
      // A stone curb round a shaft sunk two blocks below the street, lined in the same stone all the way down to the water; a plank
      // roof over it on a post at every corner.
      box(x0, YB - 3, z0, x1, YB, z1, M.STONE);
      box(x0 + 1, YB - 2, z0 + 1, x1 - 1, YB, z1 - 1, 0);
      box(x0 + 1, YB - 2, z0 + 1, x1 - 1, YB - 2, z1 - 1, M.CAR_GLASS);
      // A stone step in one corner of the shaft, so anyone who falls in can climb back out.
      put(x0 + 1, YB - 1, z0 + 1, M.STONE);
      for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) box(a, YB, b, a, YB + 3, b, M.WOOD_D);
      box(x0, YB + 4, z0, x1, YB + 4, z1, M.PLANK);
      break;
    }
    case 'school': {
      for (const [a, b] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) box(a, YB, b, a, YB + 3, b, M.WOOD_D);
      box(x0, YB + 4, z0, x1, YB + 4, z1, M.TENT_B);
      box(x0 + 1, YB + 1, z0, x1 - 1, YB + 3, z0, M.CONT_G);
      for (let a = x0 + 2; a < x1 - 1; a += 3) put(a, YB + 2, z0, M.TENT_W);
      for (let z = z0 + 3; z < z1; z += 2) for (let x = x0 + 1; x < x1; x += 2) put(x, YB, z, M.WOOD);
      break;
    }
    case 'lights': {
      // Bulbs strung between two poles across a street.
      const hz = z1 === z0;
      const a0 = hz ? x0 : z0, a1 = hz ? x1 : z1;
      const pole = (t) => box(hz ? t : x0, YB, hz ? z0 : t, hz ? t : x0, YB + 6, hz ? z0 : t, M.IRON);
      pole(a0); pole(a1);
      // Two of them, either side of the middle, with about as much of the beam between them as there is from each to its pole.
      const mid = (a0 + a1) >> 1, off = Math.round((a1 - a0) / 5);
      for (let t = a0; t <= a1; t++) {
        put(hz ? t : x0, YB + 7, hz ? z0 : t, M.IRON);
        if (Math.abs(t - mid) === off) put(hz ? t : x0, YB + 6, hz ? z0 : t, M.LAMP);
      }
      break;
    }
    case 'crops': {
      box(x0, G0, z0, x1, G0, z1, M.SOIL);
      for (let z = z0; z <= z1; z += 2) for (let x = x0; x <= x1; x++) {
        const k = h2(x, z) % 100;
        const fruit = p.kind === 'tomato' ? M.TOMATO : p.kind === 'corn' ? M.CORN : (h2(x >> 3, z >> 3) % 2 ? M.TOMATO : M.CORN);
        put(x, YB, z, M.LEAF2);
        if (k < 70) put(x, YB + 1, z, k < 26 ? fruit : M.LEAF);
      }
      break;
    }
    case 'greenhouse': {
      box(x0, YB, z0, x1, YB + h - 1, z1, M.GLASS_C);
      box(x0 + 1, YB, z0 + 1, x1 - 1, YB + h - 2, z1 - 1, 0);
      box(x0, YB + h, z0, x1, YB + h, z1, M.GLASS_C);
      for (let a = x0; a <= x1; a += 6) { box(a, YB, z0, a, YB + h, z0, M.IRON); box(a, YB, z1, a, YB + h, z1, M.IRON); box(a, YB + h, z0, a, YB + h, z1, M.IRON); }
      box(cxm - 1, YB, z1, cxm + 1, YB + 2, z1, 0);
      box(x0 + 2, G0, z0 + 2, x1 - 2, G0, z1 - 3, M.SOIL);
      for (let z = z0 + 2; z <= z1 - 3; z += 3) for (let x = x0 + 2; x <= x1 - 2; x += 1) if (h2(x, z) % 3) put(x, YB, z, h2(z, x) % 4 ? M.LEAF : M.TOMATO);
      break;
    }
    case 'windmill': {
      // Four legs leaning in to the top. Where a leg steps in it takes the corner between, so each leg is one length of iron.
      for (let y = 0; y < h; y++) {
        const k = Math.round(2 * (1 - y / h)), was = y ? Math.round(2 * (1 - (y - 1) / h)) : k;
        for (const [sa, sb] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          put(x0 + 2 + sa * k, YB + y, z0 + 2 + sb * k, M.IRON);
          if (was !== k) { put(x0 + 2 + sa * was, YB + y, z0 + 2 + sb * was, M.IRON); put(x0 + 2 + sa * k, YB + y, z0 + 2 + sb * was, M.IRON); }
        }
      }
      // The hub on the front of the head, and the sails: each a stepped line, every block sitting on the one before it.
      const hy = YB + h, cx = x0 + 2, cz = z0 + 1;
      put(cx, hy, cz + 1, M.STEEL_D); put(cx, hy, cz, M.STEEL_D);
      for (let k = 1; k <= 9; k++) for (const [sx, sy] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        put(cx + sx * k, hy + sy * k, cz, M.ALUM); put(cx + sx * k, hy + sy * (k - 1), cz, M.ALUM);
      }
      break;
    }
    case 'tank': {
      // The legs run a block up the side of the tank, so it sits in them: the round of the tank misses the very corners they stand on.
      for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) box(cxm + a, YB, czm + b, cxm + a, YB + h - 6, czm + b, M.IRON);
      for (let y = h - 6; y < h; y++) for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) if (a * a + b * b <= 17) put(cxm + a, YB + y, czm + b, M.TANK);
      for (let y = 0; y < 3; y++) { const q = 3 - y; for (let b = -q; b <= q; b++) for (let a = -q; a <= q; a++) put(cxm + a, YB + h + y, czm + b, M.RUST); }
      break;
    }
    case 'lions':
      for (const a of [x0, x1 - 3]) {
        box(a, YB, z0, a + 3, YB, z1, M.GRANITE);
        box(a + 1, YB + 1, z0, a + 2, YB + 2, z1 - 1, M.LIMESTONE);
        box(a + 1, YB + 2, z1 - 2, a + 2, YB + 3, z1, M.LIMESTONE);
      }
      break;
    case 'mural': {
      const seed = p.seed || 1;
      const cols = [M.AWN_R, M.AWN_B, M.PAINT_Y, M.PAINT_K, M.AWN_G, M.TENT_W];
      for (let a = x0; a <= x1; a++) for (let y = 0; y < h; y++) {
        const band = (Math.floor((a + y * .6) / 4) * 7 + Math.floor(y / 3) * 3 + seed) % cols.length;
        put(a, YB + y, z0, cols[Math.abs(band)]);
      }
      break;
    }
    case 'car':
      car(x0, z0, p.dir || 0, p.kind ?? 0, (x0 * 7 + z0) & 255, YB);
      break;
    case 'humvee':
      box(x0, YB, z0, x1, YB + 1, z1, M.CONT_G);
      put(x0, YB, z0 + 1, M.TIRE); put(x1, YB, z0 + 1, M.TIRE); put(x0, YB, z1 - 1, M.TIRE); put(x1, YB, z1 - 1, M.TIRE);
      box(x0, YB + 2, z0 + 2, x1, YB + 3, z1 - 2, M.CONT_G);
      box(x0 + 1, YB + 3, z0 + 3, x1 - 1, YB + 3, z0 + 3, M.CAR_GLASS);
      box(x0 + 2, YB + 4, z0 + 4, x0 + 2, YB + 5, z0 + 4, M.IRON);
      box(x0 + 2, YB + 5, z0 + 1, x0 + 2, YB + 5, z0 + 4, M.IRON);
      break;
    case 'range':
      for (let a = x0; a <= x1; a += 6) { box(a, YB, z0, a, YB + 3, z0, M.WOOD_D); box(a, YB + 1, z0, a, YB + 2, z0, M.TENT_W); put(a, YB + 2, z0, M.AWN_R); }
      box(x0, YB, z1, x1, YB, z1, M.SANDBAG);
      break;
    case 'graves': {
      const n = p.n || 12;
      const across = Math.max(1, Math.floor(w / 3));
      for (let k = 0; k < n; k++) {
        const a = x0 + 1 + (k % across) * 3, b = z0 + 1 + Math.floor(k / across) * 4;
        if (b + 2 > z1) break;
        box(a, G0, b, a, G0, b + 1, M.SOIL);
        box(a, YB, b, a, YB + 1, b, M.WOOD_D);
        put(a - 1, YB + 1, b, M.WOOD_D); put(a + 1, YB + 1, b, M.WOOD_D);
      }
      break;
    }
    case 'arch':
      box(x0, YB, z0, x0 + 6, YB + h - 1, z1, M.LIMESTONE);
      box(x1 - 6, YB, z0, x1, YB + h - 1, z1, M.LIMESTONE);
      box(x0, YB + 19, z0, x1, YB + h - 1, z1, M.LIMESTONE);
      box(x0 - 1, YB + h - 1, z0 - 1, x1 + 1, YB + h - 1, z1 + 1, M.CASTIRON);
      for (let a = x0 + 7; a < x1 - 6; a++) { const k = Math.abs(a - cxm); put(a, YB + 16 + Math.round(3 - k * k * .05 + .5), z0, M.LIMESTONE); put(a, YB + 16 + Math.round(3 - k * k * .05 + .5), z1, M.LIMESTONE); }
      break;
    case 'crane': {
      // A building site, fenced off, with the crane that is putting it up. Everything stands inside the plot, jib and all, so nothing
      // else gets built under it and no part of it is lost at the plot's edge. Laid out along x: the frame going up under the hook at
      // the west end, the materials in the middle, the tower, and the site office under the counterweight at the east end.
      const top = YB + h - 4, tx = x0 + 31, tz = (z0 + z1) >> 1;
      // Churned ground: gravel, with the dirt showing through where the trucks turn.
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, G0, z, h2(x >> 1, z >> 1) % 3 ? M.GRAVEL : M.DIRT);
      // The fence: steel posts and a rail, with the way in at the middle of the south side.
      for (let x = x0; x <= x1; x++) for (const z of [z0, z1]) {
        if (z === z1 && Math.abs(x - ((x0 + x1) >> 1)) <= 2) continue;
        if ((x - x0) % 4 === 0) put(x, YB, z, M.STEEL_D);
        put(x, YB + 1, z, (x - x0) % 4 === 0 ? M.STEEL_D : M.STEEL);
      }
      for (let z = z0; z <= z1; z++) for (const x of [x0, x1]) { if ((z - z0) % 4 === 0) put(x, YB, z, M.STEEL_D); put(x, YB + 1, z, (z - z0) % 4 === 0 ? M.STEEL_D : M.STEEL); }
      // The frame: concrete columns, the first floor slab poured, the second only begun, and scaffold up the east face.
      const fx0 = x0 + 2, fx1 = x0 + 13, fz0 = z0 + 2, fz1 = z1 - 2;
      for (let x = fx0; x <= fx1; x += 11) for (let z = fz0; z <= fz1; z += 6) box(x, YB, z, x, YB + 8, z, M.CONCRETE);
      for (let x = fx0; x <= fx1; x++) for (let z = fz0; z <= fz1; z++) if (!(x > fx0 + 3 && x < fx0 + 7 && z > fz0 + 4 && z < fz0 + 8)) put(x, YB + 4, z, M.CONCRETE_D);
      box(fx0, YB + 9, fz0, fx0 + 5, YB + 9, fz1, M.CONCRETE_D);
      for (let z = fz0; z <= fz1; z += 3) box(fx1 + 2, YB, z, fx1 + 2, YB + 9, z, M.WOOD_D);
      for (const y of [YB + 4, YB + 9]) box(fx1 + 1, y, fz0, fx1 + 2, y, fz1, M.PLANK);
      // What is waiting to go up: planks, concrete block, rebar, and a heap of sand.
      box(x0 + 17, YB, z0 + 2, x0 + 20, YB + 1, z0 + 4, M.PLANK);
      box(x0 + 17, YB, z1 - 4, x0 + 19, YB + 1, z1 - 2, M.CONCRETE);
      for (const z of [z1 - 4, z1 - 2]) box(x0 + 21, YB, z, x0 + 26, YB, z, M.IRON);
      box(x0 + 22, YB, z0 + 2, x0 + 26, YB, z0 + 5, M.SAND); box(x0 + 23, YB + 1, z0 + 3, x0 + 25, YB + 1, z0 + 4, M.SAND);
      // The tower, braced every five, the cab on top, the jib out over the frame, and the counterweight on the short end.
      for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) box(tx + a, YB, tz + b, tx + a, top - 1, tz + b, M.TAXI);
      for (let y = 4; y < top - YB; y += 5) { box(tx - 2, YB + y, tz - 2, tx + 2, YB + y, tz - 2, M.TAXI); box(tx - 2, YB + y, tz + 2, tx + 2, YB + y, tz + 2, M.TAXI); box(tx - 2, YB + y, tz - 2, tx - 2, YB + y, tz + 2, M.TAXI); box(tx + 2, YB + y, tz - 2, tx + 2, YB + y, tz + 2, M.TAXI); }
      box(tx - 2, top, tz - 3, tx + 2, top + 3, tz + 3, M.TAXI);
      put(tx, top + 2, tz - 3, M.GLASS_T); put(tx + 1, top + 2, tz - 3, M.GLASS_T);
      box(x0 + 3, top + 1, tz, x1, top + 2, tz, M.TAXI);
      box(x1 - 3, top - 2, tz - 1, x1, top, tz + 1, M.CONCRETE_D);
      // The hook, over the frame, with a bundle of steel on it on its way up.
      box(x0 + 8, YB + 12, tz, x0 + 8, top, tz, M.IRON);
      box(x0 + 5, YB + 10, tz - 1, x0 + 11, YB + 11, tz + 1, M.STEEL_D);
      // The site office: a container, under the counterweight, with a light over its door.
      box(x1 - 7, YB, z0 + 2, x1 - 2, YB + 2, z0 + 5, M.CONT_O);
      put(x1 - 5, YB, z0 + 5, 0); put(x1 - 5, YB + 1, z0 + 5, 0); put(x1 - 4, YB + 3, z0 + 5, M.LAMP);
      put(x1 - 3, YB, z1 - 3, M.CRATE); put(x1 - 3, YB + 1, z1 - 3, M.CRATE); put(x1 - 4, YB, z1 - 3, M.CRATE);
      break;
    }
    case 'ferry': {
      for (let y = 0; y < 5; y++) {
        const k = 4 - y;
        box(x0 + k, YB - 5 + y * 2, z0 + k, x1 - k, YB - 4 + y * 2, z1 - k, M.CONT_O);
      }
      box(x0 + 8, YB + 5, z0 + 4, x1 - 8, YB + 8, z1 - 4, M.TENT_W);
      for (let a = x0 + 9; a < x1 - 8; a += 3) { put(a, YB + 7, z0 + 4, M.GLASS_K); put(a, YB + 7, z1 - 4, M.GLASS_K); }
      box(x0 + 18, YB + 9, z0 + 6, x1 - 18, YB + 11, z1 - 6, M.CONT_O);
      box(cxm, YB + 12, czm, cxm, YB + 16, czm, M.IRON);
      put(cxm, YB + 17, czm, M.LAMP);
      break;
    }
    case 'racks':
      for (let a = x0; a <= x1; a += 6) { box(a, YB, z0, a, YB + 3, z0, M.WOOD_D); box(a, YB, z1, a, YB + 3, z1, M.WOOD_D); box(a, YB + 3, z0, a, YB + 3, z1, M.WOOD); for (let b = z0 + 1; b < z1; b += 2) put(a, YB + 2, b, M.ALUM); }
      break;
    case 'smokers':
      for (let a = x0; a + 3 <= x1; a += 7) { box(a, YB, z0, a + 3, YB + 1, z1 - 3, M.IRON); put(a + 1, YB + 2, z0 + 1, M.FIRE); box(a + 3, YB + 2, z0, a + 3, YB + 3, z0, M.IRON); }
      box(x0, YB, z1, x1, YB, z1, M.WOOD);
      break;
    case 'rowhouse': {
      // Laid out like the buildings outside the wall, floor for floor: four clear, one slab, and a stair that goes all the way to the roof.
      // What is different is that people live here. The holes get patched, the windows get boarded, and the roof gets used.
      const face = p.face, hz = face === 'E' || face === 'W';
      const W = (hz ? z1 - z0 : x1 - x0) + 1, D = (hz ? x1 - x0 : z1 - z0) + 1, sd = p.sd, S = ROW_STYLES[p.pal], top = YB + p.floors * 5, seed = p.seed;
      const T = (u, y, v, id) => put(face === 'S' ? x0 + u : face === 'N' ? x1 - u : face === 'E' ? x1 - v : x0 + v, y, face === 'S' ? z1 - v : face === 'N' ? z0 + v : face === 'E' ? z0 + u : z1 - u, id);
      const sa = W - 5, sb = D - 7;   // the corner of the stairwell
      // The windows in even bays centred on the front, the same columns on every floor and on the back; the door under the middle one.
      // bay[u]: which window a column is in, or -1 for wall.
      const { B } = rowBays(W, p.pal, seed), bay = new Int8Array(W).fill(-1), door = p.door, dw = p.dw || 2;
      B.forEach(([s, e], k) => { for (let u = s; u <= e; u++) bay[u] = k; });
      // Stained and patched, in blocks rather than speckle: a sheet of tin here, some planks there, a burn nobody painted over.
      const brick = (u, y, v) => {
        if (S.brut) {
          // Concrete: a fin of the darker pour either side of every window, and the rain's streaks down from the roof in a few places.
          if (bay[u] < 0 && u > 0 && u < W - 1 && (bay[u - 1] >= 0 || bay[u + 1] >= 0)) return S.trim;
          return h2((u >> 1) + seed, 3) % 7 === 0 && y > top - 4 ? M.CONCRETE_D : S.wall;
        }
        const k = h2(((u + v) >> 2) + seed, (y >> 2) * 3) % 41;
        return k === 0 ? M.PLANK : k === 1 ? M.BURNT : S.wall;
      };
      // Most windows still have glass, which is more than can be said for outside. The rest got what was available.
      const pane = (k, fl) => { if (p.wake && fl === p.wake) return M.GLASS_K; const r = h2(k + seed, fl * 5) % 10; if (S.brut) return r < 4 ? M.GLASS_T : M.GLASS_K; return r < 2 ? M.WIN_LIT : r < 4 ? M.BARRICADE : M.GLASS_K; };
      for (let v = sd; v < D; v++) for (let u = 0; u < W; u++) {
        const front = v === sd, back = v === D - 1, side = u === 0 || u === W - 1;
        T(u, G0, v, M.WOOD_FLOOR);
        for (let y = YB; y < top; y++) {
          const rel = y - (YB - 1), lv = rel % 5, fl = (rel / 5) | 0;
          let id = 0;
          if (front || back || side) {
            // Windows two high on every floor alike: a block of wall under the sill, a block over the head.
            const k = bay[u], glaze = k >= 0 && (lv === 2 || lv === 3);
            if (lv === 0) id = S.trim;
            else if (side) id = brick(u, y, v);
            else if (front && fl === 0) {
              const du = u - door;
              if (du >= 0 && du < dw) id = lv <= 3 ? 0 : M.WOOD_D;
              else if (du === -1 || du === dw) id = M.WOOD_D;
              // On the street, the windows that clear the door's frame, some of them barred over.
              else id = glaze && !(B[k][1] >= door - 1 && B[k][0] <= door + dw) ? (h2(k + seed, 7) % 3 === 0 ? M.IRON : pane(k, fl)) : brick(u, y, v);
            } else if (glaze && (front || fl > 0)) id = pane(k, fl);
            else id = brick(u, y, v);
          } else if (u >= sa && u < sa + 4 && v >= sb && v < sb + 6) {
            // The same switchback every building in the city has, without the city's spine wall down the middle. Lane A climbs, up
            // against the side wall, so every step is built into the wall and none of them hangs off the one below by a corner; lane B,
            // on the room side, lands on the next floor, its last step held by a block under the floor it steps up onto.
            const l = u - sa, r = v - sb, laneA = l >= 2;
            const solid = r === 0 ? lv === 0 : r <= 3 ? (laneA ? lv === r : r === 3 ? lv === 4 : lv === 0 || (r === 2 && lv === 4)) : lv === 3;
            if (solid) id = y === top - 1 ? M.ROOF_TAR : M.WOOD_D;
          } else if (lv === 0) id = y === top - 1 ? M.ROOF_TAR : M.WOOD_FLOOR;
          if (id) T(u, y, v, id);
        }
        // Whatever is left of the parapet.
        if ((front || back || side) && (S.brut || h2(u * 5 + seed, v) % 9)) T(u, top, v, S.trim);
      }
      if (S.brut) {
        // A concrete canopy over the door, and on every floor above it a balcony slab with a solid concrete parapet, all down the front.
        for (let u = 0; u < W; u++) T(u, YB + 3, 0, S.trim);
        for (let f = 1; f < p.floors; f++) for (let u = 1; u < W - 1; u++) { T(u, YB + f * 5 - 1, 0, S.trim); T(u, YB + f * 5, 0, S.wall); }
      } else {
      // Out front, a lean-to of tin and tarp over the door, on a couple of poles.
      for (let u = 0; u < W; u++) for (let v = 0; v < sd; v++) T(u, YB + 3, v, seed % 2 ? M.RUST : M.CANVAS);
      for (const u of [0, W - 1]) for (let y = YB; y < YB + 3; y++) T(u, y, 0, M.WOOD_D);
      }
      // Rusted iron balconies down the fronts of the old walk-ups, with someone's washing on them.
      if (S.esc) {
        // Across two windows at one end of the front, a block past them each way.
        const e = B.length >= 2 ? (seed & 2 ? 0 : B.length - 2) : 0, a = B.length ? Math.max(1, B[e][0] - 1) : 1, b = B.length ? Math.min(W - 2, B[Math.min(B.length - 1, e + 1)][1] + 1) : Math.min(W - 2, 5);
        for (let f = 1; f < p.floors; f++) for (let u = a; u <= b; u++) {
          T(u, YB + f * 5 - 1, sd - 1, M.IRON);
        }
      }
      // Inside, where people actually live: the same two proper beds on every floor, feet to the door. On a narrow plot there is room for one.
      const beds = W >= 10 ? [1, 3] : [1], rows = Math.min(6, D - sd - 3);
      for (let f = 0; f < p.floors; f++) {
        const off = f * 5;
        for (const b of beds) layBed((row, col, y, id) => T(b + col, y + off, D - 2 - row, id), rows, 2, seed + b + f * 11);
        if (S.brut) {
          // The Refuge keeps its blocks lit: a row of ceiling lights down every floor, front and back, clear of the stairwell.
          for (let u = 2; u < W - 1; u += 4) for (const v of [sd + 1, D - 3]) if (!(u >= sa - 1 && u < sa + 5 && v >= sb - 1 && v < sb + 7)) T(u, YB + 3 + off, v, M.LAMP);
        } else if (p.lit || f) T(2, YB + 3 + off, sd + 1, M.LAMP);
      }
      // Up top: a chimney, or on a block a steel vent stack.
      for (let y = top; y < top + 2; y++) T(1, y, D - 2, S.brut ? M.STEEL_D : S.wall);
      break;
    }
    case 'commons': stampCommons(p, put); break;
    case 'trailer': case 'stack': case 'lifeboat': case 'stable': case 'hut': case 'bunker': case 'cabin': case 'bus': case 'loft': case 'ambulance': stampHome(p, box, put); break;
    case 'hallchurch': {
      // A timber neighbourhood church that has had a hard few months. It has been a town office ever since. It faces east, onto the square.
      const D = x1 - x0 + 1, Wd = z1 - z0 + 1, mid = Wd >> 1, C = (v, y, u, id) => put(x1 - v, y, z0 + u, id);
      // Plain boards on a dark skirting, all the way up, tower and all.
      const brick = (u, y, v) => (y < YB + 2 ? M.WOOD_D : M.PLANK);
      for (let v = 3; v < D; v++) for (let u = 0; u < Wd; u++) C(v, G0, u, Math.abs(u - mid) <= 2 ? M.WOOD_D : M.WOOD_FLOOR);
      // The walls, with what is left of the windows, and a low tar roof that has been patched more than once.
      // Tall windows down both sides of the nave, two wide, in even bays from the front corner to the back.
      const nave = keepPairs(bays(D - 3, 2, 6, 3).map(([s, e]) => [s + 3, e + 3]), () => false);
      for (let v = 3; v < D; v++) {
        for (const u of [0, Wd - 1]) for (let y = YB; y <= YB + 9; y++) {
          const win = nave.has(v) && y >= YB + 3 && y <= YB + 7;
          C(v, y, u, win ? M.GLASS_T : brick(u, y, v));
        }
        // Timber shingles up to a dark ridge, out a block past the walls at the eaves with a board along the edge.
        for (let k = 0; k <= mid; k++) {
          const tile = k === mid ? M.WOOD_D : M.SHINGLE_R;
          C(v, YB + 10 + k, k, tile);
          C(v, YB + 10 + k, Wd - 1 - k, tile);
        }
        C(v, YB + 9, -1, M.WOOD_D); C(v, YB + 9, Wd, M.WOOD_D);
      }
      // The roof runs a block out past both gables as well, except where the tower stands in front of it.
      for (let k = 0; k <= mid; k++) for (const u of [k, Wd - 1 - k]) {
        const id = k === mid ? M.WOOD_D : M.SHINGLE_R;
        C(D, YB + 10 + k, u, id);
        if (Math.abs(u - mid) > 3) C(2, YB + 10 + k, u, id);
      }
      // The two gable ends.
      for (let u = 0; u < Wd; u++) {
        // Up to just under the roof, so the shingles run right out to the edge over each end.
        const peak = YB + 9 + Math.min(u, Wd - 1 - u);
        for (let y = YB; y <= peak; y++) {
          C(D - 1, y, u, brick(u, y, D - 1));
          const d = Math.abs(u - mid), door = d <= 2 && y <= YB + 5;
          if (!door) C(3, y, u, brick(u, y, 3));
        }
      }
      // One square tower over the door, nothing grand, and a welded cross.
      // One square timber tower over the door: log corners, a dark band under and over the open belfry, and a shingled spire.
      for (let v = 3; v <= 8; v++) for (let u = mid - 3; u <= mid + 3; u++) {
        const edgeV = v === 3 || v === 8, edgeU = Math.abs(u - mid) === 3;
        if (!edgeV && !edgeU) continue;
        const corner = edgeV && edgeU;
        // All the way down to the ground: the way in is through its foot, a doorway front and back.
        for (let y = YB; y <= YB + 22; y++) {
          const open = !corner && y >= YB + 17 && y <= YB + 20 && (edgeV ? Math.abs(u - mid) <= 2 : v >= 4 && v <= 7);
          const door = edgeV && Math.abs(u - mid) <= 2 && y <= YB + 5;
          if (open || door) continue;
          C(v, y, u, corner ? M.LOG : y === YB + 16 || y === YB + 21 ? M.WOOD_D : M.PLANK);
        }
      }
      // Boarded over above the doorway and under the bells, so it is a tower all the way up and not a shell.
      for (let v = 4; v <= 7; v++) for (let u = mid - 2; u <= mid + 2; u++) { C(v, YB + 6, u, M.PLANK); C(v, YB + 16, u, M.PLANK); }
      // The spire: a step in at every course, out a block past the tower at its foot, dark at the very top.
      for (let k = 0; k <= 3; k++) {
        const y = YB + 23 + k, a = k - 1;
        for (let v = 3 + a; v <= 8 - a; v++) for (let u = mid - 3 + a; u <= mid + 3 - a; u++) C(v, y, u, k === 3 ? M.WOOD_D : M.SHINGLE_R);
      }
      for (let y = YB + 27; y <= YB + 31; y++) C(5, y, mid, M.IRON);
      for (const k of [-1, 1]) C(5, YB + 30, mid + k, M.IRON);
      // The yard's colours off the corner, and sandbags either side of the door from the last time.
      for (const a of [mid - 8, mid + 8]) for (let y = YB + 6; y <= YB + 13; y++) C(2, y, a, y > YB + 11 ? p.flag2 : p.flag1);
      for (let u = 0; u < Wd; u++) if (Math.abs(u - mid) > 3) for (let v = 0; v <= 1; v++) { C(v, YB, u, M.SANDBAG); if (h2(u, v) % 2) C(v, YB + 1, u, M.SANDBAG); }
      // Inside: what is left of the pews, a few lamps, and the clerk's table where the altar was with the board behind it.
      for (let v = 11; v <= D - 10; v += 3) for (let u = 3; u <= Wd - 4; u++) if (Math.abs(u - mid) > 2 && h2(u, v) % 5) C(v, YB, u, M.WOOD_D);
      // Each on an iron bracket off the wall, so it stands or falls with the wall it hangs from.
      for (const v of [9, 17, 24]) { C(v, YB + 8, 1, M.IRON); C(v, YB + 8, 2, M.LAMP); C(v, YB + 8, Wd - 2, M.IRON); C(v, YB + 8, Wd - 3, M.LAMP); }
      // Everything people left here for safekeeping, stacked along the walls.
      for (let v = 5; v < D - 8; v++) for (const u of [1, Wd - 2]) {
        const k = h2(v, u) % 7;
        if (k < 2) C(v, YB, u, M.WOOD);
        else if (k === 2) { C(v, YB, u, M.WOOD_D); C(v, YB + 1, u, M.CANVAS); }
      }
      for (let u = mid - 7; u <= mid + 7; u++) if (Math.abs(u - mid) > 5) for (let y = YB; y <= YB + 2; y++) C(D - 2, y, u, M.SHELF);
      for (let v = D - 7; v <= D - 6; v++) for (let u = mid - 3; u <= mid + 3; u++) C(v, YB, u, M.WOOD);
      for (let u = mid - 5; u <= mid + 5; u++) for (let y = YB + 1; y <= YB + 5; y++) C(D - 2, y, u, (u + mid) % 2 && y % 2 ? M.TENT_W : M.PLANK);
      // Up over the board, where the altar used to be: the plain wooden cross that always hung there, two tall coloured windows either
      // side of it in the gable, and the congregation's colours hung between.
      for (let y = YB + 8; y <= YB + 17; y++) C(D - 2, y, mid, M.WOOD_D);
      for (let u = mid - 3; u <= mid + 3; u++) C(D - 2, YB + 14, u, M.WOOD_D);
      for (const u of [mid - 6, mid + 6]) for (let y = YB + 8; y <= YB + 13; y++) C(D - 1, y, u, y === YB + 8 ? M.WOOD_D : M.STAINED);
      for (const u of [mid - 6, mid + 6]) C(D - 1, YB + 14, u, M.WOOD_D);
      for (const s of [-1, 1]) for (let y = YB + 7; y <= YB + 12; y++) for (let k = 2; k <= 3; k++) C(D - 2, y, mid + s * k, y > YB + 10 ? p.flag2 : p.flag1);
      // The beds in the back corners by the door: pillow by the side wall, mattress, blanket.
      const quilts = [M.BLANKET_R, M.BLANKET_B, M.BLANKET_C, M.BLANKET_G];
      [5, 7].forEach((v, i) => {
        C(v, YB, 2, M.PILLOW); C(v, YB, 3, M.MATTRESS); C(v, YB, 4, quilts[i]);
        C(v, YB, Wd - 3, M.PILLOW); C(v, YB, Wd - 4, M.MATTRESS); C(v, YB, Wd - 5, quilts[i + 2]);
      });
      break;
    }
    case 'wreck': {
      car(x0, z0, p.dir, p.kind, (x0 * 7 + z0) & 255);
      break;
    }
    case 'church': {
      box(x0, YB, z0, x1, YB + 10, z1, M.BRICK_R);
      box(x0 + 1, YB, z0 + 1, x1 - 1, YB + 9, z1 - 1, 0);
      for (let k = 0; k < 5; k++) box(x0 + k, YB + 11 + k, z0, x1 - k, YB + 11 + k, z1, M.ROOF_TAR);
      box(cxm - 2, YB, z1, cxm + 2, YB + 4, z1, 0);
      for (let z = z0 + 3; z < z1 - 2; z += 5) { box(x0, YB + 4, z, x0, YB + 7, z + 1, M.STAINED); box(x1, YB + 4, z, x1, YB + 7, z + 1, M.STAINED); }
      box(cxm - 3, YB, z1 - 7, cxm + 3, YB + 22, z1 - 1, M.BRICK_R);
      box(cxm - 2, YB, z1 - 6, cxm + 2, YB + 21, z1 - 2, 0);
      box(cxm - 1, YB + 16, z1 - 7, cxm + 1, YB + 19, z1 - 7, 0);
      box(cxm, YB + 23, z1 - 4, cxm, YB + 28, z1 - 4, M.ALUM);
      box(cxm - 2, YB + 26, z1 - 4, cxm + 2, YB + 26, z1 - 4, M.ALUM);
      for (let z = z0 + 3; z < z1 - 9; z += 3) { box(x0 + 3, YB, z, cxm - 3, YB, z, M.WOOD_D); box(cxm + 3, YB, z, x1 - 3, YB, z, M.WOOD_D); }
      box(cxm - 3, YB, z0 + 1, cxm + 3, YB + 1, z0 + 2, M.WOOD);
      break;
    }
    case 'court': {
      box(x0, G0, z0, x1, G0, z1, M.COURT);
      for (let a = x0; a <= x1; a++) { put(a, G0, z0, M.LINE_W); put(a, G0, z1, M.LINE_W); }
      for (let b = z0; b <= z1; b++) { put(x0, G0, b, M.LINE_W); put(x1, G0, b, M.LINE_W); put(cxm, G0, b, M.LINE_W); }
      for (const [a, s] of [[x0, 1], [x1, -1]]) {
        box(a, YB, czm, a, YB + 4, czm, M.IRON);
        box(a + s, YB + 4, czm - 1, a + s, YB + 5, czm + 1, M.TENT_W);
        put(a + s * 2, YB + 4, czm, M.CAR_R);
      }
      if (p.range) {
        const R = COURT_RANGE;
        // The backstop: one plain wall of poured concrete, five high, and a row of sandbags along its foot.
        const wz = z0 + R.wall[2];
        box(x0 + R.wall[0], YB, wz, x0 + R.wall[1], YB + 4, wz, M.CONCRETE_D);
        box(x0 + R.wall[0], YB, wz + 1, x0 + R.wall[1], YB, wz + 1, M.SANDBAG);
        // The targets: a board three blocks square on a pair of legs, cream with the middle painted red.
        for (const [a, b] of R.targets) {
          const tx = x0 + a, tz = z0 + b;
          for (const lx of [tx - 1, tx + 1]) box(lx, YB, tz, lx, YB + 1, tz, M.WOOD_D);
          box(tx - 1, YB + 2, tz, tx + 1, YB + 4, tz, M.AD_CREAM);
          put(tx, YB + 3, tz, M.AD_RED);
        }
        // The nests: a ring of bags round each shooter, open at the back, a second bag on top here and there, never on the one in the
        // middle of the front, which is where the gun rests.
        for (const [tx] of R.targets) rangeNest(tx, R.line).forEach(([a, b], k) => {
          put(x0 + a, YB, z0 + b, M.SANDBAG);
          if (k !== 1 && h2(x0 + a, z0 + b + 31) % 3) put(x0 + a, YB + 1, z0 + b, M.SANDBAG);
        });
      }
      break;
    }
    case 'keep': {
      box(x0, YB, z0, x1, YB + h - 1, z1, M.GRANITE);
      box(x0 + 2, YB, z0 + 2, x1 - 2, YB + h - 2, z1 - 2, 0);
      box(cxm - 2, YB, z1 - 1, cxm + 2, YB + 5, z1, 0);
      // The town hall, such as it is: a table, a board and a lamp on the ground floor.
      box(cxm - 3, YB, z0 + 6, cxm + 3, YB, z0 + 7, M.WOOD);
      box(cxm - 5, YB + 1, z0 + 2, cxm + 5, YB + 3, z0 + 2, M.PLANK);
      for (let a = cxm - 4; a <= cxm + 4; a += 2) put(a, YB + 2 + (a & 2 ? 1 : 0), z0 + 2, M.TENT_W);
      put(cxm, YB + 6, z0 + 8, M.LAMP);
      for (let y = 8; y < h - 3; y += 8) {
        for (let a = x0 + 4; a < x1 - 2; a += 6) { put(a, YB + y, z0, 0); put(a, YB + y, z1, 0); put(a, YB + y + 1, z0, 0); put(a, YB + y + 1, z1, 0); }
        box(x0 + 2, YB + y - 1, z0 + 2, x1 - 2, YB + y - 1, z1 - 2, M.WOOD_D);
      }
      for (let a = x0; a <= x1; a += 2) { put(a, YB + h, z0, M.GRANITE); put(a, YB + h, z1, M.GRANITE); }
      for (let b = z0; b <= z1; b += 2) { put(x0, YB + h, b, M.GRANITE); put(x1, YB + h, b, M.GRANITE); }
      box(x0 + 1, YB + h - 1, z0 + 1, x1 - 1, YB + h - 1, z1 - 1, M.ROOF_GRAVEL);
      box(cxm, YB + h, z0 + 8, cxm, YB + h + 3, z0 + 8, M.ALUM);
      box(cxm - 5, YB + 7, z1, cxm - 3, YB + 11, z1, M.STAINED);
      box(cxm + 3, YB + 7, z1, cxm + 5, YB + 11, z1, M.STAINED);
      break;
    }
    case 'cloister': {
      for (let a = x0; a <= x1; a += 5) for (const b of [z0, z1]) box(a, YB, b, a, YB + 5, b, M.LIMESTONE);
      for (let b = z0; b <= z1; b += 5) for (const a of [x0, x1]) box(a, YB, b, a, YB + 5, b, M.LIMESTONE);
      for (let a = x0; a <= x1; a++) for (const b of [z0, z1]) put(a, YB + 6, b, M.GRANITE);
      for (let b = z0; b <= z1; b++) for (const a of [x0, x1]) put(a, YB + 6, b, M.GRANITE);
      box(x0 + 8, G0, z0 + 8, x1 - 8, G0, z1 - 8, M.SOIL);
      for (let z = z0 + 8; z <= z1 - 8; z += 2) for (let x = x0 + 8; x <= x1 - 8; x++) if (h2(x, z) % 3) put(x, YB, z, h2(z, x) % 5 ? M.LEAF2 : M.CORN);
      break;
    }
  }
}

// The cot in a stall (see the stall in stampPart): pillow and mattress in front of the back shelf, at the end away from the keeper's
// side door, and where a sleeper's feet go on it (lying back from there the way they face, head on the pillow).
export function stallBed(p, x0, z0, x1, z1) {
  const face = p.face || 'S', hz = face === 'E' || face === 'W', lenL = hz ? z1 - z0 : x1 - x0, depth = hz ? x1 - x0 : z1 - z0;
  const door0 = ((h2(x0, z0) >> 2) % 2) !== 0;   // the side door at l = 0
  // Three blocks long, pillow and two of mattress: a person lying down is taller than two.
  const pl = door0 ? lenL - 1 : 1, ml = door0 ? lenL - 2 : 2, fl = door0 ? lenL - 3 : 3, d = depth - 2;
  const at = (l, dd) => [hz ? (face === 'E' ? x1 - dd : x0 + dd) : x0 + l, hz ? z0 + l : (face === 'S' ? z1 - dd : z0 + dd)];
  const [hx, hz2] = at(pl, d), [mx, mz] = at(ml, d), [fx, fz] = at(fl, d);
  const ux = mx - hx, uz = mz - hz2;   // from the pillow toward the foot
  // In the new settlements (settlements.js) it is a bed two blocks across, the second row of it on the counter's side.
  const [ox, oz] = p.refit ? at(fl, d - 1) : [fx, fz];
  return { pl, ml, fl, x: (fx + ox) / 2 + .5 + ux * .45, z: (fz + oz) / 2 + .5 + uz * .45, yaw: Math.atan2(ux, uz) };
}
