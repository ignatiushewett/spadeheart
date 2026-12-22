// The build volume: a box of voxels sitting on the ground, with the edits made to it (and their undo), and the ray that finds which
// block the crosshair is on. Coordinates are the builder's own: x and z across the plate from its corner, y up from the ground (y 0 is
// the first layer standing on it).
import { CS } from '../../src/shared/constants.js';

export class Volume {
  constructor(sx, sy, sz) {
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.data = new Uint8Array(sx * sy * sz);
    this.dirty = new Set();   // chunk keys to mesh again
    this.version = 0;         // goes up with every change, for autosave
    this.markAll();
  }

  get cx() { return Math.ceil(this.sx / CS); }
  get cy() { return Math.ceil(this.sy / CS); }
  get cz() { return Math.ceil(this.sz / CS); }

  inside(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz; }
  index(x, y, z) { return x + this.sx * (z + this.sz * y); }
  get(x, y, z) { return this.inside(x, y, z) ? this.data[this.index(x, y, z)] : 0; }

  markAll() {
    this.dirty.clear();
    for (let y = 0; y < this.cy; y++) for (let z = 0; z < this.cz; z++) for (let x = 0; x < this.cx; x++) this.dirty.add(`${x},${y},${z}`);
  }

  // A change near (x, z) shows in more than its own chunk: the faces and corner shading of its neighbours, and the sky light of every
  // face within four columns of it, at any height. So every chunk those reach is meshed again.
  markAround(x0, z0, x1, z1) {
    const ax = Math.max(0, Math.floor((x0 - 5) / CS)), bx = Math.min(this.cx - 1, Math.floor((x1 + 5) / CS));
    const az = Math.max(0, Math.floor((z0 - 5) / CS)), bz = Math.min(this.cz - 1, Math.floor((z1 + 5) / CS));
    for (let y = 0; y < this.cy; y++) for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) this.dirty.add(`${x},${y},${z}`);
    this.version++;
  }

  // Applies a list of changes (flat voxel indices and the ids they become). Returns what they were, for undo.
  apply(idx, ids) {
    const before = new Uint8Array(idx.length);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const sx = this.sx, sxz = this.sx * this.sz;
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k];
      before[k] = this.data[i];
      this.data[i] = ids[k];
      const x = i % sx, z = Math.floor((i % sxz) / sx);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    if (idx.length) this.markAround(x0, z0, x1, z1);
    return before;
  }

  // The voxels of one chunk with a block of padding all round (34 cubed), as the mesher wants them.
  padded(cx, cy, cz, out) {
    const P = CS + 2;
    const ox = cx * CS - 1, oy = cy * CS - 1, oz = cz * CS - 1;
    out.fill(0);
    for (let z = 0; z < P; z++) {
      const wz = oz + z;
      if (wz < 0 || wz >= this.sz) continue;
      for (let y = 0; y < P; y++) {
        const wy = oy + y;
        if (wy < 0 || wy >= this.sy) continue;
        const row = this.sx * (wz + this.sz * wy);
        for (let x = 0; x < P; x++) {
          const wx = ox + x;
          if (wx < 0 || wx >= this.sx) continue;
          out[x + y * P + z * P * P] = this.data[row + wx];
        }
      }
    }
    return out;
  }

  // The first air above the highest block in each column (0 for an empty one), x + sx * z.
  columnTops(out) {
    const { sx, sy, sz, data } = this;
    out.fill(0);
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      for (let y = sy - 1; y >= 0; y--) if (data[x + sx * (z + sz * y)]) { out[x + sx * z] = y + 1; break; }
    }
    return out;
  }

  // A copy of this volume at another size, its contents kept centred on the plate and standing on the ground.
  resized(nx, ny, nz) {
    const v = new Volume(nx, ny, nz);
    const dx = (nx >> 1) - (this.sx >> 1), dz = (nz >> 1) - (this.sz >> 1);
    for (let y = 0; y < Math.min(ny, this.sy); y++) for (let z = 0; z < this.sz; z++) for (let x = 0; x < this.sx; x++) {
      const id = this.data[this.index(x, y, z)];
      if (id && v.inside(x + dx, y, z + dz)) v.data[v.index(x + dx, y, z + dz)] = id;
    }
    return v;
  }

  // Walks a ray from (ox, oy, oz) along (dx, dy, dz) a block at a time. Returns the first block it meets, with the face it came in
  // through, or the ground under the plate (as the cell just below it, y -1, entered from above), or null.
  raycast(ox, oy, oz, dx, dy, dz, maxDist = 200) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = Math.abs(1 / dx), tdy = Math.abs(1 / dy), tdz = Math.abs(1 / dz);
    let tx = dx === 0 ? Infinity : (dx > 0 ? x + 1 - ox : ox - x) * tdx;
    let ty = dy === 0 ? Infinity : (dy > 0 ? y + 1 - oy : oy - y) * tdy;
    let tz = dz === 0 ? Infinity : (dz > 0 ? z + 1 - oz : oz - z) * tdz;
    let nx = 0, ny = 0, nz = 0, t = 0;
    for (let n = 0; n < 2000 && t <= maxDist; n++) {
      if (this.inside(x, y, z) && this.data[this.index(x, y, z)]) return { x, y, z, nx, ny, nz, ground: false, t };
      if (y === -1 && ny === 1 && x >= 0 && z >= 0 && x < this.sx && z < this.sz) return { x, y, z, nx, ny, nz, ground: true, t };
      if (y < -1 && dy <= 0) return null;
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (ty < tz) { y += sy; t = ty; ty += tdy; nx = 0; ny = -sy; nz = 0; }
      else { z += sz; t = tz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
    }
    return null;
  }
}

// Undo and redo: each step is the voxels it changed, what they were and what they became.
export class History {
  constructor(limit = 300) { this.undoS = []; this.redoS = []; this.limit = limit; }
  clear() { this.undoS.length = 0; this.redoS.length = 0; }
  // Makes the change and remembers it. Changes that change nothing are dropped.
  edit(vol, idx, ids) {
    const keep = [];
    for (let k = 0; k < idx.length; k++) if (vol.data[idx[k]] !== ids[k]) keep.push(k);
    if (!keep.length) return false;
    const i2 = new Int32Array(keep.length), a2 = new Uint8Array(keep.length);
    keep.forEach((k, j) => { i2[j] = idx[k]; a2[j] = ids[k]; });
    const before = vol.apply(i2, a2);
    this.undoS.push({ idx: i2, before, after: a2 });
    if (this.undoS.length > this.limit) this.undoS.shift();
    this.redoS.length = 0;
    return true;
  }
  undo(vol) {
    const s = this.undoS.pop();
    if (!s) return false;
    vol.apply(s.idx, s.before);
    this.redoS.push(s);
    return true;
  }
  redo(vol) {
    const s = this.redoS.pop();
    if (!s) return false;
    vol.apply(s.idx, s.after);
    this.undoS.push(s);
    return true;
  }
}
