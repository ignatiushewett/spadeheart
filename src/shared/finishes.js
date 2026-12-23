// What is painted on the faces of the new settlements' blocks (see settlements.js): signs, window frames, shelves of stock, counters,
// tables, rugs, bed linen and the boards of the wall. Each takes a canvas, four pixels to a block face, and how big it is.
import { makeRng } from './rng.js';

const letters = {
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3],
  H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7], M: [17, 27, 21, 17, 17], N: [9, 13, 11, 9, 9], O: [2, 5, 5, 5, 2],
  P: [6, 5, 6, 4, 4], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [17, 17, 21, 21, 10], Y: [5, 5, 2, 2, 2],
  Z: [31, 2, 4, 8, 31], 0: [7, 5, 5, 5, 7], 3: [6, 1, 2, 1, 6], 4: [5, 5, 7, 1, 1], 5: [7, 4, 6, 1, 6],
};
const wide = (ch) => (ch === 'M' || ch === 'W' || ch === 'Z' ? 5 : ch === 'N' ? 4 : 3);
const fill = (c, colour, x, y, w, h) => { c.fillStyle = colour; c.fillRect(x, y, w, h); };

// A painted board with a word on it: each letter five high and three wide (an N is four), a pixel between them.
export const board = (word, colour, rail = true) => (c, w, h) => {
  const span = (ch) => (ch === ' ' ? 2 : wide(ch));
  let x = Math.floor((w + 1 - Array.from(word).reduce((sum, ch) => sum + span(ch) + 1, 0)) / 2);
  if (x < 0 || h < 7) throw new Error(`Sign too small for ${word}`);
  fill(c, colour, 0, 0, w, h);
  if (rail) fill(c, '#b7a880', 0, h - 1, w, 1);
  for (const ch of word) {
    const n = span(ch);
    if (ch !== ' ') letters[ch].forEach((bits, y) => { for (let j = 0; j < n; j++) if (bits & (1 << (n - j - 1))) fill(c, '#efe5c9', x + j, y + Math.floor((h - 5) / 2), 1, 1); });
    x += n + 1;
  }
};

// Words put on by hand with a brush: the line wanders a little from letter to letter, the paint thins, and here and there it ran. Through a
// stencil, they stand in line.
function brush(c, words, cx, y, dark, stencil = false) {
  let x = cx - Math.floor(Array.from(words).reduce((sum, ch) => sum + wide(ch) + 1, -1) / 2);
  for (const ch of words) {
    const n = wide(ch), dip = !stencil && (ch.charCodeAt(0) + x) % 4 === 0 ? 1 : 0;
    if (ch !== ' ') letters[ch].forEach((bits, row) => {
      for (let j = 0; j < n; j++) if (bits & (1 << (n - 1 - j))) {
        const worn = !stencil && (x + j + row * 7) % 5 === 0;
        fill(c, dark ? (worn ? '#654535' : '#432e24') : worn ? '#b7aa87' : '#e4d8ae', x + j, y + row + dip, 1, 1);
        if (y > 1 && row === 4 && (x + j) % 7 === 0) fill(c, '#9b896a', x + j, y + 5 + dip, 1, 1);
      }
    });
    x += n + 1;
  }
}
// How many blocks of wall a notice takes up.
export const noticeWidth = (words) => Math.ceil((words.length * 4 + 7) / 4);
export const notice = (words) => (c, w, h) => { fill(c, '#aba68c', 0, 0, w, h); fill(c, '#989780', 0, h - 1, w, 1); brush(c, words, w / 2, 1, true); };
// The state's own, stencilled.
export const order = (words) => (c, w, h) => { fill(c, '#c3bda5', 0, 0, w, h); brush(c, words, w / 2, 1, true, true); };
export const gateName = (words) => (c, w, h) => { fill(c, '#394940', 0, 0, w, h); fill(c, '#2f3933', 0, 4, w, 1); brush(c, words, w / 2, 1, false); };
// The same hand, on a board of any colour: the name over a gate, a hall or a bar.
export const painted = (words, colour) => (c, w, h) => { fill(c, colour, 0, 0, w, h); fill(c, '#00000014', 0, 4, w, 1); brush(c, words, w / 2, 1, false); };

// The concrete along the top of the wall, in long pours of slightly different greys. Both faces of it show the same pours, so the inside
// one is laid the other way round.
export const coping = (seed, inside) => (c, w, h) => {
  const rng = makeRng(seed), greys = ['#96988f', '#999a91', '#97998f', '#989a91', '#95978e'];
  for (let u = 0; u < w;) {
    let span = rng.int(7, 17) * 4;
    if (w - u - span < 24) span = w - u;
    const x = inside ? w - u - span : u;
    fill(c, rng.pick(greys), x, 0, span, h);
    fill(c, '#b7b6a780', x, 0, span, 1);
    u += span;
  }
};
// The boards of the wall, a block deep, their joints staggered from one course to the next, held by bolted uprights: lighter on the inside,
// out of the weather. The uprights are counted from the end by the gate.
export const boards = (seed, inside, gateLast) => (c, w, h) => {
  const rng = makeRng(seed ^ (inside ? 137 : 281));
  const stains = inside ? ['#988365', '#a48b6c', '#af9979', '#9f8d74', '#a28e71'] : ['#645341', '#5d4e3e', '#705b45', '#62503d', '#645647'];
  for (let y = 0; y < h; y += 4) {
    for (let u = 0; u < w;) {
      let span = rng.int(18, 46);
      if (w - u - span < 14) span = w - u;
      fill(c, rng.pick(stains), u, y, span, 4);
      fill(c, '#443a3055', u, y, 1, 4);
      fill(c, '#483a2d44', u, y + 3, span, 1);
      u += span;
    }
  }
  for (let u = gateLast ? w - 5 : 1; u >= 0 && u <= w - 4; u += (gateLast ? -1 : 1) * rng.int(9, 15) * 4) {
    fill(c, '#403b32', u, 0, 4, h);
    fill(c, '#655744', u, 0, 3, h);
    for (const v of [2, 20]) { fill(c, '#383733', u, v, 4, 2); fill(c, '#a49b80', u + 1, v, 1, 1); }
  }
};

// A window frame, in whatever paint its settlement had: gunmetal on the state's concrete, red lead off the boats, barn red, army khaki,
// sage over the logs, the clinic's blue, and old cream against the brick. One picture to a colour, so every window that has it shares it.
const SASHES = { bryant: '#3c4348', battery: '#85543a', wash: '#5e302a', union: '#655b42', sheep: '#454b3a', morning: '#46626f', garvey: '#6b6350' };
const sashes = new Map();
export function sash(town) {
  const ink = SASHES[town] || '#514537';
  if (!sashes.has(ink)) sashes.set(ink, (c, w, h) => {
    for (const x of [0, w / 2 - 1, w / 2, w - 1]) fill(c, ink, x, 0, 1, h);
    for (const y of [0, h / 2 - 1, h / 2, h - 1]) fill(c, ink, 0, y, w, 1);
  });
  return sashes.get(ink);
}

// The colours of a piece of furniture by the trade it is for: its face, panel, rail, edge and shadow.
function palette(kind) {
  if (kind === 'clinic' || kind === 'market') return ['#c1c7ba', '#9caea2', '#697f76', '#d8d9c9', '#52665f'];
  if (kind === 'tools' || kind === 'depot') return ['#939f9e', '#747f80', '#526164', '#b6bcb5', '#41494a'];
  return ['#9f7953', '#855e43', '#624431', '#c2a57a', '#4b392f'];
}

export const cabinetry = (kind) => (c, w, h) => {
  const [base, panel, rail, edge, dark] = palette(kind);
  fill(c, rail, 0, 0, w, h);
  fill(c, edge, 0, 0, w, 1);
  fill(c, dark, 0, h - 1, w, 1);
  const count = Math.max(1, Math.round(w / 9));
  for (let i = 0; i < count; i++) {
    const a = Math.round(i * w / count), b = Math.round((i + 1) * w / count);
    fill(c, base, a + 1, 1, b - a - 2, h - 2);
    fill(c, panel, a + 1, 2, b - a - 2, h - 3);
    fill(c, rail, Math.floor((a + b) / 2) - 1, 1, 2, 1);
    if (h >= 8) fill(c, rail, a, 3, b - a, 1);
  }
};

export const worktop = (kind) => (c, w, h) => {
  const [base, panel, rail, edge] = palette(kind);
  fill(c, base, 0, 0, w, h);
  fill(c, rail, 0, h - 1, w, 1); fill(c, edge, 0, 0, w, 1);
  if (w >= 12) {
    fill(c, panel, 2, 1, 6, h - 2);
    fill(c, '#d0cbb5', 3, 1, 4, h - 2);
    for (let y = 2; y < h - 2; y += 2) fill(c, '#929588', 4, y, 2, 1);
  }
};

// A red carpet runner with a dark edge.
export function runner(c, w, h) { fill(c, '#503633', 0, 0, w, h); fill(c, '#76483d', 1, 1, w - 2, h - 2); }

// Shelves of stock: the goods stand on shared shelf lines and vary in height and spacing.
export const stock = (kind, seed) => (c, w, h) => {
  const medical = kind === 'clinic', books = kind === 'books';
  const goods = medical ? ['#d7ceb0', '#acbdb5', '#64776a', '#c7c7bd'] : ['#99604b', '#64776a', '#d7ceb0', '#bea16c', '#536673'];
  fill(c, medical ? '#797e77' : '#534334', 0, 0, w, h);
  for (let y = 3; y < h; y += 4) {
    fill(c, medical ? '#bfc1b8' : '#886446', 0, y, w, 1);
    for (let x = 1; x < w - 1;) {
      const n = (x * 17 + y * 13 + seed * 5) % 23, width = books ? 1 : 1 + n % 3, height = kind === 'bake' ? 1 : books ? 2 + n % 2 : 1 + n % 3;
      if (x + width >= w) break;
      fill(c, goods[n % goods.length], x, y - height, width, height);
      x += width + (books ? n % 2 : 1);
    }
  }
};

// A rack of hammers.
export function tools(c, w, h) {
  fill(c, '#454946', 0, 0, w, h);
  const count = Math.floor((w - 1) / 5), margin = Math.floor((w - (count * 5 - 1)) / 2);
  for (let i = 0; i < count; i++) { const x = margin + i * 5; fill(c, '#886446', x + 1, 3, 1, h - 5); fill(c, '#a0a49d', x, 2, 4, 2); }
}
// The front of the mechanic's cabinet, the steel of it left bare: three spanners, a hammer and a screwdriver.
export function handTools(c) {
  for (const x of [3, 7, 11]) { fill(c, '#95988e', x, 2, 1, 4); fill(c, '#95988e', x - 1, 1, 3, 2); fill(c, '#555b5e', x, 1, 1, 1); }
  fill(c, '#806648', 18, 2, 1, 4); fill(c, '#939591', 16, 1, 4, 2);
  fill(c, '#858985', 24, 1, 1, 3); fill(c, '#855341', 24, 4, 1, 2);
}

// The shelves behind the bar, with the gaps of a place that is running low.
export function bottles(c, w, h) {
  fill(c, '#36271f', 0, 0, w, h);
  for (const y of [0, 8]) {
    fill(c, '#976941', 0, y + 7, w, 1);
    for (let i = 0; i < 13; i++) {
      if ((y ? [2, 3, 9] : [4, 8, 9]).includes(i)) continue;
      const x = 3 + i * 4, style = (i * 7 + y) % 5, glass = ['#667352', '#a36335', '#587367', '#87532d', '#6b593b'][style];
      fill(c, glass, x + 1, y + 1, 1, 2); fill(c, glass, x, y + 3, 3, 4);
      fill(c, '#b39d71', x + 1, y, 1, 1);
      fill(c, style % 2 ? '#a69b7e' : '#907e5d', x, y + 4, 3, 2);
    }
  }
  for (const x of [0, w - 1]) fill(c, '#775539', x, 0, 1, h);
}

// The bar itself: one lip and one kickboard all the way round it, panels two blocks wide between them, and planks along the top.
export function joinery(c, w, h) {
  fill(c, '#65432e', 0, 0, w, h);
  fill(c, '#98734e', 0, 0, w, 1);
  fill(c, '#845938', 0, 1, w, 1);
  fill(c, '#573c2c', 0, h - 1, w, 1);
  const span = Math.min(w, 8);
  for (let u = 0; u < w; u += span) { fill(c, '#65462f', u + 1, 2, span - 2, 4); fill(c, '#80583c', u + 1, 3, span - 2, 3); fill(c, '#926745', u + 1, 6, span - 2, 1); }
}
export function barTop(c, w) {
  fill(c, '#98734e', 0, 0, w, 4); fill(c, '#976c46', 0, 1, w, 2);
  for (const u of [3, 18, w - 11]) fill(c, '#855b3b', u, 1, 6, 1);
  for (const u of [10, 30, w - 16]) fill(c, '#855b3b', u, 2, 4, 1);
}

// The top of a table in planks, with whatever was left on it: 'clear', 'cards', 'meal', 'map', 'tools' or 'notes'.
export const tabletop = (setting, seed = 0) => (c, W, H) => {
  const across = H > W, w = Math.max(W, H), h = Math.min(W, H);
  const ink = (colour, x, y, a = 1, b = 1) => (across ? fill(c, colour, y, x, b, a) : fill(c, colour, x, y, a, b));
  ink('#936f4e', 0, 0, w, h);
  for (let j = 4; j < h; j += 4) ink('#846347', 0, j, w, 1);
  if (setting === 'clear') return;
  const cream = '#c1b69e', red = '#934634', dark = '#403a32', x = w > 20 ? 3 + seed % (w - 17) : 1, y = (h >> 1) - 3;
  const cup = (a, b) => { ink(cream, a, b, 3, 3); ink(cream, a + 3, b + 1); ink(dark, a + 1, b + 1); };
  if (setting === 'cards') {
    for (const [i, j, colour] of [[0, 0, red], [2, 1, dark], [6, 2, red]]) { ink(cream, x + i, y + j, 3, 4); ink(colour, x + i + 1, y + j + 1, 1, i ? 2 : 1); }
  } else if (setting === 'meal') {
    ink(cream, x + 1, y, 3, 5); ink(cream, x, y + 1, 5, 3);
    ink('#bba87c', x + 1, y + 1, 3, 3); ink('#855036', x + 1, y + 1, 2, 2);
    ink('#6d7743', x + 3, y + 2, 1, 2); ink('#d49752', x + 2, y + 3);
    cup(x + 6, y + 1);
  } else if (setting === 'map') {
    ink('#c6bf99', x, y, 9, 6);
    ink('#929e73', x + 1, y + 1, 3, 2); ink('#929e73', x + 6, y + 3, 3, 2);
    ink('#afa885', x + 4, y, 1, 6); ink('#708889', x + 2, y + 4, 4, 1);
    ink('#708889', x + 5, y + 1, 1, 4); ink(red, x + 7, y + 1);
    ink('#d4a44f', x + 10, y + 1, 1, 4);
  } else if (setting === 'tools') {
    ink('#65503a', x, y + 1, 7, 1); ink('#555955', x, y, 2, 4);
    ink('#ada892', x, y, 2, 1); ink('#b0ada0', x + 4, y + 4, 6, 1);
    ink('#8b4236', x + 4, y + 4, 3, 2);
  } else {
    ink('#4a584e', x, y, 5, 6); ink(cream, x + 1, y, 4, 5);
    for (const j of [1, 3]) ink('#958e79', x + 2, y + j, 2, 1);
    cup(x + 6, y + 2);
  }
};
export function plankEdge(c, w) {
  fill(c, '#765336', 0, 0, w, 4);
  fill(c, '#a98258', 0, 0, w, 1);
  fill(c, '#513b2e', 0, 3, w, 1);
}

// A pew, in the same brown timber as the walls and posts round it and the same on every side: long boards a shade apart, and a rail along
// the top that years of hands have worn a little paler.
export function pew(c, w, h) {
  for (let y = 0; y < h; y++) fill(c, ['#6d543a', '#6b5238', '#6e553b', '#6a5138'][y & 3], 0, y, w, 1);
  fill(c, '#755b3f', 0, 0, w, 1);
}
export function pewSeat(c, w, h) { for (let y = 0; y < h; y++) fill(c, y & 2 ? '#6f563b' : '#71583d', 0, y, w, 1); }

// A kitchen chair at a child's height: a plank seat over four legs and a rail, with the dark in under it.
export function chair(c) { fill(c, '#4a3d31', 0, 0, 4, 4); fill(c, '#8a6a49', 0, 0, 4, 1); for (const x of [0, 3]) fill(c, '#715539', x, 1, 1, 3); fill(c, '#65503a', 1, 2, 2, 1); }
export function chairSeat(c) { fill(c, '#8a6a49', 0, 0, 4, 4); fill(c, '#7d5f41', 0, 2, 4, 1); }

// The school's blackboard: today's letters and yesterday's not quite rubbed out, a sum, and somebody's house. A ledge under it for the chalk.
export const blackboard = (seed) => (c, w, h) => {
  const chalk = '#c9cdbd', faint = '#7f9183';
  fill(c, '#3d5146', 0, 0, w, h); fill(c, '#45594d', 2 + seed % 5, 2, Math.floor(w / 3), 4); fill(c, '#45594d', Math.floor(w / 2), 6, Math.floor(w / 3), 3);
  const word = (text, x, y, colour) => { for (const ch of text) { letters[ch].forEach((bits, row) => { for (let j = 0; j < 3; j++) if (bits & (1 << (2 - j))) fill(c, colour, x + j, y + row, 1, 1); }); x += 4; } };
  const lines = (x, y, a) => { for (let k = 0; k < a; k++) if ((k + y + seed) % 4) fill(c, faint, x + k, y, 1, 1); };
  word(['ABC', 'CAT', 'BUS'][seed % 3], 2, 1, chalk);
  lines(2, 8, 11);
  if (w >= 32) { word(seed % 2 ? '35' : '43', 17, 1, faint); lines(17, 8, 6); }
  // The house: a pitched roof over a square with a door.
  const x = w - 9;
  fill(c, chalk, x + 3, 1, 2, 1);
  for (const [i, y, l] of [[2, 2, 1], [1, 3, 1], [0, 4, 1], [1, 5, 4]]) for (const j of [x + i, x + 7 - i]) fill(c, chalk, j, y, 1, l);
  fill(c, chalk, x + 1, 9, 6, 1); fill(c, faint, x + 3, 7, 2, 2);
  fill(c, '#7a5f42', 0, h - 1, w, 1); fill(c, chalk, 3 + seed % 7, h - 1, 2, 1);
};

// A tray of vegetables, one kind at one end of the counter and one at the other; a steel case with two catches.
export const produce = (red) => (c, w, h) => {
  fill(c, '#684d36', 0, 0, w, h);
  fill(c, red ? '#a86040' : '#a6a267', 1, 0, 2, 2); fill(c, red ? '#a86040' : '#a6a267', 4, 0, 3, 2);
  fill(c, '#af8d62', 0, 2, w, 1);
};
// A roll-up steel door, as on the garages.
export function rollDoor(c, w, h) { fill(c, '#757b78', 0, 0, w, h); for (let y = 1; y < h; y += 2) fill(c, '#58615f', 0, y, w, 1); }
export function steelCase(c, w) { fill(c, '#758073', 0, 0, w, 1); for (const x of [1, 6]) fill(c, '#afa88e', x, 1, 1, 1); }

// What the beds are made up in: a blanket's own colour, and a paler one for the edge of it when it is folded. Old wool and mended cotton.
const COVERS = [
  ['#68776a', '#8f9885'], ['#79574b', '#a1826d'], ['#586875', '#86928f'], ['#85724b', '#a89a73'],
  ['#6f6053', '#978673'], ['#73736c', '#97968b'], ['#566b68', '#85958c'], ['#675660', '#92828a'],
];
// The doctor's are all of a kind.
const WARD = [['#728985', '#98a89f'], ['#7f8e86', '#a0aca0']];
// Pillows, as clean as they can be got: a little yellowed or greyed, and the shade under each.
const PILLOWS = [['#ebe6d5', '#aaa999'], ['#e5dec8', '#a6a18d'], ['#dfdccf', '#a3a297'], ['#e3d8c3', '#a59c89']];

// A made bed, two blocks by four: one row of pillow, then the blanket with the sheet turned down over it, and on some a spare blanket
// folded at the foot, or a corner folded back. seed picks which, and the colours. Its head is at the top of the picture, at the foot of it if reverse, or on the left or the
// right if across.
function bedding(seed, ward) {
  const covers = ward ? WARD : COVERS, own = (seed >>> 3) % covers.length, way = (seed >>> 7) % 6;
  // The spare is never the same colour as the one it lies on.
  return { cover: covers[own][0], way, spare: covers[(own + 1 + (seed >>> 11) % (covers.length - 1)) % covers.length] };
}
export const linen = (seed, reverse = false, across = false, ward = false) => (c) => {
  const stripe = (ink, x, y, w, h) => { const row = reverse ? 16 - y - h : y; if (across) fill(c, ink, row, x, h, w); else fill(c, ink, x, row, w, h); };
  const { cover, way, spare: [spare, edge] } = bedding(seed, ward), [pillow, shade] = PILLOWS[(seed >>> 15) % PILLOWS.length];
  stripe('#b6b5a6', 0, 0, 8, 4);
  stripe(pillow, 1, 0, 6, 3);
  stripe(shade, 1, 3, 6, 1);
  stripe(cover, 0, 4, 8, 12);
  stripe('#c5c3b1', 0, 4, 8, 1);
  if (way < 2) {
    stripe(edge, 0, 11, 8, 1); stripe(spare, 0, 12, 8, 4);
  } else if (way < 4) {
    // The corner folded back, the sheet showing, and the shade along the fold.
    for (let k = 0; k < 4; k++) { stripe('#c5c3b1', 0, 4 + k, 6 - k, 1); stripe('#00000040', 5 - k, 5 + k, 1, 1); }
  }
  for (const side of [0, 7]) stripe('#00000018', side, 4, 1, 12);
};
// The same blanket where it hangs over the sides and the foot, each thing on it carried down from where it is on the top, with the mattress
// left showing under the hem. face: paints one face of it, (x, y, z) the block at its lower left; the bed is a by l from x, z.
const LEFT = { S: 'W', N: 'E', E: 'S', W: 'N' }, FOOT = { S: 'N', N: 'S', E: 'W', W: 'E' };
export function drape(face, x, y, z, a, l, seed, reverse = false, across = false, ward = false) {
  const { cover, way, spare: [spare, edge] } = bedding(seed, ward), head = across ? (reverse ? 'E' : 'W') : reverse ? 'S' : 'N';
  for (const [side, i, j, wide] of [['S', x, z + l - 1, a], ['N', x + a - 1, z, a], ['E', x + a - 1, z + l - 1, l], ['W', x, z, l]]) {
    if (side === head) continue;
    const foot = side === FOOT[head], first = LEFT[side] === head, back = way > 1 && way < 4 && side === (across ? 'N' : 'W');
    face(i, y, j, side, wide, 1, (c, w) => {
      const hang = (ink, from, to, h = 3, top = 0) => fill(c, ink, foot ? 0 : first ? from : w - to, top, foot ? w : to - from, h);
      if (foot) hang(way < 2 ? spare : cover, 0, w);
      else {
        hang('#c5c3b1', 4, back ? 8 : 5, back ? 2 : 3); hang(cover, back ? 8 : 5, w);
        if (way < 2) { hang(edge, 11, 12); hang(spare, 12, w); }
      }
      hang('#00000026', foot ? 0 : back ? 8 : 4, w, 1, 2);
    });
  }
}

// The car: its wheels and hubs, the pillars between its windows, the lamps and plate at either end, and a plain roof.
export function wheel(c) { fill(c, '#202122', 0, 0, 4, 4); fill(c, '#878780', 1, 1, 2, 2); }
export function pillars(c) { fill(c, '#272729', 0, 0, 16, 1); fill(c, '#272729', 7, 0, 2, 4); fill(c, '#272729', 0, 0, 1, 4); fill(c, '#272729', 15, 0, 1, 4); }
export const carEnd = (rear) => (c) => {
  fill(c, '#363639', 0, 3, 12, 1);
  for (const u of [0, 9]) fill(c, rear ? '#f55031' : '#ffedbc', u, 1, 3, 1);
  fill(c, '#ded7b9', 4, 2, 4, 1);
};
export function carRoof(c, w, h) { fill(c, '#666b6e', 0, 0, w, h); }
