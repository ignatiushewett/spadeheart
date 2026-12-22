// Draws the whole map once, at every level of detail, away from the game: a worker of its own, so nothing here can cost a frame. The
// world is always the same one, so the pictures are kept in the browser's own storage (a database of their own, nothing to do with the
// saves) and the next start only has to load them. They are filed under a fingerprint of the code they were made with: change the world
// or how the map is drawn, and the next start draws them again and throws the old ones out.
import { buildLayout } from '../../shared/layout.js';
import { TacMap, bakedTiles } from './tacmap.js';

const DB = 'spadeheart-map', STORE = 'tiles', SAVE_EVERY = 24, ENCODING = 4;
let wanted = [];
const stages = [], stage = (name) => stages.push(`${name} ${Math.round(performance.timeOrigin + performance.now() - began)}`);
let began = performance.timeOrigin;

// Every module this one is made from, read and boiled down to one number.
async function fingerprint() {
  const seen = new Set(), texts = [];
  const read = async (url) => {
    if (seen.has(url)) return;
    seen.add(url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} ${res.status}`);
    const text = await res.text();
    texts.push([url, text]);
    await Promise.all([...text.matchAll(/^\s*(?:import|export)\b[^'"]*['"](\.[^'"]+)['"]/gm)].map((m) => read(new URL(m[1], url).href)));
  };
  await read(import.meta.url);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const [, text] of texts.sort((p, q) => (p[0] < q[0] ? -1 : 1))) for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

const asked = (q) => new Promise((yes, no) => { q.onsuccess = () => yes(q.result); q.onerror = () => no(q.error); });
async function openStore() {
  const q = indexedDB.open(DB, 1);
  q.onupgradeneeded = () => q.result.createObjectStore(STORE);
  return asked(q);
}
function save(db, ver, list) {
  return new Promise((yes) => {
    const tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE);
    for (const [key, value] of list) st.put(value, `${ver}|${key}`);
    tx.oncomplete = tx.onerror = tx.onabort = () => yes();
  });
}

async function bake(newProvidence) {
  const family = newProvidence ? 'new-' : 'old-', have = new Set();
  let db = null, ver = '', names = null;
  // No storage, or none to be had (a private window): it is all drawn again each time, and everything still works.
  try {
    ver = family + await fingerprint();
    stage('fingerprint');
    db = await openStore();
    const st = db.transaction(STORE, 'readwrite').objectStore(STORE);
    const mine = IDBKeyRange.bound(`${ver}|`, `${ver}|\uffff`), [keys, values, all] = await Promise.all([asked(st.getAllKeys(mine)), asked(st.getAll(mine)), asked(st.getAllKeys())]);
    for (const k of all) if (k.startsWith(family) && !k.startsWith(`${ver}|`)) st.delete(k);
    const list = [];
    keys.forEach((k, n) => { const key = k.slice(ver.length + 1); if (key === 'names') names = values[n]; else { have.add(key); list.push([key, values[n]]); } });
    if (names) self.postMessage({ t: 'names', names });
    if (list.length) self.postMessage({ t: 'tiles', list });
  } catch (e) { db = null; }

  stage('store');
  // Reading and storage both need the page's own thread to be free, so it holds off laying out the world until this point.
  self.postMessage({ t: 'hello' });
  const todo = [0, 1, 2, 3].flatMap((lv) => bakedTiles(lv)).filter((k) => !have.has(k));
  if (todo.length || !names) {
    const painter = new TacMap(buildLayout(1609, { newProvidence }));
    names = painter.names;
    stage('layout');
    self.postMessage({ t: 'names', names });
    const keep = [['names', names]], busy = new Set(), left = new Set(todo);
    let saving = Promise.resolve();
    const flush = () => { const list = keep.splice(0); if (db && list.length) saving = saving.then(() => save(db, ver, list)); };
    for (;;) {
      // What somebody is looking at comes first, then the rest from the widest view in.
      const next = wanted.find((k) => left.has(k)) ?? left.values().next().value;
      if (next === undefined) break;
      left.delete(next);
      if (next === '1,-2,-2') stage('widest view');
      const it = painter.steps(...next.split(',').map(Number));
      let r = it.next();
      while (!r.done) r = it.next();
      const job = r.value.convertToBlob({ type: 'image/webp', quality: .93 }).then((blob) => {
        busy.delete(job);
        self.postMessage({ t: 'tiles', list: [[next, blob]] });
        keep.push([next, blob]);
        if (keep.length >= SAVE_EVERY) flush();
      });
      busy.add(job);
      // Packed up on other threads while the next is drawn; and a moment's pause lets a new request in.
      if (busy.size >= ENCODING) await Promise.race(busy);
      await new Promise((go) => setTimeout(go, 0));
    }
    await Promise.all(busy);
    flush();
    await saving;
  }
  stage('all');
  console.log(`map: ${todo.length} pictures drawn, ${have.size} kept from before; ms: ${stages.join(', ')}`);
  self.postMessage({ t: 'done' });
  if (db) db.close();
  self.close();
}

self.onmessage = (e) => {
  const m = e.data;
  if (m.t === 'want') wanted = m.keys;
  else if (m.t === 'init') bake(m.newProvidence).catch((err) => self.postMessage({ t: 'fail', why: String((err && err.stack) || err) }));
};
