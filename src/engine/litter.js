// Broken bits: what is left lying where something came down, smaller than a block. Each bit is a piece of the very block that fell and
// broken the way that stuff breaks: timber into planks, beams and splinters, concrete and brick into lumps, slabs and the odd bent bar,
// sheet metal into bent sheets and struts, earth and sandbags into clods. They land where the pieces are seen to land, when they land,
// and pile up on one another, so a gap in a wall has its wall lying in it. Only to look at: nothing walks on them or is stopped by them,
// so they can fill the gap itself, where a block would shut it. What can be climbed over is laid beside them as blocks (main.js
// tornRubble). The oldest go when there is no more room, and they go with the ground under them, or when the crew clears up.
import { WX, WZ, G } from '../shared/constants.js';
import { M, PALETTE, FLAGS, F_LEAF, F_CLOTH } from '../shared/materials.js';
import { holeKind } from './decals.js';

const CAP = 16000, F = 14, OUT = 12, PILE_MAX = .7;
const rand = Math.random;
const CONCRETE = new Set([M.CONCRETE, M.CONCRETE_D, M.JERSEY, M.BLOCK_CONC].filter(Boolean));
const RGB = (id) => [PALETTE[id * 4] / 255, PALETTE[id * 4 + 1] / 255, PALETTE[id * 4 + 2] / 255];

// A box of any length, breadth and thickness, turned any way: lit by the fragment shader that lights every other piece of a block.
export const LITTER_VS = /* glsl */`#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 iPos;
layout(location=3) in vec3 iSize;
layout(location=4) in vec3 iTurn;   // its heading, then how far it is tipped up along its length, then rolled over across it
layout(location=5) in vec3 iCol;
uniform mat4 uViewProj;
flat out vec4 vHome;
flat out vec4 vLook;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vCol;
out float vGlow;
out float vMetal;
out vec3 vLoc;
out vec3 vLocN;
flat out float vBuilt;
flat out float vSeed;
flat out float vSpeed;
flat out float vCar;
out vec3 vCarAt;
flat out vec3 vMPos;
flat out float vBlock;
void main(){
  float a=cos(iTurn.x),b=sin(iTurn.x),c=cos(iTurn.y),d=sin(iTurn.y),e=cos(iTurn.z),f=sin(iTurn.z);
  mat3 R=mat3(a,0,-b, 0,1,0, b,0,a)*mat3(1,0,0, 0,c,-d, 0,d,c)*mat3(e,f,0, -f,e,0, 0,0,1);
  vec3 p=R*(aPos*iSize)+iPos;
  vWorld=p; vNormal=R*aNormal; vCol=iCol;
  // The mottle on a face is fixed to the piece: no two alike, and as fine on a big one as on a small one.
  vLoc=aPos*iSize*1.7+fract(iPos*vec3(.37,0.,.61))*9.; vLocN=aNormal;
  vHome=vec4(0.); vLook=vec4(0.); vGlow=0.; vMetal=0.; vBuilt=0.; vSeed=0.; vSpeed=0.; vCar=0.; vCarAt=vec3(0.); vMPos=vec3(0.); vBlock=1.;
  gl_Position=uViewProj*vec4(p,1.);
}`;

// The same light as any other piece of a block, but for one thing. A piece in the air is there for a second, and under cover it is simply
// dark; these lie for good beside the blocks they came from, and under a walkway or in a doorway those still get what daylight comes in
// from the side. So these do too, by how much of the ground round about is out under the sky.
const DARK = 'sky=underSky(vWorld+vec3(0.,.6,0.),1.)*mix(.12,1.,smoothstep(.15,.85,o));';
export function litterShader(fs) {
  if (!fs.includes(DARK)) console.warn('Litter: the cube shader has changed, so broken bits under cover will look too dark.');
  return fs.replace(DARK, 'sky=max(underSky(vWorld+vec3(0.,.6,0.),1.),.8)*mix(.16,1.,smoothstep(.05,.8,o));');
}

export class Litter {
  constructor(gl, world) {
    this.world = world;
    // x, how high its middle is above what it lies on, z, size (3), turn (3), colour (3), when it lands, the block height it lies on.
    this.d = new Float32Array(CAP * F);
    this.on = new Uint8Array(CAP);
    this.adds = new Float32Array(CAP);    // how much it adds to the pile it is in
    this.keys = new Float64Array(CAP);
    this.out = new Float32Array(CAP * OUT);
    this.pile = new Map();                // how deep they lie, by half blocks
    this.grass = null;                    // told where it has got deep, so nothing grows up through it
    this.clear();
    const v = [], h = .5;
    const face = (n, ...c) => { for (const k of [0, 1, 2, 0, 2, 3]) v.push(...c[k], ...n); };
    face([1, 0, 0], [h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h]);
    face([-1, 0, 0], [-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h]);
    face([0, 1, 0], [-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h]);
    face([0, -1, 0], [-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]);
    face([0, 0, 1], [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]);
    face([0, 0, -1], [h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.out.byteLength, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 4; k++) {
      gl.enableVertexAttribArray(2 + k);
      gl.vertexAttribPointer(2 + k, 3, gl.FLOAT, false, OUT * 4, k * 12);
      gl.vertexAttribDivisor(2 + k, 1);
    }
    gl.bindVertexArray(null);
  }

  clear() {
    this.on.fill(0);
    this.pile.clear();
    this.head = 0; this.used = 0; this.live = 0; this.sweep = 0;
    this.n = 0; this.t = 0; this.lastLand = 0; this.wait = 0;
    this.dirty = true;
    this.cx = this.cz = 1e9;
  }

  // How freely it can be handed out: less and less as it fills, so a whole wall coming down leaves something everywhere along it and the
  // first of it is still there at the end.
  room() { return 1 - .85 * this.live / CAP; }

  solid(x, y, z) { const id = this.world.get(x, y, z); return !!id && !(FLAGS[id] & (F_LEAF | F_CLOTH)); }

  // What something let go of at this height comes to rest on: the height of the first clear block over it, or -1 for nowhere.
  ground(x, y, z) {
    if (x < 1 || z < 1 || x >= WX - 1 || z >= WZ - 1 || this.world.L.ground[z * WX + x] === G.WATER) return -1;
    let k = 0;
    while (this.solid(x, y, z)) { if (++k > 1) return -1; y++; }
    for (k = 0; k < 60 && y > 1; k++, y--) if (this.solid(x, y - 1, z)) return y;
    return -1;
  }

  remove(i) {
    if (!this.on[i]) return;
    this.on[i] = 0; this.live--; this.dirty = true;
    const k = this.keys[i], h = (this.pile.get(k) || 0) - this.adds[i];
    if (h > .01) this.pile.set(k, h); else this.pile.delete(k);
  }

  // One bit of what the block was, let go at a height over a spot, landing after a while. lean: propped up on something, not lying flat.
  // by: the height of the block it is known to lie on, where that has not come down yet itself.
  bit(x, y, z, id, after, lean = false, by = -1) {
    const kind = holeKind(id), r = rand();
    if (!kind) return false;
    let w, t, l, tip = (rand() - .5) * .3, roll = (rand() - .5) * .3, c = RGB(id), k = .95 + rand() * .36;
    if (kind === 2) {
      if (r < .3) { w = .05 + rand() * .06; t = .04 + rand() * .04; l = .25 + rand() * .45; }                             // a splinter
      else if (r < .46) { w = .2 + rand() * .14; t = .18 + rand() * .12; l = .7 + rand() * 1; }                            // a beam
      else { w = .17 + rand() * .17; t = .05 + rand() * .06; l = .5 + 1.5 * Math.pow(rand(), 1.5); }                       // a board
      // Torn open, the wood inside is paler than the weathered face of it.
      if (r < .3 || rand() < .2) { const g = (c[0] + c[1] + c[2]) / 3; c = [c[0] * .5 + g * .2 + .16, c[1] * .5 + g * .2 + .145, c[2] * .5 + g * .2 + .11]; }
      if (lean || rand() < .16) tip = (.25 + rand() * .65) * (rand() < .5 ? -1 : 1);
    } else if (kind === 3) {
      if (r < .28) { w = .07 + rand() * .07; t = .07 + rand() * .06; l = .6 + rand() * 1; }                                // a strut
      else { w = .3 + rand() * .5; t = .03 + rand() * .03; l = .4 + rand() * .7; }                                        // a piece of sheet
      tip *= 2.2; roll *= 2;
      if (lean) tip = (.5 + rand() * .6) * (rand() < .5 ? -1 : 1);
    } else if (kind === 4) {
      const s = .12 + .42 * Math.pow(rand(), 1.8);
      w = s * (.8 + rand() * .5); t = s * (.4 + rand() * .3); l = s * (.8 + rand() * .6);
    } else {
      if (r < .035 && CONCRETE.has(id)) { w = t = .045; l = .7 + rand() * .8; c = RGB(M.RUST); tip = .3 + rand() * .7; }   // a bar out of it
      else if (r < .16) { w = .35 + rand() * .35; t = .14 + rand() * .12; l = .45 + rand() * .4; }                         // a slab
      else { const s = .11 + .5 * Math.pow(rand(), 2.3); w = s * (.7 + rand() * .5); t = s * (.5 + rand() * .45); l = s * (.8 + rand() * .6); tip *= 2.2; roll *= 2.2; }
      if (lean && l > .4) tip = (.4 + rand() * .5) * (rand() < .5 ? -1 : 1);
      // A fresh break is paler than a face that has stood out in the weather, and there is dust on all of it.
      if (rand() < .35) k *= 1.16;
    }
    const ix = Math.floor(x), iz = Math.floor(z), base = by >= 0 ? by : this.ground(ix, Math.floor(y), iz);
    if (base < 0) return false;
    const key = Math.floor(x * 2) + Math.floor(z * 2) * 20000, deep = this.pile.get(key) || 0;
    if (deep > PILE_MAX) return false;
    const up = .5 * (t * Math.abs(Math.cos(tip) * Math.cos(roll)) + l * Math.abs(Math.sin(tip)) + w * Math.abs(Math.sin(roll)));
    const i = this.head, q = i * F, d = this.d;
    this.remove(i);
    this.head = (this.head + 1) % CAP;
    this.used = Math.max(this.used, i + 1);
    d[q] = x; d[q + 1] = deep * .8 + up * .88; d[q + 2] = z;
    d[q + 3] = w; d[q + 4] = t; d[q + 5] = l;
    d[q + 6] = rand() * 6.283; d[q + 7] = tip; d[q + 8] = roll;
    d[q + 9] = Math.min(1, c[0] * k); d[q + 10] = Math.min(1, c[1] * k); d[q + 11] = Math.min(1, c[2] * k);
    d[q + 12] = this.t + after; d[q + 13] = base;
    this.on[i] = 1; this.live++; this.dirty = true;
    this.keys[i] = key;
    const add = this.adds[i] = Math.min(.3, w * t * l * 4 * .8 + t * .12);
    this.pile.set(key, deep + add);
    this.lastLand = Math.max(this.lastLand, d[q + 12]);
    if (deep < .16 && deep + add >= .16 && this.grass) this.grass.poke(ix, iz);
    return true;
  }

  // What a list of blocks coming down leaves: each goes over the way the lot of it goes (dx, dz; speed(h): how fast, at h over its foot,
  // y0) and breaks where it lands.
  spill(list, dx, dz, y0, speed) {
    const n = list.length / 4;
    if (!n) return;
    const per = Math.min(2.6, 380 / n) * this.room();
    for (let k = 0; k < list.length; k += 4) {
      const x = list[k], y = list[k + 1], z = list[k + 2], id = list[k + 3];
      let m = per + rand();
      if (m < 1 || !holeKind(id)) continue;
      const foot = this.ground(x, y, z);
      if (foot < 0) continue;
      const h = Math.max(0, y - foot), fall = Math.sqrt(2 * Math.max(.2, h) / 14.5), far = speed(Math.max(0, y - y0)) * fall;
      for (; m >= 1; m--) {
        // Breaking up, some of it goes further than the block did and some drops where it is.
        const d = far * (.45 + rand() * .95), a = rand() * 6.283, o = .9 * Math.sqrt(rand());
        const px = x + .5 + dx * d + Math.cos(a) * o, pz = z + .5 + dz * d + Math.sin(a) * o, after = fall + .12 + rand() * .22;
        if (!this.bit(px, y, pz, id, after)) this.bit(x + .5 + dx * d * .3, y, z + .5 + dz * d * .3, id, after);
      }
    }
  }

  // Round a block of it that has come down whole: bits propped against its sides and lying on it, so it sits in the heap, not on the grass.
  nest(x, y, z, id, after) {
    const full = this.room();
    for (let k = Math.round(5 * full); k > 0; k--) {
      const a = Math.floor(rand() * 4) * 1.5708, s = (rand() - .5) * .9, o = .56 + rand() * .22, i = this.head;
      if (this.bit(x + .5 + Math.cos(a) * o - Math.sin(a) * s, y, z + .5 + Math.sin(a) * o + Math.cos(a) * s, id, after + rand() * .1, true)) {
        // Its length along the side it leans on, or up against it.
        this.d[i * F + 6] = -a + (rand() < .5 ? 1.5708 : 0) + (rand() - .5) * .5;
      }
    }
    for (let k = Math.round(2 * full); k > 0; k--) this.bit(x + .2 + rand() * .6, y + 1, z + .2 + rand() * .6, id, after + .05 + rand() * .15, false, y + 1);
  }

  clearBox(x0, z0, x1, z1) {
    for (let i = 0; i < this.used; i++) {
      if (!this.on[i]) continue;
      const x = this.d[i * F], z = this.d[i * F + 2];
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1) this.remove(i);
    }
  }

  // Deep enough here that nothing grows up through it?
  deep(x, z) {
    const a = x * 2 + z * 2 * 20000, P = this.pile;
    return P.size > 0 && (P.get(a) || 0) + (P.get(a + 1) || 0) + (P.get(a + 20000) || 0) + (P.get(a + 20001) || 0) > .3;
  }

  // Still on something? A share of them looked at each frame: one with a block put down on it comes up on top, one with the ground gone
  // from under it drops to what is below.
  settle(i) {
    const d = this.d, q = i * F, W = this.world, x = Math.floor(d[q]), z = Math.floor(d[q + 2]), y = d[q + 13];
    if (d[q + 12] + .6 > this.t || !W.isLoaded(x, y, z)) return;
    if (this.solid(x, y, z)) {
      if (this.solid(x, y + 1, z)) { this.remove(i); return; }
      d[q + 13] = y + 1; this.dirty = true;
    } else if (!this.solid(x, y - 1, z)) {
      const b = this.ground(x, y, z);
      if (b < 0) { this.remove(i); return; }
      d[q + 13] = b; this.dirty = true;
    }
  }

  // range: how far off the biggest of them are drawn, 1 as made; the small ones go first.
  update(dt, cam, range = 1) {
    this.t += dt;
    if (!this.live && !this.n) return;
    for (let k = Math.min(this.used, 400); k > 0; k--) {
      if (this.sweep >= this.used) this.sweep = 0;
      if (this.on[this.sweep]) this.settle(this.sweep);
      this.sweep++;
    }
    if (this.lastLand > this.t - .2) this.dirty = true;
    if (Math.hypot(cam.x - this.cx, cam.z - this.cz) > 5) this.dirty = true;
    if (!this.dirty || (this.wait -= dt) > 0) return;
    this.wait = .06; this.dirty = false;
    this.cx = cam.x; this.cz = cam.z;
    const d = this.d, o = this.out;
    let n = 0;
    for (let i = 0; i < this.used; i++) {
      if (!this.on[i]) continue;
      const q = i * F;
      if (d[q + 12] > this.t) continue;
      const dx = d[q] - cam.x, dz = d[q + 2] - cam.z, big = Math.max(d[q + 3], d[q + 5]), far = (24 + big * 95) * range;
      if (dx * dx + dz * dz > far * far) continue;
      const a = n++ * OUT;
      o[a] = d[q]; o[a + 1] = d[q + 13] + d[q + 1]; o[a + 2] = d[q + 2];
      for (let k = 3; k < 12; k++) o[a + k] = d[q + k];
    }
    this.n = n;
    this.fresh = true;
  }

  draw(gl, renderer) {
    if (!this.n) return;
    const p = renderer.pLitter.use();
    renderer.frameUniforms(p);
    renderer.bindRainMap(p);
    gl.activeTexture(gl.TEXTURE0);
    if (p.u.uGlassPass) gl.uniform1i(p.u.uGlassPass, 0);
    if (this.fresh) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.out, 0, this.n * OUT);
      this.fresh = false;
    }
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.n);
    renderer.stats.draws++;
    renderer.stats.tris += this.n * 12;
  }
}
