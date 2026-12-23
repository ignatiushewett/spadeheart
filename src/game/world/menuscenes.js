// What is behind the title screen. Each scene is a place, an hour, a sky, who is there and how the camera looks at it; F4 > Main menu picks
// one, and the choice is one of the game's settings. Nothing here outlasts the title: a game being started or loaded begins from its own state.
//
//   name     what F4 calls it
//   hour     when it is (two, for somewhere between them); sky: one of SKIES, or 'any'
//   view     how far out the city is built in full. Left out, it goes by the graphics setting, which is a long way (and a long wait)
//   fog      how thick the haze is against the game's own; near: how close to the camera things are drawn
//   bright   eyes used to the dark (1 is broad day); torch: how strong a one the camera is holding
//   gain     how much more light the drawn looks (menulook.js) need to make anything of it
//   blur     how soft everything out of focus is; look: the picture it is made for (menulook.js), unless another is picked
//   start    works out where everything is, once; frame: sets the camera, every frame. S is the scene's own: S.t is how long it has been up
//   flat     drawn on a plain canvas instead, with none of the city behind it: paint(g, S, x, w, h)
import { STREET_Y, CW } from '../../shared/constants.js';
import { TAC } from '../map/tacmap.js';
import { paintMenuLook, menuLookLabel } from '../ui/menulook.js';

const rand = Math.random, TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;

// How far the title sees, and what it costs, by the graphics setting: supersampled on the higher ones.
const FIDELITY = { potato: { view: 192, fog: 1.4, ss: false }, low: { view: 320, fog: .9, ss: false }, medium: { view: 448, fog: .6, ss: false }, high: { view: 576, fog: .4, ss: true }, ultra: { view: 704, fog: .3, ss: true } };
const LONGEST = 45;      // seconds of black while the view builds, at most
const TURN = 60;         // seconds each scene has, when they take turns
const DIM = 2.6;         // the fade to black at the end of one

const SKIES = { dry: ['dry', 0, 0], drizzle: ['light', .32, .7], rain: ['pour', .82, 1], storm: ['pour', 1, 1] };
export const MENU_HOURS = { own: null, dawn: 6.1, morning: 8.6, noon: 12, dusk: 17.9, night: 22.5 };
export const MENU_SKIES = { own: null, dry: 'dry', drizzle: 'drizzle', rain: 'rain', storm: 'storm' };

// Looking from one point at another. Gives how far off it is, which is what to focus on.
function look(cam, x, y, z, tx, ty, tz, fov = 1.05) {
  const dx = tx - x, dy = ty - y, dz = tz - z;
  Object.assign(cam, { x, y, z, yaw: Math.atan2(dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)), roll: 0, fov });
  return Math.hypot(dx, dy, dz);
}
// The small wander of a camera somebody is holding.
function held(cam, S, k = 1) {
  const t = S.t, m = S.move * k;
  cam.yaw += (Math.sin(t * .31) * .006 + Math.sin(t * .83 + 1) * .0022) * m;
  cam.pitch += (Math.sin(t * .27 + 2) * .004 + Math.sin(t * .91) * .0016) * m;
  cam.roll = Math.sin(t * .22 + .6) * .0025 * m;
}
const camp = (g, key) => g.layout.camps.find((c) => c.key === key);

export const MENU_SCENES = {
  // The lighthouse and the harbour as the sun comes up, and slowly along the coast. The first there was.
  harbour: {
    name: 'Harbour at dawn', hour: [5.57, 6.4], sky: 'any', near: 3, blur: .18, still: true, over: 380,
    start(g, S) {
      const L = g.layout.structs.find((s) => s.type === 'statue'), bx = 4120 - L.x, bz = 3400 - L.z, bd = Math.hypot(bx, bz), ux = bx / bd, uz = bz / bd;
      // Out over the bay to the south-east of her, looking back past her to the towns and the hills.
      const c = Math.cos(-.18), s = Math.sin(-.18), dist = 185;
      S.from = { x: L.x - (ux * c - uz * s) * dist, z: L.z - (ux * s + uz * c) * dist };
      S.yaw = Math.atan2(L.x - S.from.x, S.from.z - L.z) + .32;
      S.focus = dist;
      S.dead = { x: 4120, z: 3400, radius: 300, most: 7000 };
    },
    // Up the coast, out over the sea past the end of the spit and north along the shore, turning a little to keep the land in view.
    frame(g, S, cam) {
      const via = { x: 4905, z: 3560 }, end = { x: 4960, z: 2980 }, A = S.from, k = ease(S.t / this.over), q = 1 - k;
      const cx = 2 * via.x - (A.x + end.x) / 2, cz = 2 * via.z - (A.z + end.z) / 2;
      Object.assign(cam, { x: q * q * A.x + 2 * q * k * cx + k * k * end.x, y: STREET_Y + 88, z: q * q * A.z + 2 * q * k * cz + k * k * end.z, yaw: S.yaw - .38 * k, pitch: -.14, roll: 0, fov: 1.05 });
    },
  },

  // Across the fire from everyone, late.
  fire: {
    name: 'Round the fire', hour: 20.6, sky: 'dry', view: 224, fog: .8, near: .2, bright: 1.6, gain: 1.8, blur: .5, people: true,
    start(g, S) { S.f = camp(g, 'garvey').fires[0]; },
    frame(g, S, cam) {
      // Over the heads of anyone who walks by, or one of them is all there is to see.
      const a = 2.45 + Math.sin(S.t * .035) * .3, d = 12, f = S.f;
      S.focus = look(cam, f.x + .5 + Math.sin(a) * d, STREET_Y + 4.6, f.z + .5 + Math.cos(a) * d, f.x + .5, STREET_Y + 2.1, f.z + .5, .95);
      held(cam, S);
    },
  },

  // From behind the counter, with the rain on the windows.
  bar: {
    name: 'Last orders', hour: 20.8, sky: 'rain', view: 192, fog: 1, near: .2, blur: .4, bright: 1.3, people: true,
    start(g, S) { S.b = camp(g, 'garvey').bar; },
    frame(g, S, cam) {
      const b = S.b, k = Math.sin(S.t * .03);
      S.focus = look(cam, b.x0 + 2 + k * .3, STREET_Y + 3.15 + k * .1, b.z1 - 1.5, b.x1 - 2, STREET_Y + 1, b.z1 - 5.4 + k * .6, 1.15) * .55;
      held(cam, S);
    },
  },

  // A whole avenue of them, coming up it out of the haze.
  avenue: {
    name: 'The dead walk', hour: 9.4, sky: 'dry', view: 352, fog: 3, near: .3, blur: .12,
    start(g, S) { S.x = 1495; S.z = 650; S.dead = { x: S.x, z: S.z + 110, radius: 200, most: 400 }; S.river = { x: S.x, z: S.z, half: 8, long: 230, n: 1100 }; },
    frame(g, S, cam) { S.focus = look(cam, S.x - 5, STREET_Y + 5.5, S.z + 5, S.x + 2, STREET_Y + 5, S.z + 50, .9); held(cam, S, .8); },
  },

  // Nobody else about, and one torch.
  torch: {
    name: 'One torch', hour: 21.5, sky: 'dry', view: 256, fog: .5, near: .2, bright: 2, gain: 2.6, blur: .2, torch: 8,
    start(g, S) {
      S.x = 1500; S.z = 730; S.y = g.world.terrainTop(S.x, S.z) + 2.45; S.to = g.world.terrainTop(1493, 712) + 1.4;
      S.dead = { x: S.x, z: S.z - 60, radius: 130, most: 260 };
      S.stood = [[1496, 719], [1493.4, 716], [1498.5, 713.5], [1491, 709], [1496, 706], [1488.5, 703], [1500.5, 702], [1494, 698]];
    },
    // Across the road and back, stopping on what it finds.
    frame(g, S, cam) {
      const w = Math.sin(S.t * .23 * S.move + .4) * .8 + Math.sin(S.t * .57 + 1) * .25;
      S.focus = Math.min(14, look(cam, S.x, S.y, S.z, 1494 + w * 7, S.to, 712, 1));
      held(cam, S, 3);
    },
  },

  // The wall, at night, with everything they have coming at it.
  siege: {
    name: 'Hold the wall', hour: 22, sky: 'dry', view: 288, fog: 1.2, bright: 2, gain: 1.7, near: .2, blur: .15, people: true, fight: 'union',
    start(g, S) { const c = S.c = camp(g, 'union'); S.x = c.x1 + 30; S.z = 2045; S.field = [c.x1 + 14, 1960, c.x1 + 95, 2125]; S.many = 420; S.dead = { x: c.x1 + 60, z: S.z, radius: 160, most: 60 }; },
    frame(g, S, cam) { S.focus = look(cam, S.c.x1 + 29 + Math.sin(S.t * .02) * 3, STREET_Y + 2.8, S.z - 9 + Math.sin(S.t * .013) * 5, S.c.x1 + 1, STREET_Y + 9, S.z + 4, 1); held(cam, S, 1.5); },
  },

  // Over the roofs of a settlement with the sky coming down on it.
  storm: {
    name: 'Storm overhead', hour: 18.9, sky: 'storm', view: 320, fog: 1, near: .3, blur: .1, bright: 1.6, gain: 1.8, people: true,
    start(g, S) { S.c = camp(g, 'sheep'); },
    frame(g, S, cam) {
      const c = S.c, a = .7 + S.t * .003;
      S.focus = look(cam, c.square.x + Math.sin(a) * 92, STREET_Y + 28, c.square.z + Math.cos(a) * 92, c.square.x, STREET_Y + 4, c.square.z, 1);
      held(cam, S);
    },
  },

  // A settlement that did not hold.
  fallen: {
    name: 'The day it fell', hour: 19.3, sky: 'dry', view: 416, fog: 1, near: 1, blur: .1, fell: 'battery', burn: 9, bright: 1.5, gain: 1.7, over: 160,
    start(g, S) { const c = S.c = camp(g, 'battery'); S.dead = { x: c.cx, z: c.cz, radius: 190, most: 2600 }; },
    frame(g, S, cam) {
      const c = S.c, a = 1.2 + S.t * .0035;
      S.focus = look(cam, c.cx + Math.sin(a) * 165, STREET_Y + 40, c.cz + Math.cos(a) * 165, c.cx, STREET_Y + 8, c.cz, 1);
    },
  },

  // Low over Albion as the sun goes, on a line that stays a good way clear of every tower.
  flight: {
    name: 'Over Albion', hour: 17.6, sky: 'dry', fog: .7, near: 2, blur: .06, over: 66,
    start(g, S) { S.dead = null; },
    frame(g, S, cam) {
      const k = S.t / this.over, x = mix(580, 940, k), z = mix(1150, 1110, k), y = STREET_Y + mix(106, 124, ease(k));
      S.focus = look(cam, x, y, z, x + 300, y - 40, z - 160, 1.1);
      cam.roll = Math.sin(S.t * .07) * .03 * S.move;
    },
  },

  // The long pier at the Strand, and the sun going down on it.
  pier: {
    name: 'The long pier', hour: 17.4, sky: 'dry', view: 416, fog: .8, near: 1, blur: .12, still: true,
    start(g, S) { S.p = g.layout.pleasurePier; },
    frame(g, S, cam) { const p = S.p; S.focus = look(cam, p.x + Math.sin(S.t * .012) * 14, STREET_Y + 16, p.z + 90, p.x, STREET_Y + 8, p.z, 1); held(cam, S, .4); },
  },

  // Fields, first light, and nothing in them that means you harm.
  valley: {
    name: 'Gibson Valley', hour: 7.1, sky: 'dry', view: 416, fog: 2, near: .3, blur: .2, still: true,
    start(g, S) { S.y = g.world.terrainTop(3420, 700) + 30; S.to = g.world.terrainTop(3290, 600) + 4; },
    frame(g, S, cam) { S.focus = look(cam, 3420 + Math.sin(S.t * .015) * 10, S.y, 700 + Math.sin(S.t * .011) * 6, 3290, S.to, 600, 1); held(cam, S, .5); },
  },

  // The screens in a guard post, one after another.
  watch: {
    name: 'Watch post', hour: 21.2, sky: 'drizzle', view: 288, fog: 1, near: .2, bright: 1.5, gain: 1.7, blur: 0, look: 'camera', people: true,
    start(g, S) {
      const c = S.c = camp(g, 'bryant'), q = c.square, y = STREET_Y;
      S.dead = { x: c.cx, z: c.z1 + 60, radius: 200, most: 1500 };
      S.cams = [
        ['Square', q.x + 16, y + 13, q.z + 16, q.x, y + 1, q.z], ['Bar', c.bar.x0 + 2.5, y + 4.3, c.bar.z0 + 8, c.bar.x1 - 4, y + .5, c.bar.z1 - 4],
        ['South gate', 1695, y + 15, c.z1 + 4, 1695, y, c.z1 + 34], ['North lane', 1695, y + 12, c.z0 + 14, 1695, y + 1, c.z0 + 60],
      ];
    },
    frame(g, S, cam) {
      const n = Math.floor(S.t / 9) % S.cams.length, q = S.cams[n], s = Math.sin((S.t % 9) / 9 * Math.PI - Math.PI / 2) * .16 * S.move;
      S.focus = look(cam, q[1], q[2], q[3], q[4], q[5], q[6], 1.25);
      cam.yaw += s;
      if (S.n !== n) { S.n = n; S.cut = .3; }
      S.label = `CAM ${String(n + 1).padStart(2, '0')}   ${q[0]}`;
    },
  },

  // The map on the table.
  map: {
    name: 'Island map', flat: true, gain: 1.6,
    start(g, S) { const c = g.layout.camps; S.stops = [...c].sort(() => rand() - .5).map((q) => [q.cx, q.cz]); },
    paint(g, S, x, w, h) {
      // From one settlement to the next, in no hurry, and out a little on the way.
      const n = S.stops.length, at = S.t / 38, i = Math.floor(at) % n, k = ease((at % 1) * 1.25 - .125), A = S.stops[i], B = S.stops[(i + 1) % n];
      const cx = mix(A[0], B[0], k), cz = mix(A[1], B[1], k), s = h / mix(620, 1500, Math.sin(k * Math.PI)), hw = w / 2 / s, hh = h / 2 / s;
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.fillStyle = TAC.water; x.fillRect(0, 0, w, h);
      g.tacmap.pump(8);
      x.setTransform(s, 0, 0, s, w / 2 - cx * s, h / 2 - cz * s);
      g.tacmap.draw(x, s, cx - hw, cz - hh, cx + hw, cz + hh, 'title', 120 / s);
      x.setTransform(1, 0, 0, 1, 0, 0);
      const g2 = x.createRadialGradient(w / 2, h / 2, h * .2, w / 2, h / 2, w * .62);
      g2.addColorStop(0, 'rgba(12,11,9,.28)'); g2.addColorStop(1, 'rgba(12,11,9,.86)');
      x.fillStyle = g2; x.fillRect(0, 0, w, h);
    },
  },

  // Nothing but what comes up off a fire. Costs next to nothing to run.
  embers: {
    name: 'Embers', flat: true,
    start(g, S) { S.bits = Array.from({ length: 150 }, () => ({ x: rand(), y: rand(), z: .25 + rand() ** 2 * 1.4, v: .02 + rand() * .05, a: rand() * TAU, life: rand() })); },
    paint(g, S, x, w, h, dt) {
      x.globalCompositeOperation = 'source-over';
      x.fillStyle = '#0b0a09'; x.fillRect(0, 0, w, h);
      const breath = .8 + Math.sin(S.t * .7) * .06 + Math.sin(S.t * 1.9) * .04, glow = x.createRadialGradient(w / 2, h * 1.18, 0, w / 2, h * 1.18, h * .95);
      glow.addColorStop(0, `rgba(214,92,30,${.5 * breath})`); glow.addColorStop(.45, `rgba(120,38,18,${.24 * breath})`); glow.addColorStop(1, 'rgba(40,14,10,0)');
      x.fillStyle = glow; x.fillRect(0, 0, w, h);
      x.globalCompositeOperation = 'lighter';
      for (const b of S.bits) {
        b.y -= b.v * b.z * dt * S.move; b.a += dt * (.6 + b.z * .3); b.x += Math.sin(b.a) * .0007 * b.z * S.move;
        if (b.y < -.03) { b.y = 1.03; b.x = rand(); }
        const up = clamp(b.y * 1.15, 0, 1), k = up * (.55 + .45 * Math.sin(b.a * 3.1 + b.life * 9)), r = b.z * h * .0022;
        // Square, like everything else in this world.
        x.fillStyle = `rgba(255,${120 + 70 * up | 0},${50 * up | 0},${.75 * k})`; x.fillRect(b.x * w - r, b.y * h - r, r * 2, r * 2);
        x.fillStyle = `rgba(230,80,24,${.1 * k})`; x.fillRect(b.x * w - r * 3, b.y * h - r * 3, r * 6, r * 6);
      }
      x.globalCompositeOperation = 'source-over';
    },
  },
};
// What else can be picked: one after another, or a different one each time the title comes up.
export const MENU_ORDERS = { turns: 'Take turns', any: 'Surprise me' };

export class Backdrop {
  constructor(g) { this.g = g; this.S = { t: 0, move: 1 }; this.scene = MENU_SCENES.harbour; this.burning = []; }

  // Any but this one.
  another() { const all = Object.keys(MENU_SCENES).filter((k) => k !== this.key); return all[Math.floor(rand() * all.length)]; }

  pick() {
    const want = this.g.settings.menuScene, all = Object.keys(MENU_SCENES);
    if (MENU_SCENES[want]) return want;
    if (want === 'turns') return all[(all.indexOf(this.key) + 1) % all.length];
    return MENU_ORDERS[want] ? this.another() : 'harbour';
  }

  get low() { return FIDELITY[this.g.settings.quality] || FIDELITY.ultra; }
  get view() { return this.scene.view ? Math.min(this.scene.view, this.low.view) : Math.max(this.g.settings.view, this.low.view); }
  get sharp() { return this.low.ss; }
  get fog() { return (this.scene.fog ? this.scene.fog * Math.max(1, this.low.fog / .6) : this.low.fog) * (this.g.settings.menuFog ?? 1); }
  get blur() { return (this.scene.blur || 0) * (this.g.settings.menuFocus ?? 1); }

  // The title coming up, or another scene picked while it is: whoever was there is let go, and it is black until the new one is built.
  enter(key = this.pick()) {
    const g = this.g, was = this.scene, s = this.scene = MENU_SCENES[key], S = this.S = { t: 0, move: 1, wait: 0, built: 0, focus: 100 };
    this.key = key;
    this.burning = [];
    g.campSim.reset();
    for (const c of g.npcs.camps) Object.assign(c, { active: false, npcs: [], guards: [] });
    g.npcs.list.length = g.npcs.followers.length = g.npcs.lost.length = 0;
    Object.assign(g.npcs, { showcase: true, fight: null });
    g.dogs.reset();
    g.campSim.alarm = null; g.campSim.alarmLevel = 0;
    const H = g.horde;
    H.bankAll(); H.menu = true; H.nightK = 0; H.corpseCount = H.corpseHead = 0;
    if (g.decals) g.decals.clear();
    g.renderer.spot = 0; g.renderer.spotFrom = null;
    Object.assign(g.player, { alive: true, y: STREET_Y });
    g.fadeK = 0;
    this.up = true;
    this.sky();
    this.picture();
    if (s.fell) g.campSim.state[camp(g, s.fell).id].status = 'overrun';
    if (s.fell || was.fell) g.refreshCityLights();
    s.start(g, S);
    this.veil('on');
  }

  // The hour and the weather: the scene's own, unless F4 says otherwise.
  sky() {
    const g = this.g, w = g.weather, s = this.scene, st = g.settings, hour = MENU_HOURS[st.menuHour] ?? (Array.isArray(s.hour) ? mix(...s.hour, rand()) : s.hour ?? 12);
    g.tod = hour / 24;
    const kind = MENU_SKIES[st.menuSky] || s.sky || 'dry';
    if (kind === 'any') w.randomise();
    else { const [spell, rain, wet] = SKIES[kind]; w.clearSky(); Object.assign(w, { spell, rain, wet, timer: 1e9, windA: rand() * TAU }); }
    this.storm = kind === 'storm';
  }

  // How the picture is treated: as the scene was made to be seen, or as F4 says.
  picture() {
    const s = this.scene, want = this.g.settings.menuLook;
    paintMenuLook(this.up ? (!want || want === 'own' ? s.look || 'natural' : want) : null, this.g.settings, s.gain);
  }

  veil(how) { document.getElementById('menu-veil').className = how; }

  // A game is taking over (or the title is being left some other way).
  leave() {
    if (!this.up) return;
    this.up = false;
    this.picture();
    const g = this.g;
    if (g.weather.timer > 1e6) g.weather.timer = 200 + rand() * 300;
    g.npcs.fight = null;
    g.renderer.spot = 0;
    this.burning = [];
    this.veil('');
    this.flatOff();
  }

  flatOff() { if (this.canvas) this.canvas.style.display = 'none'; }

  update(dt) {
    const g = this.g, s = this.scene, S = this.S;
    S.move = g.settings.menuMove ?? 1;
    if (S.up) S.t += dt * S.move;
    if (S.cut > 0) S.cut -= dt;
    const at = (g.tod % 1) * 24 + S.t / 3600, two = (v) => String(Math.floor(v)).padStart(2, '0');
    menuLookLabel(S.label || `CAM 01   ${s.name}`, `${two(at)}:${two((at * 60) % 60)}:${two((at * 3600) % 60)}`, S.cut > 0);
    if (s.flat) this.flat(dt); else { this.flatOff(); this.place(dt); }
    // The end of a scene that has one, or of its turn: to black, and round again or on to the next.
    const over = g.settings.menuScene === 'turns' ? Math.min(TURN * Math.max(.25, S.move), s.over || 1e9) : s.over;
    if (over && S.t >= over && !S.dim) { S.dim = DIM; this.veil('dim'); }
    if (S.dim && (S.dim -= dt) <= 0) {
      S.dim = 0;
      if (g.settings.menuScene === 'turns') this.enter(); else { S.t = 0; this.veil('out'); }
    }
  }

  // Up out of the black.
  show() { const S = this.S; if (S.up) return; S.up = 1; this.veil('out'); this.g.menuShowUi(); }

  flat(dt) {
    const g = this.g, S = this.S, c = this.canvas || (this.canvas = document.getElementById('menu-flat')), k = Math.min(1.5, devicePixelRatio || 1);
    const w = Math.max(64, Math.round(innerWidth * k)), h = Math.max(64, Math.round(innerHeight * k));
    c.style.display = 'block';
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.scene.paint(g, S, c.getContext('2d'), w, h, dt);
    if ((S.wait += dt) > .35) this.show();
  }

  place(dt) {
    const g = this.g, s = this.scene, S = this.S, cam = g.cam, W = g.world, H = g.horde;
    s.frame(g, S, cam);
    cam.fov = clamp(cam.fov / (g.settings.menuZoom || 1), .2, 2.2);
    g.renderer.movers = W.movers = [];   // gates and shutters on their way up or down, this frame's
    // What is built in full: round the camera for a view of a place, and out ahead of it for one that goes on to the horizon.
    const ahead = s.view ? s.view * .35 : Math.max(0, W.viewRadius - 230);
    W.update(cam.x + Math.sin(cam.yaw) * ahead, cam.z - Math.cos(cam.yaw) * ahead);
    const built = W.columns && W.columns.length ? (W.scan || 0) / W.columns.length : 0, D = S.dead;
    if (!S.filled && (built > .985 || (D && W.loadMask[(Math.floor(D.x) >> 5) + (Math.floor(D.z) >> 5) * CW]))) { S.filled = true; this.fill(); }
    S.wait += dt;
    // Only once all of it is there, out to the edge, and has had a moment to settle: nothing comes in once you can see it.
    S.built = built >= 1 && S.filled ? S.built + dt : 0;
    if (S.built > (s.people ? 1.4 : .6) || S.wait > LONGEST) this.show();
    if (this.storm) { const w = g.weather; w.overhead = true; w.stormT = w.stormLen / 2; }
    H.nightK = 0;
    H.update(dt, { x: D ? D.x : cam.x, y: STREET_Y, z: D ? D.z : cam.z, stealth: 0, alive: false });
    if (S.river) H.menuStream(S.river);
    // Settlements go about their day under the camera: they wake up when it is near enough, and are let go once too far off to see.
    if (S.filled) {
      g.player.x = cam.x; g.player.z = cam.z;
      g.frameDt = dt;
      if (s.fight) this.fight(dt);
      g.npcs.showcaseUpdate(dt);
    }
    g.renderer.spot = s.torch || 0;
    g.renderer.exposure = s.bright || 1;
    g.audio.setListener(cam.x, cam.y, cam.z, cam.yaw);
    const w = g.weather;
    g.audio.tick(dt, { nearZombies: H.nearCount, rain: w.rain * .18, wind: Math.hypot(w.windX, w.windZ), gust: w.gust, height: 20, night: g.renderer.sky.night, insects: 0 });
    g.particles.update(dt);
    g.tickAtmosphere(dt, cam.x, cam.z);
    if (this.burning.length) this.burn(dt);
    g.flareSun();
  }

  // The dead, all at once.
  fill() {
    const g = this.g, H = g.horde, D = this.S.dead, V = this.S.river;
    H.settings.radius = D ? D.radius : 200;
    H.settings.activeCap = D ? Math.min(g.settings.cap, D.most) : 0;
    if (D) H.fillAround(D.x, D.z);
    if (this.S.stood) { H.settings.activeCap += this.S.stood.length; H.menuStand(this.S.stood); }
    if (this.scene.burn) this.light(this.S.c, this.scene.burn);
    if (V) { H.settings.activeCap += V.n; H.fillStreet(V.x, V.z + 12, V.long, V.half, V.n); }
    if (this.S.field) { H.settings.activeCap += this.S.many + 50; H.menuAssault(this.S.c, this.S.field, this.S.many, 0); }
  }

  // Set alight: `n` roofs of a settlement, spread out over it.
  light(c, n) {
    const g = this.g, W = g.world, B = this.burning;
    for (let k = 0; k < 900 && B.length < n; k++) {
      const x = Math.floor(mix(c.x0 + 12, c.x1 - 12, rand())), z = Math.floor(mix(c.z0 + 12, c.z1 - 12, rand())), apart = 90 - k * .09;
      if (B.some((f) => Math.hypot(f.x - x, f.z - z) < apart)) continue;
      let y = STREET_Y + 34;
      while (y > STREET_Y && !W.get(x, y, z)) y--;
      if (y > STREET_Y + 4 && y < STREET_Y + 26) B.push({ x: x + .5, y: y + 1, z: z + .5, t: rand(), k: .7 + rand() * .6, n: rand() * 9 });
    }
    g.refreshCityLights();
  }
  burn(dt) {
    const g = this.g, fx = g.particles;
    for (const f of this.burning) {
      for (let k = g.emitN(f, 'acc', 34 * f.k, dt); k > 0; k--) fx.fire(f.x + (rand() - .5) * 7 * f.k, f.y + rand() * .6, f.z + (rand() - .5) * 7 * f.k, 3.4 * f.k);
      if ((f.t -= dt) <= 0) { f.t = .9; fx.plume(f.x, f.y + 3, f.z, 1.3 * f.k); }
      const w = .82 + .12 * Math.sin(g.time * 9 + f.n) + .06 * Math.sin(g.time * 23 + f.n * 3);
      g.queueLight(f.x, f.y + 3, f.z, 34, 6 * w * f.k, 2.3 * w * f.k, .55 * w * f.k);
    }
  }

  // Kept coming at the wall, for as long as anyone is watching; and the wall holds, and nobody on it runs dry.
  fight(dt) {
    const g = this.g, S = this.S, st = g.campSim.state[S.c.id];
    g.npcs.fight = S.c.id;
    st.drawing = true;
    if (S.ammo === undefined) S.ammo = st.ammo;
    if ((S.next = (S.next || 0) - dt) > 0) return;
    S.next = .5; st.ammo = S.ammo;
    g.horde.menuAssault(S.c, S.field, S.many, .7);
  }
}
