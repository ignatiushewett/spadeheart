// Tinker plug-in: every shader uniform of a WebGL2 game, found by asking the shaders. Nothing has to be listed or kept up to date, and a
// game does not have to know: what it sends is changed on the way through, and only while this is open or something has been changed.
//
//   t.use(webgl({ gl, programs: () => [{ name: 'water', program, uniforms: { uFogCol: location } }] }));
//
// The same name in several shaders is one value. Set gives it a value of its own; Multiply scales whatever the game sends, so a fog that
// follows the time of day still does.
import { nice, say } from './tinker.js';

const SIZE = { 0x1406: 1, 0x8b50: 2, 0x8b51: 3, 0x8b52: 4 };   // float, vec2, vec3, vec4
const PLUMBING = /mat(rix)?s?$|proj|view|texel|resolution|time|orig|cam|pos$|dir$|size$|offset|near|^u?(right|up)$|uv$/i;

export function webgl({ gl, programs, at = 'Shaders', skip = null, colours = /col|tint|sky|horizon/i }) {
  const vars = new Map(), byLoc = new Map(), raw = {};
  let t, scale = false, bypass = false, patched = false;

  function look() {
    byLoc.clear();
    for (const { name, program, uniforms } of programs()) {
      for (let i = 0, n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i < n; i++) {
        const u = gl.getActiveUniform(program, i), size = SIZE[u.type], loc = uniforms[u.name];
        if (!size || u.size > 1 || !loc || PLUMBING.test(u.name) || (skip && skip.test(u.name))) continue;
        let v = vars.get(u.name);
        if (!v) vars.set(u.name, v = { name: u.name, size, uses: [], seen: null, set: null, mul: null });
        if (!v.uses.some((x) => x.loc === loc)) v.uses = [...v.uses.filter((x) => x.in !== name), { in: name, program, loc }];
        byLoc.set(loc, v);
      }
    }
  }

  const out = (v, a) => (bypass ? a : v.set || (v.mul ? a.map((x, i) => x * v.mul[i]) : a));
  function patch(on) {
    if (on === patched) return;
    patched = on;
    for (let n = 1; n <= 4; n++) {
      const f = `uniform${n}f`, fv = `${f}v`;
      if (!on) { delete gl[f]; delete gl[fv]; continue; }
      raw[n] = raw[n] || Object.getPrototypeOf(gl)[fv];
      const one = gl[f], many = gl[fv];
      const send = (loc, a, plain) => { const v = byLoc.get(loc); if (!v) { plain(); return; } v.seen = a; raw[n].call(gl, loc, out(v, a)); };
      gl[f] = (loc, ...a) => send(loc, a, () => one.call(gl, loc, ...a));
      gl[fv] = (loc, a, ...more) => (more.length || a.length !== n ? many.call(gl, loc, a, ...more) : send(loc, [...a], () => many.call(gl, loc, a)));
    }
  }
  const tuned = () => [...vars.values()].filter((v) => v.set || v.mul);
  const settle = () => patch(!!t.open || tuned().length > 0);

  const seen = (v) => v.seen || (v.seen = [].concat(...[gl.getUniform(v.uses[0].program, v.uses[0].loc)].map((x) => (x.length ? [...x] : [x]))));
  // Sent now, too: some are only ever sent once, when the game starts.
  function push(v) {
    const was = gl.getParameter(gl.CURRENT_PROGRAM), a = out(v, seen(v));
    for (const u of v.uses) { gl.useProgram(u.program); (raw[v.size] || Object.getPrototypeOf(gl)[`uniform${v.size}fv`]).call(gl, u.loc, a); }
    gl.useProgram(was);
  }
  function put(v, a) {
    seen(v);
    v.set = null; v.mul = null;
    if (a) v[scale ? 'mul' : 'set'] = a;
    settle(); push(v);
    t.changedAt();
  }

  function rows() {
    look();
    for (const p of [...t.groups.keys()]) if (p.startsWith(`${at}/`)) t.remove(p);
    const by = new Map();
    for (const v of vars.values()) { const where = v.uses.length > 1 ? 'Shared' : nice(v.uses[0].in); by.set(where, [...(by.get(where) || []), v]); }
    for (const [where, list] of [...by].sort(([a], [b]) => (a === 'Shared' ? -1 : b === 'Shared' ? 1 : a.localeCompare(b)))) {
      const spec = {};
      for (const v of list) {
        const one = v.size === 1, now = () => (scale ? v.mul || Array(v.size).fill(1) : out(v, seen(v)));
        spec[v.name] = {
          label: nice(v.name.replace(/^u(?=[A-Z])/, '')), kind: one ? 'number' : !scale && v.size === 3 && colours.test(v.name) ? 'color' : 'vector',
          ...(one && (scale ? { range: [0, 3] } : {})),
          get: () => (one ? now()[0] : now()), set: (a) => put(v, one ? [a] : [...a]),
          own: { changed: () => !!(v.set || v.mul), clear: () => put(v, null) },
        };
        if (one && !scale) { spec[v.name].kind = undefined; delete spec[v.name].kind; }
      }
      t.add(`${at}/${where}`, null, spec);
    }
  }

  return {
    name: 'webgl',
    install(tinker) {
      t = tinker;
      t.add(at, null, { mode: { label: 'Edit', options: ['set', 'multiply'], hold: false, get: () => (scale ? 'multiply' : 'set'), set: (m) => { scale = m === 'multiply'; rows(); }, own: { changed: () => false, clear() {} } } });
      t.home(at).fill = () => { patch(true); rows(); };
    },
    toggled: () => settle(),
    changes: () => tuned().map((v) => ({ src: `shader uniforms`, line: `${v.name}: ${v.mul ? `x ${say(v.mul)}` : `${say(v.seen || [])} -> ${say(v.set)}`}` })),
    reset() { for (const v of tuned()) put(v, null); },
    bypass(on) { bypass = on; for (const v of tuned()) push(v); },
    save: () => Object.fromEntries(tuned().map((v) => [v.name, v.mul ? { mul: v.mul } : { set: v.set }])),
    load(data) {
      look();
      for (const [name, d] of Object.entries(data)) { const v = vars.get(name); if (v) { seen(v); v.set = d.set || null; v.mul = d.mul || null; push(v); } }
      settle();
    },
  };
}
