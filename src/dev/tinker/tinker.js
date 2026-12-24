// Tinker: an overlay for adjusting a running game by hand. No dependencies, and it knows nothing about the game.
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
function dragger(box, row, { get, set, at, field = box, click }) {
  const t = row.t, start = () => t.mark(row);
  let from = null, first = { at: -1e9 };
  box.addEventListener('pointerdown', (e) => {
    if (e.button || field.querySelector('input')) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) { type(); return; }
    if (e.timeStamp - first.at > 500) first = { at: e.timeStamp, steps: t.undo.length };
    start();
    box.setPointerCapture(e.pointerId);
    from = { x: e.clientX, v: get(), moved: false };
  });
  box.addEventListener('pointermove', (e) => { if (from && (from.moved || Math.abs(e.clientX - from.x) > 1)) { from.moved = true; set(at(e, from)); } });
  const up = (e) => { const still = from && !from.moved && e.type === 'pointerup'; from = null; if (still && click) click(e, type); };
  box.addEventListener('pointerup', up);
  box.addEventListener('pointercancel', up);
  // The two clicks of a double-click were not meant as clicks: undone first.
  box.addEventListener('dblclick', () => { while (t.undo.length > first.steps) t.undoLast(); type(); });
  function type() {
    if (field.querySelector('input')) return;
    const i = el('input');
    i.value = +(get() ?? 0).toPrecision(6);
    let done = false;
    const end = (ok) => { if (done) return; done = true; const v = parseFloat(i.value); i.remove(); if (ok && Number.isFinite(v)) { start(); set(v, true); } };
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); end(e.key === 'Enter'); } });
    i.addEventListener('blur', () => end(true));
    field.appendChild(i);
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
      click: (e, type) => type(),
    });
    wrap.append(c); cells.push(txt);
  }
  return { el: wrap, show: (a) => cells.forEach((c, i) => { const s = num(a[i]); if (c.textContent !== s) c.textContent = s; }) };
};

const controls = {
  // A track to slide along, and the number itself beside it: click that to type one, or drag it to nudge.
  number(row) {
    const s = row.spec, wrap = el('div', 'slide'), track = el('div', 'track'), fill = el('i'), knob = el('b'), box = el('div', 'num'), txt = el('span');
    track.append(fill, knob); box.append(txt); wrap.append(track, box);
    const get = () => row.read(), set = (v, typed) => { if (typed) { if (v > s.max) s.max = v; if (v < s.min) s.min = v; } row.edit(typed ? v : clamp(snap(v, s.step), s.min, s.max)); };
    const along = (e) => { const r = track.getBoundingClientRect(); return s.min + (e.clientX - r.left) / r.width * (s.max - s.min); };
    const nudge = (e, f) => f.v + (e.clientX - f.x) / track.clientWidth * (s.max - s.min) * (e.shiftKey ? .1 : 1);
    dragger(track, row, { get, set, field: box, at: (e, f) => (e.shiftKey ? nudge(e, f) : along(e)), click: (e) => set(along(e)) });
    dragger(box, row, { get, set, at: nudge, click: (e, type) => type() });
    return { el: wrap, show(v) {
      if (s.loose && isNum(v) && (v > s.max || v < s.min)) { const [a, b] = rangeFor(v); s.min = Math.min(s.min, a); s.max = Math.max(s.max, b); }
      const at = `${+(clamp((v - s.min) / (s.max - s.min || 1), 0, 1) * 100).toFixed(2)}%`, said = num(v);
      if (txt.textContent !== said) txt.textContent = said;
      if (knob.style.left !== at) { knob.style.left = at; fill.style.width = at; }
    } };
  },
  check(row) {
    const b = el('button', 'check');
    b.addEventListener('click', () => { row.t.mark(row); row.edit(!row.read()); });
    return { el: b, show: (v) => b.classList.toggle('on', !!v) };
  },
  // A few short ones side by side; more than that in a list, with a step to the one before and the one after.
  select(row) {
    const opts = row.spec.options, to = (i) => { row.t.mark(row); row.edit(opts[i][1]); }, now = (v) => opts.findIndex(([, o]) => same(o, v));
    if (opts.length > 1 && opts.length <= 4 && opts.reduce((n, [name]) => n + name.length + 2, 0) <= 26) {
      const seg = el('div', 'seg'), all = opts.map(([name], i) => { const b = el('button', '', name); b.addEventListener('click', () => to(i)); seg.append(b); return b; });
      return { el: seg, show: (v) => { const i = now(v); all.forEach((b, k) => b.classList.toggle('on', k === i)); } };
    }
    const wrap = el('div', 'list'), s = el('select');
    opts.forEach(([name], i) => { const o = el('option', '', name); o.value = i; s.append(o); });
    s.addEventListener('change', () => { to(+s.value); s.blur(); });
    const step = (name, d) => { const b = el('button', 'btn', name); b.title = d < 0 ? 'The one before' : 'The next one'; b.addEventListener('click', () => to((now(row.read()) + d + opts.length) % opts.length)); return b; };
    wrap.append(s);
    if (opts.length > 2) wrap.append(step('\u2039', -1), step('\u203a', 1));
    return { el: wrap, show: (v) => { const i = now(v); if (+s.value !== i || s.selectedIndex < 0) s.value = i; } };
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
  // How a number has been going lately, beside what it is now.
  plot(row) {
    const c = el('canvas', 'plot'), past = [];
    c.width = 440; c.height = 60;
    return { el: c, show(v) {
      past.push(+v || 0); if (past.length > 80) past.shift();
      const x = c.getContext('2d'), top = Math.max(row.spec.max || 0, ...past) || 1;
      x.clearRect(0, 0, 440, 60); x.beginPath(); x.strokeStyle = '#b3ab9b'; x.lineWidth = 2.5; x.lineJoin = 'round';
      past.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](112 + i * 4, 53 - p / top * 45)); x.stroke();
      x.fillStyle = '#e9e4d8'; x.font = `24px ${THEME.mono}`; x.textBaseline = 'middle'; x.fillText(num(Math.round(v * 10) / 10), 16, 31);
    } };
  },
};

// The look of it, which a page can have its own way: new Tinker({ theme: { accent: '#c8453a', font: 'Quantico, sans-serif' } }).
const THEME = { panel: '#1b1916', rail: '#141210', ink: '#e9e4d8', accent: '#c8453a', changed: '#dba844', font: 'system-ui, "Segoe UI", sans-serif', mono: 'ui-monospace, Consolas, monospace' };
const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.win { --dim: color-mix(in srgb, var(--ink) 56%, var(--panel)); --line: color-mix(in srgb, var(--ink) 13%, transparent); --well: color-mix(in srgb, var(--ink) 9%, transparent); --well-hot: color-mix(in srgb, var(--ink) 17%, transparent);
  position: fixed; z-index: 2147483000; display: none; flex-direction: column; min-width: 380px; max-width: 96vw; max-height: 98vh; overflow: hidden; outline: 0; border-radius: 12px;
  background: color-mix(in srgb, var(--panel) 96%, transparent); border: 1px solid var(--line); box-shadow: 0 18px 60px rgba(0,0,0,.55); color: var(--ink); font: 13px/1.35 var(--font); user-select: none; }
.win.on { display: flex; }
.win.shut { height: auto !important; }
.win.shut > :not(.title, .edge) { display: none; }
.edge { position: absolute; z-index: 2; touch-action: none; }
.edge.l { left: 0; top: 0; bottom: 0; width: 6px; cursor: ew-resize; }
.edge.r { right: 0; top: 0; bottom: 0; width: 6px; cursor: ew-resize; }
.edge.b { left: 0; right: 0; bottom: 0; height: 6px; cursor: ns-resize; }
.win.shut .edge.b { display: none; }
.title { flex: none; display: flex; align-items: center; gap: 10px; height: 42px; padding: 0 8px 0 16px; background: var(--rail); border-bottom: 1px solid var(--line); cursor: move; touch-action: none; }
.win.shut .title { border-bottom: 0; }
.title b { flex: 1; font-weight: 700; font-size: 15px; letter-spacing: .02em; }
.title.bare { height: 26px; padding: 0 5px; }
.bare b { height: 4px; margin: 0 auto 0 calc(50% - 18px); flex: 0 0 36px; border-radius: 2px; background: var(--well-hot); }
.bare:hover b { background: var(--dim); }
.bare .fold { height: 22px; }
.fold { width: 28px; height: 28px; padding: 0; border-radius: 7px; background: none; cursor: pointer; }
.fold:hover { background: var(--well-hot); }
.fold::before, .head::before { content: ''; display: block; width: 7px; height: 7px; border: solid var(--dim); border-width: 0 2px 2px 0; }
.fold::before { margin: 0 auto; transform: translateY(2px) rotate(-135deg); }
.win.shut .fold::before { transform: translateY(-2px) rotate(45deg); }
.main { flex: 1; min-height: 0; display: flex; }
.side { flex: none; width: 138px; display: flex; flex-direction: column; background: var(--rail); border-right: 1px solid var(--line); }
.side .find { margin: 10px 8px 8px; }
.nav { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 10px; scrollbar-width: none; }
.nav button, .tally { display: flex; align-items: center; width: 100%; padding: 7px 9px; border-radius: 7px; background: none; color: var(--dim); text-align: left; cursor: pointer; }
.nav button:hover, .tally:hover { color: var(--ink); background: var(--well); }
.nav button.on { color: var(--ink); background: var(--well-hot); box-shadow: inset 3px 0 var(--accent); }
.nav button.some::after { content: ''; width: 6px; height: 6px; margin-left: auto; border-radius: 50%; background: var(--changed); }
.nav button.none { opacity: .4; }
.corner { flex: none; padding: 8px 17px 11px; color: var(--dim); font: 12px/1.3 var(--mono); overflow-wrap: anywhere; user-select: text; cursor: text; }
.corner:empty { display: none; }
.tally { flex: none; width: auto; margin: 0 8px 8px; }
.tally i { min-width: 22px; margin-left: auto; padding: 1px 6px; border-radius: 9px; background: var(--well); color: var(--dim); font: normal 12px/1.4 var(--mono); text-align: center; }
.tally.any i { background: var(--changed); color: #1a1610; }
.tally.on { color: var(--ink); background: var(--well-hot); box-shadow: inset 3px 0 var(--changed); }
.page { flex: 1; min-width: 0; overflow-y: auto; padding: 14px 14px 18px 16px; scrollbar-width: thin; scrollbar-color: color-mix(in srgb, var(--ink) 24%, transparent) transparent; }
.page h2 { margin: 0 0 10px; font-size: 20px; font-weight: 700; line-height: 1.2; }
.page .empty { color: var(--dim); }
.foot { flex: none; display: flex; flex-wrap: wrap; gap: 6px; padding: 9px 10px; background: var(--rail); border-top: 1px solid var(--line); }
.foot select, .foot input { flex: 1; min-width: 96px; }
.note { flex-basis: 100%; color: var(--changed); padding: 0 3px; }
.note:empty { display: none; }
button, input, select { font: inherit; color: inherit; border: 0; outline: 0; margin: 0; }
:is(button, input, select):focus-visible { box-shadow: 0 0 0 2px color-mix(in srgb, var(--ink) 45%, transparent); }
input, select, .num { height: 26px; padding: 0 8px; border-radius: 7px; background: var(--well); }
input::placeholder { color: var(--dim); }
input:hover, select:hover, .num:hover { background: var(--well-hot); }
select { appearance: none; padding-right: 24px; cursor: pointer; text-overflow: ellipsis; background-image: linear-gradient(45deg, transparent 50%, var(--dim) 50%), linear-gradient(-45deg, transparent 50%, var(--dim) 50%); background-size: 5px 5px; background-position: calc(100% - 14px) 11px, calc(100% - 9px) 11px; background-repeat: no-repeat; }
select option { background: var(--panel); color: var(--ink); }
.btn { height: 26px; padding: 0 11px; border-radius: 7px; background: var(--well); cursor: pointer; white-space: nowrap; }
.btn:hover { background: var(--well-hot); }
.btn:active { background: var(--accent); }
.btn:disabled { opacity: .35; pointer-events: none; }
.group { margin-top: 10px; border-radius: 9px; background: color-mix(in srgb, var(--ink) 4%, transparent); }
.group .group { margin: 6px 0 4px; }
.head { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 9px; font-weight: 700; cursor: pointer; }
.head:hover { background: var(--well); }
.head::before { flex: none; transform: rotate(-45deg); }
.open > .head::before { transform: translateY(-2px) rotate(45deg); }
.rows { padding: 0 12px 10px; }
.row { display: grid; grid-template-columns: minmax(0, 32%) minmax(0, 1fr) 34px; gap: 10px; align-items: center; min-height: 32px; }
.row label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: color-mix(in srgb, var(--ink) 82%, var(--panel)); }
.row > select, .row > input { width: 100%; }
.row.wide { display: inline-block; min-height: 0; margin: 5px 6px 3px 0; }
.row.wide > label, .row.wide > .acts { display: none; }
.acts { display: flex; justify-content: flex-end; }
.num { position: relative; overflow: hidden; text-align: center; cursor: ew-resize; touch-action: none; font: 12px/26px var(--mono); }
.num span { pointer-events: none; }
.num input { position: absolute; inset: 0; width: 100%; padding: 0 4px; text-align: center; background: var(--ink); color: var(--panel); }
.slide { display: flex; align-items: center; gap: 10px; }
.slide .num { flex: none; width: 60px; padding: 0 4px; }
.track { flex: 1; min-width: 0; height: 26px; position: relative; cursor: pointer; touch-action: none; }
.track::before, .track i { content: ''; position: absolute; left: 0; top: 11px; height: 4px; border-radius: 2px; background: var(--well-hot); }
.track::before { right: 0; }
.track i { background: color-mix(in srgb, var(--ink) 62%, var(--panel)); }
.track b { position: absolute; top: 6px; width: 14px; height: 14px; margin-left: -7px; border-radius: 50%; background: var(--ink); box-shadow: 0 1px 4px rgba(0,0,0,.5); transition: scale .1s; }
.track:hover b { scale: 1.15; }
.track:active b { scale: 1.3; }
.many { display: flex; gap: 4px; }
.many.wrap { flex-wrap: wrap; gap: 5px; }
.many .num { flex: 1; min-width: 0; padding: 0 1px; font-size: 11px; letter-spacing: -.04em; }
.many .num[data-n]::before { content: attr(data-n); margin-right: 4px; color: var(--dim); text-transform: uppercase; }
.seg { display: flex; padding: 2px; border-radius: 8px; background: var(--well); }
.seg button { flex: 1 1 auto; height: 22px; padding: 0 7px; border-radius: 6px; background: none; color: var(--dim); cursor: pointer; white-space: nowrap; }
.seg button:hover { color: var(--ink); }
.seg button.on { background: var(--ink); color: var(--panel); }
.list { display: flex; gap: 4px; }
.list select { flex: 1; min-width: 0; }
.list .btn { flex: none; width: 24px; padding: 0; }
.swatch { flex: none; width: 34px; padding: 0; background: none; cursor: pointer; }
.swatch::-webkit-color-swatch-wrapper { padding: 0; }
.swatch::-webkit-color-swatch { border: 1px solid var(--line); border-radius: 7px; }
.check { width: 42px; height: 22px; padding: 0; border-radius: 11px; background: var(--well-hot); position: relative; cursor: pointer; transition: background .12s; }
.check::after { content: ''; position: absolute; left: 3px; top: 3px; width: 16px; height: 16px; border-radius: 50%; background: var(--dim); transition: translate .12s, background .12s; }
.check.on { background: var(--accent); }
.check.on::after { translate: 20px 0; background: #fff; }
.read { color: var(--dim); font: 12px var(--mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.plot { width: 100%; height: 30px; margin: 3px 0; border-radius: 7px; background: var(--well); }
.lock, .back { width: 17px; height: 20px; padding: 0; background: none; color: var(--dim); cursor: pointer; font-size: 13px; line-height: 20px; text-align: center; }
.lock { opacity: 0; font-size: 10px; }
.row:hover .lock, .lock:focus-visible, .lock.on { opacity: 1; }
.lock.on { color: var(--accent); }
.lock:hover, .back:hover { color: var(--ink); }
.back { visibility: hidden; }
.changed .back { visibility: visible; color: var(--changed); }
.changed label { color: var(--changed); }
.changed .track i { background: var(--changed); }
`;

const NOTHING = { values: {}, plugins: {} };
// A copy of a set of changes, each marked as still to be put on, and why.
const due = (snap, why) => { const s = JSON.parse(JSON.stringify(snap)); for (const v of Object.values(s.values)) v.due = v.due || why; return s; };
// What was kept of a preset that comes with the game, brought up to how it comes now: what is still as it came moves with it, what has been
// changed since stays, and what is new in it goes on (unless it is a setting somebody has set).
export function follow(kept, was, now) {
  const next = due(now, 'now').values;
  for (const [id, w] of Object.entries(was.values)) {
    const mine = kept.values[id];
    if (!mine || !same(mine.to, w.to) || (next[id] && same(next[id].to, w.to))) continue;
    if (next[id]) kept.values[id] = { ...next[id], from: next[id].from ?? mine.from, due: 'over' };
    else if (mine.from !== undefined) kept.values[id] = { ...mine, to: mine.from, due: 'over' };
    else delete kept.values[id];
  }
  for (const id of Object.keys(next)) if (!was.values[id] && !kept.values[id]) kept.values[id] = { ...next[id], due: now.values[id].due || 'first' };
}

export class Tinker {
  // presets: ones that come with the game, by name, each as Copy gives it. base and rebase: when the game's own values have moved, a higher
  // number, and rebase(saved) to put what was kept from before in order (once). start: the preset to begin on, put on the first time for
  // anyone with nothing of their own. theme: its colours and typefaces (THEME). corner: a word for the bottom corner, such
  // as the version, or a function giving it.
  constructor({ id = 'tinker', title = 'Tinker', corner = '', store, raf, presets = {}, start, base = 1, rebase, theme = {} } = {}) {
    Object.assign(this, { id, title, corner, theme, builtIn: presets, start, groups: new Map(), plugins: [], open: false, undo: [], frame: 0, waiting: new Map(), onToggle: null });
    this.store = store !== undefined ? store : globalThis.localStorage;
    this.raf = raf || globalThis.requestAnimationFrame?.bind(globalThis) || (() => {});
    this.saved = { values: {}, plugins: {}, presets: {}, preset: '', ui: {} };
    try { Object.assign(this.saved, JSON.parse(this.store.getItem(`tinker:${id}`) || '{}')); } catch { /* nothing kept, or no storage */ }
    if ((this.saved.base ?? 1) < base) { if (rebase) rebase(this.saved); this.saved.base = base; this.save(); }
    // One of the game's own is on, and it has changed since: it is the one there is now that is wanted, not a copy of the old one.
    const comes = this.comes(), was = this.saved.came;
    if (comes && was && JSON.stringify(was) !== JSON.stringify(comes)) { follow(this.saved, was, comes); this.saved.came = comes; this.save(); }
    if (presets[start] && !this.saved.started) {
      const s = this.saved, own = s.preset || [s.values, s.plugins, s.presets].some((o) => Object.keys(o).length);
      if (!own) Object.assign(s, { ...due(presets[start], 'first'), preset: start });
      s.started = true; this.save();
    }
    // Closed with a change not written yet.
    if (this.store) globalThis.addEventListener?.('pagehide', () => { if (this.saveIn > 0) this.save(); });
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
    snap = due({ ...NOTHING, ...snap }, 'now');
    for (const r of this.allRows()) if (!r.spec.own && (r.locked || r.isChanged)) r.reset();
    for (const p of this.plugins) if (p.reset) p.reset();
    Object.assign(this.saved, { values: snap.values, plugins: snap.plugins, preset });
    for (const r of this.allRows()) if (!r.spec.own && snap.values[r.id]) this.waiting.set(r, snap.values[r.id]);
    for (const p of this.plugins) if (p.load && snap.plugins[p.name]) p.load(snap.plugins[p.name]);
    this.keepNow();
  }

  // The preset that is on as it comes with the game, if it is one of those and not one of your own by the same name.
  comes() { return this.saved.presets[this.saved.preset] ? undefined : this.builtIn[this.saved.preset]; }
  preset(name) { return this.saved.presets[name] || this.builtIn[name]; }
  loadPreset(name) { const p = this.preset(name); this.putOn(p || NOTHING, p ? name : ''); }
  // One of your own can have the name of one that comes with the game, if it had it first: it is yours that is used, until it is deleted.
  savePreset(name) { if (!name || (this.builtIn[name] && !this.saved.presets[name])) { this.note('That name is taken'); return; } this.saved.presets[name] = this.snapshot(); this.saved.preset = name; this.keepNow(); }
  deletePreset(name) {
    const p = this.saved.presets[name];
    if (!p) return;
    delete this.saved.presets[name]; this.saved.preset = this.builtIn[name] ? name : '';
    this.did(() => { this.saved.presets[name] = p; this.saved.preset = name; this.keepNow(); });
    this.keepNow();
  }
  revert() { this.loadPreset(this.saved.preset); }
  resetAll() { this.loadPreset(''); }
  // Back to how it began: the preset to begin on, as it comes, even if there is one of your own by that name.
  startOver() { const p = this.builtIn[this.start]; this.putOn(p || NOTHING, p ? this.start : ''); }

  // Whether anything is different from the preset that is on.
  get edited() {
    const gist = (s) => JSON.stringify([Object.entries(s.values).map(([k, v]) => [k, v.to, !!v.lock]).sort(), s.plugins]);
    return gist(this.snapshot()) !== gist(this.preset(this.saved.preset) || NOTHING);
  }

  // Kept for next time, a moment after the last change.
  changedAt() { this.saveIn = 20; this.wake(); }
  // Which preset is on is kept there and then: the page may be closed the moment after.
  keepNow() { this.changedAt(); this.save(); }
  save() {
    const now = this.snapshot(), live = new Set(this.allRows().filter((r) => !r.group.opts.keep).map((r) => r.id));
    this.saved.values = Object.fromEntries(Object.entries(now.values).filter(([id]) => !live.has(id)));
    this.saved.plugins = now.plugins;
    this.saved.came = this.comes();
    try { this.store?.setItem(`tinker:${this.id}`, JSON.stringify(this.saved)); } catch { /* no room, or no storage */ }
    if (this.pick) this.presets();
  }

  // Put back what was kept, once there is something to put it on. If the game itself now has that value, there is nothing to do. What the
  // game keeps itself (`saved`) may have been changed since on its own settings page: that stands, unless a preset has just been put on (due),
  // and the preset to begin on ('first') leaves alone what somebody has already set. 'over' goes on whatever is there, which is only what an
  // older one left: what to go back to is what the preset says, not that.
  restore(row, k) {
    const now = row.read();
    if (now === undefined) return;
    this.waiting.delete(row);
    const there = same(now, k.to), own = row.group.opts.saved;
    if (there && !k.lock && !own) { delete this.saved.values[row.id]; return; }
    if (own && !there && k.from !== undefined) {
      if (k.due === 'first' && !same(now, k.from)) { delete this.saved.values[row.id]; return; }
      if (!k.due) { row.from = copy(k.from); row.changed = true; return; }
    }
    row.from = copy(own && (there || k.due === 'over') ? k.from ?? now : now); row.changed = true;
    row.write(k.to);
    if (k.lock) row.lock(true);
    if (k.due) this.changedAt();   // on now, and kept as that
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
    const host = this.host = el('div'), ui = this.saved.ui, V = 2;
    // Where the window was, and what was open in it, are for this window: not for how it was before.
    if (ui.v !== V) { for (const k of Object.keys(ui)) delete ui[k]; ui.v = V; }
    this.root = host.attachShadow({ mode: 'open' });
    const style = el('style'), win = this.win = el('div', 'win'), wide = Math.min(ui.w ?? 560, innerWidth - 16), high = Math.min(ui.h ?? 760, innerHeight - 32);
    style.textContent = CSS;
    win.tabIndex = -1;
    for (const [k, v] of Object.entries({ ...THEME, ...this.theme })) win.style.setProperty(`--${k}`, v);
    // Down the right-hand side, to begin with, out of the way of what most games have on the left.
    Object.assign(win.style, { left: `${clamp(ui.x ?? innerWidth, 0, Math.max(0, innerWidth - wide - 16))}px`, top: `${clamp(ui.y ?? 16, 0, Math.max(0, innerHeight - 60))}px`, width: `${wide}px`, height: `${high}px` });
    const btn = (box, name, f) => { const b = el('button', 'btn', name); if (f) b.addEventListener('click', f); box.append(b); return b; };

    // With no title there is only a grip to move it by.
    const bar = el('div', this.title ? 'title' : 'title bare'), fold = el('button', 'fold');
    fold.title = 'Fold away';
    bar.append(el('b', '', this.title), fold);

    // Down the side: a search over everything, what has been changed, and what there is.
    const main = el('div', 'main'), side = el('div', 'side'), find = this.find = el('input', 'find');
    find.placeholder = 'Search'; find.spellcheck = false;
    this.only = el('button', 'tally', 'Changed');
    this.tally = el('i');
    this.only.append(this.tally);
    this.only.addEventListener('click', () => { this.only.classList.toggle('on'); this.layout(); this.body.scrollTop = 0; });
    this.nav = el('div', 'nav');
    this.body = el('div', 'page');
    this.inCorner = el('div', 'corner');
    side.append(find, this.only, this.nav, this.inCorner);
    main.append(side, this.body);

    // Along the foot: presets (the first is the game as it is), and what to do with your changes.
    const foot = el('div', 'foot'), name = el('input');
    this.foot = el('div', 'note');
    this.pick = el('select');
    name.placeholder = 'Name'; name.style.display = 'none';
    const ask = (on) => { name.style.display = on ? '' : 'none'; this.pick.style.display = on ? 'none' : ''; if (on) { name.value = ''; name.focus(); } };
    const act = (label, f) => btn(foot, label, () => { f(); this.presets(); });
    foot.append(this.foot, this.pick, name);
    this.pick.addEventListener('change', () => { this.loadPreset(this.pick.value); this.pick.blur(); this.presets(); });
    name.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== 'Escape') return; e.stopPropagation(); if (e.key === 'Enter') this.savePreset(name.value.trim()); ask(false); this.presets(); });
    name.addEventListener('blur', () => ask(false));
    act('Save', () => { if (this.saved.presets[this.saved.preset]) this.savePreset(this.saved.preset); else ask(true); });
    act('Save as', () => ask(true));
    this.undoEdits = act('Revert', () => this.revert());
    this.bin = act('Delete', () => this.deletePreset(this.saved.preset));
    const hold = btn(foot, 'Before');
    hold.title = 'Hold to see it without your changes';
    hold.addEventListener('pointerdown', (e) => { hold.setPointerCapture(e.pointerId); this.before(true); });
    for (const k of ['pointerup', 'pointercancel']) hold.addEventListener(k, () => this.before(false));
    btn(foot, 'Copy', () => { const s = this.report(); if (!s) { this.note('Nothing changed'); return; } navigator.clipboard.writeText(s).then(() => this.note(`Copied ${this.count}`), () => this.note('Could not copy')); });
    win.append(bar, main, foot);
    this.root.append(style, win);
    document.body.append(host);

    fold.addEventListener('click', () => { win.classList.toggle('shut'); this.keepUI(); });
    if (ui.shut) win.classList.add('shut');
    // Moved by its title, and made larger or smaller by its edges.
    const drag = (box, begin) => box.addEventListener('pointerdown', (e) => {
      if (e.button || e.target === fold) return;
      const move = begin(win.getBoundingClientRect(), e);
      box.setPointerCapture(e.pointerId);
      const up = () => { box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); this.keepUI(); };
      box.addEventListener('pointermove', move); box.addEventListener('pointerup', up);
    });
    drag(bar, (r, e) => (m) => { win.style.left = `${clamp(r.left + m.clientX - e.clientX, 80 - r.width, innerWidth - 60)}px`; win.style.top = `${clamp(r.top + m.clientY - e.clientY, 0, innerHeight - 42)}px`; });
    const edge = (k, begin) => { const b = el('div', `edge ${k}`); win.append(b); drag(b, begin); };
    edge('l', (r, e) => (m) => { const w = clamp(r.width - m.clientX + e.clientX, 380, r.right); win.style.width = `${w}px`; win.style.left = `${r.right - w}px`; });
    edge('r', (r, e) => (m) => { win.style.width = `${clamp(r.width + m.clientX - e.clientX, 380, innerWidth - r.left)}px`; });
    edge('b', (r, e) => (m) => { win.style.height = `${clamp(r.height + m.clientY - e.clientY, 260, innerHeight - r.top)}px`; });
    find.addEventListener('input', () => { this.layout(); this.body.scrollTop = 0; });
    find.addEventListener('keydown', (e) => { if (e.key === 'Escape' && find.value) { e.stopPropagation(); find.value = ''; this.layout(); } });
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
    for (const n of new Set(['', ...Object.keys(this.builtIn), ...Object.keys(presets).sort()])) { const o = el('option', '', (n || 'Default') + (n === preset && edited ? ' *' : '')); o.value = n; this.pick.append(o); }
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

  // Each part of a page folds. One that nobody has folded either way is open if it is short, and not one of a great many.
  isOpen(path) {
    const said = this.saved.ui.folds?.[path];
    if (said !== undefined) return said;
    const g = this.groups.get(path), top = path.split('/')[0];
    return path === top || (!!g && !g.fill && g.rows.length <= 14 && path.split('/').length === 2 && [...this.groups.keys()].filter((p) => p.startsWith(`${top}/`)).length <= 6);
  }

  // The parts there are down the side, and the one you are on beside them. With a search, or only what has been changed, everything that
  // fits, whichever part it is in.
  layout() {
    if (!this.win) return;
    this.dirty = false;
    const q = this.find.value.trim().toLowerCase(), only = this.only.classList.contains('on'), sift = !!q || only, ui = this.saved.ui;
    const words = q.split(/\s+/), hit = (g, r) => r.here && (!only || r.isChanged) && words.every((w) => `${g.path} ${r.label}`.toLowerCase().includes(w));
    if (sift) for (const g of [...this.groups.values()]) this.fill(g);
    const there = (g) => (sift ? g.rows.some((r) => hit(g, r)) : !!g.fill || g.rows.some((r) => r.here)), top = (g) => g.path.split('/')[0];
    const tops = new Map();
    for (const g of this.groups.values()) if (g.fill || g.rows.some((r) => r.here)) tops.set(top(g), tops.get(top(g)) || there(g));
    if (!tops.has(ui.at)) ui.at = tops.keys().next().value;

    this.nav.textContent = '';
    this.links = new Map();
    for (const [name, any] of tops) {
      const b = el('button', `${!sift && name === ui.at ? 'on' : ''}${any ? '' : ' none'}`, name);
      b.addEventListener('click', () => { this.find.value = ''; this.only.classList.remove('on'); ui.at = name; this.changedAt(); this.layout(); this.body.scrollTop = 0; });
      this.nav.append(b); this.links.set(name, b);
    }

    const keep = this.body.scrollTop, nodes = new Map();
    this.body.textContent = '';
    this.body.append(el('h2', '', q ? 'Found' : only ? 'Changed' : ui.at || ''));
    // Without a search, the part itself has no fold: it is the page.
    const node = (path) => {
      if (nodes.has(path)) return nodes.get(path);
      const cut = path.lastIndexOf('/'), up = cut < 0 ? null : node(path.slice(0, cut)), open = sift || this.isOpen(path), inner = el('div', 'rows');
      const n = { inner, open };
      nodes.set(path, n);
      if (!up && !sift) { inner.className = ''; this.body.append(inner); return n; }
      const box = el('div', `group${open ? ' open' : ''}`), head = el('div', 'head', path.slice(cut + 1));
      box.append(head);
      if (open) box.append(inner);
      head.addEventListener('click', () => { if (sift) return; (ui.folds ||= {})[path] = !open; this.changedAt(); this.layout(); });
      (up ? up.inner : this.body).append(box);
      return n;
    };
    this.live = [];
    for (const g of [...this.groups.values()]) {
      if (!there(g) || (!sift && top(g) !== ui.at)) continue;
      const n = node(g.path);
      if (!sift && !this.shownAll(g.path)) continue;
      this.fill(g);
      const rows = el('div');
      for (const r of g.rows) if (sift ? hit(g, r) : r.here) { if (!r.view) this.draw(r); rows.append(r.view.box); this.live.push(r); }
      n.inner.prepend(rows);
    }
    if (sift && !this.live.length) this.body.append(el('div', 'empty', only && !q ? 'Nothing changed yet' : 'Nothing by that name'));
    this.body.scrollTop = keep;
    this.show();
  }

  // Turn to it, with everything it is in unfolded.
  reveal(path) {
    const p = path.split('/');
    this.saved.ui.at = p[0];
    p.forEach((_, i) => { (this.saved.ui.folds ||= {})[p.slice(0, i + 1).join('/')] = true; });
    this.changedAt(); this.layout();
  }

  shownAll(path) { const p = path.split('/'); return p.every((_, i) => this.isOpen(p.slice(0, i + 1).join('/'))); }
  fill(g) { if (g.fill) { const f = g.fill; g.fill = null; f(this); } }

  draw(r) {
    const c = (controls[r.spec.kind] || controls.read)(r), box = el('div', `row${c.wide ? ' wide' : ''}`), lab = el('label', '', r.label), acts = el('div', 'acts'), lock = el('button', 'lock', '\u25cf'), back = el('button', 'back', '\u21ba');
    lock.title = 'Hold it there'; back.title = 'Put it back'; lab.title = r.label;
    if (r.spec.own || r.spec.hold === false || ['read', 'plot', 'choice', 'button'].includes(r.spec.kind)) lock.style.visibility = 'hidden';
    lock.addEventListener('click', () => { this.mark(r); r.lock(!r.locked); });
    back.addEventListener('click', () => { this.mark(r); r.reset(); });
    acts.append(lock, back);
    box.append(lab, c.el, acts);
    r.view = { box, lock, show: c.show };
  }

  show() {
    if (this.dirty) { this.layout(); return; }
    const n = this.count, some = new Set();
    this.tally.textContent = n;
    this.only.classList.toggle('any', n > 0);
    const corner = typeof this.corner === 'function' ? this.corner() : this.corner;
    if (this.inCorner.textContent !== corner) this.inCorner.textContent = corner;
    for (const g of this.groups.values()) if (g.rows.some((r) => r.isChanged)) some.add(g.path.split('/')[0]);
    for (const [name, b] of this.links || []) b.classList.toggle('some', some.has(name));
    for (const r of this.live || []) {
      const v = r.spec.kind === 'button' || r.spec.kind === 'choice' ? null : r.read();
      if (v !== undefined && v !== null) r.view.show(v);
      r.view.box.classList.toggle('changed', r.isChanged);
      r.view.lock.classList.toggle('on', r.locked);
    }
  }
}
Tinker.controls = controls;
