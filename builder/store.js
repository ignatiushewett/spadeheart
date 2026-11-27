// Saved structures, kept in this browser's local storage. The page shares its storage with the game (same address), so every key here
// starts with "spadeheart.builder.". Each structure is stored as its file (see format.js) under its own key, with a small index of
// names alongside so the list can be shown without reading them all. Storage can be missing or full (a private window, a locked-down
// browser), so every call is guarded and reports failure instead of throwing.
const P = 'spadeheart.builder.';
const INDEX = P + 'index';
const DRAFT = P + 'draft';
const PREFS = P + 'prefs';

function read(key) {
  try { const s = localStorage.getItem(key); return s == null ? null : JSON.parse(s); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { console.warn('builder storage', e); return false; }
}
function drop(key) { try { localStorage.removeItem(key); } catch { /* nothing to do */ } }

// [{ id, name, description, updated, size }], newest first.
export function list() {
  const l = read(INDEX);
  return Array.isArray(l) ? l.slice().sort((a, b) => String(b.updated).localeCompare(String(a.updated))) : [];
}

export function load(id) { return read(P + 's.' + id); }

// Stores a structure file under id (a new id if none). Returns the id, or null if it could not be stored.
export function save(file, id) {
  id = id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (!write(P + 's.' + id, file)) return null;
  const l = list().filter((e) => e.id !== id);
  l.push({ id, name: file.name, description: file.description, updated: file.updated, size: file.size });
  if (!write(INDEX, l)) return null;
  return id;
}

export function rename(id, name) {
  const f = load(id);
  if (!f) return false;
  f.name = name;
  f.updated = new Date().toISOString();
  return !!save(f, id);
}

export function remove(id) {
  drop(P + 's.' + id);
  write(INDEX, list().filter((e) => e.id !== id));
}

// The work in progress, saved every few seconds, so a closed tab or a reload loses nothing.
export const draft = {
  load: () => read(DRAFT),
  save: (d) => write(DRAFT, d),
};

export const prefs = {
  load: () => read(PREFS) || {},
  save: (p) => write(PREFS, p),
};
