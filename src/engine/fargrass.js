// Grass in the distance: past where the strands round you give out, the meadows and parks still have a nap to them, in tufts drawn as a
// few spikes each, the way the far trees and the far dead stand in for theirs. Where they stand comes from the lie of the land, worked
// out once: a map of the whole world at four blocks to a texel, saying which grass grows there and how high the ground is, both where the
// real blocks are built and where the far scenery stands in for them (which is not always the same, a long way off). The tufts themselves
// are laid out on the card round wherever you are (FAR_GRASS_VS), so nothing here changes as you move.
import { WX, WZ, STREET_Y, WATER_Y, G } from '../shared/constants.js';

export const FAR_GRASS_CELL = 4;
// From where the strands thin out to where the haze has the rest: (in from, fully in, going out, gone), in blocks.
export const FAR_GRASS_BAND = [168, 215, 420, 520];
export const FAR_GRASS_SPACE = 2.2;

// Heights go in two bytes: whole blocks and 255ths of one, offset by sixteen so nothing is below nought.
export function putHeight(tex, o, v) { const k = Math.max(0, Math.min(256 * 255 - 1, Math.round((v + 16) * 255))); tex[o] = (k / 255) | 0; tex[o + 1] = k % 255; }

// The map of it for the island, from its layout.
export function islandGrass(L) {
  const N = FAR_GRASS_CELL, T = 16, W = Math.ceil(WX / N), D = Math.ceil(WZ / N);
  const { terr, ground, mark } = L;
  // r, g: the height of the built ground there; b, a: the height the far scenery draws it at. And which grass, if any, in a second texture
  // of its own.
  const tex = new Uint8Array(W * D * 4), kinds = new Uint8Array(W * D);
  const h = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  // As the far scenery reads the ground (FarCity): over the tunnel it is the hill, and the sea is low.
  const overTunnel = (i) => (mark[i] & 32) && L.height[i] > 0;
  const at = (x, z) => { const i = Math.min(WZ - 1, z) * WX + Math.min(WX - 1, x); return ground[i] === G.WATER ? -4 : overTunnel(i) ? L.height[i] - STREET_Y : terr[i]; };
  const wet = (sx, sz) => sx < 0 || sz < 0 || sx >= WX || sz >= WZ || ground[sz * WX + sx] === G.WATER || (ground[sz * WX + sx] === G.PARK && terr[sz * WX + sx] < -2);
  for (let z = 0; z < WZ; z += T) for (let x = 0; x < WX; x += T) {
    const a = at(x, z), b = at(x + T, z), c = at(x, z + T), e = at(x + T, z + T);
    // Which way the far scenery draws this tile: in steps along a shore, left to the flat ground plane where it is low and open,
    // or as one quad tilted between its corners.
    let coast = false, dry = false;
    for (let sz = z - 8; sz <= z + T + 8 && !(coast && dry); sz += 4) for (let sx = x - 8; sx <= x + T + 8; sx += 4) {
      if (wet(sx, sz)) coast = true;
      else if (sx >= x && sx < x + T && sz >= z && sz < z + T) dry = true;
    }
    const steps = coast && dry, flat = !steps && Math.max(a, b, c, e) <= 2 && L.forestAt(x + 8, z + 8) < .3;
    const y = (t) => Math.max(t, -1);
    for (let cz = z; cz < z + T && cz < WZ; cz += N) for (let cx = x; cx < x + T && cx < WX; cx += N) {
      const sx = Math.min(WX - 1, cx + 2), sz = Math.min(WZ - 1, cz + 2), j = sz * WX + sx, g = ground[j];
      const i = (cz / N) * W + cx / N;
      let kind = 0;
      if (g === G.PARK && terr[j] >= 0 && !overTunnel(j)) kind = h(sx, sz) < .3 ? 2 : 1;
      else if (g === G.FIELD && mark[j] === 6) kind = 3;
      if (!kind) continue;
      const fx = (sx - x) / T, fz = (sz - z) / T;
      const far = steps ? Math.max(terr[j], WATER_Y + .35 - STREET_Y) : flat ? -.04 : (y(a) * (1 - fx) + y(b) * fx) * (1 - fz) + (y(c) * (1 - fx) + y(e) * fx) * fz;
      kinds[i] = kind;
      putHeight(tex, i * 4, terr[j]);
      putHeight(tex, i * 4 + 2, far);
    }
  }
  return { w: W, d: D, tex, kinds };
}

// The spots of a grid of them to draw, out to d blocks from the camera: all round it, or only the part in front of a camera that says what that is (see(d):
// x and z from, x and z to, from where it is). Gives how many across, how many in all, and how far over that is from the middle.
export function gridOf(d, space, see) {
  if (!see) { const side = Math.ceil(d * 2 / space); return [side, side * side, 0, 0]; }
  const [x0, z0, x1, z1] = see(d), side = Math.max(1, Math.ceil((x1 - x0) / space));
  return [side, side * Math.max(1, Math.ceil((z1 - z0) / space)), Math.floor(x0 / space) + (side >> 1), Math.floor(z0 / space) + (side >> 1)];
}

export class FarGrass {
  static BASE = STREET_Y;   // what the heights are measured from
  // map: which grass grows where, and how high (as above), so many cells by so many, starting at (x0, z0) in the world.
  constructor(gl, map, x0 = 0, z0 = 0) {
    this.gl = gl;
    this.x0 = x0; this.z0 = z0; this.w = map.w * FAR_GRASS_CELL; this.d = map.d * FAR_GRASS_CELL;
    const make = (internal, format, src) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, map.w, map.d, 0, format, gl.UNSIGNED_BYTE, src);
      return t;
    };
    this.texH = make(gl.RGBA8, gl.RGBA, map.tex);
    this.texKind = make(gl.R8, gl.RED, map.kinds);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.vao = gl.createVertexArray();
  }

  free() { const { gl } = this; gl.deleteTexture(this.texH); gl.deleteTexture(this.texKind); gl.deleteVertexArray(this.vao); }

  // p: the far grass program, in use with the frame's uniforms, the load mask on unit 2 and the palette on unit 1. band and see (gridOf): where
  // it is drawn, if not where it usually is.
  draw(gl, p, band = FAR_GRASS_BAND, see = null) {
    gl.activeTexture(gl.TEXTURE10);
    gl.bindTexture(gl.TEXTURE_2D, this.texH);
    gl.activeTexture(gl.TEXTURE11);
    gl.bindTexture(gl.TEXTURE_2D, this.texKind);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(p.u.uFarGrassH, 10);
    gl.uniform2f(p.u.uWorldO, this.x0, this.z0);
    gl.uniform2f(p.u.uWorldSize, this.w, this.d);
    gl.uniform1i(p.u.uFarGrassKind, 11);
    const [a, b, c, d] = band, [side, all, over, down] = gridOf(d, FAR_GRASS_SPACE, see);
    gl.uniform2f(p.u.uAhead, over, down);
    gl.uniform4f(p.u.uBand, a, b, c, d);
    gl.uniform1i(p.u.uSide, side);
    gl.uniform1f(p.u.uSpace, FAR_GRASS_SPACE);
    gl.uniform1f(p.u.uStreetY, STREET_Y);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.vao);
    // Three spikes to a tuft.
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 9, all);
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
  }
}
