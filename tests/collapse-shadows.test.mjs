import test from 'node:test';
import assert from 'node:assert/strict';
import { Particles } from '../src/engine/particles.js';
import { M } from '../src/shared/materials.js';

function scene() {
  const uploads = [], draws = [], offsets = [];
  const noop = () => {};
  const gl = {
    createVertexArray: noop, bindVertexArray: noop, createBuffer: noop, bindBuffer: noop,
    enableVertexAttribArray: noop, vertexAttribDivisor: noop,
    vertexAttribPointer(slot, size, type, norm, stride, offset) { if (slot === 2) offsets.push(offset); },
    bufferData(target, data) {
      if (data instanceof Uint8Array) assert.equal(new Set(data).size, 8);
    },
    bufferSubData(target, offset, data, from, length) { uploads.push(length); },
    drawElementsInstanced(mode, count, type, offset, n) { draws.push([count, n]); },
  };
  const p = new Particles(gl, { solid: () => false });
  return { p, gl, uploads, draws, offsets };
}

test('falling walls cast from their current pose and share one upload across cascades', () => {
  const { p, gl, uploads, draws } = scene();
  const planes = new Float32Array(24), r = { stats: { draws: 0 } };
  p.falling(1, 10, 5, M.GLASS_C, 0);
  p.debris(2, 10, 5, M.CONCRETE, 2);
  p.falling(3, 10, 5, M.CONCRETE, 0);
  p.chunkOf(4, 10, 5, M.CONCRETE, 1, 1);
  p.update(.05);
  p.prepareCubes(gl, new Float32Array(9), 1, new Float32Array(18), 2);
  assert.equal(p.glassAt, 7);
  assert.equal(p.glassN, 1);
  assert.equal(p.cubeInst[1], p.c[3 * p.CF + 1]);
  assert.equal(p.cubeInst[7], p.c[3 * p.CF + 10]);
  assert.equal(p.cubeInst[p.glassAt * 9], p.c[0]);
  for (const i of [0, 1]) p.drawShadow(gl, r, i, p.shadowCount(i, planes));
  assert.deepEqual(draws, [[36, 3], [36, 2]]);
  assert.deepEqual(uploads, [8 * 9, 8 * 8]);
  p.update(6);
  p.prepareCubes(gl);
  assert.equal(p.shadowCount(0, planes), 0);
  assert.equal(p.glassN, 0);
  assert.equal(p.glassAt, 0);
});

test('off-cascade rubble leaves bike shadows and resets instance offsets', () => {
  const { p, gl, offsets } = scene();
  p.falling(50, 10, 5, M.CONCRETE, 0);
  p.prepareCubes(gl, new Float32Array(9), 1);
  const planes = new Float32Array(24);
  planes.set([-1, 0, 0, 25]);
  assert.equal(p.shadowCount(0, planes), 1);
  assert.equal(p.shadowCount(1, planes), 0);
  p.drawShadow(gl, { stats: { draws: 0 } }, 0, 1);
  assert.deepEqual(offsets.slice(-2), [36, 0]);
});

test('a full cube buffer keeps glass and debris separate and clips extra instances', () => {
  const { p, gl, uploads } = scene();
  const capacity = p.c.length / p.CF;
  for (let i = 0; i < capacity / 2; i++) {
    p.falling(i, 12, 4, M.GLASS_C, 0);
    p.debris(i, 11, 4, M.CONCRETE, 1);
  }
  p.prepareCubes(gl, new Float32Array(9), 1, new Float32Array(9), 1);
  assert.equal(p.shadowCount(0, new Float32Array(24)), 0);
  assert.equal(p.glassAt, capacity / 2);
  assert.equal(p.glassN, capacity / 2);
  assert.equal(p.cubeInst[p.glassAt * 9], .5);
  assert.equal(p.cubeInst[(capacity - 1) * 9], capacity / 2 - .5);
  assert.deepEqual(uploads, [capacity * 9, capacity * 8]);
});
