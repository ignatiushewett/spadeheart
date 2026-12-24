// What the dev menu (F4) can change in Spadeheart. The menu itself is Tinker (src/dev/tinker), which knows nothing of the game: this is only the
// list. To have something more in it, add a line; to be rid of something, take its line out. Nothing else mentions either.
// `t.add(where, object, { name: control })`, or without the last part for everything in the object. See src/dev/tinker/README.md.
import { Tinker, follow } from './tinker/tinker.js';
import { css } from './tinker/css.js';
import { webgl } from './tinker/webgl.js';
import { WX, WZ } from '../shared/constants.js';
import { SKY, PICTURE, WET_NIGHT, QUALITY, HEAVENS } from '../engine/renderer.js';
import { OLIVE_SHADE, OLIVE_TIPS } from '../engine/foliage.js';
import { SPELLS } from '../game/world/weather.js';
import { MOVE } from '../game/player/player.js';
import { ITEMS } from '../game/player/items.js';
import { RECOIL } from '../game/player/vmfeel.js';
import { POSES } from '../game/player/viewmodel.js';
import { OP_PAY } from '../game/people/npcs.js';
import { NEED } from '../game/quests/requests.js';
import { CHATTER } from '../game/audio/campvoices.js';
import { MENU_LAYOUTS, MENU_BUTTONS, MENU_DEFAULTS } from '../game/ui/mainmenu.js';
import { GRADES } from '../game/ui/settingspage.js';
import { MENU_LOOKS } from '../game/ui/menulook.js';
import { MENU_SCENES, MENU_ORDERS, MENU_HOURS, MENU_SKIES } from '../game/world/menuscenes.js';
import { MENU_MUSIC } from '../game/audio/menumusic.js';
import { volume, carry } from '../game/audio/campaudio.js';

// The look before the one there is now, to go back to.
const to = (v) => ({ to: v });
const LEGACY = { values: {
  'Look/grade': to(0), 'Look/gradeAmt': to(1), 'Look/Quality/rays': to(false), 'Look/Sky/Fog/density': to(.0021), 'Look/Sky/Fog/night': to(4 / 3), 'Look/Sky/Fog/mist': to(1.38), 'Look/Sky/Fog/bright': to(.72),
  'Look/Rain at night/amount': to(0), 'Look/Picture/handsEase': to(0), 'Look/Picture/lampVeil': to(0), 'Look/Picture/lampGlow': to(0), 'Look/Picture/handsShade': to(0), 'Look/grain': to(.48), 'Look/Picture/exposure': to(.88), ...Object.fromEntries(['gain', 'mist', 'rainMist', 'rainFalling', 'rainGround', 'handsWet', 'handsRain'].map((k) => [`Look/Picture/${k}`, to(1)])),
}, plugins: {} };

// What is being tried out just now. The game starts on it (START) for anyone who has changed nothing themselves; Default, the game as it is
// in the code, is there to pick as ever. To start on Default again, take START out.
// (The menu's settings are only ever changed in here, so if nothing has been, whatever the game has kept for them is an old default: 'over'
// puts the preset's on in place of it.)
const menu = (path, v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [`Main menu${path}/${k}`, { from: MENU_DEFAULTS[k], to: x, due: 'over' }]));
const EXPERIMENTAL = { values: {
  'Look/Picture/mist': to(1.2), 'Look/Picture/lampGlow': to(5), 'Look/Sky/Fog/mist': to(1.5), 'Look/Sky/Fog/night': to(.2), 'Look/Camera/vmFov': { from: 75, to: 80 },
  ...menu('', { menuScene: 'storm', menuLayout: 'poster', menuButtons: 'plain', menuMusic: 'avalon' }),
  ...menu('/Layout', { menuTitle: .5, menuBehind: .6, menuAccent: '#db0000' }),
  ...menu('/Scene', { menuSky: 'storm', menuHour: 'night', menuFog: .5, menuMove: 1.5 }),
  ...menu('/Picture', { menuBright: 1.141, menuContrast: .9585, menuColour: 1.233, menuShade: .2, menuVignette: .2505, menuBlur: .5, menuGrain: .1 }),
}, plugins: {} };
export const PRESETS = { Experimental: EXPERIMENTAL, Legacy: LEGACY }, START = 'Experimental';

// What was tried out as 'Experimental' before that is the game's own look now (base 2). Changes are kept against the look they were made
// on: that one, left on, would be laid on top of itself. So it goes, and anything else from before goes on top of Legacy, which is what it
// was made on.
const TRIED = { uRainNow: 1.249, uWetVM: 2.005, uRainVM: .75, uExposure: .85, uFade: 1.196, uVolDensity: 1.245, uRainHaze: 1.997, uRainAlpha: .75, uGradeAmt: 1.501 };
const some = (s) => Object.keys(s.values || {}).length + Object.keys(s.plugins || {}).length > 0;
const close = (a, b) => Math.abs(a - b) <= .01 * Math.abs(b);
// The same again for 'Rain at night' (base 3), which is what the game now goes over to by itself on a wet night (WET_NIGHT): left on, it
// would be there in the dry and by day as well.
const RAIN = { 'Look/Picture/mist': 2, 'Look/Sky/Fog/night': 1.004, 'Look/Sky/Fog/mist': 2, 'Look/Sky/Rain/sun': 0, 'Look/Picture/rainMist': 3, 'Look/Picture/rainFalling': 2.743 };
// Experimental as it first came (base 4). It was kept as it was on the day, and whoever began on that one went on starting with it; and
// resetting the settings used to leave the menu on the look from before it. So, once, for everyone: whatever is still as it came is brought
// up to date, the menu is put back on, and anyone on Default with nothing of their own begins on it too. Pick another and it stays.
const FIRST = { values: { ...EXPERIMENTAL.values, 'Look/Picture/mist': to(2), 'Look/Sky/Fog/mist': to(2), 'Look/Sky/Fog/night': to(1.004), 'Main menu/Picture/menuShade': to(.3711) }, plugins: {} };
for (const k of ['Look/Picture/lampGlow', 'Look/Camera/vmFov', 'Main menu/menuMusic']) delete FIRST.values[k];
function catchUp(saved) {
  const own = saved.presets?.[START], on = saved.preset === START;
  if (own) follow(own, FIRST, EXPERIMENTAL);
  if (on || (!saved.preset && !some(saved))) {
    follow(saved, FIRST, own || EXPERIMENTAL);
    if (!on) saved.preset = START;
    for (const [id, v] of Object.entries((own || EXPERIMENTAL).values)) {
      if (!on || id.startsWith('Main menu')) saved.values[id] = { ...v, ...saved.values[id], ...(id.startsWith('Main menu') ? { from: EXPERIMENTAL.values[id]?.from ?? v.from, due: 'over' } : { due: 'first' }) };
    }
  }
}
export function rebase(saved, dropped = () => {}) {
  const from = saved.base ?? 1, each = (drop, over) => {
    for (const [name, s] of Object.entries(saved.presets || {})) if (drop(s)) { delete saved.presets[name]; if (saved.preset === name) saved.preset = ''; } else saved.presets[name] = over(s);
    const now = { values: saved.values, plugins: saved.plugins };
    if (drop(now)) dropped(now.values);
    Object.assign(saved, drop(now) ? { values: {}, plugins: {} } : over(now));
  };
  if (from < 2) {
    const tried = (s) => { const gl = s.plugins?.webgl || {}; return Object.keys(gl).length === 9 && Object.keys(s.values || {}).length === 5 && Object.entries(TRIED).every(([k, v]) => close(gl[k]?.mul?.[0], v)); };
    each(tried, (s) => (some(s) ? { values: { ...LEGACY.values, ...s.values }, plugins: s.plugins || {} } : s));
  }
  if (from < 3) each((s) => Object.entries(RAIN).every(([k, v]) => close(s.values?.[k]?.to, v)), (s) => s);
  // (Somebody who has not begun yet gets it as it is in any case.)
  if (from < 4 && saved.started) catchUp(saved);
}

export function tweaks(g) {
  // A setting changed along with what is dropped goes back with it: the game keeps those itself.
  function unset(values) { const v = values['Look/vibrance']; if (v && g.settings.vibrance === v.to) { g.settings.vibrance = v.from; g.saveSettings(); } }
  const t = new Tinker({ id: 'spadeheart', title: '', corner: () => g.version, theme: { font: 'Quantico, Bahnschrift, "Segoe UI", sans-serif', mono: '"Kode Mono", Consolas, monospace' }, presets: PRESETS, start: START, base: 4, rebase: (s) => rebase(s, unset) }), r = g.renderer;
  // It opens anywhere, so what is in it goes by where you are. NOW is how things stand just now, not kept. LIVE is that for a game being
  // played: not at the title, nor for a guest in co-op, whose world is the host's. OWN is what the game is tuned with, for anyone but a guest.
  const guest = () => !!(g.coop && g.coop.guest), NOW = { keep: false }, HERE = { ...NOW, when: () => !guest() }, LIVE = { ...NOW, when: () => g.state === 'play' && !guest() }, OWN = { when: () => !guest() };
  const later = (f, ms = 250) => { let id = 0; return () => { clearTimeout(id); id = setTimeout(f, ms); }; };
  // The game's own settings, which it keeps for itself (saved). Some mean making the picture's buffers again: not on every step of a drag.
  const S = { src: 'settings', saved: true }, light = { ...S, on: () => { g.saveSettings(); g.ui.fillSettings?.(); } };
  const rebuild = later(() => { g.saveSettings(); g.applySettings(true); g.ui.fillSettings?.(); }), heavy = { ...S, on: rebuild };

  // The title screen. A scene picked here is the one behind the menu there and then, if that is where you are.
  let owed = false;   // written a moment after the last change, or as the page is closed
  const put = later(() => { owed = false; g.saveSettings(); }), kept = () => { owed = true; put(); };
  addEventListener('pagehide', () => { if (owed) g.saveSettings(); });
  const named = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v.name || v, k])), back = g.backdrop, titled = (f) => () => { kept(); if (g.state === 'menu') f(); };
  const sky = { ...S, on: titled(() => back.sky()) }, picture = { ...S, on: titled(() => back.picture()) }, laid = { ...S, on: () => { g.ui.dressMenu(); kept(); } };
  t.add('Main menu', g.settings, { menuScene: { label: 'Scene', options: { ...named(MENU_SCENES), ...named(MENU_ORDERS) } } }, { ...S, on: titled(() => back.enter()) });
  t.add('Main menu', g.settings, { menuLook: { label: 'Picture', options: named(MENU_LOOKS) } }, picture);
  t.add('Main menu', g.settings, { menuLayout: { label: 'Layout', options: named(MENU_LAYOUTS) }, menuButtons: { label: 'Buttons', options: named(MENU_BUTTONS) } }, laid);
  t.add('Main menu', g.settings, { menuMusic: { label: 'Music', options: named(MENU_MUSIC) } }, { ...S, on: () => { g.audio.setMenuPiece(g.settings.menuMusic); kept(); } });
  t.add('Main menu', null, { next: { kind: 'button', label: 'Another scene', set: () => { if (g.state === 'menu') back.enter(back.another()); } } }, { ...NOW, when: () => g.state === 'menu' });
  t.add('Main menu/Picture', g.settings, { menuVignette: { label: 'Vignette', range: [0, 1] }, menuBright: { label: 'Brightness', range: [.4, 2] }, menuContrast: { label: 'Contrast', range: [.5, 1.8] }, menuColour: { label: 'Colour', range: [0, 2] },
    menuWarmth: { label: 'Warmth', range: [-1, 1] }, menuBlur: { label: 'Blur', range: [0, 16, .5] }, menuGrain: { label: 'Grain', range: [0, 1] }, menuLines: { label: 'Scan lines', range: [0, 1] }, menuBars: { label: 'Black bars', range: [0, 1] } }, picture);
  t.add('Main menu/Picture', g.settings, { menuShade: { label: 'Darken', range: [0, .9] } }, laid);
  const own = (o) => Object.fromEntries(Object.keys(o).map((k) => [k === 'own' ? 'Scene default' : k[0].toUpperCase() + k.slice(1), k]));
  t.add('Main menu/Scene', g.settings, { menuHour: { label: 'Time', options: own(MENU_HOURS) }, menuSky: { label: 'Weather', options: own(MENU_SKIES) } }, sky);
  t.add('Main menu/Scene', g.settings, { menuFog: { label: 'Fog', range: [0, 4] }, menuFocus: { label: 'Out of focus', range: [0, 4] }, menuMove: { label: 'Camera movement', range: [0, 3] }, menuZoom: { label: 'Zoom', range: [.5, 2] } }, { ...S, on: kept });
  t.add('Main menu/Layout', g.settings, { menuSize: { label: 'Size', range: [.6, 1.6] }, menuTitle: { label: 'Name size', range: [.5, 2] }, menuGap: { label: 'Between buttons', range: [0, 40, 1] }, menuX: { label: 'Across', range: [-40, 40, .5] }, menuY: { label: 'Down', range: [-40, 40, .5] },
    menuGlass: { label: 'Button darkness', range: [0, 1.6] }, menuRound: { label: 'Rounded corners', range: [0, 40, 1] }, menuBehind: { label: 'Shade behind text', range: [0, 1] }, menuAccent: { label: 'Accent', kind: 'color' } }, laid);

  t.add('Time', g, { hour: { range: [0, 24], get: () => g.tod * 24, set: (v) => { g.tod = Math.min(.9999, v / 24); } } }, HERE);
  t.add('Time', g, { day: { kind: 'read' },
    skipTo: { kind: 'choice', options: { Morning: .27, Day: .4, Noon: .5, Dusk: .74, Night: .9, 'Next day': null }, set: (v) => g.skipTime(v) } }, LIVE);

  t.add('Weather', () => g.weather, { spell: { options: { Dry: 'dry', Light: 'light', Downpour: 'pour' }, set: (v) => g.weather.cue(v, 900) }, rain: [0, 1], wet: [0, 1], gust: [0, 1], windA: { label: 'Wind direction', range: [0, 6.283] }, storm: [0, 1] }, HERE);
  t.add('Weather', null, {
    now: { kind: 'choice', options: { Clear: 0, Drizzle: .3, Pour: .9 }, set: (v) => { const w = g.weather; w.cue(v > .5 ? 'pour' : v ? 'light' : 'dry', 900); w.rain = v; if (v) w.wet = Math.max(w.wet, .7); } },
    bolt: { kind: 'button', set: () => { g.weather.flash(1); g.audio.thunder(.6); } },
    letGo: { kind: 'button', label: 'Own cycle', set: () => { const w = g.weather; w.spell = w.nextSpell(); w.timer = SPELLS[w.spell].min; } },
  }, HERE);
  t.add('Weather/Spells', SPELLS, null, { ...OWN, src: 'src/game/world/weather.js SPELLS' });

  t.add('Look', g.settings, { brightness: [.4, 1.8], vibrance: [0, 2], grade: { options: Object.fromEntries(GRADES.map((n, i) => [n, i])) }, gradeAmt: { label: 'Grade amount', range: [0, 1.5] }, grain: [0, 1] }, light);
  t.add('Look/Picture', PICTURE, { ...Object.fromEntries(Object.keys(PICTURE).map((k) => [k, [0, 3]])), handsEase: [0, 1], handsShade: [0, 1], lampVeil: [0, 6], lampGlow: [0, 40] }, { src: 'src/engine/renderer.js PICTURE' });
  t.add('Look/Rain at night', WET_NIGHT, { amount: [0, 1], from: [0, 1], full: [0, 1], mist: [0, 4], rainMist: [0, 4], rainFalling: [0, 4], rainGround: [0, 3], fog: [0, 2], mistLeft: [0, 3], blue: [0, 1], vibrance: [0, 2] }, { src: 'src/engine/renderer.js WET_NIGHT' });
  t.add('Look/Clouds', HEAVENS, { light: { label: 'Brightness', range: [0, 3] }, warm: { label: 'Heat haze', range: [0, 1.5] }, cover: { label: 'How much cloud', range: [.2, .9] }, shape: { label: 'Contrast', range: [0, 1.5] }, drift: { label: 'Speed', range: [0, 60] } }, { src: 'src/engine/renderer.js HEAVENS' });
  t.add('Look/Sky', SKY, null, { arrays: 'color', src: 'src/engine/renderer.js SKY' });
  t.add('Look/Sky/Hours', SKY.hours, { sunFails: [16, 19], sunGone: [18, 22], dusk: [16, 19], dark: [19, 23] }, { src: 'src/engine/renderer.js SKY.hours' });
  t.add('Look/Sky/Fog', SKY.fog, { density: [0, .02], night: { label: 'Left at night', range: [0, 2] }, mist: { label: 'Mist at night', range: [0, 2] }, tint: { label: 'Sky in it', range: [0, 1] }, bright: { label: 'Brightness', range: [0, 1.5] } }, { src: 'src/engine/renderer.js SKY.fog' });
  t.add('Look/Sky/Murk', SKY.murk, { amount: { label: 'Over the sky', range: [0, .6] }, reach: { label: 'How far up', range: [.02, .6] }, cool: { label: 'Matches its colour', range: [0, 1] } }, { src: 'src/engine/renderer.js SKY.murk' });
  t.add('Look/Foliage', { shade: OLIVE_SHADE, tips: OLIVE_TIPS }, { shade: 'color', tips: 'color' }, { src: 'src/engine/foliage.js OLIVE_*' });
  t.add('Look/Camera', g.settings, { fov: { label: 'FOV', range: [60, 130, 1] }, vmFov: { label: 'Hands FOV', range: [50, 110, 1] }, bob: [0, 2], shake: [0, 3], sway: [0, 2] }, light);
  t.add('Look/Quality', g.settings, { quality: { options: Object.keys(QUALITY), hold: false, set: (v) => { g.setQualityPreset(v); g.ui.fillSettings?.(); } } }, S);
  t.add('Look/Quality', g.settings, { scale: [.4, 1.5, .05], view: { label: 'View distance', range: [96, 512, 32] }, dof: { label: 'Depth of field' }, motion: { label: 'Motion blur' } }, heavy);
  t.add('Look/Quality', g.settings, { ssao: { label: 'SSAO' }, rays: { label: 'Sun rays' }, volumetric: { label: 'Volumetric fog' }, bloom: { label: 'Glow' } }, heavy);
  t.add('Look/Quality', g.settings, { drips: true, grassWave: true }, light);
  t.add('Look/Quality', r, { ranges: { label: 'Shadow ranges', kind: 'vector', step: 5 } }, { src: 'src/engine/renderer.js Renderer.ranges' });

  const cheat = (key, on) => ({ kind: 'check', get: () => !!g.cheats?.[key], set: (v) => { (g.cheats || (g.cheats = {}))[key] = v; if (on) on(v); } });
  t.add('Player', null, {
    god: cheat('god'), ammo: { label: 'Infinite ammo', ...cheat('ammo') }, spades: { label: 'Infinite spades', ...cheat('spades', (v) => { if (v) g.player.scrip = Math.max(g.player.scrip, 999999); }) },
    ignore: { label: 'Ignored by the dead', ...cheat('ignore', (v) => { g.horde.ignorePlayer = v || !!g.photoMode; }) }, crew: { label: 'No crew limit', ...cheat('crew') },
    fly: { kind: 'check', get: () => !!g.player.fly, set: (v) => { const P = g.player; P.fly = v; P.vx = P.vy = P.vz = 0; } },
    photo: { label: 'Screenshot mode', kind: 'check', get: () => !!g.photoMode, set: photo },
  }, LIVE);
  t.add('Player', () => g.player, { health: [0, 100], stamina: [0, 100], infection: [0, 100], hunger: [0, 100], rest: [0, 100], scrip: { label: 'Spades', range: [0, 10000, 1] },
    position: { kind: 'vector', names: 'xyz', step: 1, get: () => [g.player.x, g.player.y, g.player.z], set: ([x, y, z]) => Object.assign(g.player, { x, y, z, vx: 0, vy: 0, vz: 0 }) } }, LIVE);
  t.add('Player', null, { bike: { kind: 'button', label: 'Motorbike', set: () => { g.bikes.spawn().owned = true; } }, companion: { kind: 'choice', options: { Bat: 0, Pistol: 1, 'Assault Rifle': 2, LMG: 3 }, set: (v) => t.note(`${g.npcs.devCompanion(v).name} joined`) } }, LIVE);
  t.add('Player/Movement', MOVE, null, { ...OWN, src: 'src/game/player/player.js MOVE' });

  for (const [id, w] of Object.entries(ITEMS)) {
    if (w.type !== 'gun' && w.type !== 'melee') continue;
    t.add(`Weapons/${w.name}`, w, null, { ...OWN, skip: ['name', 'type', 'ammo', 'sound', 'desc'], src: `src/game/player/items.js ITEMS.${id}` });
    if (POSES[id]) t.add(`Weapons/${w.name}/Hold`, POSES[id], null, { src: `src/game/player/viewmodel.js POSES.${id}` });
    if (RECOIL[id]) t.add(`Weapons/${w.name}/Recoil`, RECOIL[id], null, { ...OWN, src: `src/game/player/vmfeel.js RECOIL.${id}` });
  }

  t.add('Horde', () => g.horde.settings, { speed: [0, 4], horde: { label: 'Numbers', range: [0, 6] }, damage: [0, 5], sight: [0, 3], activeCap: { label: 'Most at once', range: [0, 30000, 500] } }, { ...OWN, src: 'src/game/world/horde.js DIFFICULTY.hard' });
  t.add('Horde', null, { send: { kind: 'button', label: 'Send horde', set: sendHorde } }, LIVE);

  let raiders = 12;
  t.add('Settlements', null, {
    raiders: { range: [4, 40, 1], get: () => raiders, set: (v) => { raiders = v; } }, raid: { kind: 'button', label: 'Raid nearest', set: raid },
    evac: { kind: 'button', label: 'Evacuate nearest', set: evacuate }, fall: { kind: 'button', label: 'Skip to its fall', set: () => g.skipToFall((s) => t.note(s)) },
  }, LIVE);
  t.add('Settlements/Needs help', NEED, { vendor: [0, 1], resident: [0, 1] }, { ...OWN, src: 'src/game/quests/requests.js NEED' });
  t.add('Settlements/Contract pay', OP_PAY, null, { ...OWN, src: 'src/game/people/npcs.js OP_PAY' });

  t.add('Sound', g.settings, { volume: [0, 1], music: [0, 2] }, light);
  t.add('Sound', CHATTER, { on: { label: 'Voices around you' }, greet: { label: 'Voice when you talk' }, vendors: { label: 'Vendor voice lines' } }, { src: 'src/game/audio/campvoices.js CHATTER' });
  t.add('Sound/Settlement volume', volume, Object.fromEntries(Object.keys(volume).map((k) => [k, [0, 5]])), { src: 'src/game/audio/campaudio.js volume' });
  t.add('Sound/Settlement reach', carry, Object.fromEntries(Object.keys(carry).map((k) => [k, { kind: 'vector', step: 1 }])), { src: 'src/game/audio/campaudio.js carry' });

  t.add('UI', g.settings, { uiScale: { label: 'Scale', range: [.6, 1.4] }, uiAlpha: { label: 'Opacity', range: [.2, 1] }, crosshair: true, hitmarker: true, minimap: true, place: true }, light);
  t.use(css({ src: 'index.html' }));
  t.use(webgl({ gl: r.gl, skip: /^u(Shadow|Load|Cascade|Bolt|GrassMap|RainMap|Beam|WaterBeam|Band|Flare|World|Room|Flood|Depth|Chunk|Tile|Face|DropScale|Cols|Scale$|Space$|VM|Local|Sky(Vis)|K$|Y$|Weight|Aspect)/,
    programs: () => Object.entries(r).filter(([k, v]) => /^p[A-Z]/.test(k) && v && v.p && v.u).map(([k, v]) => ({ name: k.slice(1), program: v.p, uniforms: v.u })) }));

  let n = 0, at = performance.now(), fps = 0;
  const count = () => { n++; const now = performance.now(); if (now - at > 400) { fps = n * 1000 / (now - at); n = 0; at = now; } if (t.open) requestAnimationFrame(count); };
  t.onToggle = (on) => { if (on) { n = 0; at = performance.now(); requestAnimationFrame(count); } };
  t.add('Stats', r.stats, { fps: { label: 'FPS', kind: 'plot', max: 60, get: () => fps }, cpu: { label: 'CPU ms', kind: 'plot', max: 16, get: () => g.cpuMs }, draws: 'read', tris: 'read' }, NOW);
  return t;

  // --- Things to set off ----------------------------------------------------------------------------------
  // For taking pictures: no HUD, no gun in your hands, and the dead leave you be. Anyone already after you lets it go.
  function photo(on) {
    g.photoMode = on;
    document.getElementById('hud').classList.toggle('hud-off', on);
    g.horde.ignorePlayer = on || !!g.cheats?.ignore;
    if (on) for (const n of g.npcs.list) if (n.aggro) { n.aggro = false; n.calm = true; }
  }

  // A crowd that has your scent, coming in from out of sight on all sides but mostly from behind.
  function sendHorde() {
    const P = g.player, H = g.horde, W = g.world;
    let made = 0;
    for (let k = 0; k < 600 && made < 140; k++) {
      const a = P.yaw + Math.PI + (Math.random() - .5) * (Math.random() < .7 ? 2.2 : 6.28), d = 48 + Math.random() * 26;
      const x = Math.floor(P.x + Math.sin(a) * d), z = Math.floor(P.z - Math.cos(a) * d);
      if (x < 2 || z < 2 || x >= WX - 2 || z >= WZ - 2 || !W.walk[(x >> 1) + (z >> 1) * W.walkW] || H.inCamp(x, z, 4)) continue;
      const y = W.terrainTop(x, z);
      if (W.isLoaded(x, y, z) && (W.solid(x, y, z) || W.solid(x, y + 1, z))) continue;
      if (H.spawnOne(x + .5, y, z + .5, 1) >= 0) made++;
    }
    H.nearDirty = true;
    t.note(`${made} coming`);
  }

  function nearest(ok) {
    const P = g.player, all = g.layout.camps.filter((c) => { const s = g.campSim.state[c.id]; return s.status === 'holding' && !s.evac && ok(s); });
    return all.sort((a, b) => Math.hypot(a.cx - P.x, a.cz - P.z) - Math.hypot(b.cx - P.x, b.cz - P.z))[0];
  }
  // A crew over the wall of the nearest settlement still standing, as a real raid would come.
  function raid() {
    const c = nearest((s) => !s.raid);
    if (c) g.campSim.startRaid(c.id, raiders);
    t.note(c ? `${raiders} raiders at ${c.name}` : 'Nowhere to raid');
  }
  // The way it really goes: the last wave, the wall coming down all round, and only then the call. Going straight to the call left nobody
  // outside to come in.
  function evacuate() {
    const c = nearest(() => true), sim = g.campSim;
    if (c) {
      const s = sim.state[c.id];
      if (!(s.pool > 0)) sim.startWave(c.id, Math.round((900 + (s.folk + s.guards) * 1.5) * g.horde.settings.horde), { major: true, fatal: true });
      sim.callEvac(c, s);
    }
    t.note(c ? `${c.name} is falling` : 'Nowhere to evacuate');
  }
}
