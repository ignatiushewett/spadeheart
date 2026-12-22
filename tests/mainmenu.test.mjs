import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MENU_LAYOUTS, MENU_BUTTONS, MENU_DEFAULTS, dressMenu } from '../src/game/ui/mainmenu.js';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const menu = () => { const set = {}; return { dataset: {}, style: { setProperty(k, v) { set[k] = v; } }, set }; };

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
