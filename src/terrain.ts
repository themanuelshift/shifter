// Heightfield sand. Heights live on grid vertices; sand slumps when a slope
// exceeds the angle of repose. Solid cells (walls, frame, castles) never hold
// or pass sand — that's what makes a retaining wall work.

export class Terrain {
  readonly n: number;
  readonly cell: number;
  readonly h: Float32Array;
  readonly solid: Uint8Array;
  /** transient barrier (e.g. a dozer blade) — no slumping across it */
  readonly block: Uint8Array;
  /** max height difference between orthogonal neighbours before sand slides */
  maxD: number;
  private sweep = 0;

  constructor(n: number, cell: number, repose = 0.62) {
    this.n = n;
    this.cell = cell;
    this.h = new Float32Array(n * n);
    this.solid = new Uint8Array(n * n);
    this.block = new Uint8Array(n * n);
    this.maxD = repose * cell;
  }

  get size() { return (this.n - 1) * this.cell; }
  idx(i: number, j: number) { return j * this.n + i; }
  wx(i: number) { return (i - (this.n - 1) / 2) * this.cell; }
  wz(j: number) { return (j - (this.n - 1) / 2) * this.cell; }
  gi(x: number) { return x / this.cell + (this.n - 1) / 2; }
  inBounds(i: number, j: number) { return i >= 0 && j >= 0 && i < this.n && j < this.n; }

  isSolidAt(x: number, z: number) {
    const i = Math.round(this.gi(x)), j = Math.round(this.gi(z));
    if (!this.inBounds(i, j)) return true;
    return this.solid[this.idx(i, j)] === 1;
  }

  /** bilinear height sample in world coords */
  heightAt(x: number, z: number) {
    const fx = Math.min(Math.max(this.gi(x), 0), this.n - 1.001);
    const fz = Math.min(Math.max(this.gi(z), 0), this.n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz);
    const tx = fx - i, tz = fz - j;
    const a = this.h[this.idx(i, j)], b = this.h[this.idx(i + 1, j)];
    const c = this.h[this.idx(i, j + 1)], d = this.h[this.idx(i + 1, j + 1)];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  /** fill a world-space rect with a function of (x,z) */
  shape(fn: (x: number, z: number, old: number) => number) {
    for (let j = 0; j < this.n; j++)
      for (let i = 0; i < this.n; i++) {
        const k = this.idx(i, j);
        this.h[k] = Math.max(0, fn(this.wx(i), this.wz(j), this.h[k]));
      }
  }

  markSolidRect(x0: number, z0: number, x1: number, z1: number) {
    for (let j = 0; j < this.n; j++)
      for (let i = 0; i < this.n; i++) {
        const x = this.wx(i), z = this.wz(j);
        if (x >= x0 && x <= x1 && z >= z0 && z <= z1) {
          const k = this.idx(i, j);
          this.solid[k] = 1;
          this.h[k] = 0;
        }
      }
  }

  totalSand() {
    let s = 0;
    for (let k = 0; k < this.h.length; k++) if (!this.solid[k]) s += this.h[k];
    return s * this.cell * this.cell;
  }

  /** One relaxation sweep. Returns how much sand moved (for dust/audio). */
  relax(): number {
    const { n, h, solid, block } = this;
    const lim = this.maxD, limD = lim * Math.SQRT2;
    const rate = 0.22;
    let moved = 0;
    const flip = (this.sweep++ & 1) === 1;
    for (let jj = 0; jj < n; jj++) {
      const j = flip ? n - 1 - jj : jj;
      for (let ii = 0; ii < n; ii++) {
        const i = flip ? n - 1 - ii : ii;
        const k = j * n + i;
        if (solid[k]) continue;
        const bk = block[k];
        // right, down, down-right, down-left: every pair visited once
        for (let q = 0; q < 4; q++) {
          let ni = i, nj = j, L = lim;
          if (q === 0) ni = i + 1;
          else if (q === 1) nj = j + 1;
          else if (q === 2) { ni = i + 1; nj = j + 1; L = limD; }
          else { ni = i - 1; nj = j + 1; L = limD; }
          if (ni < 0 || ni >= n || nj >= n) continue;
          const m = nj * n + ni;
          if (solid[m] || bk !== block[m]) continue;
          const d = h[k] - h[m];
          if (d > L) {
            const t = (d - L) * rate;
            h[k] -= t; h[m] += t; moved += t;
          } else if (d < -L) {
            const t = (-d - L) * rate;
            h[k] += t; h[m] -= t; moved += t;
          }
        }
      }
    }
    return moved;
  }
}
