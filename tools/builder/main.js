// The structure builder: a page of its own, apart from the game, for putting buildings, walls and props together block by block and
// saving them as structure files (format.js) the game can read in later. Fly round a plate of ground, place and take away blocks of any
// of the game's materials, and keep what you make in this browser or as .json files.
import { Volume, History } from './volume.js';
import { BuildRenderer } from './render.js';
import { encode, decode, idOf, KEY_OF, bounds } from './format.js';
import * as store from './store.js';
import { materialGroups, labelOf, cssOf, isGlow, isGlassy } from './groups.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const MAXV = 128, MINV = 4;

function fatal(e) {
  const f = $('fatal');
  f.style.display = 'flex';
  f.textContent = `The builder could not start: ${e && e.message ? e.message : e}`;
  console.error(e);
}

let R;
try { R = new BuildRenderer(canvas); } catch (e) { fatal(e); throw e; }

// --- State ----------------------------------------------------------------------------
const prefs = Object.assign({ tod: .36, grid: true, torch: false, bright: false }, store.prefs.load());
const savePrefs = () => store.prefs.save({ ...prefs, hotbar: hotbar.map((id) => KEY_OF[id]), slot, lru });

let vol = new Volume(64, 64, 64);
const hist = new History();
let meta = { name: '', description: '', created: null };
let storeId = null;      // which saved structure this is, if it has been saved
let unsaved = false;

const cam = { x: 32, y: 22, z: 64 + 20, yaw: 0, pitch: -.36, fov: 1.2 };
const resetCam = () => { cam.x = vol.sx / 2; cam.y = Math.min(vol.sy, 24) * .6 + 8; cam.z = vol.sz + 20; cam.yaw = 0; cam.pitch = -.36; };

// The hotbar: the nine materials picked most recently. Picking one already on it selects it; a new one takes the slot used longest ago.
const DEFAULT_BAR = ['BRICK_R', 'CONCRETE', 'PLASTER', 'WOOD_FLOOR', 'GLASS_B', 'DOOR', 'STEEL', 'ROOF_TAR', 'LAMP'];
let hotbar = (Array.isArray(prefs.hotbar) ? prefs.hotbar : DEFAULT_BAR).map(idOf).filter((id) => id > 0);
for (const k of DEFAULT_BAR) if (hotbar.length < 9 && !hotbar.includes(idOf(k))) hotbar.push(idOf(k));
hotbar = hotbar.slice(0, 9);
let slot = Math.min(8, Math.max(0, prefs.slot | 0));
let lru = Array.isArray(prefs.lru) && prefs.lru.length === 9 ? prefs.lru.slice() : [8, 7, 6, 5, 4, 3, 2, 1, 0];
const selected = () => hotbar[slot];
function touchSlot(i) { lru = lru.filter((s) => s !== i); lru.push(i); }
function selectSlot(i) { slot = (i + 9) % 9; touchSlot(slot); refreshHotbar(); savePrefs(); }
function selectMaterial(id) {
  if (!id) return;
  let i = hotbar.indexOf(id);
  if (i < 0) { i = lru[0]; hotbar[i] = id; }
  selectSlot(i);
}

// --- Messages -------------------------------------------------------------------------
let toastT = 0;
function toast(msg, err = false) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.toggle('err', err);
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), err ? 5000 : 2400);
}
function setUnsaved(v) { unsaved = v; $('unsaved').classList.toggle('on', v); }

// --- Editing --------------------------------------------------------------------------
let target = null;
let tool = 'block';          // 'block' or 'box'
let boxA = null;             // the first corner of a box: { x, y, z, mode: 'place' | 'remove' }
let hollow = false;
let boxLift = 0;             // how far the wheel has raised (or lowered) the second corner above what the crosshair is on

const placeCell = (t) => t && (t.ground ? [t.x, 0, t.z] : [t.x + t.nx, t.y + t.ny, t.z + t.nz]);
const removeCell = (t) => t && (t.ground ? [t.x, 0, t.z] : [t.x, t.y, t.z]);

function edit(cells, id) {
  const idx = new Int32Array(cells.length), ids = new Uint8Array(cells.length).fill(id);
  cells.forEach(([x, y, z], k) => { idx[k] = vol.index(x, y, z); });
  if (hist.edit(vol, idx, ids)) setUnsaved(true);
}

function placeBlock() {
  const c = placeCell(target);
  if (!c) return;
  if (!vol.inside(...c)) { toast('That is outside the build volume'); return; }
  edit([c], selected());
}
function removeBlock() {
  if (!target || target.ground) return;
  edit([[target.x, target.y, target.z]], 0);
}
function pickBlock() {
  if (!target || target.ground) return;
  selectMaterial(vol.get(target.x, target.y, target.z));
}

function boxCells(a, b) {
  const x0 = Math.max(0, Math.min(a[0], b[0])), x1 = Math.min(vol.sx - 1, Math.max(a[0], b[0]));
  const y0 = Math.max(0, Math.min(a[1], b[1])), y1 = Math.min(vol.sy - 1, Math.max(a[1], b[1]));
  const z0 = Math.max(0, Math.min(a[2], b[2])), z1 = Math.min(vol.sz - 1, Math.max(a[2], b[2]));
  const out = [];
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (hollow && x !== x0 && x !== x1 && z !== z0 && z !== z1) continue;
    out.push([x, y, z]);
  }
  return out;
}
function boxClick(mode) {
  const c = mode === 'place' ? placeCell(target) : removeCell(target);
  if (!c) return;
  if (!boxA || boxA.mode !== mode) { boxA = { c, mode }; boxLift = 0; refreshTool(); return; }
  const cells = boxCells(boxA.c, [c[0], c[1] + boxLift, c[2]]);
  edit(cells, mode === 'place' ? selected() : 0);
  boxA = null;
  refreshTool();
}

function undo() { endPreview(); if (hist.undo(vol)) setUnsaved(true); else toast('Nothing to undo'); }
function redo() { endPreview(); if (hist.redo(vol)) setUnsaved(true); else toast('Nothing to redo'); }

// --- Loading and saving ------------------------------------------------------------------
function currentFile() {
  // In the preview what is saved is the structure as built, not as knocked about.
  if (preview) { const d = vol.data; vol.data = preview.data; try { return encode(vol, { name: meta.name.trim() || 'Untitled', description: meta.description, created: meta.created, updated: new Date().toISOString() }); } finally { vol.data = d; } }
  return encode(vol, { name: meta.name.trim() || 'Untitled', description: meta.description, created: meta.created, updated: new Date().toISOString() });
}

function useVolume(v) {
  endPreview();
  vol = v;
  hist.clear();
  boxA = null;
  R.setVolume(vol);
  $('sx').value = vol.sx; $('sy').value = vol.sy; $('sz').value = vol.sz;
}

// Puts a structure file in the editor. Its build volume comes back at the size it was made in, never smaller than the structure.
function openFile(file, id, quiet = false) {
  let d;
  try { d = decode(file); } catch (e) { toast(`Could not open it: ${e.message}`, true); return false; }
  const [w, h, l] = d.size;
  const want = d.meta.volume || [64, 64, 64];
  const dim = (v, need) => Math.min(MAXV, Math.max(MINV, need, Math.round(+v) || 64));
  if (w > MAXV || h > MAXV || l > MAXV) { toast(`It is ${w}×${h}×${l}; the builder holds up to ${MAXV} each way`, true); return false; }
  const v = new Volume(dim(want[0], w), dim(want[1], h), dim(want[2], l));
  // Line the structure's origin up with the middle of the plate, then nudge it back inside if that leaves any of it outside.
  let ox = (v.sx >> 1) - d.origin[0], oy = 0 - d.origin[1], oz = (v.sz >> 1) - d.origin[2];
  ox = Math.min(Math.max(ox, 0), v.sx - w); oy = Math.min(Math.max(oy, 0), v.sy - h); oz = Math.min(Math.max(oz, 0), v.sz - l);
  for (let y = 0, i = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++, i++) {
    if (d.voxels[i]) v.data[v.index(x + ox, y + oy, z + oz)] = d.voxels[i];
  }
  useVolume(v);
  meta = { name: d.meta.name, description: d.meta.description, created: d.meta.created };
  $('name').value = meta.name === 'Untitled' ? '' : meta.name;
  $('desc').value = meta.description;
  storeId = id;
  setUnsaved(false);
  refreshSaved();
  if (d.unknown.length) toast(`Materials this version of the game does not have were left out: ${d.unknown.join(', ')}`, true);
  else if (!quiet) toast(`Opened "${d.meta.name}"`);
  return { unknown: d.unknown };
}

function save(asNew = false) {
  const file = currentFile();
  if (!meta.created) meta.created = file.created;
  const id = store.save(file, asNew ? null : storeId);
  if (!id) { toast('Could not save: this browser is not letting the page store anything (full, or a private window). Export it instead.', true); return; }
  storeId = id;
  meta.name = file.name;
  setUnsaved(false);
  refreshSaved();
  toast(`Saved "${file.name}"`);
}

function newStructure() {
  useVolume(new Volume(vol.sx, vol.sy, vol.sz));
  meta = { name: '', description: '', created: null };
  $('name').value = ''; $('desc').value = '';
  storeId = null;
  setUnsaved(false);
  refreshSaved();
  resetCam();
}

const slug = (s) => (s || 'structure').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'structure';
function exportFile() {
  const file = currentFile();
  // Readable, but with the voxel runs on one line rather than one number to a line.
  const text = JSON.stringify({ ...file, rle: '@RLE@' }, null, 2)
    .replace(/\[\s+(-?\d+(?:,\s+-?\d+)*)\s+\]/g, (m, inner) => `[${inner.split(/,\s+/).join(', ')}]`)
    .replace('"@RLE@"', JSON.stringify(file.rle));
  const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug(file.name)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast(`Exported ${a.download}`);
}

function importText(text, fname) {
  let obj;
  try { obj = JSON.parse(text); } catch { toast(`${fname} is not JSON`, true); return; }
  const r = openFile(obj, null);
  if (!r) return;
  setUnsaved(true);
  if (r.unknown.length) toast(`Imported "${obj.name || fname}", but materials this version of the game does not have were left out: ${r.unknown.join(', ')}`, true);
  else toast(`Imported "${obj.name || fname}" — Save to keep it in the list`);
}

// Asks twice before throwing away unsaved work: the button says what it will do, and a second click within a few seconds does it.
function guarded(btn, ask, fn) {
  if (!unsaved || btn.dataset.armed) { delete btn.dataset.armed; if (btn.dataset.label) btn.textContent = btn.dataset.label; fn(); return; }
  btn.dataset.label = btn.textContent;
  btn.dataset.armed = '1';
  btn.textContent = ask;
  setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; } }, 3500);
}

// --- Panels -------------------------------------------------------------------------------
function chip(id, cls = 'chip') {
  const c = document.createElement('div');
  c.className = cls + (isGlow(id) ? ' glow' : '') + (isGlassy(id) ? ' glass' : '');
  c.style.background = cssOf(id);
  c.style.color = cssOf(id);
  return c;
}

const swatchEls = [];
function buildPicker() {
  const list = $('mat-list');
  for (const g of materialGroups()) {
    const sec = document.createElement('div');
    sec.className = 'group';
    const h = document.createElement('h3');
    h.textContent = g.name;
    const grid = document.createElement('div');
    grid.className = 'swatches';
    for (const id of g.ids) {
      const el = document.createElement('div');
      el.className = 'sw';
      el.title = `${KEY_OF[id]}${isGlow(id) ? ' · glows' : ''}${isGlassy(id) ? ' · glass' : ''}`;
      el.appendChild(chip(id));
      const s = document.createElement('span');
      s.textContent = labelOf(id);
      el.appendChild(s);
      el.addEventListener('click', () => selectMaterial(id));
      el.dataset.id = id;
      el.dataset.q = `${labelOf(id)} ${KEY_OF[id].toLowerCase()} ${g.name.toLowerCase()}`;
      grid.appendChild(el);
      swatchEls.push(el);
    }
    sec.append(h, grid);
    list.appendChild(sec);
  }
  const none = document.createElement('div');
  none.id = 'mat-none';
  none.textContent = 'No material by that name.';
  list.appendChild(none);
  $('mat-search').addEventListener('input', filterPicker);
  $('mat-search').addEventListener('keydown', (e) => {
    // Enter picks the first match, so a material is a few letters and Enter away.
    if (e.key === 'Enter') { const first = swatchEls.find((el) => el.style.display !== 'none'); if (first) { selectMaterial(+first.dataset.id); e.target.blur(); } }
  });
}
function filterPicker() {
  const q = $('mat-search').value.trim().toLowerCase().replace(/_/g, ' ');
  let any = false;
  for (const el of swatchEls) { const on = !q || el.dataset.q.includes(q); el.style.display = on ? '' : 'none'; any ||= on; }
  for (const sec of document.querySelectorAll('#mat-list .group')) sec.style.display = [...sec.querySelectorAll('.sw')].some((el) => el.style.display !== 'none') ? '' : 'none';
  $('mat-none').style.display = any ? 'none' : 'block';
}

function refreshHotbar() {
  const bar = $('hotbar');
  bar.textContent = '';
  hotbar.forEach((id, i) => {
    const s = document.createElement('div');
    s.className = 'slot' + (i === slot ? ' on' : '');
    s.title = labelOf(id);
    const n = document.createElement('i');
    n.textContent = i + 1;
    s.append(n, chip(id));
    s.addEventListener('mousedown', (e) => { e.stopPropagation(); selectSlot(i); });
    bar.appendChild(s);
  });
  $('selname').textContent = labelOf(selected());
  for (const el of swatchEls) el.classList.toggle('on', +el.dataset.id === selected());
}

function refreshTool() {
  const t = $('tool');
  if (tool === 'block') t.innerHTML = '<b>Block</b> · right place · left remove · <b>B</b> box tool';
  else {
    const step = boxA ? `second corner to ${boxA.mode === 'place' ? 'fill' : 'clear'} · wheel raises it${boxLift ? ` (<b>${boxLift > 0 ? '+' : ''}${boxLift}</b>)` : ''} · <b>X</b> drop corner` : 'click a first corner (right fills, left clears)';
    t.innerHTML = `<b>Box</b> · ${step} · <b>H</b> walls only: <b>${hollow ? 'on' : 'off'}</b> · <b>B</b> block tool`;
  }
}

function refreshSaved() {
  const ul = $('saved');
  ul.textContent = '';
  const items = store.list();
  $('saved-empty').style.display = items.length ? 'none' : 'block';
  for (const it of items) {
    const li = document.createElement('li');
    if (it.id === storeId) li.className = 'current';
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = it.name || 'Untitled';
    const ds = document.createElement('div'); ds.className = 'ds'; ds.textContent = it.description || ''; ds.title = it.description || '';
    const mt = document.createElement('div'); mt.className = 'meta';
    const when = it.updated ? new Date(it.updated) : null;
    mt.textContent = `${(it.size || []).join('×') || 'empty'}${when ? ' · ' + when.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : ''}`;
    const acts = document.createElement('div'); acts.className = 'acts';
    const bLoad = document.createElement('button'); bLoad.textContent = 'Load';
    bLoad.addEventListener('click', () => guarded(bLoad, 'Discard changes?', () => {
      const f = store.load(it.id);
      if (!f) { toast('That one could not be read back from storage', true); return; }
      if (openFile(f, it.id)) resetCam();
    }));
    const bRen = document.createElement('button'); bRen.textContent = 'Rename';
    bRen.addEventListener('click', () => {
      // Renamed in place: the name turns into a box, Enter keeps it, Escape leaves it.
      const inp = document.createElement('input');
      inp.value = it.name || '';
      nm.replaceWith(inp);
      inp.focus(); inp.select();
      let finished = false;
      const done = (keep) => {
        // Enter ends it, and then the box losing focus as the list is redrawn would end it again.
        if (finished) return;
        finished = true;
        if (keep && inp.value.trim()) {
          if (!store.rename(it.id, inp.value.trim())) toast('Could not rename it', true);
          else if (it.id === storeId) { meta.name = inp.value.trim(); $('name').value = meta.name; }
        }
        refreshSaved();
      };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); e.stopPropagation(); });
      inp.addEventListener('blur', () => done(true));
    });
    const bDel = document.createElement('button'); bDel.textContent = 'Delete'; bDel.className = 'danger';
    bDel.addEventListener('click', () => {
      if (!bDel.dataset.armed) { bDel.dataset.armed = '1'; bDel.textContent = 'Delete it?'; setTimeout(() => { delete bDel.dataset.armed; bDel.textContent = 'Delete'; }, 3500); return; }
      store.remove(it.id);
      if (it.id === storeId) { storeId = null; setUnsaved(true); }
      refreshSaved();
      toast(`Deleted "${it.name}"`);
    });
    acts.append(bLoad, bRen, bDel);
    li.append(nm, ds, mt, acts);
    ul.appendChild(li);
  }
}

function wirePanels() {
  $('name').addEventListener('input', (e) => { meta.name = e.target.value; setUnsaved(true); });
  $('desc').addEventListener('input', (e) => { meta.description = e.target.value; setUnsaved(true); });
  $('btn-save').addEventListener('click', () => save(false));
  $('btn-saveas').addEventListener('click', () => save(true));
  $('btn-new').addEventListener('click', (e) => guarded(e.currentTarget, 'Discard changes?', newStructure));
  $('btn-export').addEventListener('click', exportFile);
  $('btn-import').addEventListener('click', (e) => guarded(e.currentTarget, 'Discard changes?', () => $('file').click()));
  $('file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) importText(await f.text(), f.name);
  });
  $('btn-undo').addEventListener('click', undo);
  $('btn-redo').addEventListener('click', redo);
  $('btn-resize').addEventListener('click', (e) => {
    const n = (id) => Math.min(MAXV, Math.max(MINV, Math.round(+$(id).value) || 64));
    const [nx, ny, nz] = [n('sx'), n('sy'), n('sz')];
    if (nx === vol.sx && ny === vol.sy && nz === vol.sz) return;
    const nv = vol.resized(nx, ny, nz);
    const lost = count(vol) - count(nv);
    const go = () => { useVolume(nv); setUnsaved(true); toast(`Build volume is now ${nx}×${ny}×${nz}${lost ? `; ${lost} blocks outside it were dropped` : ''} (undo starts afresh)`); };
    if (lost > 0) {
      const b = e.currentTarget;
      if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = `Drop ${lost}?`; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Resize'; }, 3500); return; }
      delete b.dataset.armed; b.textContent = 'Resize';
    }
    go();
  });
  $('tod').value = prefs.tod;
  $('tod').addEventListener('input', (e) => { prefs.tod = +e.target.value; savePrefs(); });
  const opt = (id, key, after) => {
    $(id).checked = !!prefs[key];
    $(id).addEventListener('change', (e) => { prefs[key] = e.target.checked; savePrefs(); if (after) after(); });
  };
  opt('opt-grid', 'grid');
  opt('opt-torch', 'torch');
  opt('opt-bright', 'bright', () => vol.markAll());
  // A structure file dropped anywhere on the page opens it.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f) importText(await f.text(), f.name);
  });
}

function count(v) { let n = 0; for (let i = 0; i < v.data.length; i++) if (v.data[i]) n++; return n; }

// --- Input ----------------------------------------------------------------------------------
const keys = new Set();
const locked = () => document.pointerLockElement === canvas;
let held = null;   // a mouse button being held down: repeats its action

canvas.addEventListener('mousedown', (e) => {
  if (!locked()) {
    // The click that takes the mouse does nothing else.
    try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => toast('The browser would not hand over the mouse; click again', true)); } catch { /* old browsers */ }
    e.preventDefault();
    return;
  }
  e.preventDefault();
  if (preview) {
    if (e.button === 0) { smash(target, .7); held = { mode: 'smash', next: performance.now() + 200 }; }
    else if (e.button === 2) blast(target, 2.7);
    return;
  }
  if (e.button === 1) { pickBlock(); return; }
  const mode = e.button === 2 ? 'place' : e.button === 0 ? 'remove' : null;
  if (!mode) return;
  if (tool === 'box') { boxClick(mode); return; }
  if (mode === 'place') placeBlock(); else removeBlock();
  held = { mode, next: performance.now() + 260 };
});
window.addEventListener('mouseup', () => { held = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousemove', (e) => {
  if (!locked()) return;
  cam.yaw += e.movementX * .0022;
  cam.pitch = Math.max(-1.55, Math.min(1.55, cam.pitch - e.movementY * .0022));
});
canvas.addEventListener('wheel', (e) => {
  if (!locked()) return;
  e.preventDefault();
  // With a box's first corner down, the wheel raises and lowers the second, so a box can be built up off an empty plate.
  if (tool === 'box' && boxA) { boxLift += e.deltaY < 0 ? 1 : -1; refreshTool(); return; }
  selectSlot(slot + (e.deltaY > 0 ? 1 : -1));
}, { passive: false });
document.addEventListener('pointerlockchange', () => {
  document.body.classList.toggle('flying', locked());
  // A button or box clicked just before would otherwise keep the keyboard, and Space (up) would press it.
  if (locked() && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (!locked()) { keys.clear(); held = null; }
});

const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.type !== 'range' && a.type !== 'checkbox'; };

window.addEventListener('keydown', (e) => {
  if (typing()) { if (e.key === 'Escape') document.activeElement.blur(); return; }
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    // Held keys do not repeat these: a held Ctrl Z is not a hundred undos.
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); if (!e.repeat) undo(); return; }
    if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); if (!e.repeat) redo(); return; }
    // Ctrl is "down" while flying, so Ctrl S there is going down and back, not saving; and whatever else the browser would do with Ctrl
    // and a movement key (bookmark, select all) is held back.
    if (k === 's' && !locked()) { e.preventDefault(); if (!e.repeat) save(false); return; }
    if (locked()) e.preventDefault();
  }
  if (locked()) keys.add(e.code);
  if (e.repeat) return;
  if (/^Digit[1-9]$/.test(e.code)) { selectSlot(+e.code.slice(5) - 1); return; }
  if (e.ctrlKey || e.metaKey) return;
  if (k === 'p') { if (preview) endPreview(); else startPreview(); return; }
  if (preview && (k === 'b' || k === 'h' || k === 'x')) return;
  if (k === 'b') { tool = tool === 'box' ? 'block' : 'box'; boxA = null; refreshTool(); }
  else if (k === 'h') { hollow = !hollow; refreshTool(); }
  else if (k === 'x') { boxA = null; refreshTool(); }
  else if (k === 'g') { prefs.grid = !prefs.grid; $('opt-grid').checked = prefs.grid; savePrefs(); }
  else if (k === 'f') { prefs.torch = !prefs.torch; $('opt-torch').checked = prefs.torch; savePrefs(); }
  else if (k === 'e' || e.key === 'Tab') {
    e.preventDefault();
    if (locked()) document.exitPointerLock();
    $('mat-search').focus();
    $('mat-search').select();
  }
  if (locked() && (e.code === 'Space' || e.code === 'Tab')) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); held = null; });
// Back to the game in the same window. The draft is saved on the way out, as on any leaving of the page.
$('btn-preview').addEventListener('click', () => { if (preview) endPreview(); else { startPreview(); try { canvas.requestPointerLock(); } catch { /* old browsers */ } } });
$('btn-game').addEventListener('click', () => { location.href = '../../index.html'; });
window.addEventListener('beforeunload', (e) => {
  saveDraft();
  // Flying, Ctrl W is one slip away from Ctrl and W: ask then too, saved or not.
  if (unsaved || locked()) { e.preventDefault(); e.returnValue = ''; }
});

// --- Preview: on foot, to walk round what was built and knock it about -------------------------------
// Gravity and solid blocks, and the game's own player: 2.72 high (1.8 crouched, C), .68 across, eyes at 2.45, walking 4.9, sprinting 7.4,
// crouching 2.5, the same jump and fall, stepping up single blocks. Left click breaks a little, right click blows a
// hole about the size of a rocket's. Leaving puts every block back as it was built: nothing broken here is saved or undone.
let preview = null;
// As src/game/player/player.js has them.
const PR = .34, PH = 2.72, PH_CROUCH = 1.8, EYE = 2.45, EYE_CROUCH = 1.5;
let bodyH = PH;
function bodyHits(x, y, z, h = bodyH) {
  for (let by = Math.floor(y); by <= Math.floor(y + h - .01); by++) {
    if (by < 0) return true;
    for (let bz = Math.floor(z - PR); bz <= Math.floor(z + PR); bz++)
      for (let bx = Math.floor(x - PR); bx <= Math.floor(x + PR); bx++) if (vol.get(bx, by, bz)) return true;
  }
  return false;
}
function startPreview() {
  if (preview) return;
  boxA = null; held = null;
  const p = { x: cam.x, y: Math.max(0, cam.y - EYE), z: cam.z };
  for (let k = 0; k < 400 && bodyHits(p.x, p.y, p.z); k++) p.y += 1;
  bodyH = PH;
  preview = { data: vol.data.slice(), cam: { ...cam }, p, vy: 0, grounded: false, eye: EYE };
  document.body.classList.add('previewing');
  $('btn-preview').textContent = 'Stop preview (P)';
  $('tool').innerHTML = '<b>Preview</b> · walk round it · C crouch · left click break · right click blast · <b>P</b> back to building';
  toast('Preview: nothing you break is kept');
}
function endPreview() {
  if (!preview) return;
  const P = preview;
  preview = null;
  const idx = [], ids = [];
  for (let i = 0; i < P.data.length; i++) if (vol.data[i] !== P.data[i]) { idx.push(i); ids.push(P.data[i]); }
  if (idx.length) vol.apply(Int32Array.from(idx), Uint8Array.from(ids));
  Object.assign(cam, P.cam);
  held = null;
  document.body.classList.remove('previewing');
  $('btn-preview').textContent = 'Preview (P)';
  refreshTool();
}
function knockOut(cx, cy, cz, rad, rough) {
  const idx = [];
  const r = Math.ceil(rad + rough);
  for (let y = Math.floor(cy) - r; y <= Math.floor(cy) + r; y++) for (let z = Math.floor(cz) - r; z <= Math.floor(cz) + r; z++) for (let x = Math.floor(cx) - r; x <= Math.floor(cx) + r; x++) {
    if (!vol.get(x, y, z)) continue;
    const d = Math.hypot(x + .5 - cx, y + .5 - cy, z + .5 - cz);
    if (d <= rad + (Math.random() - .5) * rough) idx.push(vol.index(x, y, z));
  }
  if (idx.length) vol.apply(Int32Array.from(idx), new Uint8Array(idx.length));
}
// A hit: the block struck, and now and then a neighbour with it.
function smash(t, rad) { if (t && !t.ground) knockOut(t.x + .5, t.y + .5, t.z + .5, rad, .5); }
// A blast: centred a little in front of the face it hit, so it bites a round hole into the wall rather than going off inside it.
function blast(t, rad) { if (t && !t.ground) knockOut(t.x + .5 + t.nx * .4, t.y + .5 + t.ny * .4, t.z + .5 + t.nz * .4, rad, 1.1); }
function walk(dt) {
  const P = preview, p = P.p;
  let vx = 0, vz = 0;
  // Crouched with C, and under anything too low to stand up in, as in the game.
  const crouch = (locked() && keys.has('KeyC')) || bodyHits(p.x, p.y, p.z, PH);
  bodyH = crouch ? PH_CROUCH : PH;
  if (locked()) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    if (keys.has('KeyW')) { vx += sy; vz -= cy; }
    if (keys.has('KeyS')) { vx -= sy; vz += cy; }
    if (keys.has('KeyD')) { vx += cy; vz += sy; }
    if (keys.has('KeyA')) { vx -= cy; vz -= sy; }
    const l = Math.hypot(vx, vz), sp = crouch ? 2.5 : keys.has('ShiftLeft') || keys.has('ShiftRight') ? 7.4 : 4.9;
    if (l) { vx *= sp / l; vz *= sp / l; }
    if (keys.has('Space') && P.grounded) { P.vy = 8.6; P.grounded = false; }
  }
  P.eye += ((bodyH === PH ? EYE : EYE_CROUCH) - P.eye) * Math.min(1, 14 * dt);
  // Small steps, so a long frame cannot carry the body through a wall or a floor.
  const n = Math.max(1, Math.ceil(dt / .016));
  for (let k = 0; k < n; k++) {
    const h = dt / n;
    P.vy = Math.max(-60, P.vy - 26 * h);
    for (const ax of ['x', 'z']) {
      const d = (ax === 'x' ? vx : vz) * h;
      if (!d) continue;
      const q = { ...p }; q[ax] += d;
      if (!bodyHits(q.x, q.y, q.z)) p[ax] = q[ax];
      else if (P.grounded && !bodyHits(q.x, q.y + 1.01, q.z) && !bodyHits(p.x, p.y + 1.01, p.z)) { p.y += 1.01; p[ax] = q[ax]; }
    }
    const ny = p.y + P.vy * h;
    if (!bodyHits(p.x, ny, p.z)) { p.y = ny; P.grounded = false; }
    else {
      // Landed: stood on top of the block it came down on.
      if (P.vy < 0) { P.grounded = true; const top = Math.floor(ny) + 1; if (top <= p.y + .01 && !bodyHits(p.x, top, p.z)) p.y = top; }
      P.vy = 0;
    }
  }
  const lim = 300;
  p.x = Math.max(-lim, Math.min(vol.sx + lim, p.x));
  p.z = Math.max(-lim, Math.min(vol.sz + lim, p.z));
  cam.x = p.x; cam.y = p.y + P.eye; cam.z = p.z;
}

function move(dt) {
  if (preview) { walk(dt); return; }
  if (!locked()) return;
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  const f = [sy * cp, sp, -cy * cp], r = [cy, 0, sy];
  let mx = 0, my = 0, mz = 0;
  const add = (v, k) => { mx += v[0] * k; my += v[1] * k; mz += v[2] * k; };
  if (keys.has('KeyW')) add(f, 1);
  if (keys.has('KeyS')) add(f, -1);
  if (keys.has('KeyD')) add(r, 1);
  if (keys.has('KeyA')) add(r, -1);
  if (keys.has('Space')) my += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyQ')) my -= 1;
  const len = Math.hypot(mx, my, mz);
  if (!len) return;
  const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 42 : 13) * dt / len;
  cam.x += mx * speed; cam.y += my * speed; cam.z += mz * speed;
  const lim = 300;
  cam.x = Math.max(-lim, Math.min(vol.sx + lim, cam.x));
  cam.z = Math.max(-lim, Math.min(vol.sz + lim, cam.z));
  cam.y = Math.max(.4, Math.min(vol.sy + lim, cam.y));
}

// --- Drawing the overlay ---------------------------------------------------------------------
function boxLines(out, x0, y0, z0, x1, y1, z1, c) {
  const P = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
  const E = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
  for (const i of E) out.push(...P[i], ...c);
}
// The face of block (x, y, z) that faces (nx, ny, nz), as two triangles, lifted just off it.
function faceTris(out, x, y, z, nx, ny, nz, c) {
  const e = .004;
  const ax = nx ? 0 : ny ? 1 : 2;
  const s = nx + ny + nz;
  const base = [x, y, z];
  base[ax] += s > 0 ? 1 + e : -e;
  const u = (ax + 1) % 3, v = (ax + 2) % 3;
  const p = (du, dv) => { const q = base.slice(); q[u] += du; q[v] += dv; return q; };
  const A = p(0, 0), B = p(1, 0), C = p(1, 1), D = p(0, 1);
  for (const q of [A, B, C, A, C, D]) out.push(...q, ...c);
}

function overlay() {
  const lines = [], tris = [];
  boxLines(lines, 0, 0, 0, vol.sx, vol.sy, vol.sz, [.55, .45, .25, .35]);
  if (target) {
    const e = .006;
    if (!target.ground) {
      boxLines(lines, target.x - e, target.y - e, target.z - e, target.x + 1 + e, target.y + 1 + e, target.z + 1 + e, [2.4, 2.4, 2.4, 1]);
      faceTris(tris, target.x, target.y, target.z, target.nx, target.ny, target.nz, [1.6, 1.6, 1.6, .16]);
    } else {
      faceTris(tris, target.x, -1, target.z, 0, 1, 0, [1.6, 1.6, 1.6, .22]);
      boxLines(lines, target.x, .01, target.z, target.x + 1, .01, target.z + 1, [2.4, 2.4, 2.4, 1]);
    }
  }
  if (tool === 'box' && boxA) {
    const t = (boxA.mode === 'place' ? placeCell(target) : removeCell(target)) || boxA.c;
    const b = [t[0], t[1] + boxLift, t[2]];
    const x0 = Math.min(boxA.c[0], b[0]), x1 = Math.max(boxA.c[0], b[0]) + 1;
    const y0 = Math.min(boxA.c[1], b[1]), y1 = Math.max(boxA.c[1], b[1]) + 1;
    const z0 = Math.min(boxA.c[2], b[2]), z1 = Math.max(boxA.c[2], b[2]) + 1;
    const c = boxA.mode === 'place' ? [.6, 2.2, .7, 1] : [2.6, .5, .4, 1];
    boxLines(lines, x0 - .02, y0 - .02, z0 - .02, x1 + .02, y1 + .02, z1 + .02, c);
  }
  return { lines, tris };
}

// --- Draft autosave ---------------------------------------------------------------------------
let draftAt = { v: -1, name: null, desc: null };
function saveDraft() {
  if (draftAt.v === vol.version && draftAt.name === meta.name && draftAt.desc === meta.description && draftAt.unsaved === unsaved) return;
  store.draft.save({ file: currentFile(), storeId, unsaved, cam: { x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw, pitch: cam.pitch } });
  draftAt = { v: vol.version, name: meta.name, desc: meta.description, unsaved };
}

// --- Start ------------------------------------------------------------------------------------
buildPicker();
wirePanels();
useVolume(vol);
resetCam();
const d = store.draft.load();
if (d && d.file) {
  if (openFile(d.file, d.storeId || null, true)) {
    setUnsaved(!!d.unsaved);
    if (d.cam) Object.assign(cam, d.cam);
  }
}
draftAt = { v: vol.version, name: meta.name, desc: meta.description, unsaved };
refreshHotbar();
refreshTool();
refreshSaved();
setInterval(saveDraft, 2000);

let last = performance.now(), statusWas = '', blocksAt = -1;
function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000);
  last = now;
  move(dt);
  const cp = Math.cos(cam.pitch);
  target = vol.raycast(cam.x, cam.y, cam.z, Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), -Math.cos(cam.yaw) * cp, 180);
  if (held && held.mode === 'smash' && now >= held.next) { smash(target, .7); held.next = now + 200; }
  else if (held && tool === 'block' && held.mode !== 'smash' && now >= held.next) {
    if (held.mode === 'place') placeBlock(); else removeBlock();
    held.next = now + 120;
  }
  R.update(prefs.bright);
  R.render(dt, cam, { tod: prefs.tod, torch: prefs.torch, grid: prefs.grid, ...overlay() });
  let st = '';
  if (target) st = target.ground ? `ground <b>${target.x} ${target.z}</b>` : `<b>${labelOf(vol.get(target.x, target.y, target.z))}</b> at <b>${target.x} ${target.y} ${target.z}</b>`;
  if (st !== statusWas) { $('status').innerHTML = st; statusWas = st; }
  if (blocksAt !== vol.version) {
    blocksAt = vol.version;
    const b = bounds(vol);
    $('blocks').textContent = `${count(vol)} blocks${b ? ` · built ${b.x1 - b.x0 + 1}×${b.y1 - b.y0 + 1}×${b.z1 - b.z0 + 1}` : ''}`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// For testing from the console.
window.__builder = {
  R, cam, hist, store, startPreview, endPreview, get preview() { return preview; }, blast, smash,
  get vol() { return vol; },
  get target() { return target; },
  selectMaterial, edit, undo, redo, save, openFile, currentFile, exportFile, importText, newStructure,
  set: (x, y, z, key) => edit([[x, y, z]], typeof key === 'string' ? idOf(key) : key),
};
