// Tinker plug-in: the page's own interface. Its variables (--name on :root), and anything on it: press Pick, click it, and change how it looks.
// Changes are style rules laid over the page's, so they hold for everything the rule is for and survive it being drawn again.
//
//   t.use(css({ src: 'index.html' }));
import { isColour } from './tinker.js';

const px = (v) => parseFloat(v) || 0;
const SIDES = ['top', 'right', 'bottom', 'left'];

export function css({ at = 'UI', src = 'styles' } = {}) {
  const rules = {}, was = {}, sheet = document.createElement('style'), id = (s, p) => `${s} | ${p}`;
  let t, picked = null, rule = '', box = null;

  const draw = () => { sheet.textContent = Object.entries(rules).map(([s, ps]) => `${s} { ${Object.entries(ps).map(([p, v]) => `${p}: ${v} !important;`).join(' ')} }`).join('\n'); };
  function put(sel, prop, v) {
    if (v == null) { if (rules[sel]) { delete rules[sel][prop]; if (!Object.keys(rules[sel]).length) delete rules[sel]; } delete was[id(sel, prop)]; } else {
      was[id(sel, prop)] ||= read(sel, prop);
      (rules[sel] || (rules[sel] = {}))[prop] = v;
    }
    draw(); t.changedAt();
  }

  // What the rule is for, on the page now: it may have been drawn again since it was picked.
  const one = (sel) => (picked && picked.isConnected && picked.matches(sel) ? picked : document.querySelector(sel));
  const read = (sel, prop) => { const e = one(sel); return e ? getComputedStyle(e).getPropertyValue(prop).trim() : ''; };
  const own = (sel, ...props) => ({ changed: () => props.some((p) => rules[sel]?.[p] != null), clear: () => props.forEach((p) => put(sel, p, null)) });

  const weigh = (s) => (s.match(/#/g) || []).length * 100 + (s.match(/[.[]|:(?!:)/g) || []).length * 10 + s.split(/[\s>+~]+/).length;
  function styled(e) {
    const found = new Set(), all = (list) => { for (const r of list) { if (r.selectorText) for (const s of r.selectorText.split(/,(?![^(]*\))/)) { const k = s.trim(); try { if (!/^(\*|html|body|:root)$/.test(k) && e.matches(k)) found.add(k); } catch { /* a part of it that cannot be matched */ } } else if (r.cssRules) all(r.cssRules); } };
    for (const s of document.styleSheets) { if (s.ownerNode === sheet) continue; try { all(s.cssRules); } catch { /* somebody else's */ } }
    return found;
  }
  function rulesFor(e) {
    const found = styled(e);
    if (e.id) found.add(`#${e.id}`);
    if (!found.size) { const up = e.closest('[id]'), name = e.localName + [...e.classList].map((c) => `.${c}`).join(''); found.add(up && up !== e ? `#${up.id} ${name}` : name); }
    return [...found].sort((a, b) => weigh(b) - weigh(a));
  }

  const size = (sel, prop, range) => ({ range, get: () => px(read(sel, prop)), set: (v) => put(sel, prop, `${+v.toFixed(2)}px`), own: own(sel, prop) });
  const sides = (sel, name) => ({ kind: 'vector', step: 1, names: ['T', 'R', 'B', 'L'], get: () => SIDES.map((s) => px(read(sel, `${name}-${s}`))), set: (a) => SIDES.forEach((s, i) => put(sel, `${name}-${s}`, `${a[i]}px`)), own: own(sel, ...SIDES.map((s) => `${name}-${s}`)) });
  const paint = (sel, prop) => ({ kind: 'color', get: () => read(sel, prop) || '#000000', set: (v) => put(sel, prop, v), own: own(sel, prop) });
  const pickOne = (sel, prop, options, get = () => read(sel, prop)) => ({ options, get, set: (v) => put(sel, prop, v), own: own(sel, prop) });

  function fonts() {
    const list = new Set([...document.fonts].map((f) => f.family.replace(/["']/g, '')));
    for (const e of document.querySelectorAll('body, body *')) { list.add(getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g, '').trim()); if (list.size > 30) break; }
    return Object.fromEntries([...list].map((f) => [f, f]));
  }

  // The controls for one rule.
  function rows(e, keep) {
    picked = e;
    const list = rulesFor(e), path = `${at}/Element`;
    if (!keep || !list.includes(rule)) rule = list[0];
    const s = rule, place = read(s, 'position') !== 'static', none = { changed: () => false, clear() {} };
    t.clear(path);
    t.add(path, null, {
      pick: { kind: 'button', label: 'Pick', set: pick },
      up: { kind: 'button', label: 'Parent', set: () => { if (picked.parentElement && picked.parentElement !== document.body) rows(picked.parentElement); } },
      rule: { options: Object.fromEntries(list.map((x) => [x, x])), get: () => rule, set: (v) => { rule = v; rows(picked, true); }, own: none },
      font: pickOne(s, 'font-family', fonts(), () => read(s, 'font-family').split(',')[0].replace(/["']/g, '').trim()),
      textSize: size(s, 'font-size', [6, 64, .5]),
      weight: pickOne(s, 'font-weight', Object.fromEntries([300, 400, 500, 600, 700, 800].map((w) => [w, String(w)]))),
      lineHeight: size(s, 'line-height', [6, 80, .5]),
      spacing: size(s, 'letter-spacing', [-2, 10, .1]),
      align: pickOne(s, 'text-align', ['left', 'center', 'right', 'start']),
      colour: paint(s, 'color'),
      background: paint(s, 'background-color'),
      border: paint(s, 'border-left-color'),
      borderWidth: sides(s, 'border'),
      corners: size(s, 'border-radius', [0, 40, 1]),
      padding: sides(s, 'padding'),
      margin: sides(s, 'margin'),
      gap: size(s, 'gap', [0, 40, 1]),
      width: size(s, 'width', [0, innerWidth, 1]),
      height: size(s, 'height', [0, innerHeight, 1]),
      ...(place && Object.fromEntries(SIDES.map((p) => [p, size(s, p, [-200, p === 'top' || p === 'bottom' ? innerHeight : innerWidth, 1])]))),
      opacity: { range: [0, 1], get: () => px(read(s, 'opacity')), set: (v) => put(s, 'opacity', v), own: own(s, 'opacity') },
      hidden: { kind: 'check', get: () => read(s, 'display') === 'none', set: (v) => put(s, 'display', v ? 'none' : null), own: own(s, 'display') },
    });
    // The border's widths and colour are named the long way round.
    const w = t.home(path).rows.find((r) => r.key === 'borderWidth').spec, names = SIDES.map((x) => `border-${x}-width`);
    Object.assign(w, { get: () => names.map((n) => px(read(s, n))), set: (a) => names.forEach((n, i) => { put(s, n, `${a[i]}px`); if (a[i]) put(s, n.replace('width', 'style'), 'solid'); }), own: own(s, ...names, ...names.map((n) => n.replace('width', 'style'))) });
    const c = t.home(path).rows.find((r) => r.key === 'border').spec, cols = SIDES.map((x) => `border-${x}-color`);
    Object.assign(c, { get: () => read(s, cols[SIDES.findIndex((x) => px(read(s, `border-${x}-width`)))] || cols[0]) || '#000000', set: (v) => cols.forEach((n) => put(s, n, v)), own: own(s, ...cols) });
    t.reveal(path);
  }

  // Point at it, click it. Everything can be pointed at while picking, even what the page lets clicks through.
  function pick() {
    const open = document.createElement('style');
    open.textContent = '* { pointer-events: auto !important; cursor: crosshair !important; }';
    document.head.append(open);
    box = document.createElement('div');
    box.style.cssText = 'position:fixed;z-index:2147483001;border:2px solid #dba844;border-radius:3px;background:rgba(219,168,68,.18);pointer-events:none!important;display:none';
    t.root.append(box);
    let over = null;
    const find = (e) => {
      const list = document.elementsFromPoint(e.clientX, e.clientY).filter((x) => x !== t.host && x !== document.body && x !== document.documentElement);
      const small = list.filter((x) => { const r = x.getBoundingClientRect(); return r.width * r.height < innerWidth * innerHeight * .5 && x.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false; });
      return small[0] || null;
    };
    const move = (e) => { over = e.composedPath().includes(t.host) ? null : find(e); const r = over && over.getBoundingClientRect(); Object.assign(box.style, r ? { display: '', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` } : { display: 'none' }); };
    const stop = (e) => { if (!e.composedPath().includes(t.host)) { e.preventDefault(); e.stopImmediatePropagation(); } };
    // A bare bit of text is styled by what it is in: that is what is wanted.
    const click = (e) => { stop(e); end(); let on = over; while (on && !on.id && !styled(on).size && on.parentElement && on.parentElement !== document.body) on = on.parentElement; if (on) rows(on); };
    const key = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); end(); } };
    const blocked = ['pointerdown', 'mousedown', 'mouseup', 'pointerup'];
    const end = () => { open.remove(); box.remove(); t.note(''); removeEventListener('pointermove', move, true); removeEventListener('click', click, true); removeEventListener('keydown', key, true); for (const k of blocked) removeEventListener(k, stop, true); };
    addEventListener('pointermove', move, true); addEventListener('click', click, true); addEventListener('keydown', key, true);
    for (const k of blocked) addEventListener(k, stop, true);
    t.note('Click something. Esc to cancel');
  }

  function variables() {
    const spec = {};
    for (const s of document.styleSheets) {
      if (s.ownerNode === sheet) continue;
      let list = []; try { list = s.cssRules; } catch { /* somebody else's */ }
      for (const r of list) if (r.selectorText === ':root') for (const p of r.style) if (p.startsWith('--')) spec[p] = isColour(read(':root', p)) ? paint(':root', p) : { kind: 'text', get: () => read(':root', p), set: (v) => put(':root', p, v), own: own(':root', p) };
    }
    t.add(`${at}/Variables`, null, spec);
  }

  return {
    name: 'css',
    install(tinker) {
      t = tinker;
      document.head.append(sheet);
      t.add(`${at}/Element`, null, { pick: { kind: 'button', label: 'Pick', set: pick } });
      t.add(`${at}/Variables`, null, null, { lazy: variables });
    },
    changes: () => Object.entries(rules).flatMap(([s, ps]) => Object.entries(ps).map(([p, v]) => ({ src, line: `${s} { ${p}: ${was[id(s, p)] || '?'} -> ${v} }` }))),
    reset() { for (const s of Object.keys(rules)) delete rules[s]; for (const k of Object.keys(was)) delete was[k]; draw(); },
    bypass(on) { sheet.disabled = on; },
    save: () => (Object.keys(rules).length ? JSON.parse(JSON.stringify({ rules, was })) : null),
    load(data) { Object.assign(was, data.was); for (const [s, ps] of Object.entries(data.rules || {})) for (const [p, v] of Object.entries(ps)) put(s, p, v); },
  };
}
