// The new settlements, on trial: each as it was worked out in the Mercer walkthrough, stood on the plots, gates and lanes it already has. In
// unless the game is started with ?providence=old (see main.js).
//   refit     goes over a finished plan: marks the parts that are rebuilt or added to, and moves the people's places to suit the new rooms
//   drawPart  puts one of those parts in the world, in the worker chunk by chunk and once on the main thread for its painted faces
// What they are made from in common, and Providence itself, is in providence.js; B.S.R.C. is in refuge.js, Carver Yard in carver.js, and the
// Docks, Concord, Fort Vigil and Triage in outposts.js.
import { BUILD, refit as refitProvidence, toolkit } from './providence.js';
import { STATE, refitRefuge } from './refuge.js';
import { MILL, refitCarver } from './carver.js';
import { OUTPOST, refitOutpost } from './outposts.js';

const REFIT = { sheep: refitProvidence, bryant: refitRefuge, garvey: refitCarver }, KITS = { state: STATE, mill: MILL, outpost: OUTPOST };

// clear(x0, z0, x1, z1) frees what an old building blocked, so that the way through the new one is read off it as built.
export function refit(c, clear) {
  (REFIT[c.key] || refitOutpost)(c, clear);
  for (const p of c.parts) p.sash = c.key;   // whose paint its window frames are in
  // Nobody's place is under one of the new tables, or against its post.
  const tables = c.parts.filter((p) => p.t === 'table' && p.refit);
  c.pois = c.pois.filter((q) => (q.kind !== 'patrol' && q.kind !== 'shop') || !tables.some((p) => q.x > p.x0 - .3 && q.x < p.x1 + 1.3 && q.z > p.z0 - .8 && q.z < p.z1 + 1.8));
}

export function drawPart(p, box, bedOf, paint = null) { ((p.kit && KITS[p.kit][p.t]) || BUILD[p.t])(p, toolkit(p, box, paint), bedOf); }
