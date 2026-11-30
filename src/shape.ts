import type { Wall } from './levels';

// The little bits every scene's sandbox is built from: the grid, the wooden frame round the box, and the shapes
// you can make a sandbox out of (a heap, a ramp, a wobble of noise). Each scene file imports these.

export const GRID = 128, CELL = 0.1;
export const HALF = ((GRID - 1) * CELL) / 2; // 6.35

/** the wooden frame round the sandbox */
export const frame = (): Wall[] => {
  const w = 0.25, h = 0.9;
  return [
    { x0: -HALF - 1, z0: -HALF - 1, x1: HALF + 1, z1: -HALF + w, h, kind: 'frame' },
    { x0: -HALF - 1, z0: HALF - w, x1: HALF + 1, z1: HALF + 1, h, kind: 'frame' },
    { x0: -HALF - 1, z0: -HALF - 1, x1: -HALF + w, z1: HALF + 1, h, kind: 'frame' },
    { x0: HALF - w, z0: -HALF - 1, x1: HALF + 1, z1: HALF + 1, h, kind: 'frame' },
  ];
};

/** a round heap of sand at (cx, cz), r across and hgt tall (take it away for a hollow) */
export const mound = (x: number, z: number, cx: number, cz: number, r: number, hgt: number) => {
  const d = Math.hypot(x - cx, z - cz) / r;
  return d < 1 ? hgt * (1 - d * d) : 0;
};

/** a toy jump across a track running in -x: a gentle ramp up from x0 to its lip at x1 (hgt tall), then a drop
 *  as steep as sand will stand; rz wide either side of cz, with soft ends */
export const kicker = (x: number, z: number, x0: number, x1: number, cz: number, rz: number, hgt: number) => {
  const w = Math.abs(z - cz) / rz;
  if (w >= 1) return 0;
  const side = w < 0.6 ? 1 : (1 + Math.cos(Math.PI * (w - 0.6) / 0.4)) / 2;
  const up = x <= x0 && x >= x1 ? hgt * (x0 - x) / (x0 - x1) : 0, down = x < x1 ? Math.max(0, hgt - (x1 - x) * 0.6) : 0;
  return side * Math.max(up, down);
};

/** the sand's little lumps and bumps, so nothing is ever perfectly flat */
export const noise = (x: number, z: number) =>
  0.02 * Math.sin(x * 3.1 + z * 1.7) + 0.015 * Math.sin(x * 7.3 - z * 5.1) + 0.01 * Math.cos(z * 11.0);
