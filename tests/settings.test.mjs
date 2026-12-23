// The settings page: every row on it is a setting the game has, the keys move the way it says they do, and a quality level is what its rows say.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAGES, SETTING_ROWS, LOOKS, GRADES } from '../src/game/ui/settingspage.js';
import { ACTIONS, FIXED, keyFor, keyMap, keyName, rebind } from '../src/game/player/keys.js';
import { QUALITY, qualityParts } from '../src/engine/renderer.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const main = read('src/main.js'), page = read('src/game/ui/settingspage.js'), html = read('index.html');
const start = main.slice(main.indexOf('  defaultSettings() {'), main.indexOf('  loadSettings() {'));
const parts = qualityParts('ultra');

test('every row is a setting the game starts with, once', () => {
  const seen = new Set();
  for (const { k, name, hint } of SETTING_ROWS) {
    assert.ok(name && hint, `${name || k} has a name and says what it does`);
    if (!k) continue;
    assert.ok(k in parts || k in LOOKS.cinematic || new RegExp(`\\b${k}:`).test(start), `${k} has a default in main.js`);
    assert.ok(!seen.has(k), `${k} is on the page once`);
    seen.add(k);
  }
});

test('a row the page looks after itself has everything it needs', () => {
  for (const { own } of SETTING_ROWS) if (own) for (const f of [`${own}() {`, `${own}Options() {`, `${own}Set(`]) assert.ok(page.includes(`  ${f}`), f);
});

test('display and graphics are kept apart from the way the game plays', () => {
  const on = (id) => PAGES.find((p) => p.id === id).groups.flatMap(([, rows]) => rows.map((r) => r.k || r.own));
  assert.ok(['mode', 'monitor', 'lines', 'vsync', 'fpsCap'].every((k) => on('display').includes(k)));
  assert.ok(Object.keys(parts).filter((k) => SETTING_ROWS.some((r) => r.k === k)).every((k) => on('graphics').includes(k)));
  assert.ok(['fov', 'bob', 'shake'].every((k) => on('gameplay').includes(k)));
});

test('a quality level only holds values its rows can show', () => {
  for (const q of Object.keys(QUALITY)) for (const [k, v] of Object.entries(qualityParts(q))) {
    const row = SETTING_ROWS.find((r) => r.k === k);
    if (!row) continue;
    if (row.range) assert.ok(v >= row.range[0] && v <= row.range[1], `${q}: ${k} ${v}`);
    else assert.ok(row.options.some(([o]) => o === v), `${q}: ${k} ${v}`);
  }
});

test('the styles of play and the colour grades are all there', () => {
  for (const look of Object.values(LOOKS)) for (const [k, v] of Object.entries(look)) { const { range } = SETTING_ROWS.find((r) => r.k === k); assert.ok(v >= range[0] && v <= range[1], k); }
  assert.deepEqual(SETTING_ROWS.find((r) => r.k === 'grade').options.map(([, n]) => n), GRADES);
});

test('a key moved to something else changes places with what was there', () => {
  assert.equal(new Set(ACTIONS.map((a) => a.code)).size, ACTIONS.length);
  const code = (id) => ACTIONS.find((a) => a.id === id).code, was = [code('jump'), code('use')];
  const binds = rebind({}, 'jump', was[1]);
  assert.deepEqual([keyFor(binds, 'jump'), keyFor(binds, 'use')], [was[1], was[0]]);
  const map = keyMap(binds);
  assert.deepEqual([map(was[1]), map(was[0])], was);
  assert.deepEqual(rebind(binds, 'jump', was[0]), {}, 'and back again leaves nothing to remember');
});

test('a key with its job moved away does nothing, and the fixed ones stay', () => {
  const code = ACTIONS.find((a) => a.id === 'use').code, binds = rebind({}, 'use', 'Mouse4'), map = keyMap(binds);
  assert.equal(map('Mouse4'), code);
  assert.equal(map(code), '');
  assert.ok(FIXED('Escape'));
  assert.equal(map('Escape'), 'Escape');
  assert.ok(keyName('Mouse4') && keyName(code));
});

test('the page has the places its parts are put in', () => {
  for (const id of ['settings', 's-tabs', 's-list', 's-about', 's-note', 's-close', 's-reset', 'pause', 'p-resume', 'characters', 'char-list']) assert.ok(html.includes(`id="${id}"`), id);
});

test('the desktop app answers every call the page makes to it', () => {
  const door = read('desktop/preload.js'), app = read('desktop/main.js');
  for (const [, call] of page.matchAll(/window\.desktop\??\.(\w+)/g)) assert.ok(door.includes(`  ${call}: `), call);
  for (const [, , channel] of door.matchAll(/ipcRenderer\.(send|invoke)\('(app:\w+)'/g)) assert.ok(new RegExp(`ipcMain\\.(on|handle)\\('${channel}'`).test(app), channel);
});

test('no part of a quality level has the name of some other setting', () => {
  const rest = start.replace(/\.\.\.qualityParts\('ultra'\), view: \d+,/, '');
  for (const k of Object.keys(parts)) if (!['scale', 'view', 'motion', 'dof'].includes(k)) assert.ok(!new RegExp(`\\b${k}:`).test(rest), k);
});
