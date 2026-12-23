// Debris cubes (voxel chunks, blood, casings) and soft sprites (smoke, fire, flashes, tracers).
import { PALETTE, FLAGS } from '../shared/materials.js';
import { aabbInFrustum } from './math.js';

const BLOOD_SCALE = 2.4, GORE_SCALE = 2;   // everything that bleeds goes through these
// Room for a building's worth of falling blocks on top of everything else (see onCollapse).
const CUBE_CAP = 28000;
// The glow given to a piece of a block (a falling one, a lump, a chip): read by the shader as "weather this like a wall", not as light.
const BLOCK = -.25, BLOCK_GLASS = -.4;
// Which of the two a block's pieces get: glass catches the sky, anything else is weathered like a wall.
const tagOf = (id) => (PALETTE[id * 4 + 3] & 2 ? BLOCK_GLASS : BLOCK);
// A falling block lit as if every face were out under the open sky with nothing round it: for one that comes with no word of how it stood.
const OPEN_SKY = 531440, OPEN_AO = 16777215;
const CUBE_INFO = 8;
const SPRITE_CAP = 10000;
const CUBE_STRIDE = 9;
const SPRITE_STRIDE = 15;
const rand = Math.random;

export class Particles {
  constructor(gl, world) {
    this.world = world;
    this.cn = 0;
    // x y z vx vy vz size r g b rot rotV life glow flags, then for a piece of a broken block: the size it shrinks to, how long it has been
    // shrinking. Then for a piece of something that stood, coming down (flags 2): how long it has been falling, when the slab round it
    // comes loose and when it comes loose of that, the block it was, how long it takes to turn to rubble, its slab's push, how it was lit
    // (sky, corners in two halves), what kind of block, the lean it goes over with, how far it has come apart (0 whole, 1 its slab loose,
    // 2 on its own), and how much faster it drops once on its own.
    const CF = 36;
    this.c = new Float32Array(CUBE_CAP * CF);
    this.CF = CF;
    this.cubeInst = new Float32Array(CUBE_CAP * CUBE_STRIDE);
    this.cubeInfo = new Float32Array(CUBE_CAP * CUBE_INFO);
    this.sn = 0;
    // x y z vx vy vz size grow r g b a fade rot rotV kind life stretch gravity, then for smoke that billows: its whole life, how hot
    // it was when it left the fire, and how thick it gets at its thickest.
    const SF = 22;
    this.windX = 0; this.windZ = 0;
    this.s = new Float32Array(SPRITE_CAP * SF);
    this.SF = SF;
    this.spriteInst = new Float32Array(SPRITE_CAP * SPRITE_STRIDE);
    this.onImpact = null;
    this.initGL(gl);
  }

  initGL(gl) {
    const v = [];
    const add = (n, a, b, c, d) => { for (const p of [a, b, c, a, c, d]) v.push(...p, ...n); };
    const h = .5;
    add([1, 0, 0], [h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h]);
    add([-1, 0, 0], [-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h]);
    add([0, 1, 0], [-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h]);
    add([0, -1, 0], [-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]);
    add([0, 0, 1], [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]);
    add([0, 0, -1], [h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]);
    this.cubeVAO = gl.createVertexArray();
    gl.bindVertexArray(this.cubeVAO);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    // The depth pass only needs position. Reuse the first vertex at each
    // corner across all three faces, keeping the colour pass's flat normals.
    const corners = new Map(), indices = new Uint8Array(36);
    for (let i = 0; i < indices.length; i++) {
      const key = (v[i * 6] > 0 ? 1 : 0) | (v[i * 6 + 1] > 0 ? 2 : 0) | (v[i * 6 + 2] > 0 ? 4 : 0);
      if (!corners.has(key)) corners.set(key, i);
      indices[i] = corners.get(key);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    this.cubeBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.cubeInst.byteLength, gl.DYNAMIC_DRAW);
    const s = CUBE_STRIDE * 4;
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, s, 0); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, s, 16); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, s, 32); gl.vertexAttribDivisor(4, 1);
    // What a falling piece of a building was, in a buffer of its own so everything else drawn as cubes (a bike) keeps its nine numbers.
    this.cubeInfoBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeInfoBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.cubeInfo.byteLength, gl.DYNAMIC_DRAW);
    const si = CUBE_INFO * 4;
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, si, 0); gl.vertexAttribDivisor(5, 1);
    gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, si, 16); gl.vertexAttribDivisor(6, 1);

    this.spriteVAO = gl.createVertexArray();
    gl.bindVertexArray(this.spriteVAO);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.spriteBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.spriteInst.byteLength, gl.DYNAMIC_DRAW);
    const ss = SPRITE_STRIDE * 4;
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, ss, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, ss, 16); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, ss, 32); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, ss, 48); gl.vertexAttribDivisor(4, 1);
    gl.bindVertexArray(null);
  }

  cube(x, y, z, vx, vy, vz, size, r, g, b, life, glow = 0, flags = 0) {
    if (this.cn >= CUBE_CAP) return -1;
    const c = this.c, k = this.cn++ * this.CF;
    c[k] = x; c[k + 1] = y; c[k + 2] = z; c[k + 3] = vx; c[k + 4] = vy; c[k + 5] = vz;
    c[k + 6] = size; c[k + 7] = r; c[k + 8] = g; c[k + 9] = b;
    c[k + 10] = rand() * 6.28; c[k + 11] = (rand() - .5) * 14; c[k + 12] = life; c[k + 13] = glow; c[k + 14] = flags;
    c.fill(0, k + 15, k + this.CF);
    return k;
  }

  sprite(kind, x, y, z, vx, vy, vz, size, grow, r, g, b, a, life, stretch = 0, gravity = 0) {
    if (this.sn >= SPRITE_CAP) return;
    const s = this.s, k = this.sn++ * this.SF;
    s[k] = x; s[k + 1] = y; s[k + 2] = z; s[k + 3] = vx; s[k + 4] = vy; s[k + 5] = vz;
    s[k + 6] = size; s[k + 7] = grow; s[k + 8] = r; s[k + 9] = g; s[k + 10] = b; s[k + 11] = a;
    s[k + 12] = a / life; s[k + 13] = rand() * 6.28; s[k + 14] = (rand() - .5) * .8; s[k + 15] = kind;
    s[k + 16] = life; s[k + 17] = stretch; s[k + 18] = gravity;
    s[k + 19] = 0; s[k + 20] = 0; s[k + 21] = 0;
  }

  // Smoke the way it really comes off a fire: small and thick where it leaves the flames, lit from underneath by them, then rising,
  // spreading and thinning out as it goes, leaning with the wind. Many small puffs, not one big disc. heat is how much of the fire's
  // glow it carries at first; shade is its colour (dark for burning cars and buildings, pale for wood and dust).
  smoke(x, y, z, size = 1, heat = .6, shade = .1, thick = .32, rise = 1) {
    if (this.sn >= SPRITE_CAP - 400) return;
    const g = shade * (.8 + rand() * .4), life = (5.5 + rand() * 4) * Math.sqrt(size);
    this.sprite(0, x + (rand() - .5) * .5 * size, y, z + (rand() - .5) * .5 * size, (rand() - .5) * .5, (1.4 + rand() * 1.2) * rise * Math.sqrt(size), (rand() - .5) * .5,
      size * (.3 + rand() * .2), size * (.45 + rand() * .35), g, g * .97, g * .93, thick, life);
    const k = (this.sn - 1) * this.SF, S = this.s;
    S[k + 12] = 0; S[k + 19] = life; S[k + 20] = heat; S[k + 21] = thick;
  }

  // What a building leaves hanging over itself when it comes down: a low, heavy cloud of dust rolling out across the ground.
  dustCloud(x, y, z, size = 4, out = 0, dirX = 0, dirZ = 0, shade = .42) {
    if (this.sn >= SPRITE_CAP - 400) return;
    // Dust from a collapse rolls out slowly and hangs there: a fraction of the push, barely rising, and the wind only nudges it.
    const g = shade * (.9 + rand() * .2), life = 12 + rand() * 12;
    this.sprite(0, x, y, z, dirX * out * .13 + (rand() - .5) * .15, .03 + rand() * .07, dirZ * out * .13 + (rand() - .5) * .15, size * (.6 + rand() * .4), size * (.1 + rand() * .1),
      g, g * .94, g * .85, .3, life);
    const k = (this.sn - 1) * this.SF, S = this.s;
    S[k + 12] = 0; S[k + 18] = .3; S[k + 19] = life; S[k + 20] = 0; S[k + 21] = .3;
  }

  // --- Effects -----------------------------------------------------------------
  // Bits knocked off a block. When the block itself has gone (whole), its pieces start out as the whole block, where it stood, and break
  // down to their own size within a fifth of a second as they fly: it comes apart rather than vanishing into chips. They move the same.
  debris(x, y, z, id, n = 6, power = 3, whole = false) {
    const r = PALETTE[id * 4] / 255, g = PALETTE[id * 4 + 1] / 255, b = PALETTE[id * 4 + 2] / 255, c = this.c;
    for (let i = 0; i < n; i++) {
      const s = .12 + rand() * .22;
      if (!whole) { this.cube(x + rand(), y + rand(), z + rand(), (rand() - .5) * power, rand() * power, (rand() - .5) * power, s, r, g, b, 2 + rand() * 2.5, tagOf(id), 1); continue; }
      const k = this.cube(x + .5, y + .5, z + .5, (rand() - .5) * power, rand() * power, (rand() - .5) * power, 1, r, g, b, 2 + rand() * 2.5, tagOf(id), 1);
      if (k >= 0) { c[k + 10] = 0; c[k + 15] = s; c[k + 16] = 0; }
    }
  }

  // A real piece of what came down: a whole block or a good part of one, thrown out and tumbling, that stays that size until it lands.
  // Thrown along with the chips when something big goes, so a wall coming apart has lumps in it, not only gravel.
  chunk(x, y, z, r, g, b, power = 4, up = 1, tag = BLOCK) {
    if (this.cn >= CUBE_CAP * .8) return;
    const s = .45 + rand() * .5, k = this.cube(x + .5, y + .5, z + .5, (rand() - .5) * power, (.3 + rand() * .7) * power * up, (rand() - .5) * power, s, r, g, b, 2.2 + rand() * 2, tag, 1);
    if (k >= 0) this.c[k + 11] *= .45;   // big pieces turn over slower than chips
  }

  chunkOf(x, y, z, id, power, up) {
    this.chunk(x, y, z, PALETTE[id * 4] / 255, PALETTE[id * 4 + 1] / 255, PALETTE[id * 4 + 2] / 255, power, up, tagOf(id));
  }

  // Shards of glass: small, pale, catching the light, and quick to be gone.
  glass(x, y, z, n = 8, power = 3) {
    for (let i = 0; i < n; i++) {
      const s = .04 + rand() * .09, t = .7 + rand() * .25;
      this.cube(x + rand(), y + rand(), z + rand(), (rand() - .5) * power, rand() * power * .8, (rand() - .5) * power, s, .62 * t, .7 * t, .74 * t, 1.2 + rand() * 1.4, .35, 1);
      if (i % 3 === 0) this.sprite(2, x + rand(), y + rand(), z + rand(), (rand() - .5) * power * .6, rand() * power * .5, (rand() - .5) * power * .6, .05, 0, 2.2, 2.4, 2.6, .8, .25 + rand() * .3);
    }
  }

  blood(x, y, z, dx, dy, dz, n = 8, power = 4) {
    // In a big fight the pool fills up. It eases off rather than suddenly having no room for the hit in front of you.
    n = Math.ceil(n * BLOOD_SCALE * (this.cn > CUBE_CAP * .6 ? .35 : 1));
    for (let i = 0; i < n; i++) {
      const dark = .3 + rand() * .3;
      this.cube(x, y, z, dx * power * rand() + (rand() - .5) * 2.4, dy * power * rand() + rand() * 2.2, dz * power * rand() + (rand() - .5) * 2.4,
        .07 + rand() * .11, dark, .02, .02, .7 + rand() * 1.4, 0, 1);
    }
  }

  gore(x, y, z, n = 12, tone = [.45, .32, .3]) {
    n = Math.ceil(n * GORE_SCALE * (this.cn > CUBE_CAP * .6 ? .35 : 1));
    for (let i = 0; i < n; i++) {
      this.cube(x, y, z, (rand() - .5) * 7, rand() * 7, (rand() - .5) * 7, .1 + rand() * .2, tone[0] * (.6 + rand() * .6), tone[1] * rand(), tone[2] * rand(), 1.6 + rand() * 2.4, 0, 1);
    }
    this.blood(x, y, z, 0, 1, 0, 14, 6);
  }

  // What is left after a very long drop: nothing you could call a body. A flat burst outward along the ground, with the big pieces going furthest.
  gib(x, y, z, k = 1) {
    const room = this.cn > CUBE_CAP * .6 ? .35 : 1;
    for (let i = 0, n = Math.ceil(30 * k * room); i < n; i++) {
      const a = rand() * 6.283, v = 2 + rand() * 11 * Math.sqrt(k), big = rand() < .3;
      this.cube(x, y + .4, z, Math.cos(a) * v, 1 + rand() * 7, Math.sin(a) * v, big ? .16 + rand() * .2 : .08 + rand() * .12, .2 + rand() * .2, .025 + rand() * .05, .025 + rand() * .04, 2.2 + rand() * 3, 0, 1);
    }
    for (let i = 0, n = Math.ceil(70 * k * room); i < n; i++) {
      const a = rand() * 6.283, v = rand() * 12 * Math.sqrt(k), dark = .28 + rand() * .3;
      this.cube(x, y + .3, z, Math.cos(a) * v, rand() * rand() * 12, Math.sin(a) * v, .06 + rand() * .13, dark, .02, .02, 1 + rand() * 2.2, 0, 1);
    }
  }

  dust(x, y, z, n = 3, size = 1) {
    for (let i = 0; i < n; i++) {
      const g = .4 + rand() * .15;
      this.sprite(0, x + (rand() - .5) * size, y + rand() * size, z + (rand() - .5) * size, (rand() - .5) * 1.2, .5 + rand(), (rand() - .5) * 1.2, size * (.6 + rand() * .6), size * .7, g, g * .96, g * .9, .32, 1.4 + rand() * 1.6);
    }
  }

  spark(x, y, z, nx, ny, nz, n = 5) {
    for (let i = 0; i < n; i++) {
      this.cube(x, y, z, nx * 4 + (rand() - .5) * 6, ny * 4 + rand() * 4, nz * 4 + (rand() - .5) * 6, .035 + rand() * .03, 1, .7, .3, .25 + rand() * .3, 14, 1);
    }
    this.sprite(2, x, y, z, 0, 0, 0, .34, 0, 3.2, 2.2, 1.1, 1, .07);
  }

  // What is left in the air after a shot: a breath of smoke drifting off the muzzle.
  muzzleSmoke(x, y, z, dx, dy, dz, size = 1) {
    if (rand() < .55) this.sprite(0, x + dx * .5, y + dy * .5, z + dz * .5, dx * 1.6 + (rand() - .5) * .4, dy * 1.6 + .5, dz * 1.6 + (rand() - .5) * .4, .16 * size, .8, .45, .45, .45, .045, .8);
  }

  muzzle(x, y, z, dx, dy, dz, size = 1) {
    this.sprite(1, x, y, z, dx * 2, dy * 2, dz * 2, .5 * size, 3 * size, 9, 5.6, 2.2, 1, .05);
    this.sprite(1, x + dx * .3, y + dy * .3, z + dz * .3, dx * 4, dy * 4, dz * 4, .3 * size, 2 * size, 8, 4, 1.4, .9, .04);
    if (rand() < .4) this.sprite(0, x + dx * .9, y + dy * .9, z + dz * .9, dx * 2.5 + (rand() - .5) * .4, dy * 2.5 + .5, dz * 2.5 + (rand() - .5) * .4, .2 * size, .9, .4, .4, .4, .05, .7);
  }

  tracer(x0, y0, z0, x1, y1, z1, speed = 340) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const d = Math.hypot(dx, dy, dz);
    if (d < 2) return;
    const ux = dx / d, uy = dy / d, uz = dz / d;
    this.sprite(3, x0 + ux * 2, y0 + uy * 2, z0 + uz * 2, ux * speed, uy * speed, uz * speed, .035, 0, 12, 9, 5, .8, Math.min(.2, d / speed), Math.min(5, d * .3));
  }

  explosion(x, y, z, r) {
    for (let i = 0; i < 12; i++) {
      const a = rand() * 6.28, p = rand() * r * 1.5;
      this.sprite(1, x + Math.cos(a) * r * .3 * rand(), y + rand() * r * .4, z + Math.sin(a) * r * .3 * rand(), Math.cos(a) * p, rand() * p * 1.5, Math.sin(a) * p, r * (.5 + rand() * .5), r * .9, 11, 5.2 + rand() * 3, 1.5, 1, .22 + rand() * .3);
    }
    for (let i = 0; i < 26; i++) {
      const a = rand() * 6.28, p = rand() * r * .9;
      const g = .1 + rand() * .22;
      this.sprite(0, x + (rand() - .5) * r, y + rand() * r * .8, z + (rand() - .5) * r, Math.cos(a) * p, 1 + rand() * r * .55, Math.sin(a) * p, r * (.5 + rand() * .6), r * .55, g, g, g * .95, .55, 2.6 + rand() * 4.2);
    }
    for (let i = 0; i < 44; i++) {
      this.cube(x, y, z, (rand() - .5) * r * 9, rand() * r * 8, (rand() - .5) * r * 9, .03 + rand() * .05, 1, .66, .3, .6 + rand() * 1, 12, 1);
    }
  }

  // calm: a big, slow fire, the flames rolling up rather than darting.
  fire(x, y, z, size = 1, calm = false) {
    const up = calm ? .5 : 1, last = calm ? 1.6 : 1;
    this.sprite(1, x + (rand() - .5) * .5 * size, y + rand() * .2, z + (rand() - .5) * .5 * size, (rand() - .5) * .3 * up, (1.2 + rand() * 1.2) * up, (rand() - .5) * .3 * up, .35 * size, -.1 * size / last, 2.5, 1, .22, .6, (.45 + rand() * .35) * last);
  }

  plume(x, y, z, scale = 1) {
    if (this.sn >= SPRITE_CAP) return;
    const g = .05 + rand() * .08;
    // A slow column: it rises steadily, spreads a little at a time, and goes where the wind takes it, which is not far or fast.
    const life = 40 + rand() * 30;
    this.sprite(0, x + (rand() - .5) * 6 * scale, y, z + (rand() - .5) * 6 * scale, (rand() - .5) * .4, 1.3 + rand() * .9, (rand() - .5) * .4, 7 * scale, 1.5 * scale, g, g, g, .55, life);
    // Ages like the rest of the smoke: thickens as it leaves, thins out up high.
    const k = (this.sn - 1) * this.SF;
    this.s[k + 12] = 0; this.s[k + 19] = life; this.s[k + 20] = .25; this.s[k + 21] = .55;
  }

  // A block of something that stood, coming down. It starts out as the block it was: where it was, the right way up, the full size of it
  // and looking just as it did, and moving with the rest of what fell, going over the way the whole thing leans (vx, vz, eased in).
  // Then the slab round it comes loose (at look.t1, given look's push), then it comes loose of that (at look.t2) and tumbles on its own, a
  // little smaller, going over to the look of rubble in look.mt seconds. look also says how it was lit where it stood (sky, ao, ao2: see
  // CUBE_FS). Without one it is on its own from the start, lit as if out in the open. delay: how much faster it drops once on its own.
  falling(x, y, z, id, delay, vx = 0, vz = 0, look = null) {
    const r = PALETTE[id * 4] / 255, g = PALETTE[id * 4 + 1] / 255, b = PALETTE[id * 4 + 2] / 255;
    const life = 3.5 + rand() * 1.5;
    // A hair over full size, so it is drawn in front of the block it was until the world's own copy of it is gone.
    const k = this.cube(x + .5, y + .5, z + .5, look ? 0 : vx, 0, look ? 0 : vz, 1.002, r, g, b, life, tagOf(id), 2);
    if (k < 0) return;
    const c = this.c;
    c[k + 10] = 0; c[k + 11] = 0;
    c[k + 18] = look ? look.t1 : 0; c[k + 19] = look ? look.t2 : 0;
    c[k + 20] = x; c[k + 21] = y; c[k + 22] = z; c[k + 23] = look ? look.mt : .35;
    if (look) { c[k + 24] = look.kx; c[k + 25] = look.ky; c[k + 26] = look.kz; }
    c[k + 27] = look ? look.sky : OPEN_SKY; c[k + 28] = look ? look.ao : OPEN_AO; c[k + 29] = look ? look.ao2 : OPEN_AO;
    // What kind of block, and above that (in 256s) which of its faces were against glass beside it (see dropPieces).
    c[k + 30] = 2 + FLAGS[id] + (look ? look.hid * 256 : 0);
    c[k + 31] = vx; c[k + 32] = vz; c[k + 34] = delay;
    c[k + 35] = look && look.light ? 1 : 0;   // only to look at: hurts nobody where it lands, and leaves nothing
  }

  // The same block, put where somebody else says it has got to: for a fall that is scripted (world/prologuefall.js), and gone after this frame.
  // (x, y, z) is the middle of it, (hx, hy, hz) the block it was, ao and ao2 how it was shaded into its corners, out under an open sky; and mo how far
  // it has gone over to rubble, under 0 for as long as it is part of something.
  pose(x, y, z, size, rot, hx, hy, hz, id, ao, ao2, mo) {
    if (this.cn >= CUBE_CAP) return;
    const c = this.c, k = this.cn++ * this.CF;
    c[k] = x; c[k + 1] = y; c[k + 2] = z; c[k + 6] = size;
    c[k + 7] = PALETTE[id * 4] / 255; c[k + 8] = PALETTE[id * 4 + 1] / 255; c[k + 9] = PALETTE[id * 4 + 2] / 255;
    c[k + 10] = rot; c[k + 13] = tagOf(id); c[k + 14] = 2;
    c[k + 17] = Math.max(0, mo); c[k + 19] = 0; c[k + 23] = 1; c[k + 33] = mo < 0 ? 0 : 2;
    c[k + 20] = hx; c[k + 21] = hy; c[k + 22] = hz; c[k + 27] = OPEN_SKY; c[k + 28] = ao; c[k + 29] = ao2; c[k + 30] = 2 + FLAGS[id];
  }

  update(dt) {
    const c = this.c, CF = this.CF, w = this.world;
    let n = this.cn;
    for (let i = 0; i < n; i++) {
      const k = i * CF;
      c[k + 12] -= dt;
      if (c[k + 12] <= 0) {
        n--;
        if (i !== n) c.copyWithin(k, n * CF, n * CF + CF);
        i--;
        continue;
      }
      const flags = c[k + 14];
      if (c[k + 15] > 0) {
        const t = Math.min(1, (c[k + 16] += dt) / .2);
        c[k + 6] = 1 + (c[k + 15] - 1) * t * (2 - t);
        if (t >= 1) c[k + 15] = 0;
      }
      if (flags === 2) {
        // Whole, then in slabs, then on its own (see falling).
        const age = (c[k + 17] += dt);
        if (c[k + 33] === 0) {
          if (age < c[k + 18]) { const e = Math.min(1, age / .35), s = e * e * (3 - 2 * e); c[k + 3] = c[k + 31] * s; c[k + 5] = c[k + 32] * s; }
          else { c[k + 33] = 1; c[k + 3] += c[k + 24]; c[k + 4] += c[k + 25]; c[k + 5] += c[k + 26]; }
        }
        if (c[k + 33] === 1 && age >= c[k + 19]) {
          c[k + 33] = 2;
          c[k + 3] += (rand() - .5) * 1.3; c[k + 5] += (rand() - .5) * 1.3; c[k + 4] -= rand() * .6 + c[k + 34];
          c[k + 11] = (rand() - .5) * 14;
          c[k + 15] = .96; c[k + 16] = 0;
        }
      }
      // A block coming down off a building falls a little slower than a chip does, so a collapse can be watched as it goes.
      c[k + 4] -= (flags === 2 ? 14.5 : 16) * dt;
      c[k] += c[k + 3] * dt; c[k + 1] += c[k + 4] * dt; c[k + 2] += c[k + 5] * dt;
      c[k + 10] += c[k + 11] * dt * (flags === 2 ? .15 : 1);
      if (w.solid(Math.floor(c[k]), Math.floor(c[k + 1]), Math.floor(c[k + 2]))) {
        if (flags === 2) {
          if (this.onImpact) this.onImpact(c[k], c[k + 1], c[k + 2], c[k + 7], c[k + 8], c[k + 9], -c[k + 4], c[k + 13], c[k + 35]);
          c[k + 12] = 0;
          continue;
        }
        c[k] -= c[k + 3] * dt; c[k + 1] -= c[k + 4] * dt; c[k + 2] -= c[k + 5] * dt;
        c[k + 3] *= .42; c[k + 5] *= .42; c[k + 4] = -c[k + 4] * .28; c[k + 11] *= .4;
        if (Math.abs(c[k + 4]) < 1) { c[k + 4] = 0; c[k + 3] *= .4; c[k + 5] *= .4; }
      }
    }
    this.cn = n;

    const s = this.s, SF = this.SF;
    let m = this.sn;
    for (let i = 0; i < m; i++) {
      const k = i * SF;
      s[k + 16] -= dt;
      s[k + 11] -= s[k + 12] * dt;
      if (s[k + 16] <= 0 || s[k + 11] <= 0) {
        m--;
        if (i !== m) s.copyWithin(k, m * SF, m * SF + SF);
        i--;
        continue;
      }
      s[k] += s[k + 3] * dt; s[k + 1] += s[k + 4] * dt; s[k + 2] += s[k + 5] * dt;
      s[k + 6] += s[k + 7] * dt;
      s[k + 13] += s[k + 14] * dt;
      if (s[k + 19] > 0) {
        // Rises fast off the fire and slows as it cools, carried off sideways by the wind more the higher and older it gets; spreads
        // quickly at first, then hardly at all.
        const age = 1 - s[k + 16] / s[k + 19], wk = Math.min(1, .25 + age * 1.6) * (s[k + 18] || 1);
        // A light push, eased into: smoke leans with the wind, it is not blown away by it.
        s[k + 3] += (this.windX * 1.6 * wk - s[k + 3]) * Math.min(1, .35 * dt);
        s[k + 5] += (this.windZ * 1.6 * wk - s[k + 5]) * Math.min(1, .35 * dt);
        s[k + 4] *= 1 - .3 * dt;
        s[k + 7] *= 1 - .22 * dt;
      } else if (s[k + 15] < .5) { s[k + 3] *= 1 - .4 * dt; s[k + 5] *= 1 - .4 * dt; s[k + 4] *= 1 - .22 * dt; }
    }
    this.sn = m;
  }

  // Test against the sun's view. A wall just outside the camera can still shade the street.
  shadowCount(cascade, planes) {
    const b = this.casterBounds;
    const visible = this.blockN && aabbInFrustum(planes, b[0], b[1], b[2], b[3], b[4], b[5]);
    return (visible ? this.blockN : 0) + (cascade === 0 ? this.bikeN : 0);
  }

  drawShadow(gl, renderer, cascade, n) {
    gl.bindVertexArray(this.cubeVAO);
    // When the blocks are outside the near cascade, skip straight to the bikes.
    const skip = cascade === 0 && n === this.bikeN && this.blockN;
    if (skip) this.instanceFrom(gl, this.blockN);
    gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_BYTE, 0, n);
    if (skip) this.instanceFrom(gl, 0);
    renderer.stats.draws++;
  }

  // Where in the instance buffers the cubes start: the panes of glass coming down are drawn from further along (drawGlass).
  instanceFrom(gl, at) {
    const s = CUBE_STRIDE * 4, si = CUBE_INFO * 4, a = at * s, b = at * si;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeBuf);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, s, a); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, s, a + 16); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, s, a + 32);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeInfoBuf);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, si, b); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, si, b + 16);
  }

  // Upload once for both shadow cascades, opaque geometry and the final glass pass.
  prepareCubes(gl, bikes, bikeN = 0, preview, previewN = 0) {
    this.glassAt = this.glassN = this.blockN = this.bikeN = 0;
    if (!this.cn && !bikeN && !previewN) return;
    const c = this.c, CF = this.CF, o = this.cubeInst, inf = this.cubeInfo;
    // One cube into the buffers at slot q. A falling piece of a building also gets the block it was, how far it has gone over to rubble,
    // and how it was lit; anything else, nothing.
    const put = (i, q) => {
      const k = i * CF, a = q * CUBE_STRIDE, b = q * CUBE_INFO;
      o[a] = c[k]; o[a + 1] = c[k + 1]; o[a + 2] = c[k + 2]; o[a + 3] = c[k + 6];
      o[a + 4] = c[k + 7]; o[a + 5] = c[k + 8]; o[a + 6] = c[k + 9]; o[a + 7] = c[k + 10];
      o[a + 8] = c[k + 13];
      if (c[k + 14] !== 2 || !c[k + 30]) { inf.fill(0, b, b + CUBE_INFO); return; }
      inf[b] = c[k + 20]; inf[b + 1] = c[k + 21]; inf[b + 2] = c[k + 22];
      inf[b + 3] = c[k + 33] < 2 ? 0 : Math.min(1, (c[k + 17] - c[k + 19]) / c[k + 23]);
      inf[b + 4] = c[k + 27]; inf[b + 5] = c[k + 28]; inf[b + 6] = c[k + 29]; inf[b + 7] = c[k + 30];
    };
    // Put casters first. Keep small effects and glass at opposite ends of one scratch array.
    const idx = this.cubeIdx || (this.cubeIdx = new Uint16Array(CUBE_CAP));
    let q = 0, gn = 0, other = 0;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < this.cn; i++) {
      const k = i * CF;
      if (c[k + 13] === BLOCK && c[k + 6] >= .45) {
        put(i, q++);
        x0 = Math.min(x0, c[k]); y0 = Math.min(y0, c[k + 1]); z0 = Math.min(z0, c[k + 2]);
        x1 = Math.max(x1, c[k]); y1 = Math.max(y1, c[k + 1]); z1 = Math.max(z1, c[k + 2]);
      } else if (c[k + 14] === 2 && c[k + 30] && c[k + 13] < -.32) idx[CUBE_CAP - 1 - gn++] = i;
      else idx[other++] = i;
    }
    this.blockN = q;
    if (q) {
      // One voxel covers the half-diagonal even when a full block tumbles.
      const b = this.casterBounds || (this.casterBounds = new Float32Array(6));
      b[0] = x0 - 1; b[1] = y0 - 1; b[2] = z0 - 1;
      b[3] = x1 + 1; b[4] = y1 + 1; b[5] = z1 + 1;
    }
    this.bikeN = Math.min(bikeN, CUBE_CAP - this.cn);
    const pn = Math.min(previewN, CUBE_CAP - this.cn - this.bikeN);
    if (this.bikeN) o.set(bikes.subarray(0, this.bikeN * CUBE_STRIDE), q * CUBE_STRIDE);
    q += this.bikeN;
    if (pn) o.set(preview.subarray(0, pn * CUBE_STRIDE), q * CUBE_STRIDE);
    q += pn;
    inf.fill(0, this.blockN * CUBE_INFO, q * CUBE_INFO);
    for (let j = 0; j < other; j++) put(idx[j], q++);
    const solid = q;
    for (let j = 0; j < gn; j++) put(idx[CUBE_CAP - 1 - j], solid + j);
    this.glassAt = solid; this.glassN = gn;
    const total = solid + gn;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, o, 0, total * CUBE_STRIDE);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeInfoBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, inf, 0, total * CUBE_INFO);
  }

  drawCubes(gl, renderer) {
    const solid = this.glassAt;
    if (!solid) return;
    const p = renderer.pCube.use();
    renderer.frameUniforms(p);
    // Where the rain reaches, so a bike under a roof stays dry.
    renderer.bindRainMap(p);
    gl.activeTexture(gl.TEXTURE0);
    if (p.u.uRideSpeed) gl.uniform1f(p.u.uRideSpeed, renderer.rideSpeed || 0);
    if (p.u.uGlassPass) gl.uniform1i(p.u.uGlassPass, 0);
    gl.bindVertexArray(this.cubeVAO);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, solid);
    renderer.stats.draws++;
    renderer.stats.tris += solid * 12;
  }

  // The panes of glass coming down (put last by prepareCubes), over everything solid and blended with what is behind them, as the
  // windows they were are drawn; going solid as they break up into shards.
  drawGlass(gl, renderer) {
    if (!this.glassN) return;
    const p = renderer.pCube.use();
    renderer.frameUniforms(p);
    renderer.bindRainMap(p);
    gl.activeTexture(gl.TEXTURE0);
    if (p.u.uGlassPass) gl.uniform1i(p.u.uGlassPass, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindVertexArray(this.cubeVAO);
    this.instanceFrom(gl, this.glassAt);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.glassN);
    this.instanceFrom(gl, 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.uniform1i(p.u.uGlassPass, 0);
    renderer.stats.draws++;
    renderer.stats.tris += this.glassN * 12;
  }

  drawSprites(gl, renderer) {
    if (!this.sn) return;
    const s = this.s, SF = this.SF, o = this.spriteInst;
    for (let i = 0; i < this.sn; i++) {
      const k = i * SF, q = i * SPRITE_STRIDE;
      o[q] = s[k]; o[q + 1] = s[k + 1]; o[q + 2] = s[k + 2]; o[q + 3] = s[k + 6];
      o[q + 4] = s[k + 8]; o[q + 5] = s[k + 9]; o[q + 6] = s[k + 10]; o[q + 7] = Math.min(1, s[k + 11]);
      o[q + 8] = s[k + 15]; o[q + 9] = s[k + 13]; o[q + 10] = s[k + 17]; o[q + 11] = 0;
      if (s[k + 19] > 0) {
        // Fades in as it leaves the flames, thins away at the end, and loses the glow of the fire within its first few seconds.
        const age = 1 - s[k + 16] / s[k + 19], inK = Math.min(1, age / .1);
        o[q + 7] = s[k + 21] * inK * inK * Math.pow(1 - age, 1.4);
        const hot = Math.max(0, 1 - age / .3);
        o[q + 11] = s[k + 20] * hot * hot;
      }
      o[q + 12] = s[k + 3]; o[q + 13] = s[k + 4]; o[q + 14] = s[k + 5];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, o, 0, this.sn * SPRITE_STRIDE);
    const p = renderer.pSprite.use();
    renderer.bindSpriteUniforms(p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.spriteVAO);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.sn);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    renderer.stats.draws++;
  }
}
