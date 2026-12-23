// How a new game opens: one long shot of somebody getting out. A car on a straight road, coming towards you out of the dark; behind it the place it
// has come from, burning; and over the radio, for as long as there is anybody left to talk, the last of the people who stayed.
//
// All of it is scripted. The whole picture (the car, the camera, the light, every flame, puff of smoke and tracer) is worked out from one
// number, how many seconds in it is, so nothing is simulated, it is the same every time, and it can be looked at from any moment of it
// (seek). The place is a set of its own (shared/prologueset.js), built when it is wanted and let go of after. Meanwhile the island is
// being got ready behind it, so there is no loading screen at the end.
//
// SCRIPT is what is said, and when. `at` is seconds from the start, `for` how long the line stays up. To voice it: put a recording of the
// whole message in VOICE.src, starting VOICE.at seconds in, and set the lines' times to match. How long the
// shot is, and when everything else in it happens, is in prologuetimes.js.
import { STREET_Y } from '../../shared/constants.js';
import { SET, TOWN, LAKE, SILOS, setChunks, wires, stays } from '../../shared/prologueset.js';
import { r2 } from '../../shared/rng.js';
import { HEAVENS } from '../../engine/renderer.js';
import { carCubes } from './startcar.js';
import { Battle, MAST_GOES } from './prologuebattle.js';
import { PrologueGrass, TUFTS } from './prologuegrass.js';
import { LENGTH, FADE, HOLDS, GATE_FALLS, SILOS_FALL, LAST_SHOT, CUT_OFF } from './prologuetimes.js';
import { PrologueAudio, revsAt } from '../audio/prologueaudio.js';

export { LENGTH, FADE, CUT_OFF };
export const VOICE = { src: null, at: 10.9 };
export const RADIO = 'Redbank';
export const SCRIPT = [
  { at: 10.9, for: 4, say: 'This is Redbank, on every channel we have.' },
  { at: 15.5, for: 4.6, say: 'The north wall went a little after two. There is nobody left to hold it.' },
  { at: 20.7, for: 4.4, say: 'If you got out, keep driving. Do not turn round. Not for anyone.' },
  { at: 25.7, for: 5, say: 'There is a place still answering. Carver Yard. Tell them Redbank sent you.' },
  { at: 31.3, for: 4.8, say: 'I have four hundred and twelve names here. I am going to read as many as I can.' },
  { at: 36.7, for: 4.2, say: 'Daniel Abbott. Ruth Abbott. Maria...' },
];
// It opens on black, and for LEAD seconds there is only what can be heard: the car, and what it is getting away from. Then, on CUT, there it is.
export const LEAD = 6.5, CUT = 1.5;
// The name of the place is up with the very first picture, no fading in to it, and fades away at the end of its time.
export const TITLE = { text: 'Georgia', at: CUT, for: 7.5 };

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const ramp = (t, a, b) => ease((t - a) / (b - a));
const wrap = (v) => ((v % 1) + 1) % 1;

// The car: down the middle of the road as fast as it will go, wandering a little, and round the ones that did not make it.
const START = 1236, PACE = 28.7;
const DODGE = [[1190, -1], [842, -1.6], [392, -1.2], [60, -1.2]];   // cars left in the road, and how far over it goes for each
// (Whoever is driving is tired, frightened and going too fast: it is never quite straight, and never twice the same. A slow drift, a correction every
// four or five seconds that comes early or late and is more or less of one, and a twitch on top.)
const wander = (x) => (.62 + .3 * Math.sin(x * .0091 + 2.1)) * Math.sin(x * .047 + 1.9 * Math.sin(x * .0113 + .7)) + .22 * Math.sin(x * .083 + 1.3 * Math.sin(x * .019) + 4) + .34 * Math.sin(x * .0172 + 1);
export const laneAt = (x) => { let z = wander(x) * 1.2; for (const [at, by] of DODGE) z += by * Math.exp(-(((x - at) / 34) ** 2)); return z; };
export const carAt = (t) => { const x = START - PACE * t, z = laneAt(x), dz = laneAt(x - 1) - z; return { x, z, yaw: -Math.PI / 2 - Math.atan2(dz, 1), spin: PACE * t / .62 }; };

// The camera. It opens close on the car, low and just in front of it; and after a moment, with the name of the place still up, it starts to draw back, and goes on
// doing it, slower and slower, for most of the film (`drawn`), until the car is a small thing on a long road and there is all that behind it. Meanwhile it is set by what is where in the picture: out ahead of the car, up, and well off to one side of the road, looking back past it. The
// road runs from the upper right, where the town is, down to the bottom left, with the car on it near the middle; and it comes slowly closer
// as the message goes on. All as fractions of half the picture, from the middle: `end` where the road goes out of sight, `sky` the horizon, `car`
// how far below the middle the car is. At the last it stops (HOLDS, over STOPS seconds) and the car does not: flat out as ever, it comes on, goes by
// underneath and is gone, and what is left is the road and what is at the end of it.
const CLOSE = { fov: .6, far: 17, end: .44, sky: .3, car: .3 }, BACK = [2.6, 22.6], STOPS = 1.4;
// How far back it has drawn: 0 close to, 1 all the way. Picks up over a second or two, goes at it, and never quite seems to stop.
export const drawn = (t) => { const f = (v) => v * v / (v + 1.6), u = f(clamp(t, ...BACK) - BACK[0]) / f(BACK[1] - BACK[0]); return 1 - (1 - u) ** 2; };
const FRAME = [{ fov: .66, far: 138, end: .64, sky: .6, car: .3 }, { fov: .46, far: 162, end: .62, sky: .5, car: .12 }], WIDE = 16 / 9;
export function cameraAt(t) {
  const c = carAt(t), k = ramp(t, 3, LENGTH * .8), past = Math.max(0, t - HOLDS), last = Math.min(1, past / STOPS), [a, b] = FRAME, out = drawn(t), near = 1 - out;
  const of = (n) => { const v = mix(a[n], b[n], k); return n === 'far' ? CLOSE.far * (v / CLOSE.far) ** out : mix(CLOSE[n], v, out); };
  const fov = of('fov'), tall = Math.tan(fov / 2), turn = Math.atan(of('end') * tall * WIDE), dip = Math.atan(of('sky') * tall), far = of('far');
  return {
    x: c.x - far * Math.cos(turn) + PACE * (past - STOPS * last * (1 - last / 2)), y: SET.road + far * Math.tan(dip + Math.atan(of('car') * tall)) + near * near * (.8 + .05 * Math.sin(t * 9.1) + .03 * Math.sin(t * 17.3)), z: c.z * near * .4 + far * Math.sin(turn) + Math.sin(t * .11) * .6 * out,
    // (Close to, it shakes a little: whoever has it is going as fast as the car is.)
    yaw: Math.PI / 2 - turn + Math.sin(t * .17) * .004 + near * near * (.004 * Math.sin(t * 7.3) + .003 * Math.sin(t * 12.7)), pitch: -dip + .03 * ease(last) + Math.sin(t * .23 + 1) * .002 + near * near * .003 * Math.sin(t * 10.9), roll: Math.sin(t * .13) * .004 + near * .006 * Math.sin(t * 2.1), fov,
  };
}

// The light, from the last of the night to first light: [how far through, the hour the sky is drawn for]. The sun comes up behind the town.
const HOURS = [[0, 4.1], [.16, 4.3], [.53, 4.8], [.88, 5.14], [1, 5.22]].map(([k, h]) => [k * LENGTH, h]);
const SUN_AT = -.17;     // how far to the left of straight down the road it comes up, in radians

// What is burning: where in the port, how big, and from when.
const FIRES = [
  { x: 1524, z: 18, y: 16, s: 1.05, at: -60 }, { x: 1556, z: -78, y: 14, s: .85, at: -60 }, { x: 1630, z: 66, y: 16, s: .8, at: -60 },
  { x: 1462, z: 44, y: 14, s: .6, at: GATE_FALLS + .1 }, { x: 1606, z: -146, y: TOWN.ground + SILOS.h + 2, s: .9, at: SILOS_FALL - 6.8, silos: true }, { x: 1612, z: -140, y: 18, s: .8, at: SILOS_FALL + 3.4 }, { x: 1484, z: -38, y: 14, s: .9, at: CUT_OFF - 1.4 },
];
const COLUMNS = [{ x: 1524, z: 18, w: 1.6, h: 190 }, { x: 1556, z: -78, w: 1.25, h: 150 }, { x: 1630, z: 66, w: 1, h: 120 }, { x: 1606, z: -146, w: 1, h: 115, at: SILOS_FALL - 6.8 }];
const BLASTS = [{ t: .9, x: 1500, y: 16, z: 26, r: 10 }, { t: 9.6, x: 1592, y: 18, z: -18, r: 11 }, { t: GATE_FALLS, x: 1441, y: 14, z: 0, r: 12 }, { t: SILOS_FALL - 7, x: 1606, y: TOWN.ground + SILOS.h, z: -146, r: 14 }, { t: SILOS_FALL - .55, x: 1586, y: 17, z: -136, r: 11 }, { t: CUT_OFF - 1.5, x: 1480, y: 16, z: -42, r: 12 }];
const SEARCH = [{ x: 1441, y: 27, z: -17, until: GATE_FALLS + 1.9, w: .31, p: 0 }, { x: 1441, y: 27, z: 14, until: GATE_FALLS + 7.5, w: .24, p: 2.1 }];

export class Prologue {
  constructor(g) {
    this.g = g;
    this.on = false;
    this.cubes = new Float32Array(5200 * 9);
    this.cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 1 };
  }

  // Up, on black, and going as soon as there is something to see. then: what follows it, once, however it ends.
  start(then) {
    const g = this.g;
    Object.assign(this, { on: true, t: -LEAD, then, held: 0, ready: false, waited: 0, said: -1, lineHeard: -1, away: false, asked: 0, hold: null });
    g.state = 'prologue';
    g.backdrop.leave();
    g.lock();
    g.ui.closeAll(); g.ui.showHUD(false);
    g.audio.init(); g.audio.menuMusic(false); g.audio.deathMusic(false);
    const el = this.el = document.getElementById('prologue');
    el.className = 'on';
    clearTimeout(this.showT);
    document.body.classList.remove('arriving');
    [this.titleEl, this.subEl, this.skipEl] = ['pl-title', 'pl-sub', 'pl-skip'].map((id) => document.getElementById(id));
    this.titleEl.textContent = TITLE.text;
    this.black = document.getElementById('pl-black');
    this.black.style.opacity = 1;
    this.words(-1);
    this.build();
  }

  // The set, on workers of its own: the island's have the island to build.
  build() {
    const g = this.g, gl = g.renderer.gl, asp = Math.max(1.78, innerWidth / innerHeight) * 1.08, eyes = [];
    for (let t = 0; t <= LENGTH; t += t < 30 ? .5 : 1.5) { const c = cameraAt(t); eyes.push([c.x, c.z, Math.sin(c.yaw), -Math.cos(c.yaw), Math.cos(Math.atan(Math.tan(c.fov / 2) * asp))]); }
    const seen = (x, z) => eyes.some(([cx, cz, fx, fz, edge]) => { const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz); return d < 40 || (d < 2700 && (dx * fx + dz * fz + 24) / d > edge); });
    const jobs = setChunks(seen, START - 90);
    this.chunks = [];
    this.grass = new PrologueGrass();
    this.left = this.total = jobs.length;
    this.mine = { r: g.renderer, stats: { quads: 0 } };
    // (The silos are chunks for as long as they stand, and blocks from then on.)
    this.world = { forEachMesh: (fn) => { const up = this.t < SILOS_FALL; for (const c of this.chunks) if (up || !c.part) fn(c); } };
    this.workers = Array.from({ length: Math.max(2, Math.min(5, (navigator.hardwareConcurrency || 4) - 3)) }, () => {
      const w = new Worker(new URL('../../shared/prologueworker.js', import.meta.url), { type: 'module' }), next = () => { const j = jobs.shift(); if (j) w.postMessage([j[0], j[1], j[2], j[4] || '']); };
      w.onmessage = ({ data: m }) => { this.take(m); next(); };
      w.onerror = (e) => { console.error('The prologue:', e.message); this.end(); };
      next(); next();
      return w;
    });
    // The lake, instead of the sea round the island.
    const v = this.sea = gl.createVertexArray(), b = this.seaBuf = gl.createBuffer(), x0 = SET.x + LAKE.x - LAKE.rx * 1.35, x1 = SET.x + LAKE.x + LAKE.rx * 1.35, z0 = SET.z + LAKE.z - LAKE.rz * 1.45, z1 = SET.z + LAKE.z + LAKE.rz * 1.45;
    gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x0, z0, x1, z0, x1, z1, x0, z1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.strung = this.string(gl, wires(), 420);
    this.stayed = this.string(gl, stays(), 2200);
    // How big a crowd the machine is asked for in the game goes for this one as well.
    if (this.snd) this.snd.end(.1);
    this.snd = null;
    this.battle = new Battle(Math.max(2400, Math.min(11000, Math.round((g.settings.cap || 12000) * .5))), laneAt, (x) => (START - x) / PACE);
    gl.bindVertexArray(null);
  }

  // The wires along the road, a hair thick, which nothing made of blocks could be.
  string(gl, pts, reach) {
    const vao = gl.createVertexArray(), buf = gl.createBuffer(), prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec3 aPos; uniform mat4 uViewProj; uniform vec3 uFrom,uCam; out float vFar;
      void main(){ vec3 p=aPos+uFrom; vFar=distance(p,uCam); gl_Position=uViewProj*vec4(p,1.); }`], [gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in float vFar; uniform vec4 uFog; layout(location=0) out vec4 c;
      void main(){ if(vFar>${reach}.) discard; c=vec4(mix(vec3(.0035,.0033,.003),uFog.rgb,1.-exp(-vFar*uFog.w)),1.); }`]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
    gl.linkProgram(prog);
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(['uViewProj', 'uFrom', 'uCam', 'uFog'].map((k) => [k, gl.getUniformLocation(prog, k)]));
    return {
      draw: (r) => { gl.useProgram(prog); gl.uniformMatrix4fv(u.uViewProj, false, r.viewProj); gl.uniform3f(u.uFrom, SET.x, 0, SET.z); gl.uniform3fv(u.uCam, r.camPos); gl.uniform4f(u.uFog, ...r.sky.fog, r.sky.fogDensity); gl.bindVertexArray(vao); gl.drawArrays(gl.LINES, 0, pts.length / 3); gl.bindVertexArray(null); },
      free: () => { gl.deleteVertexArray(vao); gl.deleteBuffer(buf); gl.deleteProgram(prog); },
    };
  }

  take(m) {
    if (!this.on) return;
    this.left--;
    if (m.grass) this.grass.add(m.cx, m.cz, m.grass);
    if (!m.oq && !m.gq) return;
    const c = { cx: m.cx + SET.x / 32, cy: m.cy, cz: m.cz + SET.z / 32, part: m.part, vao: null, vbo: null, oq: 0, gq: 0, shadowAfter: 0, ver: 0, data: null };
    this.g.world.uploadMesh.call(this.mine, c, { ver: 0, lod: 1, oq: m.oq, gq: m.gq, verts: m.verts });
    this.chunks.push(c);
  }

  // To any moment of it, and stay there: for looking at it.
  seek(t, hold = true) { this.t = t; this.hold = hold ? t : null; }

  step(dt) {
    const g = this.g, P = g.player;
    this.waited += dt;
    // Everything it is made of first, and a breath of black. The island comes after that, behind the picture.
    if (!this.ready) {
      if (this.left > 0 && this.waited < 40) return;
      for (const w of this.workers) w.terminate();
      this.workers = [];
      this.grass.done(g.renderer.gl);
      this.ready = true;
      g.renderer.shadowInitFrames = 3;
    }
    g.world.update(P.x, P.z);
    this.mapped = g.makeMap(6);
    if (this.hold === null) this.t += dt; else this.t = this.hold;
    const t = this.t;
    // Held down, any of these get you out of it.
    const K = g.input.keys, down = K.Space || K.Escape || K.Enter;
    if (Object.keys(g.input.pressed).length) this.asked = 2.6;
    g.input.pressed = {};
    this.asked = Math.max(0, this.asked - dt);
    this.held = down ? this.held + dt / .9 : Math.max(0, this.held - dt * 3);
    this.skipEl.classList.toggle('on', this.asked > 0 || this.held > 0);
    this.skipEl.style.setProperty('--k', Math.min(1, this.held));
    if (this.held >= 1 && !this.away) { this.away = true; this.leftAt = 0; }
    if (this.away) this.leftAt += dt;
    const dark = Math.max(ramp(t, LENGTH - FADE, LENGTH - .4), this.away ? ramp(this.leftAt, 0, .7) : 0);
    this.black.style.opacity = t < CUT ? 1 : dark;
    this.titleEl.style.opacity = (t < TITLE.at ? 0 : 1) * (1 - ramp(t, TITLE.at + TITLE.for - 1.4, TITLE.at + TITLE.for)) * (this.away ? 0 : 1);
    this.words(this.away ? -1 : SCRIPT.findIndex((l) => t >= l.at && t < l.at + l.for));
    this.sound(dt, dark);
    if (t >= LENGTH || (this.away && this.leftAt > .8)) { this.end(); return; }
    this.draw(dt, t);
  }

  // The line being said, or none.
  words(i) {
    if (i === this.said) return;
    this.said = i;
    if (i >= 0) { this.subEl.children[0].textContent = RADIO; this.subEl.children[1].textContent = SCRIPT[i].say; }
    this.subEl.classList.toggle('on', i >= 0);
  }

  // Everything there is to hear from the town: the same explosions, rockets and bursts there are to see, a rifle here and there, and what comes down.
  heard() {
    const B = this.battle, out = [], put = (at, kind, x, z, size = 1) => {
      if (at < -LEAD - 1) return;
      const c = carAt(at), v = cameraAt(at), dx = x - v.x, dz = z - v.z;
      out.push({ at, kind, size, d: Math.hypot(x - c.x, z - c.z), pan: 1.5 * (dx * Math.cos(v.yaw) + dz * Math.sin(v.yaw)) / Math.hypot(dx, dz) });
    };
    for (const b of BLASTS) put(b.t, 'blast', b.x, b.z, b.r / 12);
    for (const s of B.shots) put(s.till, 'rocket', s.x, s.z);
    for (const b of B.bursts) put(b.at, 'burst', b.x, b.z);
    for (let t = -LEAD, k = 0; t < LAST_SHOT + 1; k++) { put(t, 'shot', TOWN.x0, (r2(k, 401) - .5) * 300); t += (.35 + 1.5 * r2(k, 402)) * (1 + 2.4 * ramp(t, 12, LAST_SHOT)); }
    // (It has been going on for a while by the time there is anything to see: what comes first is gone over once before.)
    for (const s of B.shots) if (s.till < -1.5) put(s.till - 3.3, 'rocket', s.x, s.z);
    for (const b of B.bursts) if (b.at < 0) put(b.at - 3.2, 'burst', b.x, b.z);
    put(SILOS_FALL + .7, 'fall', 1600, -150);
    put(SILOS_FALL + 5, 'fall', 1650, -150, .75);
    put(CUT_OFF + .9, 'fall', TOWN.x0, 0, .5);
    return out;
  }

  sound(dt, dark) {
    const g = this.g, A = g.audio, t = this.t, c = carAt(t), v = cameraAt(t);
    if (!A.ctx) return;
    const off = (q) => { const a = carAt(q), b = cameraAt(q); return Math.hypot(a.x - b.x, SET.road + 1 - b.y, a.z - b.z); };
    A.setListener(v.x + SET.x, v.y, v.z + SET.z, v.yaw);
    // The night it is all going on in: wind in the grass, and no crickets. (Nothing off in the distance by chance either: there is enough of that.)
    A.ambientTimer = 60;
    A.tick(dt, { nearZombies: 0, rain: 0, wind: .42, gust: .4, height: 12, night: g.renderer.sky.night, insects: 0 });
    // A burst of the open channel under the start of every line, and one when it goes.
    const line = t >= CUT_OFF && t < CUT_OFF + 2 ? 99 : this.said;
    if (line !== this.lineHeard) { this.lineHeard = line; if (line >= 0) A.simple('static'); }
    if (!this.snd) this.snd = new PrologueAudio(A, this.heard());
    const dx = TOWN.x0 - v.x, dz = -v.z, side = Math.cos(v.yaw) * (c.x - v.x) + Math.sin(v.yaw) * (c.z - v.z), d = off(t);
    this.snd.tick(t, {
      car: d, side: clamp(side / (d + 4), -.8, .8), away: (off(t + .05) - off(t - .05)) / .1, town: Math.hypot(TOWN.x0 - c.x, c.z), pan: clamp(1.5 * (dx * Math.cos(v.yaw) + dz * Math.sin(v.yaw)) / Math.hypot(dx, dz), -1, 1),
      talk: this.said >= 0, over: t >= CUT_OFF, fight: 1 - ramp(t, 11, LAST_SHOT), crowd: .4 + .6 * ramp(t, 0, LENGTH * .64), open: (1 - dark) * (1 - ramp(t, LENGTH - 4.2, LENGTH - .5)), start: -LEAD,
      // (The record is gone a moment before the picture is, so there is none of it left by the time there is anything to play.)
      tune: Math.min(1 - ramp(t, LENGTH - 4.4, LENGTH - .7), this.away ? 1 - ramp(this.leftAt, 0, .6) : 1),
    });
  }

  // --- The picture -------------------------------------------------------------------------------------------
  sky(t) {
    const r = this.g.renderer, s = r.sky;
    let i = 0;
    while (i < HOURS.length - 2 && t > HOURS[i + 1][0]) i++;
    const [t0, h0] = HOURS[i], [t1, h1] = HOURS[i + 1];
    Object.assign(r, { rain: 0, wet: 0, lightning: 0, windX: .16, windZ: -.1, rainVis: 1, rainIndoor: 0, rainNight: 0, rainFloor: 0, fogK: .36, history: false, zNear: 1, stars: 1, grain: this.g.settings.grain ?? .3, aperture: 0, focus: 90, spot: 0, underwater: false });
    r.superK = this.g.settings.aa === 'super' || this.g.backdrop.sharp ? 2 : 1;
    r.setTimeOfDay(mix(h0, h1, clamp((t - t0) / (t1 - t0), 0, 1)) / 24);
    // It comes up over the end of the road, not where it would at the latitude of the island.
    const flat = Math.hypot(s.sunDir[0], s.sunDir[2]);
    s.sunDir = [Math.cos(SUN_AT) * flat, s.sunDir[1], Math.sin(SUN_AT) * flat];
    r.exposure = mix(2.6, 1.6, ramp(t, LENGTH * .19, LENGTH * .85));
    // First light: a line of it along the bottom of the sky, there from the start, and by the end the whole of that side.
    const up = ramp(t, LENGTH * .05, LENGTH * .85);
    r.dawn = [mix(.05, .78, up * up), mix(.027, .4, up * up), mix(.019, .24, up * up), mix(8, 5.2, up)];
    r.flood[3] = 0;
  }

  // One sprite, exactly as it is at this moment: nothing is kept from one frame to the next.
  dot(kind, x, y, z, size, r, g, b, a, seed = 0, heat = 0, vx = 0, vy = 0, vz = 0, long = 0) {
    const fx = this.g.particles, S = fx.s, k = fx.sn * fx.SF;
    if (a <= .003 || size <= 0 || fx.sn > 9000) return;
    fx.sn++;
    S.fill(0, k, k + fx.SF);
    S[k] = x + SET.x; S[k + 1] = y; S[k + 2] = z + SET.z; S[k + 3] = vx; S[k + 4] = vy; S[k + 5] = vz;
    S[k + 6] = size; S[k + 8] = r; S[k + 9] = g; S[k + 10] = b; S[k + 11] = a; S[k + 13] = seed * TAU; S[k + 15] = kind; S[k + 16] = .9; S[k + 17] = long;
    if (kind === 0) { S[k + 19] = 1; S[k + 20] = heat / .444; S[k + 21] = a / .863; }
  }

  // The columns over the port: each puff goes up, slows, spreads and leans off with the wind, and starts again at the bottom.
  smoke(t) {
    for (const [ci, c] of COLUMNS.entries()) {
      const up = c.at === undefined ? 1 : ramp(t, c.at, c.at + 16), N = 54, life = 64;
      if (!up) continue;
      for (let i = N - 1; i >= 0; i--) {
        const a = wrap(i / N + t / life), q = r2(i * 7 + ci, 11), w = r2(i + 40, ci * 9 + 3);
        if (a > up) continue;
        const y = STREET_Y + 6 + c.h * (1 - (1 - a) ** 1.9), sway = Math.sin(a * 5 + ci * 2 + t * .05) * 5 * a, size = (5 + 27 * a ** .8) * c.w * (.8 + q * .45);
        const g = .05 + w * .05 + a * .03;
        this.dot(0, c.x + a ** 1.4 * 46 + sway + (q - .5) * 12 * a, y + (w - .5) * 8, c.z - a ** 1.4 * 74 + (w - .5) * 16 * a, size, g, g * .97, g * .93, .62 * ramp(a, 0, .05) * (1 - a) ** .9, q, a < .16 ? .5 * (1 - a / .16) : 0);
      }
    }
  }

  fires(t) {
    const r = this.g.renderer;
    for (const [fi, f] of FIRES.entries()) {
      const down = f.silos ? this.battle.silos.sunk(t, f.x, f.z) : 0, on = ramp(t, f.at, f.at + 5) * (f.silos ? 1 - ramp(t, SILOS_FALL + 1.2, SILOS_FALL + 3) : 1);
      if (!on) continue;
      const fy = f.y - down, s = f.s * (.5 + .5 * on);
      // Tongues of it, each up and gone in well under a second, over a bed that stays.
      for (let i = 0; i < 26; i++) {
        const rate = 1.1 + r2(i, fi) * .8, n = t * rate + r2(i + 9, fi + 4), a = wrap(n), turn = Math.floor(n), q = r2(turn, i * 13 + fi), w = r2(i * 5 + fi, turn);
        this.dot(1, f.x + (q - .5) * 15 * s, fy - 2 + a * 9 * s + w * 2, f.z + (w - .5) * 17 * s, (4.4 - 3 * a) * s * (.6 + q * .6), 2.6, .95 + w * .3, .2, .5 * (1 - a) * on, q);
      }
      this.dot(2, f.x, fy + 4, f.z, 34 * s, .42, .15, .04, .22 * on * (.85 + .15 * Math.sin(t * 7 + fi)), 0);
      const fl = .82 + .12 * Math.sin(t * 9 + fi * 2) + .06 * Math.sin(t * 23 + fi * 5);
      r.addLight(f.x + SET.x, fy + 5, f.z + SET.z, 40 + 46 * s, 6 * fl * on, 2.3 * fl * on, .55 * fl * on);
      // Sparks off the top, up with the smoke.
      for (let i = 0; i < 6; i++) { const n = t * .16 + r2(i, fi + 30), a = wrap(n), q = r2(Math.floor(n), i + fi); this.dot(2, f.x + (q - .5) * 14 + a * 12, fy + 8 + a * 46 * q, f.z + (r2(i, q * 99) - .5) * 14 - a * 20, .5, 4, 1.5, .4, (1 - a) * on, q); }
    }
  }

  blasts(t) {
    const r = this.g.renderer;
    let flash = 0;
    for (const [bi, b] of BLASTS.entries()) {
      const a = t - b.t;
      if (a < 0 || a > 9) continue;
      const out = 1 - Math.exp(-a * 1.9);
      for (let i = 0; i < 34; i++) {
        const q = r2(i, bi * 7 + 1), w = r2(i + 60, bi), e = r2(i + 20, bi + 50), h = q * TAU, far = b.r * (.4 + 1.3 * w) * out;
        this.dot(0, b.x + Math.cos(h) * far, b.y + b.r * (.3 + 2.2 * e) * out + a * 1.2, b.z + Math.sin(h) * far, b.r * (.45 + .6 * w) * (.5 + out), .07, .065, .06, .7 * (1 - a / 9) ** 1.5, q, Math.max(0, 1 - a / 1.4) * 1.6);
      }
      if (a < 1.2) for (let i = 0; i < 16; i++) { const q = r2(i + 5, bi), w = r2(i, bi + 9), h = q * TAU; this.dot(1, b.x + Math.cos(h) * b.r * out * w, b.y + b.r * out * (.2 + 1.5 * w), b.z + Math.sin(h) * b.r * out * w, b.r * (.6 + .5 * q) * (.4 + out), 8, 3.4, .8, (1 - a / 1.2) ** 1.6, q); }
      for (let i = 0; i < 26; i++) { const q = r2(i, bi + 70), w = r2(i + 31, bi), h = q * TAU, v = b.r * (1.4 + 3 * w); this.dot(2, b.x + Math.cos(h) * v * a * .8, b.y + v * (.8 + q) * a - 7 * a * a, b.z + Math.sin(h) * v * a * .8, .8, 6, 2.4, .6, clamp(1.6 - a, 0, 1), q); }
      const f = Math.exp(-a * 3.2);
      flash = Math.max(flash, f * b.r / 14);
      r.addLight(b.x + SET.x, b.y + 9, b.z + SET.z, 170, 26 * f, 11 * f, 3 * f);
    }
    return flash;
  }

  // The lamps on the towers, going over the fields till they go out, and the ones on the mast.
  lamps(t) {
    const r = this.g.renderer;
    for (const L of SEARCH) {
      if (t > L.until) continue;
      const dying = t > L.until - .7 ? (Math.sin(t * 60) > 0 ? 1 : .2) : 1, h = Math.PI + Math.sin(t * L.w + L.p) * .95, dip = -.075 + Math.sin(t * L.w * 1.7 + L.p) * .025, c = Math.cos(dip);
      r.addBeam(L.x + SET.x, L.y, L.z + SET.z, Math.cos(h) * c, Math.sin(dip), Math.sin(h) * c, 190, 13, .13 * dying, .13 * dying, .115 * dying);
      r.addSpot(L.x + SET.x, L.y, L.z + SET.z, Math.cos(h) * c, Math.sin(dip), Math.sin(h) * c, 260, -9 * dying, 1, .96, .84);
      this.dot(2, L.x, L.y, L.z, 4.5, 3 * dying, 3 * dying, 2.7 * dying, .9);
    }
    // The mast's own two lamps, red, on and off, and then not.
    if (t < CUT_OFF - 1.2) for (const [y, off] of [[TOWN.mast.h, 0], [TOWN.mast.h * .52, 0]]) { const k = ease(Math.sin((t + off) * 2.6) * 1.4 + .3); this.dot(2, TOWN.mast.x, TOWN.ground + y + .6, TOWN.mast.z, 5, 5 * k, .5 * k, .3 * k, 1); this.dot(2, TOWN.mast.x, TOWN.ground + y + .6, TOWN.mast.z, 16, .5 * k, .04 * k, .03 * k, .7); }
  }

  draw(dt, t) {
    const g = this.g, r = g.renderer, gl = r.gl, fx = g.particles, cam = this.cam, c = carAt(t), { cover, light } = HEAVENS;
    Object.assign(cam, cameraAt(t));
    cam.x += SET.x; cam.z += SET.z;
    // Narrow windows see as much to the sides as a wide one.
    const asp = r.canvas.width / r.canvas.height;
    if (asp < 1.6) cam.fov = 2 * Math.atan(Math.tan(cam.fov / 2) * 1.6 / asp);
    this.sky(t);
    r.beginFrame(dt, cam);
    r.lightCount = r.spotN = r.waterBeamN = 0; r.beams.length = 0;
    fx.cn = fx.sn = 0;
    // The car: its lamps on the road in front of it, and red behind.
    const x = c.x + SET.x, z = c.z + SET.z, y = SET.road, fwd = [Math.sin(c.yaw), -Math.cos(c.yaw)], side = [Math.cos(c.yaw), Math.sin(c.yaw)], night = r.sky.night;
    const lamps = 1 - .55 * ramp(t, LENGTH * .53, LENGTH * .88), n = carCubes(this.cubes, 0, { x, y, z, yaw: c.yaw, lamps, spin: c.spin });
    // (Close to, there is less of the glare in the way of the car itself.)
    const soft = mix(.34, 1, drawn(t));
    for (const s of [-1.1, 1.1]) {
      const lx = x + fwd[0] * 3.9 + side[0] * s, lz = z + fwd[1] * 3.9 + side[1] * s;
      r.addSpot(lx, y + 1.1, lz, fwd[0] * .995, -.095, fwd[1] * .995, 75, -7 * lamps, 1, .86, .62);
      r.addBeam(lx, y + 1.05, lz, fwd[0] * .997, -.07, fwd[1] * .997, 26, 4.4, (.1 * lamps * night + .02) * soft, (.085 * lamps * night + .017) * soft, (.06 * lamps * night + .012) * soft);
      this.dot(2, lx - SET.x + fwd[0] * .3, y + 1.05, lz - SET.z, mix(.7, 1, soft), 3 * lamps, 2.5 * lamps, 1.7 * lamps, .9);
      this.dot(2, lx - SET.x + fwd[0] * 1.6, y + 2, lz - SET.z, mix(1.6, 3.6, soft), .3 * lamps, .24 * lamps, .15 * lamps, .7);
    }
    // What comes out of the back of it: more, and blacker, every time the next gear goes in.
    for (let i = 0; i < 16; i++) {
      const a = (i + wrap(t * 13)) / 16 * 1.15, q = carAt(t - a), w = r2(Math.floor(t * 13) - i, 71), { load } = revsAt(t - a), g1 = mix(.09, .2, load);
      this.dot(0, q.x + 4.3 + a * .6, y + .5 + a * (1 + w), q.z - .8 + (w - .5) * a * 1.4, .45 + a * 2.4, g1, g1 * .97, g1 * .92, mix(.42, .17, load) * (1 - a / 1.15) * ramp(a, 0, .06), w);
    }
    // And what it lifts off the road at that speed, hanging in the air behind it.
    for (let i = 0; i < 26; i++) {
      const a = (i + wrap(t * 11)) / 11, q = carAt(t - a), w = r2(Math.floor(t * 11) - i, 72), e = r2(Math.floor(t * 11) - i, 73);
      this.dot(0, q.x + 4 + a * 1.5, y + .3 + a * (.7 + e), q.z + (w - .5) * (3.4 + a * 2.2), .7 + a * (2 + 1.4 * w), .2, .185, .16, .17 * Math.max(0, 1 - a / 2.36) * ramp(a, 0, .1), w);
    }
    r.addLight(x - fwd[0] * 5, y + 1.2, z - fwd[1] * 5, 9, 1.1 * lamps, .07, .04);
    // What is behind it. (There are only so many lights to go round: what comes and goes has first call on them, and the fires what is left.)
    const B = this.battle, dot = (...a) => this.dot(...a), men = g.actors;
    this.smoke(t);
    const flash = Math.max(this.blasts(t), B.rocketry(t, dot, r));
    B.tracer(t, dot); B.silos.dust(t, dot);
    this.fires(t); this.lamps(t);
    men.reset();
    B.drawHorde(men, t, { x: cam.x - SET.x, z: cam.z - SET.z }, c); B.drawPeople(men, t, dot);
    men.upload(gl);
    B.silos.draw(fx, t);
    fx.prepareCubes(gl, this.cubes, B.mastCubes(this.cubes, n, t - (CUT_OFF - 1.3)), null, 0);
    r.renderShadows(this.world, null, null, false, fx);
    // Heavy cloud, breaking up along the bottom.
    HEAVENS.cover = .6; HEAVENS.light = .66;
    const sea = r.planeVAO, island = r.grassMap;
    this.grass.update(cam, asp);
    r.planeVAO = this.sea; r.grassMap = this.grass;
    r.renderWorld(this.world, null, () => { r.drawTufts(this.grass.tufts, r.swayK ?? 1, TUFTS, this.grass.see); this.strung.draw(r); if (t < CUT_OFF - 1.3 + MAST_GOES) this.stayed.draw(r); men.draw(gl, r); fx.drawCubes(gl, r); }, () => { fx.drawSprites(gl, r); r.drawBeams(); });
    r.planeVAO = sea; r.grassMap = island; Object.assign(HEAVENS, { cover, light });
    r.post(null, { motion: 0, hurt: 0, sat: .9, flash: flash * .035 * (g.settings.flashes ?? 1), fade: 1, flareVis: 0, infected: 0, rainTint: 0 });
    r.lightCount = r.spotN = r.waterBeamN = 0; r.beams.length = 0;
    fx.cn = fx.sn = 0;
  }

  // Over, or got out of: black stays up until the game has something to show in its place (done), and the set is let go of.
  end() {
    if (!this.on) return;
    const g = this.g, gl = g.renderer.gl;
    this.on = false;
    for (const w of this.workers) w.terminate();
    for (const c of this.chunks) if (c.vao) { gl.deleteVertexArray(c.vao); gl.deleteBuffer(c.vbo); }
    this.grass.free();
    gl.deleteVertexArray(this.sea); gl.deleteBuffer(this.seaBuf); this.strung.free(); this.stayed.free();
    this.battle = null; g.actors.reset();
    this.chunks = []; this.workers = [];
    this.words(-1);
    this.titleEl.style.opacity = 0; this.skipEl.classList.remove('on');
    this.black.style.opacity = 1;
    if (this.snd) { this.snd.end(.7); this.snd = null; }
    g.audio.ambientTimer = 20;
    g.renderer.exposure = 1; g.renderer.dawn = null;
    g.input.keys = {}; g.input.pressed = {}; g.input.mouseDX = g.input.mouseDY = 0;
    // Got out of early, the streets may not be there yet: then it is the loading screen, like any other start.
    this.showT = setTimeout(() => { if (g.state === 'loading') this.el.className = ''; }, 900);
    const then = this.then;
    this.then = null;
    then();
  }

  // The game is there: up out of the black into it, and the name of the place over it as the first one was, before anything else is on the screen.
  // then: once it has gone, or been cut short (a menu opened on top of it).
  arrive(place, then) {
    const el = this.el = document.getElementById('prologue'), body = document.body.classList, s = 1000;
    [this.titleEl, this.black] = ['pl-title', 'pl-black'].map((id) => document.getElementById(id));
    for (const id of ['pl-sub', 'pl-skip']) document.getElementById(id).classList.remove('on');
    clearTimeout(this.showT);
    this.shown = then;
    el.className = 'on over';
    body.add('arriving');
    // (A couple of seconds of nothing at all first.)
    const rest = 2 * s;
    this.black.style.opacity = 0;
    // On black, what became of the car: it runs dry and gives out, and you are looking at it by the time it has been tried again.
    // (You are already standing by it, as far as what you hear goes: the first moment of play has not been round to say so yet.)
    const c = this.g.startCar.at, you = this.g.player;
    Object.assign(this.g.audio.listener, { x: you.x, y: you.y + 2.45, z: you.z, yaw: you.yaw });
    const die = (tries) => { if (c && this.shown === then && !this.g.audio.sample('car_dies', c.x, c.y + 1, c.z, 1.25, 60, .1) && tries) setTimeout(() => die(tries - 1), 120); };
    setTimeout(() => die(8), rest);
    this.black.animate([{ opacity: 1 }, { opacity: 1, offset: .45 }, { opacity: 0 }], { duration: 4.2 * s, delay: rest, fill: 'backwards', easing: 'ease-in-out' });
    this.titleEl.textContent = place;
    this.titleEl.style.opacity = 0;
    const long = 5, up = long * s, wait = rest + 2.3 * s;
    this.titleEl.animate([{ opacity: 0 }, { opacity: 1, offset: 1.1 / long }, { opacity: 1, offset: 1 - 1.4 / long }, { opacity: 0 }], { duration: up, delay: wait });
    this.showT = setTimeout(() => this.cleared(), wait + up + 100);
  }

  cleared() {
    if (!document.body.classList.contains('arriving')) return;
    clearTimeout(this.showT);
    for (const e of [this.black, this.titleEl]) for (const a of e.getAnimations()) a.cancel();
    this.el.className = '';
    document.body.classList.remove('arriving');
    const then = this.shown;
    this.shown = null;
    if (then) then();
  }
}
