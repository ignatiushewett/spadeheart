// The settings: a page to a subject, all of it written down in PAGES below. The list is down the left; the right is left clear, so the game
// (or the title screen) is there to see what a change does to it, with a word on whatever is picked.
import { QUALITY, qualityParts } from '../../engine/renderer.js';
import { ACTIONS, FIXED, keyFor, keyName, rebind } from '../player/keys.js';
import { CHATTER } from '../audio/campvoices.js';

// The two styles of play, each a handful of values set together. Casual is how the game used to start.
export const LOOKS = {
  cinematic: { fov: 95, shake: 1.5, grain: .1, uiScale: .9, uiAlpha: .75, brightness: .85 },
  casual: { fov: 105, shake: 1, grain: .1, uiScale: 1, uiAlpha: 1, brightness: 1 },
};
export const GRADES = ['Spadeheart', 'Natural', 'Bleach', 'Golden', 'Winter', 'Noir', 'Vivid', 'Sepia', 'Toxic', 'Night shift'];

const pct = (v) => `${Math.round(v * 100)}%`, some = (v) => (v > 0 ? pct(v) : 'Off'), thousands = (v) => v.toLocaleString('en-US');
const ONOFF = [[false, 'Off'], [true, 'On']], fps = (v) => [v, v ? `${v} FPS` : 'None'];
const slide = (k, name, range, show, hint, more) => ({ k, name, range, show, hint, ...more });
const pick = (k, name, options, hint, more) => ({ k, name, options, hint, ...more });
const flip = (k, name, hint, more) => ({ k, name, options: ONOFF, hint, ...more });

// k: the setting it is. own: something that is not simply one (the window, a whole quality level), looked after by the page. `heavy` means
// the picture's buffers are made again. cost: how much of the graphics card, and of the processor, it can take, up to 3.
export const PAGES = [
  { id: 'display', name: 'Display', groups: [
    ['Screen', [
      { own: 'mode', name: 'Display mode', hint: 'Full screen, or in a window. F11 switches between them at any time.' },
      { own: 'monitor', name: 'Monitor', hint: 'Which screen the game is on.' },
      { own: 'lines', name: 'Resolution', hint: 'How finely the world is drawn. Lower is faster and softer; the interface stays sharp either way.', cost: [3, 0] },
      { own: 'vsync', name: 'V-Sync', hint: 'Keeps the frame rate to what your screen can show, so the picture never tears. Takes effect the next time you start the game.' },
      pick('fpsCap', 'Frame rate limit', [0, 30, 60, 75, 90, 120, 144, 165, 240].map(fps), 'The most frames drawn a second. A limit saves power and heat on a laptop.'),
      pick('fpsAway', 'Limit in the background', [0, 10, 30, 60].map(fps), 'The most frames drawn a second while you are in another window.'),
    ]],
    ['Picture', [
      slide('brightness', 'Brightness', [.6, 1.6, .05], pct, 'Lifts or darkens the whole picture. Nights are meant to be dark: raise it if you cannot see anything at all.'),
      pick('grade', 'Colour grade', GRADES.map((n, i) => [i, n]), 'A look laid over the whole picture. Spadeheart is the game with nothing added.'),
      slide('gradeAmt', 'Grade strength', [0, 1, .05], pct, 'How much of the colour grade is laid over the picture.'),
      slide('vibrance', 'Vibrance', [0, 2, .05], pct, 'How strong the colours are. Higher brings out the duller ones most; lower drains them.'),
    ]],
  ] },
  { id: 'graphics', name: 'Graphics', groups: [
    ['Quality', [
      { own: 'quality', name: 'Quality', hint: 'Sets everything on this page together. Change anything below and it becomes your own.' },
      slide('scale', 'Render scale', [.35, 1, .05], pct, 'Draws the world at a part of your resolution, then enlarges it. The quickest way to a higher frame rate.', { heavy: true, cost: [3, 0] }),
      pick('aa', 'Edge smoothing', [['off', 'Off'], ['fxaa', 'FXAA'], ['super', 'Supersampled']], 'Takes the jagged steps out of edges. FXAA costs next to nothing. Supersampled draws the world at twice the size and shrinks it: the cleanest, and by far the slowest.', { heavy: true, cost: [3, 0] }),
    ]],
    ['World', [
      slide('view', 'View distance', [128, 512, 32], (v) => `${v} m`, 'How far out the city is drawn in full. The largest cost of any setting here.', { heavy: true, cost: [3, 2] }),
      pick('shadow', 'Shadows', [[512, 'Very low'], [1024, 'Low'], [1536, 'Medium'], [2048, 'High'], [4096, 'Ultra']], 'How sharp the shadows of the sun and moon are, and how far out they reach.', { heavy: true, cost: [2, 1] }),
      flip('grass', 'Grass', 'Blades of grass in the parks and yards. Off leaves the lawns flat.', { heavy: true, cost: [2, 0] }),
      slide('cap', 'Infected at once', [2000, 60000, 1000], thousands, 'How many of the dead are up and moving around you at one time. The rest wait their turn further off.', { cost: [1, 3] }),
    ]],
    ['Light', [
      flip('ssao', 'Ambient occlusion', 'Soft shade in corners, under ledges and between things that touch.', { heavy: true, cost: [2, 0] }),
      flip('rays', 'Sun rays', 'Shafts of light round whatever stands between you and the sun.', { heavy: true, cost: [1, 0] }),
      flip('volumetric', 'Volumetric fog', 'Haze and mist that lamps and torches light up as they pass through it.', { heavy: true, cost: [2, 0] }),
      flip('bloom', 'Glow', 'Light that spreads a little round lamps, fires and a bright sky.', { heavy: true, cost: [1, 0] }),
    ]],
    ['Lens', [
      flip('dof', 'Depth of field', 'Softens what is far from where you are looking.', { heavy: true, cost: [1, 0] }),
      flip('motion', 'Motion blur', 'Smears the picture when you turn quickly.', { heavy: true, cost: [1, 0] }),
      slide('grain', 'Film grain', [0, 1, .05], some, 'A fine noise over the picture, like old film.'),
    ]],
    ['Wind and water', [
      slide('sway', 'Swaying', [0, 2, .05], some, 'How far leaves, crops, tents, awnings and flags move in the wind.'),
      flip('grassWave', 'Grass in the wind', 'Grass rippling in long waves as the wind goes over it.'),
      flip('drips', 'Dripping water', 'Water running off roofs, ledges and people after rain.', { cost: [0, 1] }),
    ]],
  ] },
  { id: 'audio', name: 'Audio', groups: [
    ['Volume', [
      slide('volume', 'Master', [0, 1, .05], some, 'Everything you hear.'),
      slide('music', 'Music', [0, 1, .05], some, 'The title screen, and music on your radio.'),
      slide('effects', 'Effects', [0, 1, .05], some, 'Guns, footsteps, the dead, and everything else that happens around you.'),
      slide('ambience', 'Ambience', [0, 1, .05], some, 'Wind, rain and the hum of a crowd.'),
      slide('speech', 'Voices', [0, 1, .05], some, 'People talking, to you and among themselves.'),
      slide('uiSound', 'Interface', [0, 1, .05], some, 'Menus and buttons.'),
    ]],
    ['Sound', [
      // (Only there while there is something recorded to be heard: which of it is on is in the dev menu, F4 > Sound.)
      flip('voices', 'Recorded voices', 'Real voices where there are some. Off, everyone talks in blips.', { when: () => CHATTER.on || CHATTER.greet || CHATTER.vendors }),
      flip('muteSiren', 'Silence the sirens', 'No settlement alarms. You still get the warning on screen.'),
      flip('muteAway', 'Quiet in the background', 'No sound while you are in another window.'),
    ]],
  ] },
  { id: 'controls', name: 'Controls', groups: [
    ['Mouse', [
      slide('sens', 'Sensitivity', [.3, 3, .05], (v) => v.toFixed(2), 'How far the view turns as you move the mouse.'),
      slide('adsSens', 'Aiming sensitivity', [.3, 1.5, .05], (v) => `×${v.toFixed(2)}`, 'The same while you are aiming, against your normal sensitivity.'),
      flip('invertY', 'Invert up and down', 'Pushing the mouse forward looks down.'),
    ]],
    ['Hold or press', [
      pick('toggleAim', 'Aim', [[false, 'Hold'], [true, 'Press']], 'Hold the right button to aim, or press it once to aim and again to stop.'),
      pick('toggleCrouch', 'Crouch', [[false, 'Hold'], [true, 'Press']], 'Hold the key to stay down, or press it once to crouch and again to stand.'),
      pick('toggleSprint', 'Sprint', [[false, 'Hold'], [true, 'Press']], 'Hold the key to run, or press it once and run until you stop.'),
    ]],
    ...['Moving', 'Hands', 'Screens'].map((g) => [g, ACTIONS.filter((a) => a.group === g).map((a) => ({ key: a.id, name: a.name, hint: `${a.hint ? `${a.hint} ` : ''}Click it, then press the key you want. A key already in use changes places with this one.` }))]),
    ['Always the same', [
      { fixed: 'Left mouse', name: 'Fire, swing, throw, place' }, { fixed: 'Right mouse', name: 'Aim, change material' }, { fixed: '1 to 9, wheel', name: 'Change weapon' },
      { fixed: 'Esc', name: 'Pause' }, { fixed: 'F1', name: 'Hide the interface' }, { fixed: 'F3', name: 'Performance readout' }, { fixed: 'F4', name: 'Dev menu' },
    ].map((r) => ({ ...r, hint: 'This one cannot be moved.' }))],
  ] },
  { id: 'gameplay', name: 'Gameplay', groups: [
    ['Camera', [
      { own: 'look', name: 'Style', hint: 'Sets field of view, camera shake, film grain, brightness and the interface together. Cinematic is tighter and rougher. Casual is wide and steady, with the interface at full size.' },
      slide('fov', 'Field of view', [60, 120, 1], (v) => `${v}°`, 'How much of the city you see at once. Wider shows more, and makes it smaller.'),
      slide('vmFov', 'Weapon field of view', [60, 95, 1], (v) => `${v}°`, 'How wide the lens is on your hands and what is in them. Higher shows more of the gun, smaller and further off.'),
      slide('bob', 'View bobbing', [0, 1.5, .05], some, 'How much your view and your gun sway as you walk.'),
      slide('shake', 'Camera shake', [0, 1.5, .05], some, 'How hard explosions, collapses and gunfire knock the view about.'),
    ]],
    ['Comfort', [
      slide('flashes', 'Flashes', [0, 1, .05], some, 'How much lightning and explosions light up the whole screen. Turn it down if flashing lights bother you.'),
    ]],
  ] },
  { id: 'interface', name: 'Interface', groups: [
    ['On screen', [
      slide('uiScale', 'Size', [.6, 1.2, .02], pct, 'The size of everything on the screen around the game.'),
      slide('uiAlpha', 'Opacity', [.3, 1, .05], pct, 'How solid it is: the bars, the map, the notes and the rest.'),
      flip('minimap', 'Minimap', 'A small map in the corner.'),
      flip('place', 'Location', 'The name of where you are, in the same corner.'),
      flip('crosshair', 'Crosshair', 'A small square at the middle of the screen.'),
      flip('hitmarker', 'Hit marker', 'A brief cross when a shot lands.'),
      flip('chatterNoHud', 'Chatter while hidden', 'With the interface hidden (F1), still show what people around you are saying.'),
    ]],
    ['Readouts', [
      pick('clock24', 'Clock', [[false, '12 hour'], [true, '24 hour']], 'How the time of day is written.'),
      flip('showFps', 'Frame rate', 'A counter in the corner. F3 shows the full readout.'),
    ]],
  ] },
  { id: 'saves', name: 'Saves', groups: [
    ['On this computer', [
      { act: 'settings', name: 'Settings', button: 'Reset all', hint: 'Puts every setting on every page back to how it started, keys included.' },
      { act: 'saves', name: 'Characters and sandbox', button: 'Delete all', hint: 'Deletes every character and the sandbox for good. Only from the title screen.' },
    ]],
  ] },
];
export const SETTING_ROWS = PAGES.flatMap((p) => p.groups.flatMap(([, rows]) => rows));

const el = (tag, cls = '', words = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (words) e.textContent = words; return e; };
const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : a === b);
const id = (name) => document.getElementById(name);

export class SettingsPage {
  constructor(ui) {
    this.ui = ui; this.g = ui.g; this.s = ui.g.settings;
    this.box = id('settings'); this.list = id('s-list'); this.about = id('s-about');
    this.rows = []; this.desk = null; this.applyT = 0;
    this.build();
    this.show('display');
    id('s-close').addEventListener('click', () => ui.back());
    this.twice(id('s-reset'), () => 'Reset this page', () => this.reset());
    document.addEventListener('keydown', (e) => this.onKey(e), true);
    // While a key is being waited for, a side button on the mouse will do, and a click anywhere else calls it off.
    document.addEventListener('mousedown', (e) => { if (!this.waiting) return; if (e.button === 1 || e.button > 2) { e.preventDefault(); this.took(`Mouse${e.button}`); } else this.took(''); }, true);
    window.addEventListener('resize', () => { if (ui.modal === 'settings') setTimeout(() => this.refresh(), 200); });
    document.addEventListener('fullscreenchange', () => this.refresh());
    // What is on the screen is as it was left, without having to come in here first.
    this.after();
    // The desktop app's window, changed from outside this page (F11, or the buttons at its corner).
    window.desktop?.onDisplay?.((d) => { this.desk = { ...this.desk, ...d }; this.refresh(); });
  }

  // --- What is there ---------------------------------------------------------------------------------------------------------------------
  build() {
    const tabs = id('s-tabs');
    for (const p of PAGES) {
      const tab = el('button', '', p.name), page = el('div', 's-page');
      tab.dataset.page = page.dataset.page = p.id;
      tab.addEventListener('click', () => this.show(p.id));
      tabs.append(tab);
      for (const [title, rows] of p.groups) {
        page.append(el('h3', '', title));
        for (const it of rows) page.append(this.row(it, p.id));
      }
      this.list.append(page);
    }
  }

  row(it, page) {
    const box = el('div', 's-row'), name = el('span', 's-name', it.name), ctl = el('div', 's-ctl'), r = { it, page, box, ctl };
    box.tabIndex = -1;
    box.append(name, ctl);
    if (it.range) {
      const [lo, hi, by] = it.range, i = el('input'), out = el('output');
      Object.assign(i, { type: 'range', min: lo, max: hi, step: by, tabIndex: -1 });
      i.setAttribute('aria-label', it.name);
      i.addEventListener('input', () => this.set(r, +i.value));
      ctl.append(i, out);
      r.sync = () => { const v = this.get(r); i.value = v; out.textContent = it.show(v); i.style.setProperty('--at', `${(i.value - lo) / (hi - lo) * 100}%`); };
      r.step = (d) => this.set(r, +Math.max(lo, Math.min(hi, this.get(r) + d * by)).toFixed(4));
    } else if (it.key || it.fixed) {
      const b = el(it.key ? 'button' : 'span', 's-key');
      ctl.append(b);
      r.sync = () => { b.textContent = this.waiting === r ? 'Press a key' : it.fixed || keyName(keyFor(this.s.binds, it.key)); b.classList.toggle('on', this.waiting === r); };
      if (it.key) { r.go = () => this.wait(r); b.addEventListener('click', r.go); }
    } else if (it.act) {
      const b = el('button', 'btn');
      ctl.append(b);
      this.twice(b, () => it.button, () => this.act(it.act));
      r.sync = () => {}; r.go = () => b.click();
    } else {
      // One of a few: a step either way, or a press on the word itself for the next (round to the first again).
      const less = el('button', 's-less'), word = el('button', 's-word'), more = el('button', 's-more'), text = el('b'), pips = el('i');
      less.setAttribute('aria-label', `${it.name}: previous`); more.setAttribute('aria-label', `${it.name}: next`);
      word.append(text, pips); ctl.append(less, word, more);
      const find = () => { const all = this.options(it); return [all, all.findIndex(([v]) => same(v, this.get(r)))]; };
      r.step = (d, round) => {
        // (Off the list, as a quality level is with something changed: from where it was before that.)
        const [all, at] = find(), to = at < 0 ? this.near(it, all) + (d > 0 ? 0 : -1) : at + d;
        const k = round ? (to + all.length) % all.length : Math.max(0, Math.min(all.length - 1, to));
        if (k !== at) this.set(r, all[k][0]);
      };
      less.addEventListener('click', () => r.step(-1)); more.addEventListener('click', () => r.step(1)); word.addEventListener('click', () => r.step(1, true));
      r.go = () => r.step(1, true);
      r.sync = () => {
        const [all, at] = find();
        text.textContent = at < 0 ? 'Custom' : all[at][1];
        less.disabled = at === 0; more.disabled = at === all.length - 1;
        if (pips.childElementCount !== all.length) pips.replaceChildren(...all.map(() => el('u')));
        [...pips.children].forEach((p, i) => p.classList.toggle('on', i === at));
      };
    }
    for (const k of ['mouseenter', 'focusin', 'mousedown']) box.addEventListener(k, () => this.mark(r));
    this.rows.push(r);
    return box;
  }

  // Something that cannot be taken back asks for a second press, and the first wears off.
  twice(b, label, act) {
    let armed = 0;
    const down = () => { clearTimeout(armed); armed = 0; b.textContent = label(); b.classList.remove('really'); };
    b.textContent = label();
    b.addEventListener('click', async () => {
      if (!armed) { b.textContent = 'Press again to confirm'; b.classList.add('really'); armed = setTimeout(down, 3000); return; }
      down();
      await act();
    });
  }

  // --- Values ----------------------------------------------------------------------------------------------------------------------------
  options(it) { return it.own ? this[`${it.own}Options`]() : it.options; }
  near(it, all) { return it.own === 'quality' ? Math.max(0, all.findIndex(([v]) => v === this.s.quality)) : 0; }
  get(r) { const { own, k, options } = r.it; return own ? this[own]() : typeof options?.[0]?.[0] === 'boolean' ? !!this.s[k] : this.s[k]; }
  set(r, v) {
    const { it } = r;
    if (it.own) { this[`${it.own}Set`](v); this.refresh(); return; }
    this.s[it.k] = v;
    this.g.saveSettings();
    if (it.heavy) this.apply();
    this.after(it.k);
    this.refresh();
  }

  // The picture's buffers, made again: once a slider has settled, not at every step of it.
  apply() { clearTimeout(this.applyT); this.applyT = setTimeout(() => { this.g.applySettings(false); setTimeout(() => this.tell(), 120); }, 140); }

  // What else has to be told about a setting.
  after(k) {
    const s = this.s, root = document.documentElement.style, hud = id('hud');
    const does = {
      minimap: () => hud.classList.toggle('no-map', !s.minimap),
      place: () => hud.classList.toggle('no-place', !s.place),
      chatterNoHud: () => hud.classList.toggle('keep-chatter', !!s.chatterNoHud),
      uiScale: () => root.setProperty('--ui-scale', s.uiScale),
      uiAlpha: () => root.setProperty('--ui-alpha', s.uiAlpha ?? 1),
      clock24: () => this.ui.setClock(s.clock24),
      drips: () => { if (!s.drips) this.g.drips?.clear(); },
    };
    if (k) does[k]?.(); else for (const f of Object.values(does)) f();
  }

  // Every row in step with how things stand: on opening, after a reset or a preset, and when the dev menu has changed something.
  refresh() {
    for (const r of this.rows) {
      const there = this[`${r.it.own}There`];
      r.box.hidden = (!!there && !there.call(this)) || (!!r.it.when && !r.it.when());
      if (!r.box.hidden) r.sync();
    }
    this.after();
    this.tell();
  }

  // --- The ones that are not one setting ---------------------------------------------------------------------------------------------------
  quality() { const s = this.s, q = qualityParts(s.quality); return Object.keys(q).every((k) => same(s[k], q[k])) ? s.quality : 'custom'; }
  qualityOptions() { return Object.entries(QUALITY).map(([k, q]) => [k, q.name]); }
  qualitySet(v) { this.g.setQualityPreset(v); }

  look() { return Object.keys(LOOKS).find((k) => Object.entries(LOOKS[k]).every(([key, v]) => same(this.s[key] ?? 0, v))) || 'custom'; }
  lookOptions() { return [['cinematic', 'Cinematic'], ['casual', 'Casual']]; }
  lookSet(v) { Object.assign(this.s, LOOKS[v]); this.g.saveSettings(); }

  // The window. The desktop app can put its own anywhere; a browser can only fill the screen or not.
  mode() { return this.desk?.mode || (document.fullscreenElement ? 'full' : 'window'); }
  modeOptions() { return this.desk ? [['window', 'Window'], ['max', 'Maximised'], ['full', 'Full screen']] : [['window', 'Window'], ['full', 'Full screen']]; }
  modeThere() { return !!this.desk || (!window.desktop && !!document.documentElement.requestFullscreen); }
  modeSet(mode) {
    if (this.desk) { this.desk.mode = mode; this.place(); return; }
    if (mode !== 'full') { document.exitFullscreen?.().catch(() => {}); return; }
    // Escape stays the game's (it pauses) rather than leaving full screen, where the browser allows it.
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => navigator.keyboard?.lock?.(['Escape'])).catch(() => this.note('The browser would not go full screen.'));
  }
  place() { const [width, height] = this.size(this.s.lines); window.desktop.setDisplay({ mode: this.desk.mode, at: this.desk.at, width, height }); }

  monitor() { return this.desk?.at; }
  monitorOptions() { return (this.desk?.displays || []).map((d) => [d.id, d.name]); }
  monitorThere() { return this.monitorOptions().length > 1; }
  monitorSet(at) { this.desk.at = at; this.place(); }

  // Resolutions: the window's own, and the usual ones under it, in its own shape. (The desktop app's window is made the size that is picked,
  // so there it is the monitor's.)
  screen() {
    const d = this.desk?.mode === 'window' && this.desk.displays.find((q) => q.id === this.desk.at), c = this.g.renderer.canvas;
    return d ? [d.width, d.height] : [c.width, c.height];
  }
  size(lines) { const [w, h] = this.screen(); return lines ? [Math.round(lines * w / h / 2) * 2, lines] : [0, 0]; }
  lines() { return this.s.lines || 0; }
  linesOptions() {
    const [w, h] = this.screen(), all = [600, 720, 768, 900, 1080, 1200, 1440, 1620, 1800, 2160].filter((n) => n < h);
    if (this.s.lines && !all.includes(this.s.lines)) all.push(this.s.lines);
    return [...all.sort((a, b) => a - b).map((n) => [n, this.size(n).join(' × ')]), [0, this.desk?.mode === 'window' ? 'As the window' : `${w} × ${h}`]];
  }
  linesSet(v) { this.s.lines = v; this.g.saveSettings(); this.apply(); if (this.desk?.mode === 'window' && v) this.place(); }

  vsync() { return this.desk?.uncapped !== true; }
  vsyncOptions() { return ONOFF; }
  vsyncThere() { return !!this.desk; }
  vsyncSet(on) { this.desk.uncapped = !on; window.desktop.setVsync(on); this.note('V-Sync changes the next time you start the game.'); }

  // --- Getting about ---------------------------------------------------------------------------------------------------------------------
  async open(page) {
    if (page) this.show(page);
    this.refresh();
    this.note('');
    this.ui.open('settings');
    this.mark(this.here()[0], true);
    this.list.scrollTop = 0;
    if (window.desktop?.display) { this.desk = await window.desktop.display().catch(() => null); this.refresh(); this.mark(this.here()[0], true); }
  }
  show(page) {
    this.took('');
    this.note('');
    this.page = this.box.dataset.page = page;
    for (const t of id('s-tabs').children) t.classList.toggle('on', t.dataset.page === page);
    for (const p of this.list.children) p.classList.toggle('on', p.dataset.page === page);
    id('s-reset').hidden = page === 'saves';
    document.body.classList.toggle('see-hud', page === 'interface' && this.ui.modal === 'settings');
    this.list.scrollTop = 0;
    this.mark(this.here()[0]);
  }
  turn(d) { const k = PAGES.findIndex((p) => p.id === this.page); this.g.audio.simple('ui'); this.show(PAGES[(k + d + PAGES.length) % PAGES.length].id); }
  here() { return this.rows.filter((r) => r.page === this.page && !r.box.hidden); }
  mark(r, focus = false) {
    if (r !== this.at) { this.at?.box.classList.remove('at'); this.at = r; r?.box.classList.add('at'); this.tell(); }
    if (focus) r?.box.focus({ preventScroll: true });
  }

  // On the right: what is picked, in words, what it can cost, and what the picture is being drawn at.
  tell() {
    const r = this.at, it = r?.it;
    if (!it) { this.about.replaceChildren(); return; }
    const out = [el('h4', '', it.name), el('p', '', it.hint || '')];
    if (it.cost) {
      const costs = el('div', 's-cost');
      for (const [name, n] of [['Graphics card', it.cost[0]], ['Processor', it.cost[1]]]) {
        if (!n) continue;
        const bar = el('i');
        for (let i = 0; i < 3; i++) bar.append(el('u', i < n ? 'on' : ''));
        costs.append(el('span', '', name), bar, el('em', '', ['', 'Light', 'Medium', 'Heavy'][n]));
      }
      out.push(costs);
    }
    if (r.page === 'graphics' || it.own === 'lines') {
      const v = this.g.renderer, facts = el('div', 's-facts');
      // (The title screen is drawn larger than it is shown, to be smooth. That is not how the game will be.)
      const over = this.s.aa === 'super' ? 1 : v.over || 1;
      if (v.width) facts.append(el('span', '', `Drawn at ${Math.round(v.width / over)} × ${Math.round(v.height / over)}`));
      if (this.card()) facts.append(el('span', '', this.card()));
      out.push(facts);
    }
    this.about.replaceChildren(...out);
  }
  card() {
    if (this.cardName === undefined) {
      const gl = this.g.renderer.gl, x = gl.getExtension('WEBGL_debug_renderer_info'), full = (x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) || '';
      this.cardName = (/^ANGLE \([^,]*, ([^,]*)/.exec(full)?.[1] || full).replace(/ \(0x.*$| Direct3D.*$/g, '').trim();
    }
    return this.cardName;
  }
  note(words) { const n = id('s-note'); clearTimeout(this.noteT); n.textContent = words; if (words) this.noteT = setTimeout(() => { n.textContent = ''; }, 6000); }

  onKey(e) {
    if (this.ui.modal !== 'settings' || /^F\d+$/.test(e.code)) return;
    // Typing somewhere that is not this (the dev menu, over the top of it).
    if (e.target !== document.body && !(e.target.closest && e.target.closest('#settings'))) return;
    e.preventDefault(); e.stopPropagation();
    if (this.waiting) { if (e.code === 'Escape') this.took(''); else if (!FIXED(e.code)) this.took(e.code); return; }
    const rows = this.here(), k = rows.indexOf(this.at), go = (n) => { const r = rows[Math.max(0, Math.min(rows.length - 1, n))]; this.mark(r, true); r.box.scrollIntoView({ block: 'nearest' }); };
    const does = {
      Escape: () => this.ui.back(), KeyQ: () => this.turn(-1), KeyE: () => this.turn(1), PageUp: () => this.turn(-1), PageDown: () => this.turn(1),
      ArrowUp: () => go(k - 1), ArrowDown: () => go(k + 1), Home: () => go(0), End: () => go(rows.length - 1),
      ArrowLeft: () => this.at?.step?.(-1), ArrowRight: () => this.at?.step?.(1), Enter: () => this.at?.go?.(), Space: () => this.at?.go?.(),
    };
    does[e.code]?.();
  }

  // A key for something: the next one pressed is it.
  wait(r) { this.took(''); this.waiting = r; r.sync(); this.mark(r, true); }
  took(code) {
    const r = this.waiting;
    if (!r) return;
    this.waiting = null;
    if (code) { this.s.binds = rebind(this.s.binds, r.it.key, code); this.g.saveSettings(); this.g.audio.simple('ui'); }
    this.refresh();
  }

  // --- Starting over ---------------------------------------------------------------------------------------------------------------------
  async reset(page = this.page) {
    const d = await this.g.startSettings(), s = this.s;
    // Everything: the look the game starts with goes back on as well, before the settings, which have the last word.
    if (!page && this.g.tinker) { this.g.tinker.startOver(); this.g.tinker.tick(); }
    // In place, so everything already holding the settings sees the new values.
    if (!page) { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, d); }
    else {
      for (const { it, page: p } of this.rows) if (p === page && it.k) s[it.k] = d[it.k];
      if (page === 'graphics') s.quality = d.quality;
      if (page === 'display') s.lines = d.lines;
      if (page === 'controls') s.binds = {};
    }
    this.g.saveSettings();
    this.g.applySettings(true);
    this.refresh();
    this.note(page ? 'This page is back to how it started.' : 'Every setting is back to how it started.');
  }
  async act(what) {
    if (what === 'settings') { this.reset(''); return; }
    this.note(await this.g.deleteAllSaves() ? 'Every save has been deleted.' : 'Quit to the title screen first to delete your saves.');
  }
}
