// Inventory pictures: each item drawn the way it looks in the game, turned a little so you can see its side and top, lit from above,
// and kept. The weapons are their own first-person models; everything else is modelled here, in the same boxes, the same way.
import { ITEMS } from '../player/items.js';
import { PALETTE } from '../../shared/materials.js';
import { MODELS, LMG_COVER, LMG_BOX } from '../player/viewmodel.js';

// A box: [x, y, z, width, height, depth, colour, glow]. Icon space: x to the right, y up, z towards you.
const B = (x, y, z, w, h, d, c, glow = 0) => [x, y, z, w, h, d, c, glow];
// Round things, as two crossed boxes: near enough to a cylinder at this size, and in keeping with everything else.
const cylY = (x, y, z, r, h, c) => [B(x, y, z, r * 2, h, r * 1.42, c), B(x, y, z, r * 1.42, h, r * 2, c)];
const cylX = (x, y, z, r, l, c) => [B(x, y, z, l, r * 2, r * 1.42, c), B(x, y, z, l, r * 1.42, r * 2, c)];
const cylZ = (x, y, z, r, l, c) => [B(x, y, z, r * 2, r * 1.42, l, c), B(x, y, z, r * 1.42, r * 2, l, c)];

const BRASS = 0xb08d45, COPPER = 0x9a5a35, STEEL = 0x8a8f96, PAPER = 0xe0d6bc, INK = 0x5d574c;
const rounds = (xs, f) => xs.flatMap(f);
const paper = (stamp) => [B(0, 0, 0, 1.5, 1.9, .05, PAPER), B(0, .05, .03, 1.5, .03, .02, 0xb8ae94),
  ...[.62, .47, .32, -.25, -.4].map((y) => B(-.12, y, .03, y > 0 ? 1.0 : .7, .06, .02, INK)), B(.38, -.55, .03, .44, .44, .02, stamp), B(.38, -.55, .045, .26, .26, .02, PAPER)];

const EXTRA = {
  ammo_pistol: [B(0, .32, -.62, 2.6, .86, .8, 0x5d4b2e), B(0, .38, -.21, 2.0, .3, .02, 0xb9a77a),
    ...rounds([-.8, 0, .8], (x) => [...cylY(x, .28, .3, .17, .56, BRASS), ...cylY(x, .66, .3, .13, .22, COPPER)])],
  ammo_rifle: rounds([-.62, 0, .62], (x) => [...cylY(x, .45, 0, .16, .9, BRASS), ...cylY(x, .98, 0, .1, .18, BRASS), ...cylY(x, 1.16, 0, .07, .2, 0x7a7d82)]),
  ammo_shell: rounds([-.62, 0, .62], (x) => [...cylY(x, .62, 0, .22, 1.0, 0x8c2a22), ...cylY(x, .07, 0, .235, .16, BRASS)]),
  ammo_rocket: [...cylX(0, 0, 0, .22, 2.2, 0x4a4f34), ...cylX(1.25, 0, 0, .3, .5, 0x3c402a), ...cylX(1.62, 0, 0, .18, .3, 0x3c402a), ...cylX(1.83, 0, 0, .08, .14, STEEL),
    B(-1.05, 0, 0, .3, .82, .06, 0x383c2a), B(-1.05, 0, 0, .3, .06, .82, 0x383c2a), B(.4, 0, .23, .5, .12, .02, 0xc9a24a)],
  bandage: [...cylZ(-.3, 0, 0, .62, .72, 0xe6e1d3), B(-.3, 0, .37, .3, .3, .02, 0x9a9488), B(.62, -.48, 0, 1.25, .12, .62, 0xdcd6c6), B(.3, -.15, .37, .02, .5, .02, 0xcfc8b6)],
  medkit: [B(0, 0, 0, 2.2, 1.4, .8, 0x9c2b23), B(0, .5, .41, 2.2, .05, .02, 0x6e1e18), B(0, 0, .42, .72, .22, .02, 0xf0ece0), B(0, 0, .42, .22, .72, .02, 0xf0ece0),
    B(0, .84, 0, .8, .12, .2, 0x2a2a28), B(-.36, .76, 0, .1, .14, .16, 0x2a2a28), B(.36, .76, 0, .1, .14, .16, 0x2a2a28), B(-.9, .5, .42, .14, .2, .04, STEEL), B(.9, .5, .42, .14, .2, .04, STEEL)],
  sleeping_pills: [...cylY(0, 0, 0, .45, 1.1, 0xb5651d), ...cylY(0, .68, 0, .48, .26, 0xeeeeea), B(0, -.05, .34, .72, .5, .02, 0xece6d6), B(0, .05, .36, .5, .06, .02, INK)],
  antibiotic: [B(0, 0, 0, 1.8, 1.0, .6, 0xe8e4dc), B(0, .22, .31, 1.8, .2, .02, 0x3a6a9a), B(-.3, -.15, .31, .9, .1, .02, INK), B(-.4, -.3, .31, .7, .07, .02, 0x8a857a),
    B(.55, -.2, .31, .3, .3, .02, 0x3a6a9a), B(0, .51, 0, 1.8, .02, .6, 0xd8d2c6)],
  stim: [...cylX(0, 0, 0, .18, 1.8, 0xc8a63a), ...cylX(-1.02, 0, 0, .2, .26, 0x2a2a28), ...cylX(1.0, 0, 0, .14, .2, 0x9a9ca0), B(.1, 0, .19, .9, .16, .02, 0x2a2a28), B(-.4, 0, .2, .2, .16, .02, 0xd03020)],
  beans: [...cylY(0, 0, 0, .6, 1.2, 0xa4a4a0), ...cylY(0, -.02, 0, .62, .78, 0x8c3a26), B(0, .05, .45, .5, .3, .02, 0xe6d6a8), ...cylY(0, .62, 0, .56, .05, 0xc0c0bc)],
  water: [...cylY(0, -.12, 0, .4, 1.36, 0x9cc0cc), ...cylY(0, .68, 0, .3, .22, 0x9cc0cc), ...cylY(0, .86, 0, .16, .16, 0x9cc0cc), ...cylY(0, 1.0, 0, .18, .14, 0x2a5a9a),
    ...cylY(0, -.08, 0, .42, .42, 0x2c5a8a), B(0, -.08, .31, .36, .2, .02, 0xe8e8e8)],
  whiskey: [B(0, -.15, 0, .82, 1.2, .56, 0x5a3417), B(0, .55, 0, .62, .22, .46, 0x5a3417), ...cylY(0, .86, 0, .12, .44, 0x4a2a12), ...cylY(0, 1.13, 0, .15, .14, 0x1a1a1a),
    B(0, -.15, .29, .62, .56, .02, 0xe6dcc0), B(0, -.03, .3, .62, .08, .02, 0x2a2a28), B(0, -.3, .3, .36, .1, .02, 0x8a2a22)],
  jacket: [B(0, 0, 0, 1.4, 1.6, .4, 0x4f3426), B(-.9, -.05, 0, .42, 1.5, .38, 0x46301f), B(.9, -.05, 0, .42, 1.5, .38, 0x46301f), B(-.3, .82, .08, .38, .22, .32, 0x3a2519),
    B(.3, .82, .08, .38, .22, .32, 0x3a2519), B(0, 0, .21, .06, 1.5, .02, STEEL), B(0, -.74, .02, 1.42, .12, .42, 0x3a2519), B(-.42, -.2, .21, .3, .04, .02, 0x2a1a10), B(.42, -.2, .21, .3, .04, .02, 0x2a1a10)],
  riot: [B(0, 0, 0, 1.4, 1.5, .5, 0x22252a), B(0, .12, .27, 1.0, .82, .06, 0x2e3238), B(-.86, .5, 0, .52, .52, .54, 0x2e3238), B(.86, .5, 0, .52, .52, .54, 0x2e3238),
    B(0, .82, 0, .9, .2, .52, 0x1b1d21), B(0, -.48, .28, .92, .16, .02, 0xd8d6cc), B(-.5, -.66, .26, .3, .16, .02, 0x8a8f96), B(.5, -.66, .26, .3, .16, .02, 0x8a8f96)],
  tactical: [B(0, 0, 0, 1.3, 1.5, .5, 0x474b37), ...[-.42, 0, .42].map((x) => B(x, -.36, .31, .34, .46, .14, 0x3c402a)), ...[-.42, 0, .42].map((x) => B(x, -.15, .38, .3, .06, .02, 0x2a2c22)),
    B(-.42, .86, 0, .26, .26, .42, 0x3c402a), B(.42, .86, 0, .26, .26, .42, 0x3c402a), B(-.35, .3, .27, .3, .22, .06, 0x3c402a)],
  colours: [B(0, 0, 0, 1.6, .3, 1.2, 0x55606a), B(0, .3, 0, 1.5, .3, 1.1, 0x6a5a44), B(.2, .32, 0, .5, .34, 1.14, 0x8a2a22), B(-.4, .47, .1, .5, .02, .6, 0x5a4a36)],
  helmet: [B(0, 0, 0, 1.6, .52, 1.4, 0x474b37), B(0, .42, 0, 1.32, .38, 1.16, 0x474b37), B(0, .7, 0, .9, .22, .8, 0x474b37), B(0, -.3, 0, 1.82, .1, 1.62, 0x3c402a),
    B(-.6, -.5, .45, .06, .4, .08, 0x2a2a22), B(.6, -.5, .45, .06, .4, .08, 0x2a2a22), B(0, .12, .71, .5, .16, .02, 0x3c402a)],
  cap: [B(0, 0, 0, 1.2, .6, 1.1, 0x2a3a5a), B(0, .36, 0, .9, .22, .8, 0x2a3a5a), B(.86, -.26, 0, .86, .08, 1.0, 0x24324e), B(0, .5, 0, .14, .06, .14, 0x24324e), B(-.1, .05, .56, .4, .3, .02, 0xd8d6cc)],
  flashlight: [...cylX(-.2, 0, 0, .2, 1.6, 0x2a2b2e), ...cylX(.76, 0, 0, .32, .46, 0x2a2b2e), B(1.0, 0, 0, .04, .5, .5, 0xf2e8b0, 1), B(-.08, .22, 0, .2, .06, .14, 0x8a2a22),
    ...[-.6, -.4, -.2].map((x) => B(x, 0, 0, .04, .43, .43, 0x1a1b1e))],
  bike_keys: [B(-.7, .5, 0, .6, .07, .07, 0x9a9ca0), B(-.7, .05, 0, .6, .07, .07, 0x9a9ca0), B(-1.0, .28, 0, .07, .5, .07, 0x9a9ca0), B(-.4, .28, 0, .07, .5, .07, 0x9a9ca0),
    B(-.02, .28, 0, .42, .42, .08, 0x1a1a1a), B(.6, .28, 0, .86, .14, .06, 0xb0b2b6), B(.72, .17, 0, .5, .08, .06, 0xb0b2b6), B(.62, .2, 0, .06, .06, .07, 0x9a9ca0),
    B(-.75, -.42, 0, .42, .56, .2, 0x1a1a1a), B(-.75, -.4, .11, .2, .2, .02, 0x9a2a22)],
  backpack: [B(0, 0, 0, 1.3, 1.6, .7, 0x4a4a36), B(0, .56, .2, 1.26, .5, .4, 0x3f3f2e), B(0, -.36, .42, .92, .6, .16, 0x3f3f2e), B(-.62, 0, -.1, .08, 1.4, .42, 0x2a2a22),
    B(.62, 0, -.1, .08, 1.4, .42, 0x2a2a22), B(0, .3, .42, .16, .16, .04, STEEL), B(0, .88, 0, .3, .14, .2, 0x2a2a22), B(0, -.08, .51, .92, .04, .02, 0x2a2a22)],
  scrap: [B(-.4, 0, 0, 1.2, .15, .8, 0x7a4a30), B(.3, .15, .1, .9, .12, .7, 0x8a8f90), B(-.1, .38, -.1, .62, .46, .07, 0x6a3a24), B(.55, .2, .3, .1, .56, .1, 0x5a5d60),
    B(-.6, .27, .22, .5, .08, .5, 0x9a9ca0), B(.1, .1, .35, .4, .08, .2, 0x7a4a30)],
  parts: [B(-.35, 0, 0, .8, .8, .25, 0x6a6d72), B(-.35, 0, 0, 1.12, .2, .25, 0x6a6d72), B(-.35, 0, 0, .2, 1.12, .25, 0x6a6d72), B(-.35, 0, .13, .24, .24, .02, 0x2a2b2e),
    B(.6, -.12, 0, .2, .8, .2, STEEL), B(.6, .34, 0, .42, .16, .42, STEEL), B(.95, -.38, .2, .32, .16, .32, 0x7a7d82), B(.95, -.38, .2, .12, .17, .12, 0x2a2b2e)],
  cloth: [B(0, 0, 0, 1.6, .26, 1.1, 0x7a6a5a), B(0, .26, 0, 1.5, .26, 1.05, 0x5a6a7a), B(0, .52, 0, 1.4, .26, 1.0, 0x8a7a5a), B(0, .52, .51, 1.4, .06, .02, 0x6a3a2a), B(.3, .26, .53, .02, .26, .02, 0x4a5a6a)],
  smokes: [B(0, 0, 0, .9, 1.3, .4, 0xe8e4dc), B(0, .32, .21, .9, .52, .02, 0x9a2a22), B(0, .56, .21, .9, .03, .02, 0xb0aaa0), B(-.18, .8, 0, .13, .4, .13, 0xf0ece4),
    B(-.18, .92, 0, .13, .16, .13, 0xc8904a), B(.07, .74, 0, .13, .3, .13, 0xc8904a), B(0, -.3, .21, .5, .12, .02, INK)],
  jewelry: [B(-.62, .48, 0, .5, .09, .09, 0xc9a24a), B(-.62, .06, 0, .5, .09, .09, 0xc9a24a), B(-.86, .27, 0, .09, .45, .09, 0xc9a24a), B(-.38, .27, 0, .09, .45, .09, 0xc9a24a),
    B(-.62, .6, 0, .2, .2, .2, 0x7fbcd8), ...cylZ(.55, 0, 0, .3, .14, 0xc9a24a), B(.55, 0, .08, .4, .4, .02, 0xe8e4d0), B(.55, .02, .1, .03, .16, .02, 0x2a2a28),
    B(.55, .5, 0, .3, .5, .06, 0x3a2a1a), B(.55, -.5, 0, .3, .5, .06, 0x3a2a1a)],
  papers_bryant: paper(0x8a2a22),
  papers_union: paper(0x2c5a8a),
  papers_sheep: paper(0x3c6a3a),
  metrocard: [B(0, 0, 0, 1.8, 1.14, .04, 0xd8b040), B(0, -.3, .03, 1.8, .18, .02, 0x1a1a1a), B(-.45, .2, .03, .72, .5, .02, 0x2c5a8a), B(.45, .22, .03, .5, .06, .02, INK)],
};

// Blocks: a cube of the material, turned to show three faces, with how it is laid picked out on it.
const hex = (r, g, b) => (r << 16) | (g << 8) | b;
const shade = (c, k) => hex(Math.min(255, ((c >> 16) & 255) * k) | 0, Math.min(255, ((c >> 8) & 255) * k) | 0, Math.min(255, (c & 255) * k) | 0);
function blockModel(id, col) {
  const out = [B(0, 0, 0, 1, 1, 1, col)], dk = shade(col, .7), lt = shade(col, 1.18);
  const ring = (y, c, t = .035) => out.push(B(0, y, 0, 1.006, t, 1.006, c));
  if (id === 'block_wood') { ring(-.17, dk); ring(.17, dk); }
  else if (id === 'block_brick') {
    for (const y of [-.25, 0, .25]) ring(y, 0xb8b0a2, .04);
    for (const [x, y] of [[-.2, -.375], [.25, -.375], [0, -.125], [-.3, .125], [.2, .125], [0, .375]]) { out.push(B(x, y, .502, .04, .21, .004, 0xb8b0a2)); out.push(B(.502, y, x, .004, .21, .04, 0xb8b0a2)); }
  } else if (id === 'block_conc') { ring(0, dk, .025); out.push(B(.1, .25, .502, .02, .5, .004, dk), B(.502, -.25, -.15, .004, .5, .02, dk)); }
  else if (id === 'block_steel') { for (const a of [-.4, .4]) for (const b of [-.4, .4]) out.push(B(a, b, .5, .07, .07, .03, lt), B(.5, b, a, .03, .07, .07, lt), B(a, .5, b, .07, .03, .07, lt)); }
  else if (id === 'block_log') { out.push(B(0, 0, .502, .84, .84, .004, 0x9a7a52), B(0, 0, .505, .5, .5, .004, 0x86683f), B(0, 0, .508, .2, .2, .004, 0x9a7a52)); ring(0, dk, .03); }
  else if (id === 'block_sandbag') { out.length = 0; out.push(B(0, -.25, 0, 1, .48, 1, col), B(0, .25, 0, .96, .48, .96, col), B(0, 0, 0, 1.004, .03, 1.004, dk), B(.2, .25, .485, .03, .3, .02, dk)); }
  else if (id === 'block_tin') { for (let k = 0; k < 5; k++) { const u = -.4 + k * .2; out.push(B(u, 0, .51, .07, 1, .03, lt), B(.51, 0, u, .03, 1, .07, lt)); } }
  else if (id === 'block_stone') { out.push(B(0, .1, 0, 1.006, .03, 1.006, dk), B(-.15, -.2, .502, .03, .6, .004, dk), B(.502, .32, .2, .004, .42, .03, dk), B(.25, .3, .502, .03, .4, .004, dk)); }
  else if (id === 'block_glass') {
    out.length = 0;
    const f = 0x6a7a7c;
    out.push(B(0, 0, 0, .9, .9, .9, col));
    for (const y of [-.47, .47]) out.push(B(0, y, 0, 1, .06, 1, f));
    for (const x of [-.47, .47]) for (const z of [-.47, .47]) out.push(B(x, 0, z, .06, 1, .06, f));
    out.push(B(-.15, .15, .46, .08, .3, .004, 0xf4fbfb), B(-.02, .26, .46, .06, .14, .004, 0xf4fbfb));
  }
  return out;
}

const VIEW = {
  gun: { yaw: 14, pitch: 16, aspect: 2 },
  tool: { yaw: 14, pitch: 16, aspect: 2 },
  block: { yaw: 38, pitch: 28, aspect: 1 },
  flat: { yaw: 16, pitch: 12, aspect: 2 },
};

// Which way an item's own model is turned to lie across the icon. Guns point along -z, so the muzzle goes to the right and you see the
// gun's right side; hand tools stand up from the grip, so they are laid down with the head to the right and the blade up.
const toIcon = {
  gun: ([x, y, z]) => [-z, y, x],
  tool: ([x, y, z]) => [y, -z, -x],
  icon: (p) => p,
};

function modelFor(id) {
  const it = ITEMS[id] || {};
  if (it.type === 'block') {
    const m = it.mat | 0, P = PALETTE;
    let col = hex(P[m * 4], P[m * 4 + 1], P[m * 4 + 2]);
    if (id === 'block_glass') col = 0x9cc6c8;
    return { boxes: blockModel(id, col), basis: 'icon', view: VIEW.block };
  }
  if (MODELS[id] && !id.startsWith('block_')) {
    const tool = it.type === 'melee';
    return { boxes: MODELS[id].concat(id === 'lmg' ? LMG_COVER.concat(LMG_BOX) : []), basis: tool ? 'tool' : 'gun', view: tool ? VIEW.tool : VIEW.gun };
  }
  if (EXTRA[id]) return { boxes: EXTRA[id], basis: 'icon', view: /papers|metrocard|jacket|riot|tactical/.test(id) ? VIEW.flat : VIEW.gun };
  return null;
}

let gl = null, prog = null, canvas = null, out2d = null;
const cache = {};
const SS = 2;   // drawn at twice the size and scaled down, for clean edges

function setup() {
  canvas = document.createElement('canvas');
  gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true, alpha: true });
  if (!gl) return false;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aN; layout(location=2) in vec3 aCol; layout(location=3) in float aGlow;
uniform mat4 uM; out vec3 vN; out vec3 vCol; out float vGlow;
void main(){ vN=aN; vCol=aCol; vGlow=aGlow; gl_Position=uM*vec4(aPos,1.); }`));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; in vec3 vN; in vec3 vCol; in float vGlow; out vec4 o;
void main(){
  vec3 n=normalize(vN), L=normalize(vec3(-.42,.78,.46));
  float d=max(dot(n,L),0.), rim=pow(1.-abs(n.z),2.)*.08;
  vec3 c=vCol*(.46+.72*d)+rim+(n.y>.5?.035:0.);
  o=vec4(vGlow>.5?vCol*1.25:c,1.);
}`));
  gl.linkProgram(prog);
  out2d = document.createElement('canvas');
  return true;
}

function render(id) {
  const m = modelFor(id);
  if (!m || (!gl && !setup())) return null;
  const { boxes, view } = m, basis = toIcon[m.basis];
  const cy = Math.cos(view.yaw * Math.PI / 180), sy = Math.sin(view.yaw * Math.PI / 180), cp = Math.cos(view.pitch * Math.PI / 180), sp = Math.sin(view.pitch * Math.PI / 180);
  // Into view space: a turn about the vertical, then tipped towards you so the top shows.
  const rot = ([x, y, z]) => { const x1 = x * cy + z * sy, z1 = -x * sy + z * cy; return [x1, y * cp - z1 * sp, y * sp + z1 * cp]; };
  const v = [];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const part of boxes) {
    if (!Array.isArray(part)) continue;
    const [x, y, z, w, h, d, col, glow = 0] = part, hx = w / 2, hy = h / 2, hz = d / 2;
    // Dark gunmetal reads as a hole on a dark panel: everything is lifted a little towards grey.
    const r = .1 + .92 * ((col >> 16) & 255) / 255, g = .1 + .92 * ((col >> 8) & 255) / 255, b = .1 + .92 * (col & 255) / 255;
    const quad = (n, ...ps) => {
      const nn = rot(basis(n));
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const p = rot(basis([x + ps[k][0], y + ps[k][1], z + ps[k][2]]));
        v.push(p[0], p[1], p[2], nn[0], nn[1], nn[2], r, g, b, Math.max(0, glow));
        x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
      }
    };
    quad([1, 0, 0], [hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]);
    quad([-1, 0, 0], [-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]);
    quad([0, 1, 0], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]);
    quad([0, -1, 0], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]);
    quad([0, 0, 1], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]);
    quad([0, 0, -1], [hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]);
  }
  if (!v.length) return null;
  const W = view.aspect === 1 ? 128 : 224, H = view.aspect === 1 ? 128 : 112;
  canvas.width = W * SS; canvas.height = H * SS;
  // Fitted to the picture with a margin, keeping its proportions.
  const cx = (x0 + x1) / 2, cyy = (y0 + y1) / 2, span = Math.max((x1 - x0) / (W * .9), (y1 - y0) / (H * .86));
  const sx = 2 / (span * W), syy = 2 / (span * H), zr = Math.max(1e-3, z1 - z0);
  const M = new Float32Array([sx, 0, 0, 0, 0, syy, 0, 0, 0, 0, -2 / zr, 0, -cx * sx, -cyy * syy, (z0 + z1) / zr, 1]);
  const buf = gl.createBuffer(), vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  const st = 40;
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, st, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, st, 24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, st, 36);
  gl.viewport(0, 0, W * SS, H * SS);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.useProgram(prog);
  gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'uM'), false, M);
  gl.drawArrays(gl.TRIANGLES, 0, v.length / 10);
  gl.bindVertexArray(null);
  gl.deleteBuffer(buf); gl.deleteVertexArray(vao);
  // Down to size, with a faint pale edge round it so a dark thing still stands off a dark panel.
  out2d.width = W; out2d.height = H;
  const x = out2d.getContext('2d', { willReadFrequently: true });
  x.clearRect(0, 0, W, H);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(canvas, 0, 0, W, H);
  const img = x.getImageData(0, 0, W, H), d = img.data, a = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = d[i * 4 + 3];
  for (let yy = 1; yy < H - 1; yy++) for (let xx = 1; xx < W - 1; xx++) {
    const i = yy * W + xx;
    if (a[i] > 40) continue;
    const near = Math.max(a[i - 1], a[i + 1], a[i - W], a[i + W]);
    if (near > 120) { d[i * 4] = 233; d[i * 4 + 1] = 228; d[i * 4 + 2] = 216; d[i * 4 + 3] = Math.max(a[i], 46); }
  }
  x.putImageData(img, 0, 0);
  return out2d.toDataURL('image/png');
}

// The picture for an item, as a data URL, or null if it has none (or the page has no WebGL to draw it with).
export function itemIcon(id) {
  if (cache[id] === undefined) {
    try { cache[id] = render(id); } catch (e) { console.warn('item icon', id, e); cache[id] = null; }
  }
  return cache[id];
}

export function hasItemIcon(id) { return !!modelFor(id); }
