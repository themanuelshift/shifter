import * as THREE from 'three';
import { Terrain } from './terrain';
import type { Rect } from './levels';

// Shallow water on the sand heightfield ("virtual pipes" model): each cell holds a depth, and flow along
// the four pipes to its neighbours is driven by the difference in water surface height. Walls block it,
// sand soaks a little up, drains swallow it. Cheap enough to run several substeps a frame on 128x128.

export type Source =
  | { kind: 'hose'; x: number; z: number; rate: number }               // volume per second at a point
  | { kind: 'rain'; rate: number }                                    // depth per second everywhere
  | { kind: 'edge'; side: Side; level: number; rise: number; from: number; to: number }   // a river/flood front holding the water surface at `level` (+rise/s) along part of one edge
  | { kind: 'inflow'; side: Side; rate: number; from: number; to: number };               // runoff pouring in along part of an edge, volume per second
type Side = 'n' | 's' | 'e' | 'w';

export interface Flood {
  sources: Source[];
  drains?: Rect[];
  /** depth per second the sand soaks away (only where it's wet) */
  soak?: number;
}

// G: gravity; FRICTION: how fast flow loses speed (per second) — low enough that a swale really carries water
const G = 9.0, FRICTION = 0.3;

export class Water {
  readonly w: Float32Array;       // depth
  private fl: Float32Array; private fr: Float32Array; private fu: Float32Array; private fd: Float32Array;
  private drain: Uint8Array;
  private edgeCells: { k: number; s: Extract<Source, { kind: 'edge' }> }[] = [];
  private inflows: { ks: number[]; rate: number }[] = [];
  private hoseCells: { ks: number[]; rate: number }[] = [];
  private rain = 0;
  private soak = 0;
  active = false;
  time = 0;
  readonly mesh: THREE.Mesh;
  private geo: THREE.PlaneGeometry;
  private colors: Float32Array;

  constructor(private t: Terrain, private wallTop: Float32Array) {
    const N = t.n * t.n;
    this.w = new Float32Array(N);
    this.fl = new Float32Array(N); this.fr = new Float32Array(N); this.fu = new Float32Array(N); this.fd = new Float32Array(N);
    this.drain = new Uint8Array(N);
    this.geo = new THREE.PlaneGeometry(t.size, t.size, t.n - 1, t.n - 1);
    this.geo.rotateX(-Math.PI / 2);
    this.colors = new Float32Array(N * 4);
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 4));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.08, metalness: 0.1, depthWrite: false });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  reset(f: Flood | null) {
    this.w.fill(0); this.fl.fill(0); this.fr.fill(0); this.fu.fill(0); this.fd.fill(0); this.drain.fill(0);
    this.edgeCells = []; this.hoseCells = []; this.inflows = []; this.rain = 0; this.soak = 0; this.active = false; this.time = 0;
    this.mesh.visible = !!f;
    if (!f) return;
    const t = this.t, n = t.n;
    this.soak = f.soak ?? 0;
    for (const s of f.sources) {
      if (s.kind === 'rain') this.rain += s.rate;
      else if (s.kind === 'hose') {
        const ks: number[] = [];
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.hypot(t.wx(i) - s.x, t.wz(j) - s.z) < 0.18) ks.push(t.idx(i, j));
        this.hoseCells.push({ ks, rate: s.rate });
      } else {
        // the first open cells in from the edge, between `from` and `to` along it
        const ks: number[] = [];
        for (let a = 0; a < n; a++) {
          const along = t.wx(a);
          if (along < s.from || along > s.to) continue;
          for (let d = 0; d < 20; d++) {
            const i = s.side === 'w' ? d : s.side === 'e' ? n - 1 - d : a;
            const j = s.side === 'n' ? d : s.side === 's' ? n - 1 - d : a;
            const k = t.idx(i, j);
            if (!t.solid[k]) { ks.push(k); break; }
          }
        }
        if (s.kind === 'edge') for (const k of ks) this.edgeCells.push({ k, s });
        else this.inflows.push({ ks, rate: s.rate });
      }
    }
    for (const r of f.drains ?? [])
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = t.wx(i), z = t.wz(j);
        if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) this.drain[t.idx(i, j)] = 1;
      }
  }

  /** the water surface (or the wall top, for solid cells) */
  private surf(k: number) { return this.t.solid[k] ? Math.max(this.wallTop[k], 9) : this.t.h[k] + this.w[k]; }

  step(dt: number) {
    if (!this.active) return;
    this.time += dt;
    const sub = 4, h = dt / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
  }

  private substep(dt: number) {
    const t = this.t, n = t.n, w = this.w, l = t.cell, A = l * l;
    // sources
    for (const e of this.edgeCells) {
      const lvl = e.s.level + e.s.rise * this.time;
      w[e.k] = Math.max(w[e.k], lvl - t.h[e.k]);
    }
    for (const hz of [...this.hoseCells, ...this.inflows]) {
      const add = hz.rate * dt / (A * Math.max(1, hz.ks.length));
      for (const k of hz.ks) if (!t.solid[k]) w[k] += add;
    }
    if (this.rain) for (let k = 0; k < w.length; k++) if (!t.solid[k]) w[k] += this.rain * dt;
    // fluxes
    const damp = Math.exp(-FRICTION * dt);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (t.solid[k] || w[k] <= 0) { this.fl[k] = this.fr[k] = this.fu[k] = this.fd[k] = 0; continue; }
      const sk = t.h[k] + w[k];
      // pipe cross-section = cell width x water depth, so deep channels carry more than a thin sheet
      const c = dt * G * Math.max(w[k], 0.005);
      let L = i > 0 ? Math.max(0, this.fl[k] * damp + c * (sk - this.surf(k - 1))) : 0;
      let R = i < n - 1 ? Math.max(0, this.fr[k] * damp + c * (sk - this.surf(k + 1))) : 0;
      let U = j > 0 ? Math.max(0, this.fu[k] * damp + c * (sk - this.surf(k - n))) : 0;
      let D = j < n - 1 ? Math.max(0, this.fd[k] * damp + c * (sk - this.surf(k + n))) : 0;
      const out = (L + R + U + D) * dt;
      const have = w[k] * A;
      if (out > have && out > 0) { const f = have / out; L *= f; R *= f; U *= f; D *= f; }
      this.fl[k] = L; this.fr[k] = R; this.fu[k] = U; this.fd[k] = D;
    }
    // depths
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (t.solid[k]) { w[k] = 0; continue; }
      let inflow = 0;
      if (i > 0) inflow += this.fr[k - 1];
      if (i < n - 1) inflow += this.fl[k + 1];
      if (j > 0) inflow += this.fd[k - n];
      if (j < n - 1) inflow += this.fu[k + n];
      const outflow = this.fl[k] + this.fr[k] + this.fu[k] + this.fd[k];
      let d = w[k] + dt * (inflow - outflow) / A;
      if (d > 0 && this.soak) d = Math.max(0, d - this.soak * dt);
      if (this.drain[k]) d = Math.max(0, d - 0.6 * dt);
      w[k] = d < 1e-5 ? 0 : d;
    }
  }

  /** where water pours in (edge and runoff cells), for spray and foam */
  sourceCells(): number[] { return [...this.edgeCells.map(e => e.k), ...this.inflows.flatMap(f => f.ks)]; }

  depthAt(x: number, z: number) {
    const t = this.t, i = Math.round(t.gi(x)), j = Math.round(t.gi(z));
    if (!t.inBounds(i, j)) return 0;
    return this.w[t.idx(i, j)];
  }

  /** share of a rectangle's cells that are under water deeper than `deep` */
  wetShare(r: Rect, deep = 0.02) {
    const t = this.t; let wet = 0, all = 0;
    for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
      const x = t.wx(i), z = t.wz(j), k = t.idx(i, j);
      if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1 || t.solid[k]) continue;
      all++; if (this.w[k] > deep) wet++;
    }
    return all ? wet / all : 0;
  }

  total() { let s = 0; for (const d of this.w) s += d; return s * this.t.cell * this.t.cell; }

  /** draw it: dry cells are tucked just under the sand; colour deepens with depth */
  sync() {
    if (!this.mesh.visible) return;
    const pos = this.geo.attributes.position as THREE.BufferAttribute, h = this.t.h, w = this.w, c = this.colors;
    for (let k = 0; k < w.length; k++) {
      const d = w[k];
      pos.setY(k, d > 0.004 ? h[k] + d : h[k] - 0.02);
      const deep = Math.min(1, d / 0.25);
      c[k * 4] = 0.28 - deep * 0.2; c[k * 4 + 1] = 0.56 - deep * 0.26; c[k * 4 + 2] = 0.78 - deep * 0.22;
      c[k * 4 + 3] = d > 0.004 ? 0.6 + deep * 0.3 : 0;
    }
    pos.needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

/** how badly each protected zone is flooding: fills while water sits in it (at the tolerance share it takes
 *  FILL_S seconds to fail), barely registers a passing splash, and recovers slowly once it's dry again */
export class FloodMeter {
  levels: number[];
  shares: number[];
  worst = 0;
  constructor(private zones: Rect[], private tol: number) { this.levels = zones.map(() => 0); this.shares = zones.map(() => 0); }
  update(dt: number, w: Water) {
    this.zones.forEach((z, i) => {
      const over = (this.shares[i] = w.wetShare(z)) / this.tol;
      this.levels[i] = Math.max(0, this.levels[i] + dt * (over > 0.25 ? over / FILL_S : -0.08));   // a few damp spots don't count
      this.worst = Math.max(this.worst, this.levels[i]);
    });
    return this.levels.some(l => l >= 1);
  }
}
const FILL_S = 4;
