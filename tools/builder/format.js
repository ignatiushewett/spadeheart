// The structure file: what the builder saves, exports and imports, and what the game can read later to put a structure in the world.
// Nothing in here touches the page, so the game (or a node script) can import it as it is. The whole format is described in
// tools/builder/README.md; in short it is a JSON object:
//
//   {
//     "format": "spadeheart-structure", "version": 1,
//     "name": "Corner shop", "description": "...",
//     "created": "2026-11-28T10:00:00.000Z", "updated": "...",
//     "size": [sx, sy, sz],        the box the voxels fill, trimmed to what is built
//     "origin": [ox, oy, oz],      the point in that box that goes on the spot it is built at (the middle of the build plate, at ground level)
//     "palette": ["AIR", "BRICK_R", ...],   materials by NAME (the keys of M), never by number, so a reordered material table still loads
//     "rle": [count, entry, count, entry, ...],   runs of palette entries, x fastest, then z, then y from the ground up
//     "editor": { "volume": [vx, vy, vz] }   the build volume it was made in, so it opens back up the same size
//   }
import { M } from '../../src/shared/materials.js';

export const FORMAT = 'spadeheart-structure';
export const VERSION = 1;

// The name of each material id: the key it has in M. NAMES has lower-case names for some of the later materials, so it is not used.
export const KEY_OF = [];
for (const [k, id] of Object.entries(M)) if (KEY_OF[id] === undefined) KEY_OF[id] = k;

// Finds a material by name: exactly as written first, then ignoring case. Returns undefined for one the table does not have.
const lower = new Map(Object.entries(M).map(([k, id]) => [k.toLowerCase(), id]));
export function idOf(name) {
  if (typeof name !== 'string') return undefined;
  if (Object.prototype.hasOwnProperty.call(M, name)) return M[name];
  return lower.get(name.toLowerCase());
}

// The smallest box round everything built in a volume, or null if nothing is.
export function bounds(vol) {
  const { sx, sy, sz, data } = vol;
  let x0 = sx, y0 = sy, z0 = sz, x1 = -1, y1 = -1, z1 = -1;
  for (let y = 0, i = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++, i++) {
    if (!data[i]) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return x1 < 0 ? null : { x0, y0, z0, x1, y1, z1 };
}

// The volume's anchor: the middle of the build plate at ground level.
export const anchorOf = (vol) => [vol.sx >> 1, 0, vol.sz >> 1];

// Volume -> file object. vol is { sx, sy, sz, data } with data indexed x + sx * (z + sz * y).
export function encode(vol, meta = {}) {
  const b = bounds(vol);
  const now = new Date().toISOString();
  const [ax, ay, az] = anchorOf(vol);
  const out = {
    format: FORMAT,
    version: VERSION,
    name: String(meta.name || 'Untitled'),
    description: String(meta.description || ''),
    created: meta.created || now,
    updated: meta.updated || now,
    size: [0, 0, 0],
    origin: [ax, ay, az],
    palette: ['AIR'],
    rle: [],
    editor: { volume: [vol.sx, vol.sy, vol.sz] },
  };
  if (!b) return out;
  const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1, d = b.z1 - b.z0 + 1;
  out.size = [w, h, d];
  out.origin = [ax - b.x0, ay - b.y0, az - b.z0];
  const entry = new Map([[0, 0]]);
  let run = 0, cur = -1;
  for (let y = b.y0; y <= b.y1; y++) for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) {
    const id = vol.data[x + vol.sx * (z + vol.sz * y)];
    let e = entry.get(id);
    if (e === undefined) { e = out.palette.length; entry.set(id, e); out.palette.push(KEY_OF[id] || 'AIR'); }
    if (e === cur) run++;
    else { if (run) out.rle.push(run, cur); cur = e; run = 1; }
  }
  if (run) out.rle.push(run, cur);
  return out;
}

// File object -> { size, origin, voxels (material ids, same order as the file), unknown (names this material table lacks), meta }.
// Throws with a readable message if the object is not a structure.
export function decode(obj) {
  if (!obj || typeof obj !== 'object') throw new Error('Not a structure file');
  if (obj.format !== FORMAT) throw new Error(`Not a structure file (format is ${JSON.stringify(obj.format)})`);
  if (!(obj.version >= 1)) throw new Error('Structure file has no version');
  if (obj.version > VERSION) throw new Error(`Structure file is version ${obj.version}; this builder reads up to ${VERSION}`);
  const size = obj.size, origin = obj.origin || [0, 0, 0];
  if (!Array.isArray(size) || size.length !== 3 || size.some((v) => !Number.isInteger(v) || v < 0 || v > 1024)) throw new Error('Bad size');
  const n = size[0] * size[1] * size[2];
  const palette = Array.isArray(obj.palette) ? obj.palette : ['AIR'];
  const unknown = [];
  const ids = palette.map((name) => {
    const id = idOf(name);
    if (id === undefined) { unknown.push(String(name)); return 0; }
    return id;
  });
  const voxels = new Uint8Array(n);
  const rle = Array.isArray(obj.rle) ? obj.rle : [];
  let p = 0;
  for (let i = 0; i + 1 < rle.length; i += 2) {
    const run = rle[i], e = rle[i + 1];
    if (!Number.isInteger(run) || run < 0 || !Number.isInteger(e) || e < 0 || e >= ids.length) throw new Error('Bad voxel data');
    if (p + run > n) throw new Error('Voxel data runs past the size');
    voxels.fill(ids[e], p, p + run);
    p += run;
  }
  if (n && p !== n) throw new Error(`Voxel data is ${p} voxels, size says ${n}`);
  return {
    size: size.slice(),
    origin: origin.slice(0, 3).map((v) => Math.round(+v || 0)),
    voxels,
    unknown,
    meta: {
      name: String(obj.name || 'Untitled'),
      description: String(obj.description || ''),
      created: obj.created || null,
      updated: obj.updated || null,
      volume: obj.editor && Array.isArray(obj.editor.volume) ? obj.editor.volume.slice(0, 3) : null,
    },
  };
}
