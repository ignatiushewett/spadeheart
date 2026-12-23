// Builds the prologue's set (prologueset.js) off the main thread: a chunk asked for comes back as a mesh.
import { makeMesher } from './mesher.js';
import { SET, fillSet } from './prologueset.js';
import { CS } from './constants.js';

// (The mesher asks the island's plan how high things stand round a face. There is no plan out here: everything is open to the sky.)
const mesh = makeMesher({ height: [], terr: [], lot: [], edge: [], ground: null }, undefined, true);
const cx0 = SET.x / CS, cz0 = SET.z / CS;

self.onmessage = (e) => {
  const [cx, cy, cz, part] = e.data, data = fillSet(cx, cy, cz, part);
  if (!data) { self.postMessage({ cx, cy, cz, part, oq: 0, gq: 0 }); return; }
  const r = mesh(data, cx + cx0, cy, cz + cz0, 1);
  self.postMessage({ cx, cy, cz, part, verts: r.verts, oq: r.opaqueQuads, gq: r.glassQuads }, [r.verts.buffer]);
};
