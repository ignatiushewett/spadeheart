import test from 'node:test';
import assert from 'node:assert/strict';
import { makeMesher } from '../src/shared/mesher.js';
import { CS, WX, STREET_Y } from '../src/shared/constants.js';
import { M } from '../src/shared/materials.js';
import { P } from '../src/shared/layout.js';

function sample(elevation, lod, material, above) {
  const cells = WX * (CS + 7);
  const empty = new Uint8Array(cells);
  const mesh = makeMesher({ height: empty, ground: empty, lot: empty, edge: empty,
    terr: new Int16Array(cells).fill(elevation) });
  const stride = CS + 2, data = new Uint8Array(stride ** 3);
  const base = STREET_Y + elevation, y = base + above, cy = Math.floor(y / CS);
  data[9 + (y % CS + 1) * stride + 9 * stride ** 2] = material;
  const { verts } = mesh(data, 0, cy, 0, lod);
  const result = [];
  for (let i = 0; i < verts.length; i += 8) {
    if (verts[i + 4] !== material) continue;
    result.push({ height: verts[i + 7] >> 4, still: !!(verts[i + 7] & 2),
      above: verts[i + 1] + cy * CS - base });
  }
  assert.ok(result.length);
  return result;
}

test('Olive tracks local terrain at both voxel detail levels and across chunk boundaries', () => {
  for (const elevation of [0, 13, 20, 56]) for (const lod of [0, 1]) {
    for (const id of [M.LEAF, M.LEAF2, M.LEAF3]) {
      for (const v of sample(elevation, lod, id, 7)) {
        assert.equal(v.height, v.above);
        assert.equal(v.still, !!lod);
      }
    }
  }
});

test('tall crowns saturate without wrapping, planted leaves and other vegetation keep their palette', () => {
  for (const v of sample(0, 0, M.LEAF, 18)) assert.equal(v.height, 15);
  for (const [id, above] of [[M.LEAF, 1], [M.LEAF2, 0], [M.WHEAT, 3], [M.CORN, 4], [M.GRASS, 0]]) {
    for (const v of sample(8, 0, id, above)) assert.equal(v.height, 0);
  }
});

test('cut wood follows the grain across a chunk seam and leaves structural logs alone', () => {
  const empty = new Uint8Array(WX * 40);
  const mesh = makeMesher({
    height: empty, ground: empty, lot: empty, edge: empty, terr: empty,
    props: [P.STUMP, 30, 10, 12, 0, 0, P.STUMP, 38, 8, 0, 0, 0],
    binStart: [0, 1, 3], binData: [0, 0, 6]
  }, P.STUMP);
  const stride = CS + 2;
  for (const [x, z, axis] of [[30,10,2], [31,8,1], [32,8,1], [36,9,3], [37,9,0]]) {
    const data = new Uint8Array(stride ** 3);
    data[x % CS + 1 + (STREET_Y + 1) * stride + (z + 1) * stride ** 2] = M.LOG;
    const { verts } = mesh(data, Math.floor(x / CS), 0, 0, 0);
    assert.ok(verts.length);
    for (let i = 7; i < verts.length; i += 8) assert.equal(verts[i] >> 4, axis);
  }
});
