import { STREET_Y, WX } from './constants.js';

// The generator and mesher must agree even when a log crosses a chunk
// boundary. The final argument identifies the lengthwise axis (X/Y/Z).
export function cutWood(x, z, seed, terr, visit) {
  visit(x, STREET_Y + terr[z * WX + x] + seed % 2, z, 2);
  if (seed % 6 !== 0) return;
  const alongX = (seed >> 3) % 2, length = 3 + (seed >> 4) % 3;
  const offset = (seed >> 6) % 2 ? 2 : -2;
  for (let k = 1; k <= length; k++) {
    const a = x + (alongX ? k : offset), b = z + (alongX ? offset : k);
    visit(a, STREET_Y + terr[b * WX + a], b, alongX ? 1 : 3);
  }
}
