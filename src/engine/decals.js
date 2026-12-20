// Bullet holes: where a round from a player's gun hits a block and the block holds, a mark stays on the face it hit. Drawn over the
// finished blocks by multiplying what is already there, so a hole is lit like the wall it is in: by the sun, a lamp or your torch, and gone
// dark at night along with everything else. The pale parts (chipped stone, bare metal, torn wood) are worked out from the block's own
// colour: what they should look like over what the block is, so a chip in black tarmac shows grey just as a chip in pale concrete shows
// paler. In little square pixels of a sixteenth of a block, on the block's own grid, so they sit with the blocks rather than on them.
// (Where the card cannot draw in high range, the pale parts are lost and only the dark of the hole is left.)
import { FLAGS, F_GLASS, F_EMISSIVE, F_LEAF, F_CLOTH, F_MOVER, M, PALETTE } from '../shared/materials.js';

const CAP = 640;
const STRIDE = 12;
// What a round does to it: 0 nothing that stays (glass, lamps, leaves, cloth that moves), 1 stone, brick, concrete and the like (a pale
// chipped crater round a dark hole), 2 wood (a hole with the grain torn out either side), 3 metal (a dark hole in a ring of bright bare
// metal), 4 soft (soil, sand, bedding: a dark divot and what it threw up).
const KIND = new Uint8Array(256).fill(1);
KIND[0] = 0;
for (let id = 1; id < 256; id++) if (FLAGS[id] & (F_GLASS | F_EMISSIVE | F_LEAF | F_CLOTH | F_MOVER)) KIND[id] = 0;
const set = (k, names) => { for (const n of names) if (M[n]) KIND[M[n]] = k; };
// The church's stained glass is glass, whatever the table says about it.
set(0, ['CAR_GLASS', 'HEADLIGHT', 'TAILLIGHT', 'WIN_LIT', 'FIRE', 'LAMP', 'LAMP_AMBER', 'BEDROCK', 'STAINED']);
set(2, ['WOOD_FLOOR', 'DOOR', 'WOOD', 'WOOD_D', 'PLANK', 'TANK', 'TRUNK', 'CRATE', 'CRATE_AMMO', 'TRUNK_LOOT', 'CRATE_OPEN', 'BLOCK_WOOD',
  'LOG', 'BARRICADE', 'BARRICADE2', 'CLAP_W', 'CLAP_B', 'CLAP_Y', 'CLAP_G', 'BARN_R']);
set(3, ['CASTIRON', 'STEEL', 'STEEL_D', 'ALUM', 'COPPER', 'GOLD', 'IRON', 'SHELF', 'TAXI', 'CAR_W', 'CAR_K', 'CAR_R', 'CAR_B', 'CAR_S', 'BUS',
  'BURNT', 'CONT_R', 'CONT_B', 'CONT_O', 'CONT_G', 'BLOCK_STEEL', 'SHUTTER', 'ROOF_TIN', 'RUST', 'SIGN_K']);
set(4, ['DIRT', 'GRASS', 'GRASS2', 'GRASS_DRY', 'SAND', 'GRAVEL', 'PATH', 'SOIL', 'SANDBAG', 'HAY', 'SNOW', 'CARPET', 'MATTRESS', 'PILLOW',
  'BLANKET_G', 'BLANKET_R', 'BLANKET_B', 'BLANKET_C', 'BEDROLL', 'TIRE']);
export const holeKind = (id) => KIND[id];

const VS = /* glsl */`#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iPos;    // the middle of the mark, on the face; a seed of its own
layout(location=2) in vec4 iInfo;   // which way the face looks (0-5), kind + 8 x where its edges stop, half its size, how big a round
layout(location=3) in vec4 iCol;    // the block's own colour, linear; 1 if it may only darken
uniform mat4 uViewProj;
out vec2 vUV;
out vec3 vWorld;
flat out vec2 vC;
flat out vec2 vB;
flat out vec3 vN;
flat out vec3 vCol;
flat out float vDark;
flat out float vKind;
flat out float vMask;
flat out float vK;
flat out float vSeed;
void main(){
  int ax=int(iInfo.x+.5);
  vec3 n=ax==0?vec3(1,0,0):ax==1?vec3(-1,0,0):ax==2?vec3(0,1,0):ax==3?vec3(0,-1,0):ax==4?vec3(0,0,1):vec3(0,0,-1);
  vec3 t1=ax<2?vec3(0,0,1):vec3(1,0,0);
  vec3 t2=ax==2||ax==3?vec3(0,0,1):vec3(0,1,0);
  float R=iInfo.z;
  vec3 wp=iPos.xyz+n*.004+(t1*aCorner.x+t2*aCorner.y)*R;
  vec3 b=floor(iPos.xyz-n*.5);
  vUV=vec2(dot(wp,t1),dot(wp,t2))*16.;
  vC=floor(vec2(dot(iPos.xyz,t1),dot(iPos.xyz,t2))*16.+.5);
  vB=vec2(dot(b,t1),dot(b,t2));
  vN=n;
  vCol=iCol.rgb;
  vDark=iCol.w;
  float km=floor(iInfo.y+.5);
  vKind=mod(km,8.);
  vMask=floor(km/8.);
  vK=iInfo.w;
  vSeed=iPos.w;
  vWorld=wp;
  gl_Position=uViewProj*vec4(wp,1.);
}`;

const FS = /* glsl */`#version 300 es
precision highp float;
precision highp int;
in vec2 vUV;
in vec3 vWorld;
flat in vec2 vC;
flat in vec2 vB;
flat in vec3 vN;
flat in vec3 vCol;
flat in float vDark;
flat in float vKind;
flat in float vMask;
flat in float vK;
flat in float vSeed;
uniform vec3 uCam;
uniform float uFogDensity;
layout(location=0) out vec4 outCol;
float h21(vec2 p,float s){
  uvec2 q=uvec2(ivec2(p)+ivec2(4096));
  uint h=q.x*1597334677u^q.y*3812015801u^uint(s*65521.)*2654435761u;
  h=(h^(h>>16))*2246822519u; h^=h>>13; h*=3266489917u; h^=h>>16;
  return float(h)*(1./4294967295.);
}
void main(){
  vec3 v=uCam-vWorld;
  if(dot(v,vN)<=0.) discard;
  // Cut off where the face stops: at an edge or a corner. Where the wall runs on into the next block, it runs on into that too.
  vec2 f2=vUV/16.-vB;
  int mk=int(vMask+.5);
  bool lo1=f2.x<0.,hi1=f2.x>1.,lo2=f2.y<0.,hi2=f2.y>1.;
  if(((mk&1)!=0&&lo1)||((mk&2)!=0&&hi1)||((mk&4)!=0&&lo2)||((mk&8)!=0&&hi2)) discard;
  if(((mk&16)!=0&&lo1&&lo2)||((mk&32)!=0&&hi1&&lo2)||((mk&64)!=0&&lo1&&hi2)||((mk&128)!=0&&hi1&&hi2)) discard;
  vec2 cell=floor(vUV-vC);
  vec2 pc=cell+.5;
  float r=length(pc), k=vK, j=h21(cell,vSeed), j2=h21(cell.yx+vec2(17.,5.),vSeed);
  // How far out the edge comes, round the hole: uneven, but in a line, not pixel by pixel (eight ways round, blended between).
  float ang=atan(pc.y,pc.x)*1.2732+8.,s0=floor(ang);
  float jr=mix(h21(vec2(mod(s0,8.),3.),vSeed),h21(vec2(mod(s0+1.,8.),3.),vSeed),smoothstep(0.,1.,ang-s0));
  // Up the wall (the second way across a wall face is up): the lip over a hole is in its own shadow, the one under it catches the light.
  float up=abs(vN.y)<.5?sign(pc.y):0.;
  vec3 base=max(vCol,vec3(.004));
  vec3 f=vec3(1.);
  int kind=int(vKind+.5);
  if(kind==1){
    // Stone, brick, concrete, tarmac: a dark hole, the pit round it, and a pale ring of fresh-broken stuff with bits missing from its edge.
    vec3 chip=max(base*1.3,vec3(.075,.072,.066))/base;
    if(r<max(.75,k)) f=vec3(.18);
    else if(r<max(1.5+jr*.3,(1.6+jr*.6)*k)) f=vec3(.6-up*.12);
    else if(r<max(2.1+jr*.6,(2.5+jr*1.1)*k)) f=j2<.12?vec3(1.):chip*(1.+up*.05);
    else if(r<max(3.,3.9*k)&&j>.82) f=j2<.5?vec3(.86):mix(vec3(1.),chip,.6);
    else discard;
  } else if(kind==2){
    // Wood: the hole, the grain torn out along the boards either side of it in pale splinters, and dark where it split.
    vec3 raw=max(base*1.35,vec3(.28,.18,.10))/base;
    float al=abs(pc.x)/k, ac=abs(pc.y)/k;
    if(r<max(.75,.95*k)) f=vec3(.16);
    else if(ac<max(1.,1.4/k)&&al<2.2+jr*1.6+j*.6) f=j2<.22?vec3(.66):raw;
    else if(ac<max(2.,2.4/k)&&al<1.5+jr*1.2) f=j2<.5?vec3(.76):mix(vec3(1.),raw,.7);
    else if(r<2.5*k&&j>.55) f=vec3(.8);
    else discard;
  } else if(kind==3){
    // Metal: punched through, the paint and the rust knocked off in a bright ring round it, a dent, and the odd fleck of bare metal.
    vec3 bare=max(base*1.25,vec3(.30,.31,.33))/base;
    if(r<max(.75,.85*k)) f=vec3(.12);
    else if(r<max(1.6+jr*.2,(1.75+jr*.4)*k)) f=j2<.14?mix(vec3(1.),bare,.5):bare*(1.+up*.06);
    else if(r<max(2.2,2.7*k)) f=vec3(.84-up*.08);
    else if(r<max(2.9,3.8*k)&&j>.84) f=mix(vec3(1.),bare,.7);
    else discard;
  } else {
    // Soil, sand, bedding: a dark divot and the dark spray of what it threw up, no edge to it.
    if(r<max(.75,1.1*k)) f=vec3(.3);
    else if(r<max(1.6+jr*.4,(2.2+jr*.7)*k)) f=vec3(.62);
    else if(r<max(2.8,3.6*k)&&j>.55) f=vec3(.82);
    else discard;
  }
  // Over the pale ring of one already there: only the dark of it, or the two rings brighten each other twice over.
  if(vDark>.5) f=min(f,vec3(1.));
  // Too far to make out: gone into the wall, and into the haze sooner on a thick day.
  float d=length(v);
  float fade=max(smoothstep(30.,64.,d),1.-exp(-uFogDensity*d));
  outCol=vec4(mix(min(f,vec3(16.)),vec3(1.),fade),1.);
}`;

const AXN = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const lin = (c) => Math.pow(c / 255, 2.2);

export class Decals {
  constructor(gl, world) {
    this.gl = gl;
    this.world = world;
    this.inst = new Float32Array(CAP * STRIDE);
    // Per mark: the block it is on, what that block was, and which way its face looks.
    this.blk = new Int32Array(CAP * 3);
    this.ids = new Uint16Array(CAP);
    this.axis = new Uint8Array(CAP);
    this.alive = new Uint8Array(CAP);
    this.head = 0;
    this.used = 0;
    this.live = 0;
    this.dirty = false;
    this.tick = 0;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Decal shader: ' + gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Decal program: ' + gl.getProgramInfoLog(p));
    // Shaped like the renderer's own programs, so its frameUniforms can fill in the camera and the haze.
    this.prog = { p, u: {} };
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); this.prog.u[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name); }
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.inst.byteLength, gl.DYNAMIC_DRAW);
    for (let a = 1; a <= 3; a++) {
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, STRIDE * 4, (a - 1) * 16);
      gl.vertexAttribDivisor(a, 1);
    }
    gl.bindVertexArray(null);
  }

  clear() {
    this.alive.fill(0);
    this.inst.fill(0);
    this.head = 0; this.used = 0; this.live = 0;
    this.dirty = true;
  }

  // A round that hit block (x, y, z) through the face looking along (nx, ny, nz), at (px, py, pz). size: 1 for an ordinary round, less
  // for a pellet, more for a heavy rifle.
  add(x, y, z, id, nx, ny, nz, px, py, pz, size = 1) {
    const kind = KIND[id];
    if (!kind || (!nx && !ny && !nz)) return;
    const W = this.world;
    const fid = W.get(x + nx, y + ny, z + nz);
    if (fid && !(FLAGS[fid] & (F_GLASS | F_LEAF))) return;
    const ax = nx > 0 ? 0 : nx < 0 ? 1 : ny > 0 ? 2 : ny < 0 ? 3 : nz > 0 ? 4 : 5;
    // On the face exactly, and far enough in from its edges that the hole itself is on the block that was hit.
    const cl = (v, b) => Math.min(b + .93, Math.max(b + .07, v));
    let cx = cl(px, x), cy = cl(py, y), cz = cl(pz, z);
    if (nx) cx = x + (nx > 0 ? 1 : 0); else if (ny) cy = y + (ny > 0 ? 1 : 0); else cz = z + (nz > 0 ? 1 : 0);
    // Right on top of one already there: that one will do. Close enough that their pale rings would overlap: this one only darkens, so a
    // burst of fire reads as one chipped patch with the holes in it.
    let dark = 0;
    const reach = .24 * Math.max(size, .8);
    for (let i = 0; i < this.used; i++) {
      if (!this.alive[i] || this.axis[i] !== ax) continue;
      const o = i * STRIDE, d = Math.hypot(this.inst[o] - cx, this.inst[o + 1] - cy, this.inst[o + 2] - cz);
      if (d < .05) return;
      if (!this.inst[o + 11] && d < reach + .24 * Math.max(this.inst[o + 7], .8)) dark = 1;
    }
    const i = this.head;
    this.head = (this.head + 1) % CAP;
    if (this.used < CAP) this.used++;
    if (!this.alive[i]) this.live++;
    this.alive[i] = 1;
    this.blk[i * 3] = x; this.blk[i * 3 + 1] = y; this.blk[i * 3 + 2] = z;
    this.ids[i] = id;
    this.axis[i] = ax;
    const o = i * STRIDE, inst = this.inst;
    inst[o] = cx; inst[o + 1] = cy; inst[o + 2] = cz; inst[o + 3] = Math.random();
    inst[o + 4] = ax; inst[o + 5] = kind + 8 * this.edges(i); inst[o + 6] = .3 * Math.max(size, .8); inst[o + 7] = size;
    inst[o + 8] = lin(PALETTE[id * 4]); inst[o + 9] = lin(PALETTE[id * 4 + 1]); inst[o + 10] = lin(PALETTE[id * 4 + 2]); inst[o + 11] = dark;
    this.dirty = true;
  }

  // Where the face it is on stops (bit set) rather than running on flat into the next block's face: each of its four edges, then each
  // of its four corners, for a wall that runs on both ways round a corner that is not there (a window, a step). Only into more of the
  // same: the pale of a chip is worked out from this block's colour, and on a block of another colour it would be wrong (iron's on steel
  // came out white), so at a seam between two materials it stops.
  edges(i) {
    const W = this.world, x = this.blk[i * 3], y = this.blk[i * 3 + 1], z = this.blk[i * 3 + 2], ax = this.axis[i], id = this.ids[i];
    const n = AXN[ax], t1 = ax < 2 ? [0, 0, 1] : [1, 0, 0], t2 = ax === 2 || ax === 3 ? [0, 0, 1] : [0, 1, 0];
    const open = (id) => !id || (FLAGS[id] & (F_GLASS | F_LEAF)) !== 0;
    const runsOn = (a, b) => {
      const ex = x + t1[0] * a + t2[0] * b, ey = y + t1[1] * a + t2[1] * b, ez = z + t1[2] * a + t2[2] * b;
      return W.get(ex, ey, ez) === id && open(W.get(ex + n[0], ey + n[1], ez + n[2]));
    };
    let mask = 0;
    if (!runsOn(-1, 0)) mask |= 1;
    if (!runsOn(1, 0)) mask |= 2;
    if (!runsOn(0, -1)) mask |= 4;
    if (!runsOn(0, 1)) mask |= 8;
    if (!runsOn(-1, -1)) mask |= 16;
    if (!runsOn(1, -1)) mask |= 32;
    if (!runsOn(-1, 1)) mask |= 64;
    if (!runsOn(1, 1)) mask |= 128;
    return mask;
  }

  // Gone with the block it was on, or with the face, once something is built over it. The edges are looked at again now and then, for
  // when the block beside it is shot away.
  validate() {
    const W = this.world, inst = this.inst, full = (++this.tick & 7) === 0;
    for (let i = 0; i < this.used; i++) {
      if (!this.alive[i]) continue;
      const x = this.blk[i * 3], y = this.blk[i * 3 + 1], z = this.blk[i * 3 + 2], n = AXN[this.axis[i]];
      const fid = W.get(x + n[0], y + n[1], z + n[2]);
      if (W.get(x, y, z) !== this.ids[i] || (fid && !(FLAGS[fid] & (F_GLASS | F_LEAF)))) {
        this.alive[i] = 0; this.live--;
        inst[i * STRIDE + 6] = 0;
        this.dirty = true;
        continue;
      }
      if (full) {
        const o = i * STRIDE + 5, km = KIND[this.ids[i]] + 8 * this.edges(i);
        if (inst[o] !== km) { inst[o] = km; this.dirty = true; }
      }
    }
  }

  draw(gl, r) {
    if (!this.used) return;
    this.validate();
    if (!this.live) return;
    if (this.dirty) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.inst, 0, this.used * STRIDE);
      this.dirty = false;
    }
    gl.useProgram(this.prog.p);
    r.frameUniforms(this.prog, false);
    // Whatever is there, times the mark: under 1 darkens, over 1 brightens (the scene is drawn in high range), 1 leaves it alone.
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.DST_COLOR, gl.ZERO, gl.ZERO, gl.ONE);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -4);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.used);
    gl.bindVertexArray(null);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
}
