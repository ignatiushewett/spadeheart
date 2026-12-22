import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MENU_LAYOUTS, MENU_BUTTONS, MENU_DEFAULTS, dressMenu } from '../src/game/ui/mainmenu.js';
import { MENU_LOOKS, menuPicture } from '../src/game/ui/menulook.js';
import { MENU_SCENES, MENU_ORDERS, MENU_HOURS, MENU_SKIES, Backdrop } from '../src/game/world/menuscenes.js';
import { PRESETS, START } from '../src/dev/tweaks.js';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const menu = () => { const set = {}; return { dataset: {}, style: { setProperty(k, v) { set[k] = v; }, removeProperty(k) { delete set[k]; } }, set }; };

test('every layout and every kind of button has its styles, and nothing is styled that cannot be picked', () => {
  const styled = (what) => new Set([...page.matchAll(new RegExp(`#menu\\[data-${what}=(\\w+)\\]`, 'g'))].map((m) => m[1]));
  assert.deepEqual([...styled('layout')].sort(), Object.keys(MENU_LAYOUTS).filter((k) => k !== 'classic').sort());
  // (Boxes are what a button is without saying anything.)
  assert.deepEqual([...new Set([...page.matchAll(/data-buttons=(\w+)\]/g)].map((m) => m[1]))].sort(), Object.keys(MENU_BUTTONS).filter((k) => k !== 'own' && k !== 'boxes').sort());
  for (const l of Object.values(MENU_LAYOUTS)) assert.ok(l.name && l.buttons !== 'own' && MENU_BUTTONS[l.buttons]);
});

test('it comes as the bottom bar, and a layout has its own buttons until others are picked', () => {
  const m = menu();
  dressMenu(m, MENU_DEFAULTS);
  assert.deepEqual(m.dataset, { layout: 'bar', buttons: 'boxes' });
  assert.deepEqual(m.set, { '--menu-size': 1, '--menu-shade': 0 });
  dressMenu(m, { ...MENU_DEFAULTS, menuLayout: 'column' });
  assert.deepEqual(m.dataset, { layout: 'column', buttons: 'plain' });
  dressMenu(m, { ...MENU_DEFAULTS, menuLayout: 'column', menuButtons: 'solid', menuSize: 1.2, menuShade: .3 });
  assert.deepEqual(m.dataset, { layout: 'column', buttons: 'solid' });
  assert.deepEqual(m.set, { '--menu-size': 1.2, '--menu-shade': .3 });
  // Settings from before there was any of this, or with something in them that is gone.
  dressMenu(m, { menuLayout: 'gone', menuButtons: 'gone' });
  assert.deepEqual(m.dataset, { layout: 'bar', buttons: 'boxes' });
  assert.equal(m.set['--menu-size'], 1);
});

test('the builder is not on the title screen, and every button there does something', () => {
  const ui = readFileSync(new URL('../src/game/ui/ui.js', import.meta.url), 'utf8') + readFileSync(new URL('../src/game/net/coop.js', import.meta.url), 'utf8');
  const ids = [...page.matchAll(/<button id="(m-[a-z]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 7 && !ids.includes('m-builder'), ids.join());
  for (const id of ids) assert.ok(ui.includes(`'${id}'`), id);
});

test('a slider moves only what it is for, and back where it was leaves nothing behind', () => {
  const m = menu();
  dressMenu(m, { ...MENU_DEFAULTS, menuGap: 12, menuRound: 8, menuAccent: '#d9a441' });
  assert.deepEqual(m.set, { '--menu-size': 1, '--menu-shade': 0, '--menu-gap': '12px', '--menu-round': '8px', '--amber': '#d9a441' });
  dressMenu(m, MENU_DEFAULTS);
  assert.deepEqual(m.set, { '--menu-size': 1, '--menu-shade': 0 });
  // Every one of them is used by the styles.
  const src = readFileSync(new URL('../src/game/ui/mainmenu.js', import.meta.url), 'utf8');
  for (const [, name] of src.matchAll(/'(--menu-[a-z]+)'/g)) assert.ok(page.includes(`var(${name}`), name);
});

test('every scene can be picked, and says what it needs', () => {
  assert.ok(MENU_SCENES[MENU_DEFAULTS.menuScene] && MENU_LOOKS[MENU_DEFAULTS.menuLook]);
  for (const [k, s] of Object.entries(MENU_SCENES)) {
    assert.ok(s.name && s.start && !MENU_ORDERS[k], k);
    if (s.flat) { assert.ok(s.paint, k); continue; }
    assert.ok(s.frame && s.near > 0 && s.fog !== 0 && ['dry', 'drizzle', 'rain', 'storm', 'any'].includes(s.sky), k);
    assert.ok([s.hour].flat().every((h) => h >= 0 && h < 24), k);
    if (s.look) assert.ok(MENU_LOOKS[s.look], k);
  }
  assert.equal(new Set(Object.values(MENU_SCENES).map((s) => s.name)).size, Object.keys(MENU_SCENES).length);
  for (const v of Object.values(MENU_HOURS)) assert.ok(v === null || (v >= 0 && v < 24));
  assert.ok('own' in MENU_SKIES);
});

test('one at a time in order, or any but the last, or the one that was asked for', () => {
  const g = { settings: { menuScene: 'turns' } }, b = new Backdrop(g), all = Object.keys(MENU_SCENES), seen = [];
  for (let i = 0; i < all.length + 1; i++) seen.push(b.key = b.pick());
  assert.deepEqual(seen, [...all, all[0]]);
  g.settings.menuScene = 'any';
  for (let i = 0; i < 60; i++) { const k = b.pick(); assert.ok(MENU_SCENES[k] && k !== b.key); b.key = k; }
  g.settings.menuScene = 'storm'; assert.equal(b.pick(), 'storm');
  for (const gone of ['gone', undefined]) { g.settings.menuScene = gone; assert.equal(b.pick(), 'harbour'); }
});

test('a picture as it comes has nothing done to it, and the sliders add to what a look has', () => {
  const plain = menuPicture('natural', MENU_DEFAULTS);
  assert.equal(plain.filter, 'none');
  assert.deepEqual([plain.svg, plain.vignette, plain.grain, plain.lines, plain.bars, plain.warm], [null, 0, 0, 0, 0, 0]);
  assert.deepEqual(menuPicture('gone', {}), plain, 'settings from before there were any');
  const film = menuPicture('film', { ...MENU_DEFAULTS, menuVignette: .2, menuColour: .5, menuBlur: 3 });
  assert.ok(Math.abs(film.vignette - (MENU_LOOKS.film.vignette + .2)) < 1e-9);
  assert.match(film.filter, /^sepia.* saturate\(0\.5\) blur\(3px\)$/);
  assert.equal(menuPicture('film', { menuVignette: 1 }).vignette, 1);
  for (const [k, l] of Object.entries(MENU_LOOKS)) {
    assert.ok(l.name, k);
    const p = menuPicture(k, MENU_DEFAULTS, 2);
    if (l.svg) { assert.ok(p.filter.startsWith('url(#menu-look-filter)') && p.svg.gain === l.gain * 2, k); assert.equal((l.svg.match(/<fe\w+/g) || []).length, (l.svg.match(/\/>|<\/fe\w+>/g) || []).length, k); }
  }
  assert.ok(page.includes('id="menu-look-filter"'));
});

test('the preset the game starts on asks for a menu there is, and going back to Default gives the menu as it is in the code', () => {
  const kinds = { menuLayout: MENU_LAYOUTS, menuButtons: MENU_BUTTONS, menuLook: MENU_LOOKS, menuScene: { ...MENU_SCENES, ...MENU_ORDERS }, menuHour: MENU_HOURS, menuSky: MENU_SKIES };
  const of = Object.entries(PRESETS[START].values).filter(([id]) => id.startsWith('Main menu')).map(([id, v]) => [id.split('/').pop(), v]);
  assert.ok(of.length > 0);
  for (const [k, v] of of) {
    assert.ok(k in MENU_DEFAULTS, k);
    assert.equal(v.from, MENU_DEFAULTS[k], k);
    if (kinds[k]) assert.ok(v.to in kinds[k], `${k}: ${v.to}`); else assert.equal(typeof v.to, typeof v.from, k);
  }
});
