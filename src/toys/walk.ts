import * as THREE from 'three';
import type { Figure } from '../people';
import { floorAt, type ToyCtx } from './index';

// The shared walker (lifted from The Big Climb's path finder, climb.ts): little toys that find their own way
// across the sandbox, as long as there is one. They can walk up gentle sand, hop up small steps onto solid
// things, jump down a fair way, and (if they're allowed) leap short gaps. Used by the aliens, the army men and
// Captain Sandy on the lava. findWalk works out the route; a Hopper hops a figure along it; Footprints show it.

export interface WalkRules {
  /** steepest sand they can walk up: rise over run across a 0.3 stride (and no single cell more than 1.6x that) */
  maxSlope: number;
  /** the biggest step up onto a solid cell (a block, a pad, a stone) */
  maxStep: number;
  /** the furthest they'll jump down (default 0.7) */
  maxDrop?: number;
  /** leaps, in cells of 0.1: 0 or unset for none. A leap goes 2 to `leap` cells in a straight line (0.42 at most) */
  leap?: number;
  /** a leap can land at most this much higher (default 0.12) or this much lower (default 0.3) than it took off */
  leapRise?: number; leapDrop?: number;
  /** can they stand here? (floor is sand or a solid cell's top; solid says which). Not standable = a hole they can't
   *  go in: the lava, say. Default: everywhere */
  standable?(x: number, z: number, floor: number, solid: boolean): boolean;
  /** a wall they won't cross (water deeper than they can wade). Default: none */
  wall?(x: number, z: number): boolean;
}

export interface WalkPath {
  /** they got there */
  reached: boolean;
  /** every grid point of the way, start to end (y is the floor), and which ones they leapt to */
  pts: THREE.Vector3[];
  leap: boolean[];
  /** where they ended up: the goal, or the closest they could get to it */
  best: THREE.Vector3;
  /** no route: the first point on the straight line from `best` toward the goal they couldn't get to (your wall,
   *  the lava they couldn't jump), for a marker */
  next?: THREE.Vector3;
}

const STEP = 0.1;     // grid spacing (the sand's own resolution, so a ramp's last step is judged fairly)
const LEAP_MAX = 0.42, LEAP_COST = 0.5, LEAP_CLEAR = 0.25;

/** A* from `from` to anywhere within `near` of `to`, by the rules. Under ~30 ms even when there's no way through. */
export function findWalk(c: ToyCtx, from: [number, number], to: [number, number], near: number, r: WalkRules): WalkPath {
  // the grid is the sand's own vertices, two in from the edge (climb.ts's grid sat half a cell off them, so which
  // vertex a point read was down to rounding: a narrow stepping stone could vanish)
  const t = c.terrain, OFF = 2, n = t.n - 2 * OFF, N = n * n;
  const X = (i: number) => t.wx(i + OFF);
  const fl = (x: number, z: number) => floorAt(t, c.wallTop, x, z);
  const maxDrop = r.maxDrop ?? 0.7, leapN = r.leap ?? 0, leapRise = r.leapRise ?? 0.12, leapDrop = r.leapDrop ?? 0.3;
  // the floor, what's solid, and where they're allowed to be, once for every grid point
  const H = new Float32Array(N), S = new Uint8Array(N), OK = new Uint8Array(N);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = X(i), z = X(j), h = fl(x, z), s = t.isSolidAt(x, z);
    H[k] = h; S[k] = s ? 1 : 0;
    OK[k] = (!r.wall || !r.wall(x, z)) && (!r.standable || r.standable(x, z, h, s)) ? 1 : 0;
  }
  const cl = (v: number) => Math.max(0, Math.min(n - 1, Math.round(t.gi(v)) - OFF));
  const idx = (x: number, z: number) => cl(z) * n + cl(x);
  const [tx, tz] = to;
  const heur = (k: number) => Math.hypot(X(k % n) - tx, X((k / n) | 0) - tz);
  const tallStep = Math.max(r.maxStep, r.maxSlope * STEP);
  // squeezing past a corner: the cells either side of a diagonal move have to be somewhere they could be
  const open = (k: number, q: number) => OK[q] === 1 && !(S[q] && H[q] - H[k] > tallStep);
  const start = idx(from[0], from[1]);
  const g = new Float32Array(N).fill(Infinity), f = new Float32Array(N), came = new Int32Array(N).fill(-1);
  const leapt = new Uint8Array(N), closed = new Uint8Array(N);
  // a binary heap keyed on g + h
  const heap: number[] = [];
  const push = (k: number) => { heap.push(k); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[heap[i]]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, rr = l + 1; let m = i; if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l; if (rr < heap.length && f[heap[rr]] < f[heap[m]]) m = rr; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const relax = (k: number, nk: number, cost: number, leap: boolean) => {
    const ng = g[k] + cost;
    if (ng < g[nk]) { g[nk] = ng; came[nk] = k; leapt[nk] = leap ? 1 : 0; f[nk] = ng + heur(nk); push(nk); }
  };
  g[start] = 0; f[start] = heur(start); push(start);
  let best = start, bestD = heur(start), found = -1;
  while (heap.length) {
    const k = pop();
    if (closed[k]) continue; closed[k] = 1;
    const dk = heur(k);
    if (dk < near) { found = k; break; }
    if (dk < bestD) { bestD = dk; best = k; }
    const ki = k % n, kj = (k / n) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ki + di, nj = kj + dj; if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
      const nk = nj * n + ni; if (closed[nk] || !OK[nk]) continue;
      if (di && dj && (!open(k, kj * n + ni) || !open(k, nj * n + ki))) continue;
      const run = STEP * Math.hypot(di, dj), rise = H[nk] - H[k];
      if (rise < -maxDrop) continue;                                     // downhill: they'll jump down a fair way
      if (rise > 0) {
        // up onto something solid: a small step will do. Up sand: the slope they're walking up, judged over a
        // stride rather than cell by cell, has to be gentle
        const x = X(ni), z = X(nj), ux = di / Math.hypot(di, dj), uz = dj / Math.hypot(di, dj);
        const ok = S[nk] ? rise <= r.maxStep || rise / run <= r.maxSlope
          : (fl(x + ux * 0.15, z + uz * 0.15) - fl(x - ux * 0.15, z - uz * 0.15)) / 0.3 <= r.maxSlope && rise / run <= r.maxSlope * 1.6;
        if (!ok) continue;
      }
      relax(k, nk, run + Math.max(0, rise) * 2, false);
    }
    // leaps: straight over a gap, landing somewhere they can stand, and not through anything solid and tall
    if (leapN >= 2) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      // only over a gap: if the next cell's somewhere they could just step to, they'll step there and leap from it
      // (that keeps the search quick on open ground)
      const ai = ki + di, aj = kj + dj;
      if (ai >= 0 && aj >= 0 && ai < n && aj < n) { const a = aj * n + ai, ra = H[a] - H[k]; if (OK[a] && ra <= leapRise && ra >= -leapDrop) continue; }
      const tall = (i: number, j: number) => S[j * n + i] === 1 && H[j * n + i] > H[k] + LEAP_CLEAR;
      for (let s = 1; s <= leapN; s++) {
        const run = STEP * s * Math.hypot(di, dj);
        if (run > LEAP_MAX + 1e-6) break;
        const ni = ki + di * s, nj = kj + dj * s; if (ni < 0 || nj < 0 || ni >= n || nj >= n) break;
        // what it flies over (and, on a diagonal, both cells beside each step) can't stick up too far: no leaping
        // through a stick
        const pi = ki + di * (s - 1), pj = kj + dj * (s - 1);
        if (s > 1 && tall(pi, pj)) break;
        if (di && dj && (tall(ni, pj) || tall(pi, nj))) break;
        if (s < 2) continue;
        const nk = nj * n + ni; if (closed[nk] || !OK[nk]) continue;
        const rise = H[nk] - H[k];
        if (rise > leapRise || rise < -leapDrop) continue;
        relax(k, nk, run + Math.max(0, rise) * 2 + LEAP_COST, true);
      }
    }
  }
  const end = found >= 0 ? found : best;
  const ks: number[] = [];
  for (let k = end; k >= 0; k = came[k]) ks.push(k);
  ks.reverse();
  const P = (k: number) => new THREE.Vector3(X(k % n), H[k], X((k / n) | 0));
  const pts = ks.map(P), leap = ks.map((k, i) => i > 0 && leapt[k] === 1);
  const out: WalkPath = { reached: found >= 0, pts, leap, best: P(end) };
  if (found < 0) {
    // walk on from where they stopped toward the goal: the first point they never got to
    const b = out.best, dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
    for (let s = STEP; s <= d; s += STEP / 2) {
      const q = idx(b.x + dx / d * s, b.z + dz / d * s);
      if (!closed[q]) { out.next = P(q); break; }
    }
  }
  return out;
}

interface Hop { a: THREE.Vector3; b: THREE.Vector3; leap: boolean }

/** Hops a toy (a figure, an alien) along a WalkPath: a hop every two grid points, and every leap on its own with a
 *  big arc. It plays its Figure's clips too (don't update that figure again yourself). */
export class Hopper {
  /** it landed a hop this frame (a dust puff, a squeak) */
  landed = false;
  /** the hop it's on is a leap (arms out like a superhero) */
  leaping = false;
  private hops: Hop[] = [];
  private i = 0;
  private t = 0;
  private delay = 0;
  private slipT = -1;
  private slipFrom = new THREE.Vector3();
  private slid = false;

  constructor(readonly root: THREE.Object3D, public hopT = 0.24, readonly fig?: Figure) {}

  /** set off along a path after `delay` seconds. It doesn't move till then: put root at p.pts[0] first (its first
   *  hop starts from there either way) */
  go(p: WalkPath, delay = 0) {
    const h: Hop[] = [], pts = p.pts;
    for (let i = 0; i < pts.length - 1;) {
      if (p.leap[i + 1]) { h.push({ a: pts[i], b: pts[i + 1], leap: true }); i += 1; }
      else if (i + 2 < pts.length && !p.leap[i + 2]) { h.push({ a: pts[i], b: pts[i + 2], leap: false }); i += 2; }
      else { h.push({ a: pts[i], b: pts[i + 1], leap: false }); i += 1; }
    }
    this.hops = h; this.i = 0; this.t = 0; this.delay = delay; this.slipT = -1; this.landed = this.leaping = false;
  }

  /** hop along: 'wait' till its delay is up, 'hop' on the way, 'done' at the end */
  update(dt: number, c: ToyCtx): 'wait' | 'hop' | 'done' {
    this.landed = false;
    this.fig?.update(dt);
    if (this.delay > 0) { this.delay -= dt; return 'wait'; }
    if (this.i >= this.hops.length) { this.leaping = false; return 'done'; }
    const h = this.hops[this.i], r = this.root;
    this.leaping = h.leap;
    this.t += dt;
    const u = Math.min(1, this.t / (this.hopT * (h.leap ? 1.8 : 1))), up = Math.sin(u * Math.PI);
    r.position.lerpVectors(h.a, h.b, u);
    r.position.y += h.leap ? up * 0.25 : up * 0.09 + Math.max(0, h.b.y - h.a.y) * up * 0.6;
    if (h.b.x !== h.a.x || h.b.z !== h.a.z) r.rotation.y = Math.atan2(h.b.x - h.a.x, h.b.z - h.a.z);
    if (u >= 1) { this.i++; this.t = 0; this.landed = true; c.sound.hit(0.004); }
    return this.i >= this.hops.length ? 'done' : 'hop';
  }

  /** stuck: scramble up toward `toward` and slide back down (a puff of dust, and a facepalm if it's a Figure).
   *  Returns true when it's finished (about 1.1 s); call it again for another go */
  slip(dt: number, toward: { x: number; z: number }, c?: ToyCtx): boolean {
    const r = this.root;
    this.fig?.update(dt);
    if (this.slipT < 0) { this.slipT = 0; this.slipFrom.copy(r.position); this.slid = false; }
    this.slipT += dt;
    const a = this.slipFrom, dx = toward.x - a.x, dz = toward.z - a.z, dl = Math.hypot(dx, dz) || 1, T = this.slipT;
    const k = T < 0.5 ? T / 0.5 : Math.max(0, 1 - (T - 0.5) / 0.4);
    r.position.set(a.x + dx / dl * 0.18 * k, a.y + 0.12 * k, a.z + dz / dl * 0.18 * k);
    r.rotation.y = Math.atan2(dx, dz);
    if (T >= 0.5 && !this.slid) { this.slid = true; c?.fx.dust(r.position.x, r.position.y, r.position.z, 6, 0.6); this.fig?.play('facepalm'); }
    if (T >= 1.1) { this.slipT = -1; r.position.copy(a); return true; }
    return false;
  }

  /** turn round and hop back the way it came, from wherever it's got to */
  back() {
    const done = this.hops.slice(0, Math.min(this.i, this.hops.length));
    this.hops = done.reverse().map(h => ({ a: h.b, b: h.a, leap: h.leap }));
    this.i = 0; this.t = 0; this.delay = 0; this.slipT = -1;
  }

  /** how far along it is (hops done, out of how many) */
  get progress() { return this.hops.length ? this.i / this.hops.length : 1; }
}

/** Little flat footprints laid on the sand along a path (left, right, left...), so you can see where they went. */
export class Footprints {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);

  constructor(g: THREE.Group, color: number, private max = 600) {
    const geo = new THREE.CircleGeometry(1, 10);
    geo.rotateX(-Math.PI / 2); geo.scale(0.022, 1, 0.034);   // a small oval, long way along the walk
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.receiveShadow = true;
    g.add(this.mesh);
  }

  /** a print on every `every`th point of the path (none in mid-leap: leaps only land) */
  show(p: WalkPath, every = 2) {
    const pts = p.pts; let n = 0;
    for (let i = 0; i < pts.length && n < this.max; i += every) {
      const a = pts[i], b = pts[Math.min(pts.length - 1, i + 1)], c0 = pts[Math.max(0, i - 1)];
      const dx = b.x - c0.x, dz = b.z - c0.z, hd = Math.atan2(dx, dz) || 0, side = (n % 2 ? 1 : -1) * 0.035;
      this.v.set(a.x + Math.cos(hd) * side, a.y + 0.004, a.z - Math.sin(hd) * side);
      this.q.setFromAxisAngle(this.up, hd);
      this.mesh.setMatrixAt(n++, this.m.compose(this.v, this.q, this.s));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() { this.mesh.count = 0; }
}
