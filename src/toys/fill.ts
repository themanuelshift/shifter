import type { Terrain } from '../terrain';
import type { ToyCtx } from './index';

// Water finds its level: everything joined to the sea (or the pond) that's lower than the water's surface fills
// right up to it, all at once. No flowing and no timing, so a channel either connects or it doesn't, and you
// can see which while you dig. Used by Float the Pirate Ship (the tide) and Army Men Can't Swim (the moat).

/** the first open (not solid) cell in from one edge of the sandbox, all along that edge: where the sea comes in */
export function edgeSeeds(t: Terrain, side: 'n' | 's' | 'e' | 'w'): number[] {
  const n = t.n, ks: number[] = [];
  for (let a = 0; a < n; a++) {
    for (let d = 0; d < 20; d++) {
      const i = side === 'w' ? d : side === 'e' ? n - 1 - d : a;
      const j = side === 'n' ? d : side === 's' ? n - 1 - d : a;
      const k = t.idx(i, j);
      if (!t.solid[k]) { ks.push(k); break; }
    }
  }
  return ks;
}

let queue = new Int32Array(0);

/** Fill from the seed cells (cell indexes, see edgeSeeds, or t.idx of a point) across every open cell that's
 *  lower than `level` and joined to a seed side by side (4 ways: water doesn't squeeze through a corner).
 *  Writes c.water.w (level - sand in the filled cells, 0 everywhere else), shows the water, and returns the
 *  mask of filled cells (1 = wet). Pass `out` to reuse the mask. About a millisecond for the whole sandbox. */
export function levelFill(c: ToyCtx, seeds: number[], level: number, out?: Uint8Array): Uint8Array {
  const t = c.terrain, n = t.n, N = n * n, h = t.h, solid = t.solid, w = c.water.w;
  const mask = out && out.length === N ? out : new Uint8Array(N);
  mask.fill(0);
  if (queue.length < N) queue = new Int32Array(N);
  let head = 0, tail = 0;
  for (const k of seeds) if (k >= 0 && k < N && !mask[k] && !solid[k] && h[k] < level) { mask[k] = 1; queue[tail++] = k; }
  while (head < tail) {
    const k = queue[head++], i = k % n;
    // left, right, up, down
    if (i > 0) { const q = k - 1; if (!mask[q] && !solid[q] && h[q] < level) { mask[q] = 1; queue[tail++] = q; } }
    if (i < n - 1) { const q = k + 1; if (!mask[q] && !solid[q] && h[q] < level) { mask[q] = 1; queue[tail++] = q; } }
    if (k >= n) { const q = k - n; if (!mask[q] && !solid[q] && h[q] < level) { mask[q] = 1; queue[tail++] = q; } }
    if (k < N - n) { const q = k + n; if (!mask[q] && !solid[q] && h[q] < level) { mask[q] = 1; queue[tail++] = q; } }
  }
  for (let k = 0; k < N; k++) w[k] = mask[k] ? level - h[k] : 0;
  c.water.mesh.visible = true;
  return mask;
}
