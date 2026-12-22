// The map as the game shows it: ready-made pictures, drawn beforehand by a worker (mapbake.js) and only unpacked here as they come into
// view, which the browser does on threads of its own. Nothing is drawn on the game's own time, so neither the minimap nor the big map
// costs a frame to fill in. Where there is no such worker to be had, they are drawn here after all, a little at a time.
import { WX, WZ } from '../../shared/constants.js';
import { LEVELS, GUT, TacMap, bakedTiles, isBaked } from './tacmap.js';

const KEEP = 120, OPENING = 8, FADE = 160;

export class MapTiles {
  constructor(newProvidence, layout) {
    this.layout = layout;
    this.packed = new Map();    // every picture there is so far, still packed
    this.tiles = new Map();     // the ones unpacked and ready to draw
    this.opening = new Set();
    this.queues = new Map();    // what each map is after, most urgent first
    this.names = [];
    this.news = null;           // called when something new can be shown
    this.clock = 0;
    this.painter = null;
    this.asked = '';
    this.late = new Set();      // looked for and not there: they fade in when they come
    this.hello = new Promise((go) => { this.said = go; });
    try {
      if (typeof OffscreenCanvas === 'undefined' || !OffscreenCanvas.prototype.convertToBlob) throw new Error('no OffscreenCanvas');
      const w = this.worker = new Worker(new URL('./mapbake.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => this.heard(e.data);
      w.onerror = (e) => { console.warn('map worker', e.message); this.alone(); };
      w.postMessage({ t: 'init', newProvidence });
    } catch (e) { this.alone(); }
  }

  heard(m) {
    if (m.t === 'hello') this.said();
    else if (m.t === 'names') this.names = m.names;
    else if (m.t === 'tiles') {
      for (const [key, blob] of m.list) { this.packed.set(key, blob); if (key[0] === '0') this.after('all', [key], true); }
      this.unpack();
    } else if (m.t === 'done') this.worker = null;
    else if (m.t === 'fail') { console.warn('map worker', m.why); this.alone(); }
  }

  // No worker: the map is drawn on this thread (pump).
  alone() { this.worker = null; this.local = true; this.said(); }

  after(who, keys, add = false) { this.queues.set(who, add ? [...(this.queues.get(who) || []), ...keys] : keys); }

  // Unpacks what is wanted, a few at a time.
  unpack() {
    const missing = [];
    for (const [who, keys] of this.queues) {
      const left = [];
      for (const key of keys) {
        if (this.tiles.has(key) || this.opening.has(key)) continue;
        const blob = this.packed.get(key);
        if (!blob) { left.push(key); missing.push(key); continue; }
        if (this.opening.size >= OPENING) { left.push(key); continue; }
        this.opening.add(key);
        createImageBitmap(blob).then((c) => this.add(key, c), () => this.packed.delete(key)).finally(() => { this.opening.delete(key); this.unpack(); });
      }
      this.queues.set(who, left);
    }
    if (this.worker && missing.length) { const list = missing.join(' '); if (list !== this.asked) { this.asked = list; this.worker.postMessage({ t: 'want', keys: missing }); } }
  }

  add(key, c) {
    this.tiles.set(key, { c, lv: +key[0], at: ++this.clock, born: 0 });
    // The closer-in ones nobody has looked at for longest are put away again. The whole-state level always stays out.
    if (this.tiles.size > KEEP + 40) {
      const old = [...this.tiles].filter(([, t]) => t.lv > 0).sort((a, b) => a[1].at - b[1].at);
      for (const [k, t] of old.slice(0, this.tiles.size - KEEP)) { if (t.c.close) t.c.close(); else t.c.width = t.c.height = 0; this.tiles.delete(k); }
    }
    if (this.news) this.news();
  }

  // Only without the worker: some of the drawing, for so many milliseconds.
  pump(ms) {
    if (!this.local) return;
    if (!this.painter) {
      if (!this.layout()) return;
      this.painter = new TacMap(this.layout()); this.names = this.painter.names;
      this.after('all', bakedTiles(0));
    }
    const t0 = performance.now();
    do {
      if (!this.job) {
        let key;
        for (const keys of this.queues.values()) if ((key = keys.find((k) => !this.tiles.has(k)))) break;
        if (!key) return;
        this.job = { key, it: this.painter.steps(...key.split(',').map(Number)) };
      }
      const r = this.job.it.next();
      if (r.done) { const { key } = this.job; this.job = null; this.add(key, r.value); }
    } while (performance.now() - t0 < ms);
  }

  // The tiles of one level that cover a box, those in the middle first, and only the ones there are pictures of.
  cover(lv, x0, z0, x1, z1) {
    const { b } = LEVELS[lv], cx = (x0 + x1) / 2 / b - .5, cz = (z0 + z1) / 2 / b - .5, out = [];
    for (let j = Math.floor(z0 / b); j * b < z1; j++) for (let i = Math.floor(x0 / b); i * b < x1; i++) if (isBaked(lv, i, j)) out.push([i, j]);
    return out.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cz) - Math.hypot(q[0] - cx, q[1] - cz)).map(([i, j]) => `${lv},${i},${j}`);
  }

  level(s) { const lv = LEVELS.findIndex((l) => l.s >= s * .96); return lv < 0 ? 3 : lv; }

  // The ground round a spot at the minimap's scale, ready for when it is shown.
  around(x, z, r) { this.after('near', this.cover(3, x - r, z - r, x + r, z + r)); this.unpack(); }
  ready(x, z, r = 70) { return this.cover(3, x - r, z - r, x + r, z + r).every((k) => this.tiles.has(k)); }

  // Draws what can be seen of the box x0..x1, z0..z1 onto ctx, whose own transform turns blocks into pixels at scale s. A tile that is not
  // unpacked yet is shown from a wider level meanwhile, and then fades in over it. who says which map is asking; ahead is how far past the
  // box to get ready as well, and next is the scale it is on its way to (the big map,
  // which can zoom). Returns
  // false while it has to be drawn again on the next frame. (What has still to arrive says so itself: news.)
  draw(ctx, s, x0, z0, x1, z1, who = 'map', ahead = 0, next = 0) {
    const lv = this.level(s), now = performance.now(), seen = this.cover(lv, x0, z0, x1, z1);
    const want = [...seen, ...this.cover(lv, x0 - ahead, z0 - ahead, x1 + ahead, z1 + ahead)];
    if (next) for (let l = lv + 1; l <= Math.min(3, Math.max(lv + 1, this.level(next))); l++) {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, k = Math.min(1, s / Math.max(LEVELS[l - 1].s, s)) / 2;
      want.push(...this.cover(l, cx - (x1 - x0) * k, cz - (z1 - z0) * k, cx + (x1 - x0) * k, cz + (z1 - z0) * k));
    }
    // And the next wider level, for zooming out again.
    if (next && lv > 1) want.push(...this.cover(lv - 1, x0 - (x1 - x0) / 2, z0 - (z1 - z0) / 2, x1 + (x1 - x0) / 2, z1 + (z1 - z0) / 2));
    this.after(who, [...new Set(want)].filter((k) => !this.tiles.has(k)));
    this.unpack();
    const alpha = ctx.globalAlpha;
    let whole = true, fading = false;
    for (const key of seen) {
      const t = this.tiles.get(key);
      if (!t) { whole = false; this.late.add(key); continue; }
      if (!t.born) t.born = this.late.delete(key) ? now : -1e9;
      if (now - t.born < FADE) { whole = false; fading = true; }
    }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const { b } = LEVELS[lv], inside = isBaked(lv, Math.floor(x0 / b), Math.floor(z0 / b)) && isBaked(lv, Math.floor(x1 / b), Math.floor(z1 / b));
    for (let l = whole && inside ? lv : 0; l <= lv; l++) {
      const { b: size, s: q } = LEVELS[l], g = GUT / q;
      for (const key of l === lv ? seen : this.cover(l, x0, z0, x1, z1)) {
        const t = this.tiles.get(key);
        if (!t) continue;
        t.at = ++this.clock;
        const [, i, j] = key.split(',');
        if (l === lv && now - t.born < FADE) ctx.globalAlpha = alpha * Math.max(.05, (now - t.born) / FADE);
        ctx.drawImage(t.c, i * size - g, j * size - g, size + g * 2, size + g * 2);
        ctx.globalAlpha = alpha;
      }
    }
    return !fading && (whole || !this.local);
  }
}
