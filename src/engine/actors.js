// Instanced humanoid rendering with three LODs. One draw call per LOD covers every zombie,
// survivor and corpse; clothing comes from a per-variant colour row, so no two bodies match.
import { makeRng } from '../shared/rng.js';

const STRIDE = 9; // floats per instance: position and heading, pose, and the person's own look (personLook)
export const SLOT = { SKIN: 0, SHIRT: 1, SHIRT2: 2, PANTS: 3, SHOES: 4, HAIR: 5, HAT: 6, VEST: 7, EYE: 8, MOUTH: 9, GUN: 10, WOOD: 11, BLADE: 12, MIL: 13, PACK: 14, BAND: 15 };
export const HUMAN_VARIANT_START = 192;
// Rows past the fixed ones, dressed while the game runs: a player's own clothes with whatever they have on over them. An instance asks
// for one by its look, packed into the variant above the row (see lookVariant), and is given the row dressed that way.
const DRESS_ROW0 = 336, DRESS_ROWS = 16;
export const LOOK_ARMOR = [null, 'jacket', 'riot', 'tactical'], LOOK_HEAD = [null, 'helmet', 'cap'];
// A player's look as a variant: their own row underneath, then the settlement whose colours they wear (its index + 1, or 0), armour, headgear
// and a pack. Plain numbers, so it goes over the network as it is.
export const lookVariant = (base, camp, armor, head, pack, skin = -1) => base + 512 * (1 + (camp & 15) + 16 * Math.max(0, LOOK_ARMOR.indexOf(armor)) + 64 * Math.max(0, LOOK_HEAD.indexOf(head)) + (pack ? 256 : 0) + 512 * (skin >= 0 && skin < 7 ? skin + 1 : 0));
// heavy, medium and light are armour for the watch, by how far out they work: the pair in front of each gate, the patrols, and the
// people on the gates and walls. Only how they look: what armour actually does is the same for all of them.
export const WARDROBE = { civ: [192, 16], mil: [208, 16], scrap: [224, 8], raider: [232, 8], med: [240, 16], heavy: [256, 16], medium: [272, 16], light: [288, 16], grease: [304, 8], clergy: [312, 4], qz: [316, 8], L_reyes: [324, 1], L_wen: [325, 1], L_okafor: [326, 1], L_whitaker: [327, 1], L_halloran: [328, 1], L_rat: [329, 1], L_brandt: [330, 1], L_loretta: [331, 1], L_finch: [332, 1] };
// Carried weapons, drawn from the actor mesh. The id travels in the instance data.
export const NPC_WEAPON = { pistol: 1, rifle: 2, shotgun: 3, smg: 4, sniper: 5, lmg: 6, crossbow: 7, bat: 8, machete: 9, katana: 10, axe: 11, spear: 12, crowbar: 13, sledge: 14 };
const SCALE = .1;

// Who someone is, apart from what they have on: packed into one number that goes with them to the shader (ACTOR_FS reads it), so the
// same clothes can be worn by any number of different people. Nothing is added to the body: it is the same blocks, coloured differently.
// 0 is nobody in particular: the row's own face and hair.
//   bit 0 set; bit 1 a woman; bits 2-4 hair (0 short, 1 cropped, 2 bald, 3 long, 4 to the jaw, 5 receding); bits 5-6 on a man's face
//   (0 shaved, 1 stubble, 2 a beard); bits 7-10 skin, one of sixteen; bits 11-13 hair colour, one of eight (6 and 7
//   grey); bit 14 glasses, painted round the eyes; bits 15-16 at the collar (0 nothing, 1 a scarf, 2 a bandana); bits 17-19 its colour;
//   bit 21 the skin of the row underneath kept (a player's own). Bits 22-23 are not who they are but what they are carrying right now
//   (0 nothing, 1 a crate of timber, 2 a block of masonry, 3 a sandbag), added on when they are drawn.
export function personLook(seed, o = {}) {
  let s = (seed >>> 0) || 1;
  const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  r(); r(); r();
  const pick = (w) => { let x = r() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) if ((x -= w[i]) <= 0) return i; return w.length - 1; };
  const female = o.female ?? r() < .5, kid = !!o.kid, age = kid ? 0 : r();
  const skin = o.skin ?? Math.floor(r() * 16);
  const dark = (skin >= 8 && skin <= 11) || skin === 15;
  const style = o.style ?? (kid ? pick(female ? [2, 0, 0, 4, 3, 0] : [6, 2, 0, .5, .5, 0])
    : female ? pick([1.2, .3, 0, 4, 3, 0]) : pick([5, 2.4, age > .6 ? 2 : .2, .3, .3, age > .45 ? 1.6 : .2]));
  const face = o.face ?? (female || kid ? 0 : pick([4, 2.6, 2]));
  let hair = age > .93 ? 7 : age > .7 && r() < .45 ? 6 : pick(dark ? [6, 3, 1, .3, 0, 0, 0, 0] : [2.4, 3, 2.6, .8, 1.1, .8, 0, 0]);
  if (o.hair !== undefined) hair = o.hair;
  const neck = o.neck ?? (kid ? 0 : pick([8, 1.1, .9]));
  const neckC = Math.floor(r() * 8);
  const glasses = o.glasses ?? (!kid && r() < (age > .6 ? .24 : .08));
  return 1 | (female ? 2 : 0) | (style << 2) | (face << 5) | (skin << 7) | (hair << 11) | (glasses ? 1 << 14 : 0) | (neck << 15) | (neckC << 17) | (o.keepSkin ? 1 << 21 : 0);
}


function buildMesh(gl, build, instanceCap) {
  const verts = [], idx = [];
  const emit = (a, b, c, d, n, bone, slot) => {
    const base = verts.length / 8;
    for (const p of [a, b, c, d]) verts.push(p[0] * SCALE, p[1] * SCALE, p[2] * SCALE, n[0], n[1], n[2], bone, slot);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // Emits the six faces of a box, greedily merging cells that share a material slot. inset pulls its two x faces in
  // a touch: a limb swings in the plane of its own sides, so at a joint two flush parts would fight for the same pixels.
  const part = (x0, y0, z0, x1, y1, z1, bone, slotFn, inset = 0) => {
    const pull = (p) => [p[0] === x0 ? x0 + inset : p[0] === x1 ? x1 - inset : p[0], p[1], p[2]];
    const face = (nu, nv, cell, corner, n) => {
      const used = new Uint8Array(nu * nv);
      for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
        if (used[u + v * nu]) continue;
        const s = cell(u, v);
        let w = 1;
        while (u + w < nu && !used[u + w + v * nu] && cell(u + w, v) === s) w++;
        let h = 1;
        outer: while (v + h < nv) {
          for (let k = 0; k < w; k++) if (used[u + k + (v + h) * nu] || cell(u + k, v + h) !== s) break outer;
          h++;
        }
        for (let a = 0; a < h; a++) for (let b = 0; b < w; b++) used[u + b + (v + a) * nu] = 1;
        emit(pull(corner(u, v)), pull(corner(u + w, v)), pull(corner(u + w, v + h)), pull(corner(u, v + h)), n, bone, s);
      }
    };
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    // Each corner function winds counter-clockwise seen from outside the box.
    face(dz, dy, (u, v) => slotFn(x1 - 1, y0 + v, z0 + dz - 1 - u, 'x+'), (u, v) => [x1, y0 + v, z0 + dz - u], [1, 0, 0]);
    face(dz, dy, (u, v) => slotFn(x0, y0 + v, z0 + u, 'x-'), (u, v) => [x0, y0 + v, z0 + u], [-1, 0, 0]);
    face(dx, dz, (u, v) => slotFn(x0 + u, y1 - 1, z0 + dz - 1 - v, 'y+'), (u, v) => [x0 + u, y1, z0 + dz - v], [0, 1, 0]);
    face(dx, dz, (u, v) => slotFn(x0 + u, y0, z0 + v, 'y-'), (u, v) => [x0 + u, y0, z0 + v], [0, -1, 0]);
    face(dx, dy, (u, v) => slotFn(x0 + u, y0 + v, z1 - 1, 'z+'), (u, v) => [x0 + u, y0 + v, z1], [0, 0, 1]);
    face(dx, dy, (u, v) => slotFn(x0 + dx - 1 - u, y0 + v, z0, 'z-'), (u, v) => [x0 + dx - u, y0 + v, z0], [0, 0, -1]);
  };
  // A plain box at any size, for small detail that does not sit on the body's voxel grid.
  const box = (x0, y0, z0, x1, y1, z1, bone, slot) => {
    emit([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], bone, slot);
    emit([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], bone, slot);
    emit([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], bone, slot);
    emit([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], bone, slot);
    emit([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], bone, slot);
    emit([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], bone, slot);
  };
  build(part, box);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  const inst = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  gl.bufferData(gl.ARRAY_BUFFER, instanceCap * STRIDE * 4, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, STRIDE * 4, 0);
  gl.vertexAttribDivisor(3, 1);
  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 4, gl.FLOAT, false, STRIDE * 4, 16);
  gl.vertexAttribDivisor(4, 1);
  gl.enableVertexAttribArray(5);
  gl.vertexAttribPointer(5, 1, gl.FLOAT, false, STRIDE * 4, 32);
  gl.vertexAttribDivisor(5, 1);
  gl.bindVertexArray(null);
  return { vao, inst, count: idx.length, data: new Float32Array(instanceCap * STRIDE), n: 0, cap: instanceCap };
}

// Weapons are built around the hand, which sits at y = 11 at the end of the arm. -y runs towards the
// muzzle and +z is up once the arm is raised to aim. Sizes are true to a person three voxels tall, and
// every part sits strictly inside the arm's outline where they meet, so no faces are ever coplanar.
const CX = 5.5;   // the arm's centre line
const gunBox = (box, w, y0, z0, y1, z1, bone, slot) => box(CX - w / 2, y0, z0, CX + w / 2, y1, z1, bone, slot);
const weaponParts = (box) => {
  const W = NPC_WEAPON, B = (id) => 3 + id * 10;
  const G = SLOT.GUN, Wd = SLOT.WOOD, Bl = SLOT.BLADE, Ml = SLOT.MIL;
  const g = (id, w, y0, z0, y1, z1, slot = G) => gunBox(box, w, y0, z0, y1, z1, B(id), slot);
  // Pistol
  g(W.pistol, .7, 7.2, .5, 11.4, 1.5); g(W.pistol, .55, 6.6, .75, 7.2, 1.2); g(W.pistol, .6, 10, -1.1, 11.3, .5);
  // M4: muzzle, barrel, front sight, ribbed handguard, flat-top receiver and rail, rear sight, curved magazine, grip, tube, stock.
  g(W.rifle, .56, -6.2, .62, -5.2, 1.18); g(W.rifle, .36, -5.2, .72, -2, 1.08); g(W.rifle, .3, -2.6, 1.1, -2, 2.35); g(W.rifle, .5, -2.6, .55, -2, 1.1);
  g(W.rifle, 1, -2, .2, 3, 1.5); for (let y = -1.4; y < 3; y += 1.1) g(W.rifle, 1.06, y, .42, y + .4, 1.28, Ml);
  g(W.rifle, 1.1, 3, -.1, 11, 1.55); g(W.rifle, .72, 3, 1.55, 10.2, 1.85, Ml); g(W.rifle, .76, 8.4, 1.85, 9.2, 2.35);
  g(W.rifle, .8, 5.1, -1.7, 7.3, -.1, Ml); g(W.rifle, .76, 4.5, -3.2, 6.7, -1.7, Ml);
  g(W.rifle, .8, 9.3, -2, 10.8, -.1); g(W.rifle, .46, 11, .55, 13.1, 1.05); g(W.rifle, .84, 13.1, -.35, 15.6, 1.4); g(W.rifle, .9, 15.6, -.75, 16, 1.5);
  // Pump shotgun
  g(W.shotgun, .6, -7, .95, 5.2, 1.5); g(W.shotgun, .42, -5.4, .46, 4.8, .9); g(W.shotgun, .84, -2.4, .12, 1.6, 1.02, Wd); g(W.shotgun, .84, 4.8, .1, 10.4, 1.6);
  g(W.shotgun, .7, 9, -1.1, 10.8, .2, Wd); g(W.shotgun, .8, 10.8, -.5, 16, 1.2, Wd);
  // SMG
  g(W.smg, .4, -.6, .85, 3, 1.25); g(W.smg, .9, 3, .15, 11, 1.6); g(W.smg, .6, 6.4, -3.4, 7.6, .15, Ml); g(W.smg, .7, 9.4, -1.5, 10.8, .15); g(W.smg, .3, 11, .95, 14.4, 1.25); g(W.smg, .7, 14.4, -.1, 14.9, 1.3);
  // Scoped rifle
  g(W.sniper, .6, -10, .5, .6, 1.1); g(W.sniper, .8, .6, -.05, 11, 1.1, Wd); g(W.sniper, .84, 11, -.7, 16, .95, Wd); g(W.sniper, .36, 5, 1.1, 5.6, 1.7); g(W.sniper, .36, 8, 1.1, 8.6, 1.7); g(W.sniper, .62, 3.6, 1.7, 9.8, 2.32);
  // M249: heavy barrel, long body, ammunition box, bipod.
  // M249: flash hider, front sight and gas tube, the bipod folded under the barrel, heat shield and carry handle, the square receiver
  // with its raised feed cover and rear sight, the olive ammunition pouch hung under it with the belt going up, pistol grip, stock.
  g(W.lmg, .6, -7.6, .65, 1.4, 1.2); g(W.lmg, .8, -8.2, .55, -7.6, 1.3); g(W.lmg, .25, -6.6, 1.2, -6.2, 2); g(W.lmg, .45, -5.2, .1, 1.4, .55);
  box(CX - .5, -5.6, -.25, CX - .25, -.4, .05, B(W.lmg), G); box(CX + .25, -5.6, -.25, CX + .5, -.4, .05, B(W.lmg), G);
  g(W.lmg, .7, -3, 1.2, 1.4, 1.45); g(W.lmg, .3, -1.6, 1.8, -1.2, 2.7); g(W.lmg, .3, .6, 1.8, 1, 2.7); g(W.lmg, .3, -1.6, 2.7, 1, 2.95);
  g(W.lmg, 1.1, -.6, -.6, 2.6, .65); g(W.lmg, 1.3, 1.4, -.05, 10.6, 1.8); g(W.lmg, 1.34, 2.6, 1.8, 8, 2.25); g(W.lmg, .5, 8.2, 1.8, 8.8, 2.4);
  g(W.lmg, 1.4, 4.8, -3, 9, -.05, Ml); box(CX - .85, 5.5, -.6, CX - .66, 8.5, 1.2, B(W.lmg), Bl);
  g(W.lmg, .8, 9.6, -1.5, 10.9, -.05); g(W.lmg, .9, 10.6, .1, 16, 1.4); g(W.lmg, .8, 12.4, -.6, 15.6, .1); g(W.lmg, 1, 16, -.7, 16.4, 1.6);
  // Crossbow
  g(W.crossbow, .7, -.5, .4, 13, 1.2, Wd); box(1.6, .2, .6, 9.4, .8, 1, B(W.crossbow), Bl); g(W.crossbow, .5, 10, -.8, 11.4, .4, Wd);
  // Hand weapons
  g(W.bat, .9, -1, .1, 8, 1, Wd); g(W.bat, .6, 8, .2, 12.6, .85, Wd);
  g(W.machete, .16, .5, -.1, 10.2, 1.2, Bl); g(W.machete, .5, 10.2, .2, 12.8, .9, Wd);
  g(W.katana, .16, -2.5, .2, 9.6, .8, Bl); g(W.katana, .8, 9.6, -.1, 10, 1.1); g(W.katana, .46, 10, .25, 13, .75);
  g(W.axe, .46, -.6, .3, 13.6, .8, Wd); g(W.axe, .62, -.5, .1, 2, 1, G); g(W.axe, .42, -.3, -1.1, 2.2, .1, G); g(W.axe, .26, -.75, -2.3, 2.75, -1.1, Bl);
  g(W.axe, .36, .1, 1, 1.4, 1.9, G); g(W.axe, .22, .4, 1.9, 1.1, 2.6, G);
  g(W.spear, .36, -9, .35, 16, .71, Wd); g(W.spear, .2, -12.5, .2, -9, .86, Bl);
  g(W.crowbar, .3, -.4, .32, 12.6, .64); g(W.crowbar, .3, -1, -.74, -.4, .64); g(W.crowbar, .3, -.4, -.74, .7, -.34); g(W.crowbar, .26, 12.6, .36, 13.5, .6);
  g(W.sledge, .5, .9, .3, 13.4, .85, Wd); g(W.sledge, .58, 11.6, .26, 13.4, .89, G); g(W.sledge, 1.3, -1.4, -.95, .9, 2.1, G); g(W.sledge, 1.36, -1.5, -.6, -1.4, 1.75, Bl);
};

// Carried in both arms in front of the chest, shown by the carry bits of the look (ACTOR_VS poses the arms round it): a full block,
// a crate of timber or a block of masonry, the size of the ones the world is built from; or a sandbag. Coloured in ACTOR_FS (slot 19).
const carried = (box) => {
  box(-5, 10.6, 2.5, 5, 20.6, 12.5, 160, 19);
  box(-3.4, 14.5, 3.4, 3.4, 18.5, 8.4, 170, 19);
};

// A guitar, for the few who play one sat down. ACTOR_VS shows it only in state 5.25 and tilts it into the lap, its waist on the right
// thigh and the neck up and forward to the left. Built flat along +x round (-3, 15.4, 3), the point it turns about: a dark body
// with a spruce top, a black soundhole, a bridge and a fretboard, the neck and headstock with three pegs a side. About a metre long at
// this scale. Slots 20-22 are coloured in ACTOR_FS.
const guitar = (box, mid) => {
  const b = (x0, y0, z0, x1, y1, z1, slot) => box(-3 + x0, 15.4 + y0, 3 + z0, -3 + x1, 15.4 + y1, 3 + z1, 180, slot);
  if (mid) {
    for (const [x0, y, x1] of [[-3.6, 2.9, -.3], [-.3, 2.3, 3.3]]) { b(x0, -y, 0, x1, y, 1.45, 21); b(x0, -y, 1.45, x1, y, 1.6, 20); }
    b(.1, -.6, 1.5, 1.2, .6, 1.64, 22); b(3.3, -.5, .65, 13, .5, 1.75, 21);
    return;
  }
  // The outline, lower bout to upper, each piece a dark body with the top on it.
  for (const [x0, y, x1] of [[-3.4, 3, -.3], [-3.8, 2, -3.4], [-.3, 2.2, 1.1], [1.1, 2.5, 3.3]]) { b(x0, -y, 0, x1, y, 1.45, 21); b(x0, -y, 1.45, x1, y, 1.6, 20); }
  b(-.05, -.65, 1.5, 1.25, .65, 1.64, 22);          // soundhole
  b(-2.5, -1.3, 1.5, -2, 1.3, 1.75, 21);            // bridge
  b(1.6, -.5, 1.5, 10.8, .5, 1.78, 22);             // fretboard, out over the top as far as the soundhole
  b(3.3, -.5, .1, 4, .5, 1.5, 21); b(4, -.45, .65, 10.8, .45, 1.5, 21);   // heel and neck
  b(10.8, -.7, .9, 13, .7, 1.4, 21);                // headstock
  for (const x of [11.3, 11.95, 12.6]) { b(x - .17, .7, 1, x + .17, 1.05, 1.3, SLOT.GUN); b(x - .17, -1.05, 1, x + .17, -.7, 1.3, SLOT.GUN); }
};

// Same weapons, coarser, for the middle distance.
const weaponPartsMid = (box) => {
  const W = NPC_WEAPON, B = (id) => 3 + id * 10;
  const G = SLOT.GUN, Wd = SLOT.WOOD, Bl = SLOT.BLADE, Ml = SLOT.MIL;
  const g = (id, w, y0, z0, y1, z1, slot = G) => gunBox(box, w, y0, z0, y1, z1, B(id), slot);
  g(W.pistol, .8, 7, .3, 11.4, 1.6);
  g(W.rifle, .6, -6, .6, -2, 1.2); g(W.rifle, 1.1, -2, -.1, 11, 1.8); g(W.rifle, .9, 5, -3, 7, -.1); g(W.rifle, .9, 11, -.3, 16, 1.4);
  g(W.shotgun, .6, -7, .5, 5, 1.4); g(W.shotgun, .9, 5, -.2, 16, 1.5, Wd);
  g(W.smg, 1, 0, .1, 11, 1.7); g(W.smg, .7, 6, -3.2, 8, .1);
  g(W.sniper, .6, -10, .5, 1, 1.1); g(W.sniper, .9, 1, -.3, 16, 1.2, Wd); g(W.sniper, .7, 4, 1.2, 10, 2.2);
  g(W.lmg, .8, -8.2, .55, 2, 1.3); g(W.lmg, 1.3, 2, -.1, 16, 1.8); g(W.lmg, 1.34, 2.6, 1.8, 8, 2.3); g(W.lmg, 1.4, 5, -2.8, 9, -.1, Ml); g(W.lmg, .3, -1.6, 1.8, 1, 2.9);
  g(W.crossbow, .8, 0, .3, 13, 1.3, Wd); box(1.6, .2, .5, 9.4, 1, 1.1, B(W.crossbow), Wd);
  g(W.bat, 1, -1, 0, 12.6, 1, Wd);
  g(W.machete, .4, .5, -.1, 12.8, 1.2, Bl);
  g(W.katana, .4, -2.5, .1, 13, .9, Bl);
  g(W.axe, .5, -.6, .25, 13.6, .85, Wd); g(W.axe, .5, -.75, -1.1, 2.75, .25, G); g(W.axe, .5, -.75, -2.3, 2.75, -1.1, Bl); g(W.axe, .4, .1, .85, 1.4, 2.5, G);
  g(W.spear, .5, -12.5, .2, 16, .8, Wd);
  g(W.crowbar, .4, -1, .3, 13.5, .7); g(W.crowbar, .4, -1, -.7, -.4, .3); g(W.crowbar, .4, -.4, -.7, .8, -.3);
  g(W.sledge, .6, .9, .25, 13.4, .9, Wd); g(W.sledge, 1.3, -1.4, -.95, .9, 2.1, G);
};

const bodyDetail = (part, box) => {
  const legSlot = (x, y) => (y < 2 ? SLOT.SHOES : SLOT.PANTS);
  // Up close, limbs have a joint in the middle. Bones 7 and 8 are the shins, bone 9 a forearm.
  part(-4, 0, -2, 0, 6, 2, 7, legSlot, .26); part(-4, 6, -2, 0, 12, 2, 4, legSlot, .13);
  part(0, 0, -2, 4, 6, 2, 8, legSlot, .26); part(0, 6, -2, 4, 12, 2, 5, legSlot, .13);
  part(-4, 12, -2, 4, 21, 2, 0, (x, y, z, f) => {
    if (y === 12) return SLOT.PANTS;
    if (f === 'z+' && x >= -1 && x <= 0 && y >= 14) return SLOT.SHIRT2;
    if (f === 'z+' && y === 20 && (x < -2 || x > 1)) return SLOT.SHIRT2;
    if ((x === -4 || x === 3) && y > 13) return SLOT.VEST;
    if ((f === 'z+' || f === 'z-') && (x <= -3 || x >= 2) && y >= 13) return SLOT.VEST;
    return SLOT.SHIRT;
  });
  const armSlot = (x, y) => (y >= 16 ? SLOT.SHIRT : SLOT.SKIN);
  part(-7, 11, -1, -4, 16, 2, 9, armSlot, .13); part(-7, 16, -1, -4, 21, 2, 2, armSlot);
  part(4, 11, -1, 7, 16, 2, 9, armSlot, .13); part(4, 16, -1, 7, 21, 2, 3, armSlot);
  part(-3, 21, -3, 3, 28, 3, 1, (x, y, z, f) => {
    if (y >= 26 || f === 'z-' || (y >= 24 && (x === -3 || x === 2) && f !== 'z+')) return SLOT.HAIR;
    if (f === 'z+') {
      if (y === 24 && (x === -2 || x === 1)) return SLOT.EYE;
      if (y === 22 && x >= -1 && x <= 0) return SLOT.MOUTH;
    }
    return SLOT.SKIN;
  });
  part(-4, 28, -4, 4, 29, 5, 6, () => SLOT.HAT);
  part(-3, 29, -3, 3, 30, 3, 6, () => SLOT.HAT);
  // A helmet, for the armoured watch: a shell down over the top and sides of the head, eyes clear. On the hat's bone (6), marked as
  // 'weapon' 15 so the shader shows it only on rows with the helmet flag, which hides the cap.
  part(-4, 25, -4, 4, 29, 4, 156, () => SLOT.HAT);
  part(-3, 29, -3, 3, 30, 3, 156, () => SLOT.HAT);
  part(-3, 13, -4, 3, 20, -2, 0, () => SLOT.PACK);
  // Long sleeves, for rows that have them (flag 2): over each forearm down to the wrist, just proud of it, and up past the elbow so
  // the end of the forearm never shows bare when it bends.
  box(-7.14, 12.4, -1.14, -3.86, 16.4, 2.14, 159, SLOT.SHIRT);
  box(3.86, 12.4, -1.14, 7.14, 16.4, 2.14, 159, SLOT.SHIRT);
  // A faction armband on each sleeve, just proud of the arm on every side so it never z-fights.
  box(-7.2, 17, -1.2, -3.8, 19, 2.2, 2, SLOT.BAND);
  box(3.8, 17, -1.2, 7.2, 19, 2.2, 3, SLOT.BAND);
  box(-4.6, 16.1, -.9, -3.5, 20.9, 1.9, 2, SLOT.SHIRT); box(3.5, 16.1, -.9, 4.6, 20.9, 1.9, 3, SLOT.SHIRT);
  box(-6.8, 15.1, -.85, -4.2, 16.6, 1.85, 2, SLOT.SHIRT); box(4.2, 15.1, -.85, 6.8, 16.6, 1.85, 3, SLOT.SHIRT);
  carried(box);
  guitar(box);
  weaponParts(box);
};

// What makes someone recognisable lasts as long as the body does: hair, hat, face, sleeves, boots and whatever they have on over their shirt.
const headSlot = (x, y, z, f) => {
  if (y >= 26 || f === 'z-' || (y >= 24 && (x === -3 || x === 2) && f !== 'z+')) return SLOT.HAIR;
  if (f === 'z+') {
    if (y === 24 && (x === -2 || x === 1)) return SLOT.EYE;
    if (y === 22 && x >= -1 && x <= 0) return SLOT.MOUTH;
  }
  return SLOT.SKIN;
};

const bodyMid = (part, box) => {
  const legSlot = (x, y) => (y < 2 ? SLOT.SHOES : SLOT.PANTS);
  part(-4, 0, -2, 0, 12, 2, 4, legSlot, .13);
  part(0, 0, -2, 4, 12, 2, 5, legSlot, .13);
  part(-4, 12, -2, 4, 21, 2, 0, (x, y) => (y === 12 ? SLOT.PANTS : x === -4 || x === 3 ? SLOT.VEST : SLOT.SHIRT));
  const armSlot = (x, y) => (y >= 16 ? SLOT.SHIRT : SLOT.SKIN);
  part(-7, 11, -1, -4, 21, 2, 2, armSlot);
  part(4, 11, -1, 7, 21, 2, 3, armSlot);
  part(-3, 21, -3, 3, 28, 3, 1, headSlot);
  part(-4, 28, -4, 4, 29, 5, 6, () => SLOT.HAT);
  part(-3, 29, -3, 3, 30, 3, 6, () => SLOT.HAT);
  // A helmet, for the armoured watch: a shell down over the top and sides of the head, eyes clear. On the hat's bone (6), marked as
  // 'weapon' 15 so the shader shows it only on rows with the helmet flag, which hides the cap.
  part(-4, 25, -4, 4, 29, 4, 156, () => SLOT.HAT);
  part(-3, 29, -3, 3, 30, 3, 156, () => SLOT.HAT);
  part(-3, 13, -4, 3, 20, -2, 0, () => SLOT.PACK);
  box(-7.2, 16, -1.2, -3.8, 19, 2.2, 2, SLOT.BAND);
  box(3.8, 16, -1.2, 7.2, 19, 2.2, 3, SLOT.BAND);
  box(-4.6, 16.1, -.9, -3.5, 20.9, 1.9, 2, SLOT.SHIRT); box(3.5, 16.1, -.9, 4.6, 20.9, 1.9, 3, SLOT.SHIRT);
  carried(box);
  guitar(box, true);
  weaponPartsMid(box);
};

const bodyFar = (part) => {
  part(-4, 0, -2, 4, 12, 2, 0, (x, y) => (y < 2 ? SLOT.SHOES : SLOT.PANTS));
  part(-6, 12, -2, 6, 21, 2, 0, () => SLOT.SHIRT);
  part(-3, 21, -3, 3, 28, 3, 0, (x, y, z, f) => (y >= 26 || f === 'z-' ? SLOT.HAIR : SLOT.SKIN));
  part(-4, 28, -4, 4, 30, 5, 0, () => SLOT.HAT);
};

// A camp dog, about knee high, nose to +z. Its coat is a survivor row's skin colour with the hair colour for the saddle, ears and tail,
// which gives tan, brown, black and grizzled dogs out of the same palette. Bones: 0 body, 1 head, 2-5 legs (front left, front right,
// back left, back right), 6 tail. The actor shader poses it when the instance has the dog bit set.
const dogBody = (part, box) => {
  const coat = () => SLOT.SKIN, dark = () => SLOT.HAIR;
  part(-2, 4, -5, 2, 8, 5, 0, (x, y, z, f) => (y === 7 && f !== 'y-' && z >= -3 && z <= 2 && (f === 'y+' || x === -2 || x === 1)) || (f === 'y+' && z >= -3 && z <= 2) ? SLOT.HAIR : SLOT.SKIN);
  part(-2, 0, 2, 0, 4, 4, 2, (x, y) => (y === 0 ? SLOT.HAIR : SLOT.SKIN), .13);
  part(0, 0, 2, 2, 4, 4, 3, (x, y) => (y === 0 ? SLOT.HAIR : SLOT.SKIN), .13);
  part(-2, 0, -4, 0, 4, -2, 4, (x, y) => (y === 0 ? SLOT.HAIR : SLOT.SKIN), .13);
  part(0, 0, -4, 2, 4, -2, 5, (x, y) => (y === 0 ? SLOT.HAIR : SLOT.SKIN), .13);
  part(-2, 6, 4, 2, 10, 8, 1, (x, y, z, f) => {
    if (f === 'z+' && y === 8 && (x === -2 || x === 1)) return SLOT.EYE;
    if (f === 'y+' || (y === 9 && f !== 'z+')) return SLOT.HAIR;
    return SLOT.SKIN;
  });
  part(-1, 6, 8, 1, 8, 11, 1, (x, y, z, f) => (f === 'z+' && y === 7 ? SLOT.EYE : f === 'y-' ? SLOT.MOUTH : SLOT.SKIN));
  part(-2, 10, 5, -1, 12, 6, 1, dark);
  part(1, 10, 5, 2, 12, 6, 1, dark);
  box(-.5, 7, -8.2, .5, 8.2, -4.9, 6, SLOT.HAIR);
  void coat;
};

// One row per variant. Rows below HUMAN_VARIANT_START are infected.
function buildVariantTexture(gl) {
  const W = 16, H = 336, HT = DRESS_ROW0 + DRESS_ROWS;
  const tex = new Uint8Array(W * HT * 4);
  const rng = makeRng(90210);
  const SKINS = [[230, 190, 160], [200, 150, 115], [150, 100, 70], [100, 68, 48], [70, 48, 36]];
  const TEES = [[150, 40, 40], [40, 70, 130], [60, 110, 70], [190, 180, 160], [70, 70, 80], [170, 120, 50], [120, 60, 120], [30, 30, 34]];
  const JEANS = [[50, 65, 95], [40, 50, 70], [70, 70, 75], [110, 95, 75], [30, 30, 34]];
  const HAIR = [[30, 22, 16], [70, 45, 25], [140, 110, 60], [90, 90, 92], [20, 20, 22], [120, 50, 25]];
  const SHOES = [[25, 22, 20], [90, 70, 50], [190, 190, 190], [40, 40, 46]];
  const OUTFITS = [
    (o) => { o.shirt = rng.pick(TEES); o.pants = rng.pick(JEANS); o.vest = o.shirt; o.shirt2 = o.shirt; },        // casual
    (o) => { o.shirt = rng.pick(TEES); o.pants = rng.pick(JEANS); o.vest = o.shirt; o.shirt2 = o.shirt; },
    (o) => { const s = [[58, 60, 68], [30, 34, 44], [80, 76, 70]][rng.int(0, 2)]; o.vest = s; o.shirt = s; o.shirt2 = [200, 200, 195]; o.pants = s; o.shoes = [20, 18, 16]; },   // office suit
    (o) => { const h = rng.pick(TEES); o.shirt = h; o.vest = h; o.shirt2 = h.map((v) => v * .7); o.pants = rng.pick(JEANS); o.hair = h; },    // hoodie
    (o) => { o.shirt = [90, 90, 96]; o.vest = [215, 190, 30]; o.shirt2 = [230, 120, 20]; o.pants = [70, 60, 45]; o.hat = [220, 200, 40]; o.flags = 1; o.shoes = [90, 60, 30]; },   // construction
    (o) => { o.shirt = [30, 40, 66]; o.vest = [24, 30, 50]; o.shirt2 = [20, 24, 36]; o.pants = [22, 26, 42]; o.hat = [20, 24, 40]; o.flags = 1; },    // NYPD
    (o) => { const s = rng.pick([[80, 150, 150], [90, 130, 170], [210, 210, 215]]); o.shirt = s; o.vest = s; o.shirt2 = s; o.pants = s; o.shoes = [200, 200, 200]; },  // scrubs
    (o) => { o.shirt = [205, 205, 200]; o.vest = [205, 205, 200]; o.shirt2 = [90, 90, 90]; o.pants = [60, 60, 66]; o.hat = [220, 220, 215]; o.flags = (rng() < .6) ? 1 : 0; },     // chef
    (o) => { o.shirt = [120, 100, 50]; o.vest = [200, 180, 40]; o.shirt2 = [150, 130, 60]; o.pants = [90, 75, 40]; o.hat = [150, 110, 30]; o.flags = 1; o.shoes = [20, 20, 20]; },  // firefighter
    (o) => { const s = rng.pick([[200, 40, 50], [40, 90, 180], [230, 230, 230], [240, 150, 40]]); o.shirt = s; o.vest = s; o.shirt2 = s; o.pants = rng() < .6 ? o.skin : [40, 40, 44]; o.shoes = [230, 230, 230]; },   // runner
    (o) => { o.shirt = [225, 225, 215]; o.vest = [225, 225, 215]; o.shirt2 = [200, 40, 50]; o.pants = [110, 95, 75]; o.hat = rng.pick(TEES); o.flags = rng() < .5 ? 1 : 0; o.shoes = [220, 220, 220]; },    // tourist
    (o) => { const s = rng.pick([[150, 50, 90], [60, 60, 130], [40, 40, 40], [200, 170, 60]]); o.shirt = s; o.vest = s; o.shirt2 = s; o.pants = s; o.shoes = [30, 20, 20]; }, // dress
    (o) => { o.shirt = [76, 84, 54]; o.vest = [60, 66, 44]; o.shirt2 = [50, 56, 36]; o.pants = [70, 76, 50]; o.hat = [62, 68, 44]; o.flags = 1; o.shoes = [30, 26, 22]; },    // national guard
    (o) => { o.shirt = [80, 60, 44]; o.vest = [54, 50, 44]; o.shirt2 = [100, 90, 70]; o.pants = [60, 54, 44]; },  // layered, street
  ];
  // The infected, dressed by their own draw of the dice (so the people behind the walls look just as they always have). Mostly what
  // people had on when it happened, in every colour and none of them quite the same: a uniform or a hard hat now and then, never so
  // often that the same one keeps turning up. Then six weeks of weather and worse on all of it.
  const zr = makeRng(31337);
  const ZTEES = [...TEES, [96, 40, 36], [50, 56, 90], [86, 96, 60], [150, 140, 120], [110, 104, 96], [140, 96, 60], [90, 60, 90], [60, 90, 100], [176, 70, 60], [200, 200, 190], [44, 52, 40], [120, 110, 70]];
  const ZJEANS = [...JEANS, [60, 56, 50], [86, 80, 66], [36, 40, 52], [96, 92, 86], [52, 44, 36], [120, 110, 92]];
  const ZCOATS = [[70, 60, 48], [44, 46, 52], [96, 84, 62], [60, 66, 50], [110, 50, 40], [40, 54, 76], [28, 28, 30], [130, 120, 100]];
  const pickZ = (a) => a[Math.floor(zr() * a.length)];
  // A colour, a little off from every other one like it: lighter or darker, warmer or cooler.
  const jit = (c, a = 18) => { const k = .8 + zr() * .34; return c.map((v) => Math.max(8, Math.min(240, v * k + (zr() - .5) * a))); };
  const hatOf = (cols, p) => { if (zr() < p) return { hat: jit(pickZ(cols)), flags: 1 }; return { hat: [0, 0, 0], flags: 0 }; };
  const ZLOOKS = [
    [7, () => { const s = jit(pickZ(ZTEES)); return { shirt: s, vest: s, shirt2: s, pants: jit(pickZ(ZJEANS)) }; }],                                     // a T-shirt and jeans
    [4, () => { const h = jit(pickZ(ZTEES)); return { shirt: h, vest: h, shirt2: h.map((v) => v * .75), pants: jit(pickZ(ZJEANS)), hair: h }; }],         // hoodie, hood up
    [4, () => { const s = jit(pickZ(ZTEES)), j = jit(pickZ(ZCOATS)); return { shirt: s, vest: j, shirt2: j, pants: jit(pickZ(ZJEANS)) }; }],               // a jacket over a T-shirt
    [3, () => { const s = jit(pickZ([[98, 48, 42], [54, 62, 76], [74, 84, 50], [96, 70, 44], [120, 40, 40], [60, 60, 66]])); return { shirt: s, vest: s, shirt2: s, pants: jit(pickZ(ZJEANS)) }; }],   // flannel
    [3, () => { const s = jit(pickZ([[110, 90, 70], [70, 80, 96], [120, 120, 112], [90, 46, 50], [60, 76, 60], [150, 130, 96]])); return { shirt: s, vest: s, shirt2: s, pants: jit(pickZ(ZJEANS)) }; }],   // a sweater
    [3, () => { const s = jit(pickZ([[200, 200, 196], [150, 170, 196], [196, 186, 160], [170, 150, 160]])); return { shirt: s, vest: s, shirt2: s, pants: jit(pickZ([[60, 60, 66], [110, 100, 80], [40, 40, 46], [80, 76, 70]])), shoes: [24, 20, 18] }; }],   // shirt and slacks
    [2, () => { const s = jit(pickZ([[58, 60, 68], [30, 34, 44], [80, 76, 70], [44, 40, 36]])); return { shirt: s, vest: s, shirt2: jit([200, 200, 195]), pants: s, shoes: [20, 18, 16] }; }],   // a suit
    [2, () => { const s = jit(pickZ([[150, 50, 90], [60, 60, 130], [40, 40, 40], [200, 170, 60], [90, 110, 80], [170, 90, 70]])); return { shirt: s, vest: s, shirt2: s, pants: s, shoes: [30, 20, 20] }; }],   // a dress
    [2, () => { const s = jit(pickZ([[200, 196, 186], [40, 40, 44], [150, 60, 50], [70, 90, 120]])); return { shirt: s, vest: s, shirt2: [0, 0, 0], pants: jit(pickZ(ZJEANS)), bareArms: true }; }],   // a vest top, bare arms
    [2, () => { const c = jit(pickZ([[40, 50, 70], [110, 40, 36], [40, 40, 42], [70, 80, 54], [150, 130, 70]])); return { shirt: c, vest: c, shirt2: c, pants: jit(pickZ(ZJEANS)), bulk: true }; }],   // a puffer coat
    [1.5, () => { const s = jit(pickZ([[84, 104, 138], [156, 86, 44], [116, 114, 106], [60, 66, 50]])); return { shirt: s, vest: s, shirt2: s, pants: s.map((v) => v * .9), shoes: [62, 44, 30] }; }],   // coveralls
    [1.5, () => { const s = jit(pickZ([[80, 150, 150], [90, 130, 170], [190, 190, 196], [110, 90, 130]])); return { shirt: s, vest: s, shirt2: s, pants: s, shoes: [200, 200, 200] }; }],   // scrubs
    [1.2, () => { const s = jit(pickZ([[170, 190, 200], [190, 196, 186], [150, 170, 150]])); return { shirt: s, vest: s, shirt2: s, pants: [0, 0, 0], bareLegs: true, shoes: [170, 170, 160] }; }],   // a hospital gown
    [1.5, () => { const s = jit(pickZ([[90, 110, 150], [150, 80, 90], [120, 120, 130], [90, 120, 90], [170, 150, 120]])); return { shirt: s, vest: s, shirt2: s, pants: s.map((v) => v * .9), shoes: [80, 70, 64] }; }],   // pyjamas
    [1, () => { const r = jit(pickZ([[110, 80, 70], [70, 70, 90], [150, 140, 130], [90, 40, 46]])); return { shirt: jit([180, 176, 166]), vest: r, shirt2: r, pants: jit(pickZ(ZJEANS)) }; }],   // a dressing gown
    [1, () => { const s = jit(pickZ([[110, 70, 40], [40, 60, 110], [140, 40, 40], [70, 70, 70]])); return { shirt: s, vest: s, shirt2: s, pants: jit([50, 50, 54]), ...hatOf([s], .25) }; }],   // a courier's polo and cap
    [1, () => { const s = jit([60, 62, 70]); return { shirt: jit([190, 190, 196]), vest: s, shirt2: s, pants: s, shoes: [20, 18, 16] }; }],   // security
    [1, () => { const b = jit(pickZ([[40, 50, 80], [80, 30, 40], [40, 60, 50]])); return { shirt: jit([200, 200, 196]), vest: b, shirt2: b, pants: jit(pickZ([[60, 60, 66], [80, 70, 60]])) }; }],   // a school blazer
    [1, () => { const d = jit(pickZ([[50, 65, 95], [70, 76, 60], [110, 90, 60]])); return { shirt: jit(pickZ(ZTEES)), vest: d, shirt2: jit(pickZ(ZTEES)), pants: d }; }],   // dungarees
    [1, () => { const s = jit(pickZ([[200, 40, 50], [40, 90, 180], [230, 230, 230], [240, 150, 40], [60, 160, 120]])); return { shirt: s, vest: s, shirt2: s, pants: zr() < .6 ? [0, 0, 0] : jit([40, 40, 44]), bareLegs: true, shoes: [220, 220, 220] }; }],   // out for a run
    [.6, () => { const hv = jit(pickZ([[215, 190, 30], [230, 120, 20], [170, 196, 60]])); return { shirt: jit([90, 90, 96]), vest: hv, shirt2: jit([90, 90, 96]), pants: jit([70, 60, 45]), shoes: [90, 60, 30], ...hatOf([[220, 200, 40], [230, 230, 226], [230, 120, 30], [60, 90, 160]], .35) }; }],   // a building site
    [.6, () => ({ shirt: jit([30, 40, 66]), vest: jit([24, 30, 50]), shirt2: jit([20, 24, 36]), pants: jit([22, 26, 42]), ...hatOf([[20, 24, 40]], .4) })],   // police
    [.4, () => ({ shirt: jit([120, 100, 50]), vest: jit([150, 130, 60]), shirt2: jit([150, 130, 60]), pants: jit([90, 75, 40]), shoes: [20, 20, 20], ...hatOf([[150, 110, 30], [40, 40, 40]], .35) })],   // a firefighter
    [.4, () => ({ shirt: jit([205, 205, 200]), vest: jit([205, 205, 200]), shirt2: jit([90, 90, 90]), pants: jit([60, 60, 66]), ...hatOf([[220, 220, 215]], .25) })],   // a chef
    [.6, () => ({ shirt: jit([76, 84, 54]), vest: jit([60, 66, 44]), shirt2: jit([50, 56, 36]), pants: jit([70, 76, 50]), shoes: [30, 26, 22], ...hatOf([[62, 68, 44]], .5) })],   // national guard
    [.6, () => { const s = jit(pickZ(ZTEES)); return { shirt: s, vest: s, shirt2: s, pants: jit([110, 95, 75]), shoes: [220, 220, 220], ...hatOf(ZTEES, .2) }; }],   // a visitor, in shorts
  ];
  const ZTOTAL = ZLOOKS.reduce((a, [w]) => a + w, 0);
  // What the weather and the rest of it have done: everything drifting towards the colour of dried mud, some more than others.
  const grime = (c, k) => [c[0] + (62 - c[0]) * k, c[1] + (54 - c[1]) * k, c[2] + (44 - c[2]) * k];
  const zombieLook = (o, base) => {
    let r = zr() * ZTOTAL, make = ZLOOKS[0][1];
    for (const [w, f] of ZLOOKS) { r -= w; if (r <= 0) { make = f; break; } }
    const L = make();
    // Skin from grey-green to waxy to bruised: the same faces, turned more or less far.
    const pale = .55 + zr() * .3, tint = pickZ([[26, 34, 24], [34, 34, 30], [30, 26, 30], [36, 40, 26]]);
    o.skin = [base[0] * pale + tint[0], base[1] * (pale + .06) + tint[1], base[2] * (pale - .04) + tint[2]];
    const k = .18 + zr() * .3;
    o.shirt = grime(L.shirt, k); o.vest = grime(L.vest, k);
    // Bare arms and legs show skin.
    o.shirt2 = L.bareArms ? o.skin : grime(L.shirt2, k);
    o.pants = L.bareLegs && (L.pants[0] + L.pants[1] + L.pants[2]) === 0 ? o.skin : grime(L.pants, k * 1.2);
    o.shoes = grime(L.shoes || jit(pickZ(SHOES)), k);
    o.hair = L.hair ? grime(L.hair, k) : jit(pickZ(HAIR), 10);
    o.hat = L.hat ? grime(L.hat, k * 1.3) : [0, 0, 0];
    o.flags = (L.flags || 0) | (L.bulk || zr() < .1 ? 16 : 0) | (zr() < .06 ? 4 : 0);
    o.zdirt = .6 + zr() * .32;
    o.zbald = zr() < .1;
  };
  // Survivors dress for the work: layers, boots, and gear strapped on.
  const CAMO = [[76, 84, 54], [62, 68, 46], [88, 84, 62], [52, 58, 44]];
  const FLANNEL = [[98, 48, 42], [54, 62, 76], [74, 84, 50], [96, 70, 44]];
  const LEATHER = [[34, 28, 26], [58, 40, 28], [24, 24, 28]];
  // Nobody has washed anything properly in six weeks.
  const WORN = [[92, 62, 54], [58, 66, 78], [70, 82, 62], [140, 132, 112], [62, 62, 68], [112, 90, 58], [74, 64, 66], [38, 38, 42]];
  const WARD = {
    civ: (o) => { const s = rng.pick(FLANNEL); o.shirt = s; o.vest = rng() < .5 ? rng.pick(LEATHER) : s; o.shirt2 = [70, 70, 74]; o.pants = rng.pick(JEANS); o.shoes = [50, 38, 28]; if (rng() < .3) { o.hat = rng.pick(WORN); o.flags |= 1; } if (rng() < .6) o.flags |= 4; },
    mil: (o) => { const s = rng.pick(CAMO); o.shirt = s; o.vest = [44, 48, 36]; o.shirt2 = [38, 42, 30]; o.pants = rng.pick(CAMO); o.shoes = [28, 24, 20]; o.hat = rng.pick(CAMO); if (rng() < .8) o.flags |= 1; if (rng() < .7) o.flags |= 4; },
    scrap: (o) => { const s = rng.pick(LEATHER); o.shirt = rng.pick(WORN); o.vest = s; o.shirt2 = rng.pick(WORN); o.pants = rng.pick([[30, 30, 34], [50, 44, 40], [66, 46, 36]]); o.shoes = [24, 20, 18]; if (rng() < .7) o.flags |= 4; },
    // Raiders: scavenged leather and road dirt, with a splash of rust-red or ochre on most of them (a painted vest, a patched jacket),
    // so a crew reads as a crew at a distance without anyone wearing a uniform. Some padded out, some in a beanie or a hood.
    raider: (o) => {
      const loud = rng.pick([[118, 44, 28], [132, 92, 34], [96, 30, 30], [70, 62, 40], [140, 66, 26]]);
      o.shirt = rng() < .7 ? loud : rng.pick([[58, 50, 40], [70, 62, 44]]);
      o.vest = rng.pick(LEATHER);
      o.shirt2 = rng() < .5 ? loud : rng.pick([[28, 26, 26], [46, 38, 32]]);
      o.pants = rng.pick([[30, 30, 34], [44, 38, 34], [52, 46, 36], [38, 34, 30]]);
      o.shoes = rng.pick([[20, 18, 16], [44, 30, 22]]);
      if (rng() < .35) o.flags |= 16;
      const r = rng();
      if (r < .3) { o.hat = rng.pick([[30, 28, 26], [96, 30, 30], [60, 52, 40]]); o.flags |= 1; } else if (r < .6) o.flags |= 4;
    },
    // Coveralls, worn black at the knees and cuffs, and a cap now and then: whoever keeps the bikes going.
    // A minister: a black suit, a white collar at the throat, polished shoes, no hat.
    // The Refuge's watch: state-issue riot kit, near black, a plate vest, and always a helmet.
    qz: (o) => { const s = rng.pick([[34, 36, 42], [28, 30, 34], [42, 44, 48]]); o.shirt = s; o.vest = rng.pick([[24, 26, 30], [48, 50, 54]]); o.shirt2 = [30, 32, 38]; o.pants = s; o.shoes = [20, 18, 18]; o.hat = rng.pick([[30, 32, 36], [52, 54, 58]]); o.flags = 1 | 8 | 32 | (rng() < .4 ? 4 : 0); },
    clergy: (o) => { const s = rng.pick([[26, 26, 30], [34, 32, 36]]); o.shirt = s; o.vest = s; o.shirt2 = [226, 224, 218]; o.pants = s; o.shoes = [18, 16, 15]; o.hat = [0, 0, 0]; o.flags = 0; },
    grease: (o) => { const s = rng.pick([[84, 104, 138], [156, 86, 44], [132, 108, 74], [116, 114, 106], [128, 62, 46]]); o.shirt = s; o.shirt2 = rng.pick([[176, 170, 156], [150, 60, 50], [70, 90, 120]]); o.vest = s; o.pants = s.map((v) => v * .88); o.shoes = [62, 44, 30]; if (rng() < .5) { o.hat = rng.pick([[150, 40, 32], [44, 70, 130], [190, 150, 60]]); o.flags |= 1; } },
    med: (o) => { const s = rng.pick([[150, 148, 138], [92, 112, 108], [138, 136, 128]]); o.shirt = s; o.vest = s; o.shirt2 = [118, 56, 50]; o.pants = rng.pick([[84, 102, 98], [60, 66, 72]]); o.shoes = [72, 68, 62]; if (rng() < .3) o.flags |= 4; },
    // Plate carriers and helmets: the best the camp has, on the people standing out in front of it. Flag 8: the whole torso is the
    // carrier, not a shirt. Flag 16: bulked out under it.
    heavy: (o) => { const plate = rng.pick([[40, 44, 36], [30, 32, 36], [66, 62, 50], [48, 52, 40]]); o.vest = plate; o.shirt = plate; o.shirt2 = rng.pick(CAMO); o.pants = rng.pick(CAMO); o.shoes = [24, 22, 20]; o.hat = plate.map((v) => v * 1.08); o.flags |= 1 | 8 | 16 | 32; if (rng() < .6) o.flags |= 4; },
    // A proper vest and, mostly, a helmet: patrols walk the streets and dress for it.
    medium: (o) => { const vest = rng.pick([[58, 62, 48], [70, 64, 50], [44, 46, 50], [84, 78, 60]]); o.vest = vest; o.shirt = vest; o.shirt2 = rng.pick([...CAMO, ...FLANNEL]); o.pants = rng.pick([...CAMO, [50, 44, 40]]); o.shoes = [30, 26, 22]; if (rng() < .75) { o.hat = rng.pick(CAMO); o.flags |= 1 | 32; } o.flags |= 8; if (rng() < .7) o.flags |= 4; },
    // Whatever stops a bite: a padded jacket or a cut-down vest over everyday clothes, maybe a cap. The ones behind the wall.
    light: (o) => { o.shirt = rng.pick([...FLANNEL, ...WORN]); o.vest = rng.pick([[74, 70, 58], [58, 54, 48], [88, 76, 56], ...LEATHER]); o.shirt2 = rng.pick(WORN); o.pants = rng.pick([...JEANS, ...CAMO]); o.shoes = [44, 34, 26]; if (rng() < .45) { o.hat = rng.pick([...WORN, ...CAMO]); o.flags |= 1; } if (rng() < .4) o.flags |= 4; },
  };
  // Each settlement's leader has a look of their own: what they wore before, and what the job has made of it. Still faded and worn
  // like everyone else's, so they stand out without looking as if they came from somewhere else.
  const LEADER_LOOKS = [
    { shirt: [46, 48, 56], vest: [46, 48, 56], shirt2: [214, 212, 204], pants: [58, 60, 66], shoes: [22, 20, 20] },                         // the Refuge's administrator: a suit
    { shirt: [30, 40, 62], vest: [30, 40, 62], shirt2: [196, 186, 160], pants: [40, 40, 44], shoes: [26, 22, 20], hat: [28, 36, 58], flags: 1 },  // the harbormaster: peacoat and cap
    { shirt: [168, 128, 48], vest: [52, 96, 64], shirt2: [168, 128, 48], pants: [86, 64, 44], shoes: [52, 36, 26] },                       // the facilitator: a bright cardigan
    { shirt: [86, 92, 60], vest: [64, 70, 46], shirt2: [150, 132, 96], pants: [86, 92, 60], shoes: [24, 20, 18], hat: [104, 30, 34], flags: 1 },   // the officer: service dress and a beret
    { shirt: [22, 22, 26], vest: [22, 22, 26], shirt2: [220, 218, 210], pants: [22, 22, 26], shoes: [18, 16, 16] },                         // the judge: black robe
    { shirt: [126, 62, 38], vest: [46, 36, 30], shirt2: [140, 110, 50], pants: [52, 48, 40], shoes: [30, 24, 20], hat: [140, 40, 36], flags: 1 | 4 },  // Mother Rat: patchwork and a bandana
    { shirt: [210, 210, 204], vest: [210, 210, 204], shirt2: [64, 120, 124], pants: [64, 120, 124], shoes: [176, 176, 170] },               // the chief of medicine: white coat over scrubs
    { shirt: [72, 82, 48], vest: [57, 38, 27], shirt2: [70, 68, 68], pants: [68, 68, 72], shoes: [48, 37, 26] },                            // the block captain: an olive shirt and an old brown leather vest
    { shirt: [28, 28, 32], vest: [28, 28, 32], shirt2: [226, 224, 218], pants: [28, 28, 32], shoes: [18, 16, 15] },                         // the pastor: black, with the collar
  ];
  const wardrobeOf = (row) => (row < 208 ? 'civ' : row < 224 ? 'mil' : row < 232 ? 'scrap' : row < 240 ? 'raider' : row < 256 ? 'med' : row < 272 ? 'heavy' : row < 288 ? 'medium' : row < 304 ? 'light' : row < 312 ? 'grease' : row < 316 ? 'clergy' : row < 324 ? 'qz' : 'leader');
  WARD.leader = (o, row) => { const L = LEADER_LOOKS[row - 324] || LEADER_LOOKS[0]; Object.assign(o, { hat: [0, 0, 0], flags: 0 }, L); };
  for (let row = 0; row < H; row++) {
    const zombie = row < HUMAN_VARIANT_START;
    const base = rng.pick(SKINS);
    const o = { skin: base, shirt: null, pants: null, shoes: rng.pick(SHOES), hair: rng.pick(HAIR), hat: [0, 0, 0], vest: null, shirt2: null, flags: 0 };
    if (zombie) o.skin = [base[0] * .72 + 26, base[1] * .78 + 34, base[2] * .68 + 24];
    if (zombie) { OUTFITS[rng.int(0, OUTFITS.length - 1)](o); zombieLook(o, base); }
    else WARD[wardrobeOf(row)](o, row);
    // (Drawn for every row, so the rows after this one come out the same whatever this one is.)
    const bald0 = rng() < .08, dirt0 = zombie ? rng.range(.62, .9) : rng.range(.8, .96);
    const bald = zombie ? o.zbald : bald0, dirt = zombie ? o.zdirt : dirt0;
    const put = (col, c, a = 255, tint = 1) => {
      const k = (col + row * W) * 4;
      tex[k] = Math.min(255, c[0] * tint); tex[k + 1] = Math.min(255, c[1] * tint); tex[k + 2] = Math.min(255, c[2] * tint); tex[k + 3] = a;
    };
    // Sun and six weeks of campfire: survivors' colours all drift towards the same grey-brown.
    const faded = (c) => {
      if (zombie) return c;
      const l = c[0] * .3 + c[1] * .59 + c[2] * .11;
      return [l + (c[0] - l) * .74 + 3, l + (c[1] - l) * .74, l + (c[2] - l) * .74 - 3];
    };
    put(SLOT.SKIN, o.skin);
    put(SLOT.SHIRT, faded(o.shirt), 255, dirt);
    put(SLOT.SHIRT2, faded(o.shirt2 || o.shirt), 255, dirt);
    put(SLOT.PANTS, faded(o.pants), 255, dirt);
    put(SLOT.SHOES, faded(o.shoes), 255, dirt);
    put(SLOT.HAIR, bald ? o.skin : o.hair, 255, zombie ? .9 : 1);
    put(SLOT.HAT, faded(o.hat), 255, dirt);
    put(SLOT.VEST, faded(o.vest || o.shirt), 255, dirt);
    put(SLOT.EYE, zombie ? [58, 44, 36] : [30, 26, 24]);
    put(SLOT.MOUTH, zombie ? [60, 10, 12] : [130, 80, 70]);
    // Column 10 doubles as the gun colour and the flag byte (1 hat, 4 backpack, 8 armour vest, 16 bulk, 32 the hat is a helmet).
    put(SLOT.GUN, [30, 32, 36], o.flags);
    put(SLOT.WOOD, [96, 66, 38]);
    put(SLOT.BLADE, [176, 180, 186]);
    put(SLOT.MIL, [60, 64, 46]);
    put(SLOT.PACK, zombie ? [60, 50, 40] : rng.pick([[66, 74, 50], [70, 54, 36], [40, 44, 56], [88, 44, 36]]));
  }
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, HT, 0, gl.RGBA, gl.UNSIGNED_BYTE, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return { t, data: tex };
}

export class ActorRenderer {
  constructor(gl) {
    this.near = buildMesh(gl, bodyDetail, 600);
    this.mid = buildMesh(gl, bodyMid, 12000);
    this.far = buildMesh(gl, bodyFar, 60000);
    this.lods = [this.near, this.mid, this.far];
    this.dog = buildMesh(gl, dogBody, 400);
    const vt = buildVariantTexture(gl);
    this.variantTex = vt.t;
    this.variantData = vt.data;
    this.gl = gl;
    this.dressed = new Map();     // look -> { row, used }
    this.campGear = [];           // per settlement: the wardrobe [first row, count] its colours are drawn from
    this.frameN = 0;
  }

  // The row for a look, dressing one if none is: the least lately used of the spare rows goes to it.
  lookRow(v) {
    let e = this.dressed.get(v);
    if (!e) {
      let row = -1, oldest = Infinity, oldKey = null;
      const taken = new Set();
      for (const [k, d] of this.dressed) { taken.add(d.row); if (d.used < oldest) { oldest = d.used; oldKey = k; row = d.row; } }
      for (let r = DRESS_ROW0; r < DRESS_ROW0 + DRESS_ROWS; r++) if (!taken.has(r)) { row = r; oldKey = null; break; }
      if (oldKey !== null) this.dressed.delete(oldKey);
      e = { row, used: 0 };
      this.dressed.set(v, e);
      this.dress(row, v);
    }
    e.used = this.frameN;
    return e.row;
  }

  // Their own skin, hair and face from the row underneath, always. Over that, in order: the clothes their settlement wears (from that
  // settlement's own wardrobe, so they look like its people), whatever armour they have on, what is on their head, and a pack.
  dress(row, v) {
    const D = this.variantData, W = 16, out = new Uint8Array(W * 4);
    const base = v & 511, code = Math.floor(v / 512) - 1;
    const camp = code & 15, armor = LOOK_ARMOR[(code >> 4) & 3], head = LOOK_HEAD[(code >> 6) & 3], pack = (code & 256) !== 0, skin = ((code >> 9) & 7) - 1;
    const from = (r, slot) => { const k = (slot + r * W) * 4; out[slot * 4] = D[k]; out[slot * 4 + 1] = D[k + 1]; out[slot * 4 + 2] = D[k + 2]; out[slot * 4 + 3] = D[k + 3]; };
    const put = (slot, c) => { out[slot * 4] = c[0]; out[slot * 4 + 1] = c[1]; out[slot * 4 + 2] = c[2]; out[slot * 4 + 3] = 255; };
    for (let k = 0; k < W; k++) from(base, k);
    if (skin >= 0 && this.skinTones && this.skinTones[skin]) { put(SLOT.SKIN, this.skinTones[skin]); }
    // Everyday clothes: no hat, nothing strapped on. Long sleeves (flag 2), as your arms are in first person.
    let flags = 2;
    const gear = camp > 0 && this.campGear[camp - 1];
    if (gear) {
      const g = gear[0] + (base * 7 + camp * 3) % gear[1];
      for (const k of [SLOT.SHIRT, SLOT.SHIRT2, SLOT.PANTS, SLOT.SHOES, SLOT.HAT, SLOT.VEST, SLOT.PACK]) from(g, k);
      flags = 2 | (D[(SLOT.GUN + g * W) * 4 + 3] & (1 | 8 | 16 | 32));
    }
    // Armour as it looks: a leather jacket open over the shirt, riot kit near black and padded out, a plate carrier over it all.
    if (armor === 'jacket') { put(SLOT.SHIRT, [62, 44, 32]); put(SLOT.VEST, [50, 36, 27]); flags &= ~(8 | 16); }
    else if (armor === 'riot') { put(SLOT.SHIRT, [36, 38, 44]); put(SLOT.VEST, [27, 29, 33]); flags |= 8 | 16; }
    else if (armor === 'tactical') { put(SLOT.VEST, [56, 60, 44]); flags |= 8 | 16; }
    // On the head: a helmet like the watch wear, or a cap; with neither, whatever the colours came with, if anything.
    if (head === 'helmet') { put(SLOT.HAT, [62, 68, 50]); flags |= 1 | 32; }
    else if (head === 'cap') { put(SLOT.HAT, [44, 52, 70]); flags = (flags | 1) & ~32; }
    if (pack) flags |= 4; else flags &= ~4;
    flags |= 2;
    out[SLOT.GUN * 4 + 3] = flags;
    D.set(out, row * W * 4);
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.variantTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, W, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  reset() { this.frameN++; this.near.n = 0; this.mid.n = 0; this.far.n = 0; this.dog.n = 0; this.shadowOnly = 0; }

  // You, for your shadow only: the last of the near ones, left out when the people are drawn and put in when their shadows are.
  pushShadowOnly(x, y, z, yaw, phase, state, variant, extra, look = 0) {
    if (this.near.n >= this.near.cap) return;
    this.push(0, x, y, z, yaw, phase, state, variant, extra, look);
    this.shadowOnly = 1;
  }

  // A dog: the same instance layout as a person, its own mesh, and bit 22 of extra so the shader poses it as one.
  pushDog(x, y, z, yaw, phase, state, variant, extra = 0) {
    const m = this.dog;
    if (m.n >= m.cap) return;
    const d = m.data, k = m.n++ * STRIDE;
    d[k] = x; d[k + 1] = y; d[k + 2] = z; d[k + 3] = yaw;
    d[k + 4] = phase; d[k + 5] = state; d[k + 6] = variant; d[k + 7] = extra + 4194304; d[k + 8] = 0;
  }

  push(lod, x, y, z, yaw, phase, state, variant, extra, look = 0) {
    if (variant > 511) variant = this.lookRow(variant);
    let m = this.lods[lod];
    if (m.n >= m.cap) {
      if (lod >= 2) return;
      m = this.lods[lod + 1];
      if (m.n >= m.cap) return;
    }
    const d = m.data;
    const k = m.n++ * STRIDE;
    d[k] = x; d[k + 1] = y; d[k + 2] = z; d[k + 3] = yaw;
    d[k + 4] = phase; d[k + 5] = state; d[k + 6] = variant; d[k + 7] = extra; d[k + 8] = look;
  }

  upload(gl) {
    for (const m of [...this.lods, this.dog]) {
      if (!m.n) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.inst);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.data, 0, m.n * STRIDE);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  draw(gl, renderer) {
    const p = renderer.pActor.use();
    renderer.frameUniforms(p);
    // Where the rain reaches, so nobody under a roof has drops landing on them.
    renderer.bindRainMap(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.variantTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(p.u.uVariants, 5);
    if (this.factions && p.u.uFactions) gl.uniform3fv(p.u.uFactions, this.factions);
    for (const m of [...this.lods, this.dog]) {
      const n = m === this.near ? m.n - (this.shadowOnly || 0) : m.n;
      if (!n) continue;
      gl.bindVertexArray(m.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0, n);
      renderer.stats.draws++;
      renderer.stats.tris += m.n * m.count / 3;
    }
  }

  drawShadow(gl) {
    for (const [m, cap] of [[this.near, 400], [this.mid, 300], [this.dog, 120]]) {
      if (!m.n) continue;
      gl.bindVertexArray(m.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0, Math.min(m.n, cap));
    }
  }
}
