// Tinker: an overlay for adjusting a running game by hand, in the style of Dear ImGui. No dependencies, and it knows nothing about the game.
//
//   const t = new Tinker({ id: 'mygame' });
//   t.add('World/Fog', fog, { density: [0, .1], colour: 'color', on: true });   // these values, as these controls
//   t.add('Weapons', WEAPONS);                                                    // or everything in it, each control worked out from its value
//   t.toggle();
//
// See README.md for the rest. Everything on screen lives in a shadow root, so neither the game's styles nor this one's reach each other.

const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isList = (v) => Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView));
const isPlain = (v) => !!v && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const isRGB = (v) => !!v && typeof v === 'object' && !isList(v) && isNum(v.r) && isNum(v.g) && isNum(v.b);
const isXYZ = (v) => !!v && typeof v === 'object' && !isList(v) && isNum(v.x) && isNum(v.y);
export const isColour = (v) => typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([^)]*\))$/i.test(v.trim());

// 'fogDensity' reads as 'Fog density', 'ammo_rifle' as 'Ammo rifle', 'rain.fog' as 'Rain fog'.
export const nice = (key) => {
  const s = String(key).replace(/[._-]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim();
  return s.split(' ').map((w, i) => (i && !/^[A-Z]{2,}$/.test(w) ? w.toLowerCase() : w)).join(' ').replace(/^./, (c) => c.toUpperCase());
};

// A number as short as it can be said without losing what matters.
export const num = (v) => {
  if (!isNum(v)) return '-';
  const a = Math.abs(v), d = a === 0 || a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : a >= .01 ? 3 : 5;
  return String(+v.toFixed(d));
};
export const say = (v) => (isNum(v) ? num(v) : isList(v) ? [...v].map(say).join(', ') : isRGB(v) ? [v.r, v.g, v.b].map(num).join(', ')
  : isXYZ(v) ? [v.x, v.y, v.z, v.w].filter(isNum).map(num).join(', ') : v === true ? 'on' : v === false ? 'off' : String(v));

const partsOf = (v) => (isRGB(v) ? ['r', 'g', 'b'] : isXYZ(v) ? ['x', 'y', 'z', 'w'].filter((k) => isNum(v[k])) : null);
const copy = (v) => (isList(v) ? [...v] : partsOf(v) ? Object.fromEntries(partsOf(v).map((k) => [k, v[k]])) : v);
const same = (a, b) => (isNum(a) && isNum(b) ? Math.abs(a - b) <= 1e-6 * Math.max(1e-3, Math.abs(a), Math.abs(b))
  : isList(a) && isList(b) ? a.length === b.length && [...a].every((x, i) => same(x, b[i]))
    : partsOf(a) && partsOf(b) ? partsOf(a).every((k) => same(a[k], b[k])) : a === b);

// How far apart two values of the same sort are.
const apart = (a, b) => (isNum(a) && isNum(b) ? Math.abs(a - b) : isList(a) && isList(b) ? [...a].reduce((n, x, i) => n + apart(x, b[i]), 0)
  : partsOf(a) && partsOf(b) ? partsOf(a).reduce((n, k) => n + apart(a[k], b[k]), 0) : a === b ? 0 : 1);

// A sensible run for a slider nobody gave one: 0 to 1 for a share, otherwise from nothing (or as far below) to about three times over.
export function rangeFor(v) {
  const a = Math.abs(v);
  if (v === 0 || (v >= .2 && v < 1)) return [0, 1];
  if (v === 1) return [0, 2];
  const p = 10 ** Math.floor(Math.log10(a * 3)), top = Math.ceil(a * 3 / p) * p;
  return Number.isInteger(v) && a >= 10 ? [v < 0 ? -top : 0, top, 1] : [v < 0 ? -top : 0, top];
}

// What a value is shown as. A spec says so in the shortest way that will do; without one, it goes by the value:
//   [min, max] or [min, max, step]   slider          ['a', 'b']   dropdown         'color' 'vector' 'text' 'read' 'check'   that control
//   { range, options, kind, label, get, set, on, step }   any of it spelt out
export function specFor(spec, value, key = '', opts = {}) {
  if (isPlain(spec)) {
    const base = spec.range ? specFor(spec.range, value, key, opts) : spec.options ? { kind: 'select' } : spec.kind ? { kind: spec.kind } : specFor(true, value, key, opts);
    const s = { ...base, ...spec };
    if (s.options) s.options = isList(s.options) ? s.options.map((o) => [nice(o), o]) : Object.entries(s.options);
    return s;
  }
  if (Array.isArray(spec)) {
    return spec.length >= 2 && spec.length <= 3 && spec.every(isNum) ? { kind: 'number', min: spec[0], max: spec[1], step: spec[2] } : { kind: 'select', options: spec.map((o) => [typeof o === 'string' ? nice(o) : say(o), o]) };
  }
  if (typeof spec === 'string') return { kind: spec };
  if (typeof value === 'function') return { kind: 'button' };
  if (typeof value === 'boolean') return { kind: 'check' };
  if (isNum(value)) { const [min, max, step] = rangeFor(value); return { kind: 'number', min, max, step, loose: true }; }
  if (isColour(value) || isRGB(value)) return { kind: 'color' };
  if (typeof value === 'string') return { kind: 'text' };
  if (isXYZ(value)) return { kind: 'vector' };
  if (isList(value) && value.length >= 2 && value.length <= 4 && [...value].every(isNum)) return { kind: value.length === 3 && (opts.arrays === 'color' || /colou?r|tint|paint/i.test(key)) ? 'color' : 'vector' };
  return null;
}

// --- One value -----------------------------------------------------------------------------------------------------------------------
class Row {
  constructor(t, group, key, spec) {
    Object.assign(this, { t, group, key, spec, id: `${group.path}/${key}`, label: spec.label ?? nice(key), changed: false, from: undefined, locked: false, goal: undefined, held: undefined, pinned: null });
  }

  // The object the value is on, and its name there: 'rain.fog' is `fog` on `rain`.
  at() {
    let o = this.group.target;
    if (typeof o === 'function') { try { o = o(); } catch { o = null; } }
    const path = String(this.key).split('.');
    for (let i = 0; i < path.length - 1 && o != null; i++) o = o[path[i]];
    return o == null ? null : [o, path[path.length - 1]];
  }

  read() {
    if (this.spec.get) return this.spec.get();
    const a = this.at();
    return a ? a[0][a[1]] : undefined;
  }

  // Put there, whatever it is on. A list or a vector is filled in rather than replaced, so everything already holding it sees the change.
  write(v, quiet) {
    if (this.locked) this.goal = copy(v);
    if (this.spec.set) this.spec.set(v);
    else {
      const a = this.at();
      if (!a) return;
      const [o, k] = a, now = this.pinned ? this.held : o[k];
      if (isList(now) && isList(v)) for (let i = 0; i < now.length; i++) now[i] = v[i];
      else if (partsOf(now) && v && typeof v === 'object') for (const p of partsOf(now)) now[p] = v[p];
      else if (this.pinned) this.held = v;
      else o[k] = v;
    }
    if (!quiet) for (const f of [this.spec.on, this.group.opts.on]) if (f) f(v, this);
  }

  // By hand. What it was before the first time is remembered, to go back to.
  edit(v) {
    const was = copy(this.read());
    if (!this.spec.own && !this.changed) { if (!this.locked) this.from = was; this.changed = true; }
    if (this.settle === undefined) this.was = was;
    this.write(v);
    this.want = copy(v);
    this.settle = this.locked || this.spec.own || this.spec.hold === false ? undefined : 20;
    this.t.changedAt();
  }

  // A value that is only how things stand just now (keep: false) counts as changed only while it is held.
  get isChanged() { return this.spec.own ? !!this.spec.own.changed() : this.locked || (this.changed && this.group.opts.keep && !same(this.read(), this.from)); }

  reset() {
    this.settle = undefined;
    if (this.spec.own) this.spec.own.clear();
    else {
      const back = this.group.opts.keep && this.changed;
      this.lock(false);
      if (back) this.write(this.from);
      this.changed = false; this.from = undefined;
    }
    this.t.changedAt();
  }

  // Held where it is, whatever the game does to it. Where it can be, the property itself is made to refuse; otherwise it is put back each
  // frame (see tick).
  lock(on) {
    if (this.spec.own || on === this.locked) return;
    if (on) {
      this.goal = copy(this.read());
      if (!this.changed) { this.from = copy(this.goal); this.changed = true; }
      this.locked = true;
      this.pin();
    } else { this.locked = false; this.unpin(); }
    this.t.changedAt();
  }

  pin() {
    const a = this.spec.get ? null : this.at();
    if (!a || ArrayBuffer.isView(a[0])) return;
    const [o, k] = a, d = Object.getOwnPropertyDescriptor(o, k);
    if (!d || !('value' in d) || !d.configurable) return;
    this.held = d.value;
    Object.defineProperty(o, k, { configurable: true, enumerable: d.enumerable, get: () => this.held, set: () => {} });
    this.pinned = [o, k];
  }

  unpin() {
    if (!this.pinned) return;
    const [o, k] = this.pinned, d = Object.getOwnPropertyDescriptor(o, k);
    if (d && d.get) Object.defineProperty(o, k, { configurable: true, enumerable: d.enumerable, writable: true, value: this.held });
    this.pinned = null;
  }

  tick() {
    if (this.settle !== undefined) {
      const now = this.read();
      // Put straight back by the game: it is worked out afresh every frame, so holding it is the only way to change it.
      if (!same(this.want, this.was) && apart(now, this.was) < apart(now, this.want)) { this.settle = undefined; this.lock(true); this.write(this.want); } else if (--this.settle <= 0) this.settle = undefined;
    }
    if (!this.locked) return;
    const a = this.spec.get ? null : this.at();
    if (!a && !this.spec.get) return;
    // Not the object it was (a new game, say): held on the new one instead.
    if (this.pinned && this.pinned[0] !== a[0]) { this.unpin(); this.pin(); }
    if (!same(this.read(), this.goal)) this.write(this.goal, true);
  }

  get busy() { return this.settle !== undefined || this.locked; }

  // Whether there is any use for it just now.
  get here() { const w = this.group.opts.when; return !w || !!w(); }
}

// --- Controls ------------------------------------------------------------------------------------------------------------------------
// Each is given its row and returns { el, show(value) }. Add to these to make a new kind: Tinker.controls.curve = (row) => ({ el, show }).

// Drag for a number. `at(event, start)` says where the pointer puts it; Ctrl-click or double-click types it in.
function dragger(box, row, { get, set, at }) {
  const t = row.t, start = () => t.mark(row);
  let from = null, first = { at: -1e9 };
  box.addEventListener('pointerdown', (e) => {
    if (e.button || box.querySelector('input')) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) { type(); return; }
    if (e.timeStamp - first.at > 500) first = { at: e.timeStamp, steps: t.undo.length };
    start();
    box.setPointerCapture(e.pointerId);
    from = { x: e.clientX, v: get(), moved: false };
  });
  box.addEventListener('pointermove', (e) => { if (from && (from.moved || Math.abs(e.clientX - from.x) > 1)) { from.moved = true; set(at(e, from)); } });
  const up = (e) => { if (from && !from.moved && e.type === 'pointerup' && box.dataset.jump) set(at(e, from)); from = null; };
  box.addEventListener('pointerup', up);
  box.addEventListener('pointercancel', up);
  // The two clicks of a double-click were not meant as clicks: undone first.
  box.addEventListener('dblclick', () => { while (t.undo.length > first.steps) t.undoLast(); type(); });
  function type() {
    if (box.querySelector('input')) return;
    const i = el('input');
    i.value = +(get() ?? 0).toPrecision(6);
    let done = false;
    const end = (ok) => { if (done) return; done = true; const v = parseFloat(i.value); i.remove(); if (ok && Number.isFinite(v)) { start(); set(v, true); } };
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); end(e.key === 'Enter'); } });
    i.addEventListener('blur', () => end(true));
    box.appendChild(i);
    i.focus(); i.select();
  }
}

const snap = (v, step) => (step ? Math.round(v / step) * step : +v.toPrecision(4));

function colourParts(v) {
  if (isRGB(v)) return [v.r, v.g, v.b];
  if (isList(v)) return [...v];
  const s = String(v).trim();
  if (s[0] === '#') { const h = s.length < 6 ? [...s.slice(1)].map((c) => c + c).join('') : s.slice(1); return [0, 2, 4, 6].filter((i) => i < h.length).map((i) => parseInt(h.slice(i, i + 2), 16) / 255); }
  const n = (s.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
  return [n[0] / 255, n[1] / 255, n[2] / 255, ...(n.length > 3 ? [n[3]] : [])];
}
const hex2 = (x) => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0');
// Back into the form it came in.
function colourLike(was, p) {
  if (isRGB(was)) return { r: p[0], g: p[1], b: p[2] };
  if (isList(was)) return p.slice(0, was.length);
  if (p.length > 3 && p[3] < 1) return `rgba(${p.slice(0, 3).map((x) => Math.round(clamp(x, 0, 1) * 255)).join(', ')}, ${+p[3].toFixed(2)})`;
  return `#${p.slice(0, 3).map(hex2).join('')}`;
}

const boxes = (n, row, { get, set, step, names = '' }) => {
  const wrap = el('div', 'many'), cells = [];
  for (let i = 0; i < n; i++) {
    const c = el('div', 'num'), txt = el('span');
    c.append(txt);
    if (names[i]) c.dataset.n = names[i];
    dragger(c, row, {
      get: () => get()[i],
      set: (v, typed) => { const a = get().slice(); a[i] = typed ? v : snap(v, step); set(a); },
      at: (e, f) => f.v + (e.clientX - f.x) * (e.shiftKey ? .1 : 1) * (step || Math.max(.002, Math.abs(f.v) * .01)),
    });
    wrap.append(c); cells.push(txt);
  }
  return { el: wrap, show: (a) => cells.forEach((c, i) => { const s = num(a[i]); if (c.textContent !== s) c.textContent = s; }) };
};

const controls = {
  number(row) {
    const s = row.spec, box = el('div', 'num slide'), fill = el('i'), txt = el('span');
    box.dataset.jump = 1;
    box.append(fill, txt);
    dragger(box, row, {
      get: () => row.read(),
      set: (v, typed) => { if (typed) { if (v > s.max) s.max = v; if (v < s.min) s.min = v; } row.edit(typed ? v : clamp(snap(v, s.step), s.min, s.max)); },
      at: (e, f) => {
        const r = box.getBoundingClientRect();
        return e.shiftKey ? f.v + (e.clientX - f.x) / r.width * (s.max - s.min) * .1 : s.min + (e.clientX - r.left) / r.width * (s.max - s.min);
      },
    });
    return { el: box, show(v) {
      if (s.loose && isNum(v) && (v > s.max || v < s.min)) { const [a, b] = rangeFor(v); s.min = Math.min(s.min, a); s.max = Math.max(s.max, b); }
      txt.textContent = num(v);
      fill.style.left = `${clamp((v - s.min) / (s.max - s.min || 1), 0, 1) * 100}%`;
    } };
  },
  check(row) {
    const b = el('button', 'check');
    b.addEventListener('click', () => { row.t.mark(row); row.edit(!row.read()); });
    return { el: b, show: (v) => b.classList.toggle('on', !!v) };
  },
  select(row) {
    const s = el('select'), opts = row.spec.options;
    opts.forEach(([name], i) => { const o = el('option', '', name); o.value = i; s.append(o); });
    s.addEventListener('change', () => { row.t.mark(row); row.edit(opts[+s.value][1]); s.blur(); });
    return { el: s, show: (v) => { const i = opts.findIndex(([, o]) => same(o, v)); if (+s.value !== i || s.selectedIndex < 0) s.value = i; } };
  },
  // A row of buttons, one for each thing it can be set to.
  choice(row) {
    const wrap = el('div', 'many wrap');
    for (const [name, v] of row.spec.options) { const b = el('button', 'btn', name); b.addEventListener('click', () => row.spec.set(v)); wrap.append(b); }
    return { el: wrap, show() {} };
  },
  button(row) {
    const b = el('button', 'btn', row.label);
    b.addEventListener('click', () => { const a = row.at(), f = row.spec.set || (a && a[0][a[1]]); if (f) f.call(a ? a[0] : null); });
    return { el: b, show() {}, wide: true };
  },
  text(row) {
    const i = el('input');
    i.addEventListener('focus', () => row.t.mark(row));
    i.addEventListener('input', () => row.edit(i.value));
    return { el: i, show: (v) => { if (!i.matches(':focus')) i.value = v ?? ''; } };
  },
  read() {
    const s = el('span', 'read');
    return { el: s, show: (v) => { s.textContent = say(v); } };
  },
  vector(row) {
    const n = (partsOf(row.read()) || [...(row.read() || [0, 0, 0])]).length;
    const get = () => { const v = row.read(), p = partsOf(v); return p ? p.map((k) => v[k]) : [...(v || [])]; };
    const set = (a) => { const p = partsOf(row.read()); row.edit(p ? Object.fromEntries(p.map((k, i) => [k, a[i]])) : a); };
    const b = boxes(n, row, { get, set, step: row.spec.step, names: row.spec.names });
    return { el: b.el, show: () => b.show(get()) };
  },
  // A swatch to pick from, and its parts to drag. Light goes past 1, so picking keeps how bright it was.
  color(row) {
    const get = () => colourParts(row.read() ?? '#000'), set = (p) => row.edit(colourLike(row.read(), p));
    const n = Math.min(4, get().length), b = boxes(n, row, { get, set, step: .005 }), sw = el('input', 'swatch');
    sw.type = 'color';
    sw.addEventListener('pointerdown', () => row.t.mark(row));
    sw.addEventListener('input', () => { const c = row.read(); if (c?.isColor) { row.edit(copy(c.clone().set(sw.value))); return; } const was = get(), k = Math.max(1, was[0], was[1], was[2]), p = colourParts(sw.value); set([p[0] * k, p[1] * k, p[2] * k, ...was.slice(3)]); });
    b.el.prepend(sw);
    return { el: b.el, show() { const p = get(), k = Math.max(1, p[0], p[1], p[2]); b.show(p); const c = row.read(), h = c?.isColor ? `#${c.getHexString()}` : `#${p.slice(0, 3).map((x) => hex2(x / k)).join('')}`; if (sw.value !== h && !sw.matches(':focus')) sw.value = h; } };
  },
  // How a number has been going lately.
  plot(row) {
    const c = el('canvas', 'plot'), past = [];
    c.width = 160; c.height = 34;
    return { el: c, show(v) {
      past.push(+v || 0); if (past.length > 80) past.shift();
      const x = c.getContext('2d'), top = Math.max(row.spec.max || 0, ...past) || 1;
      x.clearRect(0, 0, 160, 34); x.beginPath(); x.strokeStyle = '#9c9c9b';
      past.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](i * 2, 33 - p / top * 31)); x.stroke();
      x.fillStyle = '#fff'; x.font = '11px monospace'; x.fillText(num(Math.round(v * 10) / 10), 4, 12);
    } };
  },
};

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.win { position: fixed; z-index: 2147483000; display: none; flex-direction: column; min-width: 260px; max-width: 96vw; max-height: 96vh; overflow: hidden; resize: both; outline: 0;
  background: rgba(15,15,15,.94); border: 1px solid rgba(110,110,128,.5); color: #fff; font: 12px/1.35 Consolas, "DejaVu Sans Mono", Menlo, monospace; user-select: none; }
.win.on { display: flex; }
.win.shut { resize: none; height: auto !important; }
.win.shut > :not(.title) { display: none; }
.title { flex: none; display: flex; gap: 6px; padding: 3px 6px; background: #294a7a; cursor: move; }
.title b { font-weight: 400; flex: 1; }
.title .arrow { cursor: pointer; width: 12px; }
.bar { flex: none; display: flex; gap: 4px; padding: 6px; }
.bar input, .bar select { flex: 1; min-width: 40px; }
.sets { padding-bottom: 0; }
.bar button:disabled { opacity: .4; pointer-events: none; }
.body { flex: 1; overflow-y: auto; padding: 0 6px 6px; scrollbar-width: thin; scrollbar-color: #4f4f4f #050505; }
.foot { flex: none; padding: 2px 6px 4px; color: #a0a0a0; min-height: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.foot:empty { display: none; }
button, input, select { font: inherit; color: #fff; border: 0; border-radius: 0; outline: 0; margin: 0; }
input, select, .num { height: 19px; padding: 2px 5px; background: rgba(41,74,122,.54); }
input:focus, select:focus { background: rgba(66,150,250,.4); }
select option { background: #141414; }
.btn, .bar button { padding: 2px 7px; background: rgba(66,150,250,.4); cursor: pointer; white-space: nowrap; }
.btn:hover, .bar button:hover { background: #4296fa; }
.btn:active, .bar button:active, .bar button.on { background: #0f87fa; }
.group { margin-top: 3px; }
.group .group { margin-left: 10px; }
.head { padding: 3px 5px; background: rgba(66,150,250,.31); cursor: pointer; }
.group .group > .head { background: none; padding: 2px 3px; }
.head:hover, .group .group > .head:hover { background: rgba(66,150,250,.6); }
.head::before, .arrow::before { content: '\\25b6'; display: inline-block; width: 14px; font-size: 9px; }
.open > .head::before, .win:not(.shut) .arrow::before { content: '\\25bc'; }
.rows { padding: 3px 0 3px 4px; }
.row { display: grid; grid-template-columns: minmax(0, 58%) minmax(0, 1fr) 15px 15px; gap: 6px; align-items: center; margin: 3px 0; }
.row > select, .row > input { width: 100%; }
.row label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row.wide { display: inline-block; margin: 2px 4px 2px 0; }
.row.wide > label, .row.wide > .lock, .row.wide > .back { display: none; }
.num { position: relative; overflow: hidden; text-align: center; cursor: ew-resize; touch-action: none; }
.num span { position: relative; pointer-events: none; }
.num:hover { background: rgba(66,150,250,.4); }
.num input { position: absolute; inset: 0; width: 100%; text-align: center; background: #16304f; }
.num i { position: absolute; top: 2px; bottom: 2px; width: 9px; margin-left: -4px; background: #3d85e0; pointer-events: none; }
.slide { padding: 2px 6px; }
.many { display: flex; gap: 3px; }
.many.wrap { flex-wrap: wrap; }
.many .num { flex: 1; min-width: 0; padding: 2px 1px; }
.swatch { flex: none; width: 21px; padding: 0; background: none; cursor: pointer; }
.swatch::-webkit-color-swatch-wrapper { padding: 1px; }
.swatch::-webkit-color-swatch { border: 1px solid rgba(110,110,128,.5); border-radius: 0; }
.check { width: 19px; height: 19px; background: rgba(41,74,122,.54); position: relative; cursor: pointer; }
.check:hover { background: rgba(66,150,250,.4); }
.check.on::after { content: ''; position: absolute; left: 6px; top: 2px; width: 6px; height: 11px; border: solid #4296fa; border-width: 0 2px 2px 0; transform: rotate(40deg); }
.read { color: #b8b8b8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.plot { width: 100%; height: 34px; background: rgba(41,74,122,.54); }
.lock, .back { width: 15px; height: 15px; padding: 0; background: none; color: #6a6a6a; cursor: pointer; font-size: 11px; line-height: 15px; text-align: center; }
.lock { opacity: .35; }
.row:hover .lock, .lock.on { opacity: 1; }
.lock.on { color: #ffb84a; }
.lock:hover, .back:hover { color: #fff; }
.back { visibility: hidden; }
.changed > .back { visibility: visible; color: #4296fa; }
.changed > label { color: #9cc8ff; }
`;

const NOTHING = { values: {}, plugins: {} };

export class Tinker {
  // presets: ones that come with the game, by name, each as Copy gives it. base and rebase: when the game's own values have moved, a higher
  // number, and rebase(saved) to put what was kept from before in order (once).
  constructor({ id = 'tinker', title = 'Tinker', store, raf, presets = {}, base = 1, rebase } = {}) {
    Object.assign(this, { id, title, builtIn: presets, groups: new Map(), plugins: [], open: false, undo: [], frame: 0, waiting: new Map(), onToggle: null });
    this.store = store !== undefined ? store : globalThis.localStorage;
    this.raf = raf || globalThis.requestAnimationFrame?.bind(globalThis) || (() => {});
    this.saved = { values: {}, plugins: {}, presets: {}, preset: '', ui: {} };
    try { Object.assign(this.saved, JSON.parse(this.store.getItem(`tinker:${id}`) || '{}')); } catch { /* nothing kept, or no storage */ }
    if ((this.saved.base ?? 1) < base) { if (rebase) rebase(this.saved); this.saved.base = base; this.save(); }
  }

  // True if there is anything kept from last time to put back, without having to make one of these to find out.
  static hasKept(id) {
    try { const s = JSON.parse(localStorage.getItem(`tinker:${id}`) || '{}'); return Object.keys(s.values || {}).length + Object.keys(s.plugins || {}).length > 0; } catch { return false; }
  }

  // --- What there is to change -----------------------------------------------------------------------
  // Values to change: `path` is where they go ('World/Fog'), `target` the object they are on (or a function giving it, for one that is
  // made later, or made again), `spec` which of them and as what. No spec: all of them. More can be added to the same path, from anywhere.
  // opts: keep (put back next time, on unless said; false for how things stand just now, like health or the weather), saved (the game
  // keeps it itself), src (where they
  // live, for Copy), when() (only there while this says so, and let go of when it does not), on(value, row), skip and only (names), arrays ('color': three numbers are a colour), lazy(t) (add them when first opened).
  add(path, target, spec, opts = {}) {
    const group = { path, target, opts: { keep: true, ...opts } };
    this.home(path);
    if (opts.lazy) this.home(path).fill = opts.lazy;
    else if (spec) for (const key of Object.keys(spec)) this.addRow(group, key, spec[key]);
    else this.scan(group);
    this.dirty = true;
    return this;
  }

  home(path) { let h = this.groups.get(path); if (!h) this.groups.set(path, h = { path, rows: [] }); return h; }

  addRow(group, key, spec) {
    const a = spec && spec.get ? null : new Row(this, group, key, {}).at();
    let value;
    try { value = spec && spec.get ? spec.get() : a ? a[0][a[1]] : undefined; } catch { value = undefined; }
    const s = specFor(spec, value, key, group.opts);
    if (!s) return;
    const row = new Row(this, group, key, s), rows = this.home(group.path).rows, old = rows.findIndex((r) => r.key === key);
    if (old >= 0) { rows[old].unpin(); this.waiting.delete(rows[old]); rows[old] = row; } else rows.push(row);
    if (group.opts.keep && !s.own && this.saved.values[row.id]) { this.waiting.set(row, this.saved.values[row.id]); this.wake(); }
  }

  // Everything in an object: a control for each value that can have one, and a group inside this one for each plain object.
  scan({ path, target, opts }, depth = 0) {
    const o = typeof target === 'function' ? target() : target;
    if (!o) return;
    const not = (key) => (opts.skip && (opts.skip.test ? opts.skip.test(key) : opts.skip.includes(key))) || (!depth && opts.only && !opts.only.includes(key));
    for (const key of Object.keys(o)) {
      const v = o[key];
      if (key[0] === '_' || v == null || not(key)) continue;
      if (specFor(true, v, key, opts)) this.addRow({ path, target, opts }, key, true);
      else if (depth < 3 && (isPlain(v) || (Array.isArray(v) && v.length <= 16))) {
        this.scan({ path: `${path}/${nice(key)}`, target: typeof target === 'function' ? () => target()?.[key] : v, opts: { ...opts, src: opts.src && `${opts.src}.${key}` } }, depth + 1);
      }
    }
  }

  // Gone, and everything under it.
  remove(path) {
    for (const [p, h] of this.groups) if (p === path || p.startsWith(`${path}/`)) { this.drop(h); this.groups.delete(p); }
    this.dirty = true;
  }
  clear(path) { const h = this.groups.get(path); if (h) { this.drop(h); h.rows = []; this.dirty = true; } }
  drop(h) { for (const r of h.rows) { r.unpin(); this.waiting.delete(r); } }

  // A plug-in: { name, install(t), changes(), reset(), bypass(on), save(), load(data), toggled(open) }, all but the first two optional.
  use(plugin) {
    this.plugins.push(plugin);
    plugin.install(this);
    if (plugin.load && this.saved.plugins[plugin.name]) plugin.load(this.saved.plugins[plugin.name]);
    this.dirty = true;
    return this;
  }

  // --- What has been changed ---------------------------------------------------------------------------
  allRows() { return [...this.groups.values()].flatMap((h) => h.rows); }
  changedRows() { return this.allRows().filter((r) => !r.spec.own && r.isChanged); }
  get count() { return this.changedRows().length + this.plugins.reduce((n, p) => n + (p.changes ? p.changes().length : 0), 0); }

  // Before a drag, a tick or a pick: what it was, for undo.
  mark(row) {
    const v = copy(row.read()), was = row.isChanged, locked = row.locked;
    this.did(() => { if (!was) row.reset(); else { row.edit(v); row.lock(locked); } });
  }
  did(back) { this.undo.push(back); if (this.undo.length > 100) this.undo.shift(); }
  undoLast() { const f = this.undo.pop(); if (f) f(); }

  // Everything as it was, for as long as it is on, to see the difference.
  before(on) {
    if (on === !!this.past) return;
    if (on) this.past = this.changedRows().map((r) => [r, copy(r.read()), copy(r.from)]);
    for (const [r, now, from] of this.past) r.write(on ? from : now);
    for (const p of this.plugins) if (p.bypass) p.bypass(on);
    if (!on) this.past = null;
  }

  // What has been changed, as text: from what, to what, and where it lives. The last line is for Tinker, to paste back in.
  report() {
    const by = new Map(), put = (src, line) => by.set(src, [...(by.get(src) || []), line]);
    for (const r of this.changedRows()) put(r.group.opts.src || r.group.path, `${r.key}: ${say(r.from)} -> ${say(r.locked ? r.goal : r.read())}${r.locked ? ' (locked)' : ''}`);
    for (const p of this.plugins) for (const c of p.changes ? p.changes() : []) put(c.src, c.line);
    if (!by.size) return '';
    return `${[...by].map(([src, lines]) => `${src}\n${lines.map((l) => `  ${l}`).join('\n')}`).join('\n\n')}\n\ntinker:${JSON.stringify(this.snapshot())}`;
  }
  paste(text) {
    const m = String(text).match(/tinker:(\{.*\})\s*$/);
    if (!m) return false;
    try { this.putOn(JSON.parse(m[1]), ''); } catch { return false; }
    return true;
  }

  // --- Kept, and presets ---------------------------------------------------------------------------------
  // Everything changed, as it stands. Things kept for something that is not there just now go along with it.
  snapshot() {
    const values = { ...this.saved.values };
    for (const r of this.allRows()) {
      if (r.spec.own || this.waiting.has(r)) continue;
      if (r.isChanged) values[r.id] = { from: copy(r.from), to: copy(r.locked ? r.goal : r.read()), ...(r.locked && { lock: true }) }; else delete values[r.id];
    }
    return { values, plugins: Object.fromEntries(this.plugins.filter((p) => p.save).map((p) => [p.name, p.save()]).filter(([, d]) => d && Object.keys(d).length)) };
  }

  // One set of changes for another. Undo brings back what was on.
  putOn(snap, preset) {
    const was = this.snapshot(), had = this.saved.preset;
    this.swap(snap, preset);
    this.did(() => this.swap(was, had));
  }
  swap(snap, preset) {
    snap = JSON.parse(JSON.stringify({ ...NOTHING, ...snap }));
    for (const r of this.allRows()) if (!r.spec.own && (r.locked || r.isChanged)) r.reset();
    for (const p of this.plugins) if (p.reset) p.reset();
    Object.assign(this.saved, { values: snap.values, plugins: snap.plugins, preset });
    for (const r of this.allRows()) if (!r.spec.own && snap.values[r.id]) this.waiting.set(r, snap.values[r.id]);
    for (const p of this.plugins) if (p.load && snap.plugins[p.name]) p.load(snap.plugins[p.name]);
    this.changedAt();
  }

  preset(name) { return this.saved.presets[name] || this.builtIn[name]; }
  loadPreset(name) { const p = this.preset(name); this.putOn(p || NOTHING, p ? name : ''); }
  savePreset(name) { if (!name || this.builtIn[name]) { this.note('That name is taken'); return; } this.saved.presets[name] = this.snapshot(); this.saved.preset = name; this.changedAt(); }
  deletePreset(name) {
    const p = this.saved.presets[name];
    if (!p) return;
    delete this.saved.presets[name]; this.saved.preset = '';
    this.did(() => { this.saved.presets[name] = p; this.saved.preset = name; this.changedAt(); });
    this.changedAt();
  }
  revert() { this.loadPreset(this.saved.preset); }
  resetAll() { this.loadPreset(''); }

  // Whether anything is different from the preset that is on.
  get edited() {
    const gist = (s) => JSON.stringify([Object.entries(s.values).map(([k, v]) => [k, v.to, !!v.lock]).sort(), s.plugins]);
    return gist(this.snapshot()) !== gist(this.preset(this.saved.preset) || NOTHING);
  }

  // Kept for next time, a moment after the last change.
  changedAt() { this.saveIn = 20; this.wake(); }
  save() {
    const now = this.snapshot(), live = new Set(this.allRows().filter((r) => !r.group.opts.keep).map((r) => r.id));
    this.saved.values = Object.fromEntries(Object.entries(now.values).filter(([id]) => !live.has(id)));
    this.saved.plugins = now.plugins;
    try { this.store?.setItem(`tinker:${this.id}`, JSON.stringify(this.saved)); } catch { /* no room, or no storage */ }
    if (this.pick) this.presets();
  }

  // Put back what was kept, once there is something to put it on. If the game itself now has that value, there is nothing to do.
  restore(row, k) {
    const now = row.read();
    if (now === undefined) return;
    this.waiting.delete(row);
    const there = same(now, k.to), own = row.group.opts.saved;   // `saved`: the game keeps this itself, so it is there already
    if (there && !k.lock && !own) { delete this.saved.values[row.id]; return; }
    row.from = copy(there && own ? k.from : now); row.changed = true;
    row.write(k.to);
    if (k.lock) row.lock(true);
  }

  // --- Each frame, while there is any need ---------------------------------------------------------------
  wake() { if (!this.awake) { this.awake = true; this.raf(() => this.loop()); } }
  loop() {
    this.awake = false;
    this.tick();
    if (this.open || this.waiting.size || this.saveIn > 0 || this.allRows().some((r) => r.busy)) this.wake();
  }

  tick() {
    this.frame++;
    for (const [r, k] of [...this.waiting]) this.restore(r, k);
    if (!this.past) for (const h of this.groups.values()) for (const r of h.rows) if (r.busy) { if (r.locked && !r.group.opts.keep && !r.here) r.lock(false); r.tick(); }
    if (this.saveIn > 0 && --this.saveIn === 0) this.save();
    if (this.open && this.frame % 4 === 0) this.show();
  }

  // --- On screen ---------------------------------------------------------------------------------------------
  toggle(on = !this.open) {
    if (on === this.open) return;
    this.open = on;
    if (on) this.build();
    this.win?.classList.toggle('on', on);
    if (on) { this.layout(); this.wake(); }
    for (const p of this.plugins) if (p.toggled) p.toggled(on);
    if (this.onToggle) this.onToggle(on);
  }

  note(text) { if (!this.foot) return; this.foot.textContent = text; clearTimeout(this.noteT); this.noteT = setTimeout(() => { this.foot.textContent = ''; }, 5000); }
  typing() { return !!this.root?.activeElement?.matches('input:not([type=color])'); }

  build() {
    if (this.win) return;
    const host = this.host = el('div'), ui = this.saved.ui;
    this.root = host.attachShadow({ mode: 'open' });
    const style = el('style'), win = this.win = el('div', 'win');
    style.textContent = CSS;
    win.tabIndex = -1;
    Object.assign(win.style, { left: `${ui.x ?? 20}px`, top: `${ui.y ?? 20}px`, width: `${ui.w ?? 380}px`, height: `${ui.h ?? 560}px` });
    const bar = el('div', 'title'), arrow = el('span', 'arrow'), tools = el('div', 'bar'), find = this.find = el('input');
    bar.append(arrow, el('b', '', this.title));
    find.placeholder = 'Filter';
    const btn = (name, f) => { const b = el('button', '', name); if (f) b.addEventListener('click', f); tools.append(b); return b; };
    tools.append(find);
    this.only = btn('0 changed', () => { this.only.classList.toggle('on'); this.layout(); });
    const hold = btn('Before');
    hold.addEventListener('pointerdown', (e) => { hold.setPointerCapture(e.pointerId); this.before(true); });
    for (const k of ['pointerup', 'pointercancel']) hold.addEventListener(k, () => this.before(false));
    btn('Copy', () => { const s = this.report(); if (!s) { this.note('Nothing changed'); return; } navigator.clipboard.writeText(s).then(() => this.note(`Copied ${this.count}`), () => this.note('Could not copy')); });
    // Presets. The first is the game as it is.
    const sets = el('div', 'bar sets'), name = el('input');
    this.pick = el('select');
    name.placeholder = 'Name'; name.style.display = 'none';
    const ask = (on) => { name.style.display = on ? '' : 'none'; this.pick.style.display = on ? 'none' : ''; if (on) { name.value = ''; name.focus(); } };
    const act = (label, f) => { const b = el('button', '', label); b.addEventListener('click', () => { f(); this.presets(); }); sets.append(b); return b; };
    sets.append(this.pick, name);
    this.pick.addEventListener('change', () => { this.loadPreset(this.pick.value); this.pick.blur(); this.presets(); });
    name.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== 'Escape') return; e.stopPropagation(); if (e.key === 'Enter') this.savePreset(name.value.trim()); ask(false); this.presets(); });
    name.addEventListener('blur', () => ask(false));
    act('Save', () => { if (this.saved.presets[this.saved.preset]) this.savePreset(this.saved.preset); else ask(true); });
    act('Save as', () => ask(true));
    this.undoEdits = act('Revert', () => this.revert());
    this.bin = act('Delete', () => this.deletePreset(this.saved.preset));
    this.body = el('div', 'body');
    this.foot = el('div', 'foot');
    win.append(bar, sets, tools, this.body, this.foot);
    this.root.append(style, win);
    document.body.append(host);

    arrow.addEventListener('click', () => { win.classList.toggle('shut'); this.keepUI(); });
    if (ui.shut) win.classList.add('shut');
    bar.addEventListener('pointerdown', (e) => {
      if (e.target === arrow) return;
      const r = win.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      bar.setPointerCapture(e.pointerId);
      const move = (m) => { win.style.left = `${clamp(m.clientX - dx, 60 - r.width, innerWidth - 40)}px`; win.style.top = `${clamp(m.clientY - dy, 0, innerHeight - 24)}px`; };
      const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); this.keepUI(); };
      bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up);
    });
    new ResizeObserver(() => { if (this.open) this.keepUI(); }).observe(win);
    find.addEventListener('input', () => this.layout());
    // What is done in here stays in here: no clicks through to the game, and no keys either while something is being typed (function keys
    // aside, which are likely what opens and shuts this).
    for (const k of ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'wheel', 'contextmenu']) host.addEventListener(k, (e) => e.stopPropagation());
    for (const k of ['keydown', 'keyup', 'keypress']) {
      host.addEventListener(k, (e) => {
        if (k === 'keydown' && (e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !this.typing()) { e.preventDefault(); e.stopPropagation(); this.undoLast(); }
        else if (this.typing() && !/^F\d+$/.test(e.key)) e.stopPropagation();
      });
    }
    win.addEventListener('paste', (e) => { if (!this.typing() && this.paste(e.clipboardData.getData('text'))) { this.note('Pasted'); this.presets(); } });
    this.presets();
    // Back in the game: nothing in here keeps the keyboard.
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) this.root.activeElement?.blur(); });
  }

  presets() {
    const { presets, preset } = this.saved, edited = this.edited;
    this.pick.textContent = '';
    for (const n of ['', ...Object.keys(this.builtIn), ...Object.keys(presets).sort()]) { const o = el('option', '', (n || 'Default') + (n === preset && edited ? ' *' : '')); o.value = n; this.pick.append(o); }
    this.pick.value = preset;
    this.undoEdits.disabled = !edited;
    this.bin.disabled = !presets[preset];
  }

  keepUI() {
    const r = this.win.getBoundingClientRect(), ui = this.saved.ui, shut = this.win.classList.contains('shut');
    if (!r.width) return;
    Object.assign(ui, { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), shut });
    if (!shut) ui.h = Math.round(r.height);
    this.changedAt();
  }

  isOpen(path) { return (this.saved.ui.open || []).includes(path); }

  // The tree of groups, or with a filter (or only what has been changed) just the ones with something to show, all of them open.
  layout() {
    if (!this.win) return;
    this.dirty = false;
    const q = this.find.value.trim().toLowerCase(), only = this.only.classList.contains('on'), sift = !!q || only;
    const words = q.split(/\s+/), hit = (g, r) => r.here && (!only || r.isChanged) && words.every((w) => `${g.path} ${r.label}`.toLowerCase().includes(w));
    if (sift) for (const g of this.groups.values()) this.fill(g);
    const keep = this.body.scrollTop;
    this.body.textContent = '';
    const nodes = new Map();
    const node = (path) => {
      if (nodes.has(path)) return nodes.get(path);
      const cut = path.lastIndexOf('/'), up = cut < 0 ? null : node(path.slice(0, cut));
      const box = el('div', 'group'), head = el('div', 'head', path.slice(cut + 1)), inner = el('div', 'rows'), open = sift || this.isOpen(path);
      const n = { box, inner, path, open };
      box.classList.toggle('open', open);
      box.append(head);
      if (open) box.append(inner);
      head.addEventListener('click', () => {
        const list = new Set(this.saved.ui.open || []);
        if (list.has(path)) list.delete(path); else list.add(path);
        this.saved.ui.open = [...list];
        this.changedAt(); this.layout();
      });
      (up ? up.inner : this.body).append(box);
      nodes.set(path, n);
      return n;
    };
    this.live = [];
    for (const g of [...this.groups.values()]) {
      if (sift ? !g.rows.some((r) => hit(g, r)) : !g.fill && !g.rows.some((r) => r.here)) continue;
      const n = node(g.path);
      if (!n.open || !this.shownAll(g.path, sift)) continue;
      this.fill(g);
      const rows = el('div');
      for (const r of g.rows) if (sift ? hit(g, r) : r.here) { if (!r.view) this.draw(r); rows.append(r.view.box); this.live.push(r); }
      n.inner.prepend(rows);
    }
    this.body.scrollTop = keep;
    this.show();
  }

  shownAll(path, sift) { if (sift) return true; const p = path.split('/'); return p.every((_, i) => this.isOpen(p.slice(0, i + 1).join('/'))); }
  fill(g) { if (g.fill) { const f = g.fill; g.fill = null; f(this); } }

  draw(r) {
    const c = (controls[r.spec.kind] || controls.read)(r), box = el('div', `row${c.wide ? ' wide' : ''}`), lab = el('label', '', r.label), lock = el('button', 'lock', '\u25cf'), back = el('button', 'back', '\u21ba');
    lock.title = 'Lock'; back.title = 'Reset'; lab.title = r.label;
    if (r.spec.own || r.spec.hold === false || ['read', 'plot', 'choice', 'button'].includes(r.spec.kind)) lock.style.visibility = 'hidden';
    lock.addEventListener('click', () => { this.mark(r); r.lock(!r.locked); });
    back.addEventListener('click', () => { this.mark(r); r.reset(); });
    box.append(c.el, lab, lock, back);
    r.view = { box, lock, show: c.show };
  }

  show() {
    if (this.dirty) { this.layout(); return; }
    this.only.textContent = `${this.count} changed`;
    for (const r of this.live || []) {
      const v = r.spec.kind === 'button' || r.spec.kind === 'choice' ? null : r.read();
      if (v !== undefined && v !== null) r.view.show(v);
      r.view.box.classList.toggle('changed', r.isChanged);
      r.view.lock.classList.toggle('on', r.locked);
    }
  }
}
Tinker.controls = controls;
