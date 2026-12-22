import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url), at = (p, from = root) => new URL(p, from), text = (p) => readFileSync(at(p), 'utf8');
const list = (d, kind) => readdirSync(at(d + '/'), { recursive: true }).map((f) => `${d}/${f.replaceAll('\\', '/')}`).filter((f) => kind.test(f));

test('every module a file asks for is where it says', () => {
  const files = ['src', 'tools', 'tests'].flatMap((d) => list(d, /\.m?js$/));
  assert.ok(files.length > 80);
  const lost = [];
  for (const f of files) for (const m of text(f).matchAll(/(?:^|[\s;}])(?:from|import)\s*\(?\s*'(\.[^']+)'|new URL\('(\.[^']+\.js)', import\.meta\.url\)/g)) if (!existsSync(at(m[1] || m[2], at(f)))) lost.push(`${f}: ${m[1] || m[2]}`);
  assert.deepEqual(lost, []);
});

test('every font, script and picture the pages ask for is there', () => {
  const lost = [];
  for (const f of ['index.html', 'tools/builder/index.html']) for (const m of text(f).matchAll(/url\(([^)'"#:]+\.[a-z0-9]+)\)|(?:src|href)="([^"#:$]+\.[a-z0-9]+)"/g)) if (!existsSync(at(m[1] || m[2], at(f)))) lost.push(`${f}: ${m[1] || m[2]}`);
  for (const m of text('README.md').matchAll(/src="([^":]+)"/g)) if (!existsSync(at(m[1]))) lost.push(`README.md: ${m[1]}`);
  assert.deepEqual(lost, []);
});

test('every sound on the list is there, and so is what the game loads as it runs', () => {
  const sounds = Object.entries(JSON.parse(text('assets/sounds/manifest.json'))).filter(([k, v]) => !k.startsWith('_') && Array.isArray(v)).flatMap(([, v]) => v);
  assert.deepEqual(sounds.filter((f) => !existsSync(at(`assets/sounds/${f}`))), []);
  // Paths that start from the page: whatever comes before the first part that is filled in.
  const lost = list('src', /\.js$/).flatMap((f) => [...text(f).matchAll(/['"`]((?:assets|tools)\/[a-z0-9_./-]*)/gi)].map((m) => m[1]).filter((p) => !existsSync(at(p))).map((p) => `${f}: ${p}`));
  assert.deepEqual(lost, []);
});

test('the ways between the game and the builder lead somewhere', () => {
  // These start from the page, not from the file they are written in.
  const from = { 'src/game/ui/ui.js': '', 'tools/builder/main.js': 'tools/builder/' };
  for (const [f, page] of Object.entries(from)) {
    const ways = [...text(f).matchAll(/location\.href = '([^':]+)'/g)].map((m) => m[1]);
    assert.ok(ways.length, f);
    for (const w of ways) assert.ok(existsSync(at(page + w)), `${f}: ${w}`);
  }
});
