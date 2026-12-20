// Paint on the faces of blocks: a picture of four by four pixels for each painted face, over the block's own colour. A map of which
// blocks are painted covers a few stretches of ground (the settlements it is for), with a list after it for each of the pictures on the five
// faces of its painted blocks, and the block shader looks each face up in the two as it draws (the FACE_PAINT parts of CHUNK_FS). A face that
// looks like one already there shares its picture. What is kept is the paint on the blocks as they were built: a block that goes takes its
// paint with it, falling pieces and all, and something else put there has none; the same block put back has it again. A window is the
// exception: its frame is painted on the glass, and stays in the wall when the glass is shot out of it, until the wall goes too.
import { CRACKED, MOVING, isGlass } from '../shared/materials.js';

const TILE = 4, ROW = 256;
const BARE = 32768;   // on a block's number in the map: the glass is out, and its paint is the frame's, not the falling glass's
// For each face, S E N W U: which way it looks, in the block shader's numbering, where its first corner is, and the two ways along it.
const SIDES = [[4, [0, 0, 1], [1, 0, 0], [0, 1, 0]], [0, [1, 0, 0], [0, 1, 0], [0, 0, 1]], [5, [0, 0, 0], [0, 1, 0], [1, 0, 0]], [1, [0, 0, 0], [0, 0, 1], [0, 1, 0]], [2, [0, 1, 0], [0, 0, 1], [1, 0, 0]]];

export class FacePaint {
  // The stretches of ground: the near corner and size in blocks of each, [x, y, z, sx, sy, sz].
  constructor(areas) {
    this.cells = 0;
    this.areas = areas.map(([x, y, z, sx, sy, sz]) => { const from = this.cells; this.cells += sx * sy * sz; return { x, y, z, sx, sy, sz, from, count: 0, list: 0 }; });
    this.built = new Uint8Array(this.cells);     // the blocks it was painted on
    this.faces = new Map();                      // the pictures of each painted block, by its place in built
    this.drawn = new WeakMap();                  // where the pictures already drawn are, by what draws them and their size
    this.index = null;                           // the map and the list, once everything is painted
    this.stale = new Set();
    this.panes = new Map();                      // the window each block of painted glass is part of
    this.rims = new Map();                       // the windows each block of wall has in it
    this.bare = new Set();                       // the windows with a frame standing where glass has gone
    this.atlas = new Uint32Array(TILE * ROW * TILE * ROW);
    this.tiles = new Map();                      // each picture there is, by its sixteen pixels, and where on the sheet it went
    this.next = 1;
    this.easel = document.createElement('canvas');
    this.ctx = this.easel.getContext('2d', { willReadFrequently: true });
  }

  area(x, y, z) { return this.areas.find((a) => x >= a.x && y >= a.y && z >= a.z && x < a.x + a.sx && y < a.y + a.sy && z < a.z + a.sz); }
  cell(x, y, z) { const a = this.area(x, y, z); return a ? a.from + x - a.x + a.sx * (z - a.z + a.sz * (y - a.y)) : -1; }

  // The same shape of call the generator's builders use, so whatever builds a wall in the world can lay it down here.
  box(x0, y0, z0, x1, y1, z1, id) {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const k = this.cell(x, y, z); if (k >= 0) this.built[k] = id; }
  }

  // A picture w by h blocks on one side of a wall, from its lower left as you face it; on top of things ('U'), as seen from the south.
  panel(x, y, z, side, w, h, draw) {
    const face = ['S', 'E', 'N', 'W', 'U'].indexOf(side), slots = this.picture(w, h, draw);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = x + [1, 0, -1, 0, 1][face] * i, b = y + (face === 4 ? 0 : j), c = z + [0, -1, 0, 1, 0][face] * i - (face === 4 ? j : 0), k = this.cell(a, b, c);
      if (k < 0 || !this.built[k]) throw new Error(`Nothing to paint at ${a},${b},${c}`);
      let f = this.faces.get(k);
      if (!f) { this.faces.set(k, f = [0, 0, 0, 0, 0]); f.area = this.area(a, b, c); f.id = ++f.area.count; }
      f[face] = slots[j * w + i];
    }
  }

  // Where on the sheet each block of a picture is, the bottom row first. The same picture again, a window frame say, is not drawn twice.
  picture(w, h, draw) {
    let sizes = this.drawn.get(draw);
    if (!sizes) this.drawn.set(draw, sizes = new Map());
    const key = w * 4096 + h, W = w * TILE, H = h * TILE;
    if (sizes.has(key)) return sizes.get(key);
    if (this.easel.width < W) this.easel.width = W;
    if (this.easel.height < H) this.easel.height = H;
    this.ctx.clearRect(0, 0, W, H);
    draw(this.ctx, W, H);
    const px = new Uint32Array(this.ctx.getImageData(0, 0, W, H).data.buffer), slots = new Uint16Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const at = (h - 1 - j) * TILE * W + i * TILE;
      let look = '';
      for (let k = 0; k < TILE * TILE; k++) look += px[at + (k >> 2) * W + (k & 3)] + ',';
      let slot = this.tiles.get(look);
      if (slot === undefined) {
        slot = this.next++;
        if (slot >= ROW * ROW) throw new Error('No room for more painted faces');
        this.tiles.set(look, slot);
        for (let y = 0; y < TILE; y++) this.atlas.set(px.subarray(at + y * W, at + y * W + TILE), (Math.floor(slot / ROW) * TILE + y) * ROW * TILE + slot % ROW * TILE);
      }
      slots[j * w + i] = slot;
    }
    sizes.set(key, slots);
    return slots;
  }

  // Everything is painted: the map, with nothing on it yet, and the list after it.
  seal() {
    let end = this.cells;
    for (const a of this.areas) {
      if (a.count >= BARE) throw new Error('Too many painted blocks in one place');
      a.list = end; end += 5 * (a.count + 1);
    }
    this.rows = Math.ceil(end / 2048);
    this.index = new Uint16Array(2048 * this.rows);
    for (const f of this.faces.values()) this.index.set(f, f.area.list + 5 * f.id);
    this.glaze();
  }

  // Every window there is: the painted glass that hangs together, and the wall it is set in.
  glaze() {
    const framed = (k) => this.faces.has(k) && isGlass(this.built[k]);
    for (const first of this.faces.keys()) {
      if (!framed(first) || this.panes.has(first)) continue;
      const pane = { rim: 0, lost: new Set(), out: new Set() }, rim = new Set(), todo = [first];
      this.panes.set(first, pane);
      while (todo.length) {
        const k = todo.pop(), f = this.faces.get(k), [x, y, z] = this.place(k);
        for (const [dx, dy, dz] of [[0, 1, 0], [0, -1, 0], ...(f[0] || f[2] ? [[1, 0, 0], [-1, 0, 0]] : []), ...(f[1] || f[3] ? [[0, 0, 1], [0, 0, -1]] : [])]) {
          const q = this.cell(x + dx, y + dy, z + dz);
          if (q < 0 || !this.built[q]) continue;
          if (!framed(q)) { if (!isGlass(this.built[q])) rim.add(q); } else if (!this.panes.has(q)) { this.panes.set(q, pane); todo.push(q); }
        }
      }
      pane.rim = rim.size;
      for (const q of rim) { const held = this.rims.get(q); if (held) held.push(pane); else this.rims.set(q, [pane]); }
    }
  }

  // Where a block is, from its place in built.
  place(k) {
    const a = this.areas.find((q) => k >= q.from && k < q.from + q.sx * q.sy * q.sz), i = k - a.from;
    return [a.x + i % a.sx, a.y + Math.floor(i / (a.sx * a.sz)), a.z + Math.floor(i / a.sx) % a.sz];
  }

  put(k, id) { if (this.index[k] !== id) { this.index[k] = id; this.stale.add(k >> 11); } }
  show(k, on) { this.put(k, on ? this.faces.get(k).id : 0); }

  // A block put somewhere; a shutter on the move is still the shutter, and cracked glass still the window. One taken away is left alone:
  // nothing is drawn there, and its falling piece still wants its paint.
  touch(x, y, z, id) {
    const k = this.cell(x, y, z);
    if (k < 0) return;
    const was = this.built[k], pane = this.panes.get(k), held = this.rims.get(k);
    if (id && this.faces.has(k)) this.show(k, id === was || id === MOVING[was] || id === CRACKED[was]);
    if (pane) { if (id) pane.out.delete(k); else pane.out.add(k); this.settle(pane); }
    if (held) for (const q of held) { if (id) q.lost.delete(k); else q.lost.add(k); this.settle(q); }
  }

  // The frame stands where the glass has gone, as long as half the wall round the window does. Once it does not, the paint is the glass's
  // again, and comes down on it.
  settle(pane) {
    const stands = pane.out.size > 0 && pane.lost.size * 2 <= pane.rim;
    for (const k of pane.out) this.put(k, this.faces.get(k).id + (stands ? BARE : 0));
    if (stands) this.bare.add(pane); else if (!this.bare.delete(pane)) return;
    this.reframe = true;
  }

  // The frames standing with no glass in them, as faces for the block shader (drawn in its glass pass 3, the paint and nothing between), and
  // which of them are in each chunk. Null if there are none.
  frames(gl) {
    if (this.reframe) {
      this.reframe = false;
      const chunks = new Map(), out = [];
      for (const pane of this.bare) for (const k of pane.out) {
        const at = this.place(k), key = this.chunk(...at.map((v) => v >> 5)), f = this.faces.get(k);
        if (!chunks.has(key)) chunks.set(key, []);
        for (let s = 0; s < 5; s++) if (f[s]) chunks.get(key).push([k, at, s]);
      }
      const parts = new Map();
      for (const [key, list] of chunks) {
        parts.set(key, [out.length / 32, list.length]);
        for (const [k, at, s] of list) {
          const [n, o, u, v] = SIDES[s];
          for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) out.push(...at.map((c, i) => (c & 31) + o[i] + u[i] * a + v[i] * b), n, this.built[k], 3, 255, 0);   // in full daylight, as the mesher has all of a settlement
        }
      }
      const L = this.left || (this.left = { vao: gl.createVertexArray(), vbo: gl.createBuffer() });
      L.parts = parts; L.quads = out.length / 32;
      gl.bindVertexArray(L.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, L.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(out), gl.DYNAMIC_DRAW);
      for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribIPointer(i, 4, gl.UNSIGNED_BYTE, 8, i * 4); }
      gl.bindVertexArray(null);
    }
    return this.bare.size ? this.left : null;
  }

  chunk(cx, cy, cz) { return cx + 1024 * (cz + 1024 * cy); }

  // Everything as it was built, then whatever has been changed since: a save's edits, chunk by chunk.
  sync(edits, CW, CD) {
    if (!this.index) this.seal();
    for (const k of this.faces.keys()) this.show(k, true);
    for (const pane of this.panes.values()) { pane.out.clear(); pane.lost.clear(); }
    this.bare.clear(); this.reframe = true;
    for (const [i, m] of edits) {
      const cx = i % CW, cz = Math.floor(i / CW) % CD, cy = Math.floor(i / (CW * CD));
      if (!this.areas.some((a) => cx * 32 + 32 > a.x && cx * 32 < a.x + a.sx && cz * 32 + 32 > a.z && cz * 32 < a.z + a.sz && cy * 32 < a.y + a.sy)) continue;
      for (const [q, id] of m) this.touch(cx * 32 + (q & 31), cy * 32 + ((q >> 5) & 31), cz * 32 + (q >> 10), id);
    }
  }

  // Two textures of its own on two units nothing else uses, so they only have to be put there once.
  upload(gl) {
    const start = (unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    };
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    start(12);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, 2048, this.rows, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, this.index);
    start(13);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TILE * ROW, TILE * ROW, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(this.atlas.buffer));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 2);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
    this.stale.clear();
  }

  // Once a frame: only the rows of the map that changed.
  flush(gl) {
    if (!this.stale.size) return;
    gl.activeTexture(gl.TEXTURE12);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const row of this.stale) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, 2048, 1, gl.RED_INTEGER, gl.UNSIGNED_SHORT, this.index.subarray(row * 2048, row * 2048 + 2048));
    gl.activeTexture(gl.TEXTURE0);
    this.stale.clear();
  }

  // bare: what to make of paint that is the frame's (BARE).
  chunkShader(fs, bare = `id&=${BARE - 1};`) {
    return fs.replace('void main(){', () => `
#define FACE_PAINT
uniform highp usampler2D uFaceIndex;
uniform sampler2D uFaceTiles;
vec4 facePaint(vec3 vp,vec3 sw,vec3 n){
  // Worked out first: how fine to read it has to be asked for every pixel, painted or not.
  float lod=clamp(log2(max(.001,length(fwidth(sw))*4.)),0.,2.);
  ivec3 at=ivec3(floor(sw)),p;
  int key=-1,list=0;${this.areas.map((a) => `
  p=at-ivec3(${a.x},${a.y},${a.z});
  if(all(greaterThanEqual(p,ivec3(0)))&&all(lessThan(p,ivec3(${a.sx},${a.sy},${a.sz})))) { key=${a.from}+p.x+${a.sx}*(p.z+${a.sz}*p.y);list=${a.list}; }`).join('')}
  if(n.y<-.5||key<0) return vec4(0.);
  int id=int(texelFetch(uFaceIndex,ivec2(key%2048,key/2048),0).r);
  ${bare}
  if(id==0) return vec4(0.);
  int f=n.z>.5?0:n.x>.5?1:n.z<-.5?2:n.x<-.5?3:4;
  key=list+5*id+f;
  int slot=int(texelFetch(uFaceIndex,ivec2(key%2048,key/2048),0).r);
  if(slot==0) return vec4(0.);
  vec3 q=fract(sw);
  vec2 uv=vec2(f==1?1.-q.z:f==2?1.-q.x:f==3?q.z:q.x,f==4?q.z:1.-q.y);
  float pad=exp2(ceil(lod))/8.;
  vec4 ink=textureLod(uFaceTiles,(vec2(slot%${ROW},slot/${ROW})+clamp(uv,vec2(pad),vec2(1.-pad)))/${ROW}.,lod);
  return vec4(pow(ink.rgb,vec3(2.2)),ink.a);
}
void main(){`);
  }

  // A falling piece keeps the look of the block it was (see standing() in CUBE_FS), and that goes for its paint. If that shader changes
  // so that this no longer fits, say so rather than draw it wrong.
  cubeShader(fs) {
    const swap = (find, put) => { if (fs.split(find).length !== 2) throw new Error(`The falling block shader has changed: ${find}`); fs = fs.replace(find, () => put); };
    swap('vec3 standing(', 'vec4 ink=vec4(0.);\nvec3 standing(');
    swap('vec3 col=blockTone(pow(vCol,vec3(2.2)),', 'vec3 col=blockTone(mix(pow(vCol,vec3(2.2)),ink.rgb,(flags&2)==0?ink.a:0.),');
    swap('if(uGlassPass==1){ gA=alpha;', 'c=mix(c,shade(ink.rgb,vWorld,N,sky,ao,dist),ink.a);alpha=mix(alpha,1.,ink.a);\n    if(uGlassPass==1){ gA=alpha;');
    swap('bool home=vLook.w>1.5;', 'bool home=vLook.w>1.5;\n  ink=facePaint(vHome.xyz,swH,round(vLocN));\n  if(!home)ink=vec4(0.);');
    return this.chunkShader(fs, `if(id>=${BARE}) id=0;`);
  }
}
