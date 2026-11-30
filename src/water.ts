import * as THREE from 'three';
import { Terrain } from './terrain';
import type { Rect } from './levels';

// Shallow water on the sand heightfield ("virtual pipes" model): each cell holds a depth, and flow along
// the four pipes to its neighbours is driven by the difference in water surface height. Walls block it,
// sand soaks a little up, drains swallow it. Cheap enough to run several substeps a frame on 128x128.

export type Source =
  | { kind: 'hose'; x: number; z: number; rate: number; until?: number }   // volume per second at a point (until `until` seconds in)
  | { kind: 'rain'; rate: number }                                    // depth per second everywhere
  | { kind: 'edge'; side: Side; level: number; rise: number; from: number; to: number; max?: number }   // a river/flood front holding the water surface at `level` (+rise/s, up to `max`) along part of one edge
  | { kind: 'inflow'; side: Side; rate: number; from: number; to: number };               // runoff pouring in along part of an edge, volume per second
type Side = 'n' | 's' | 'e' | 'w';

/** part of a bank giving way partway through the flood: the ground in the rectangle sinks to `floor`
 *  over `dur` seconds (with sandy slopes round it), `at` seconds after the water arrives */
export interface Slump { at: number; dur: number; x0: number; z0: number; x1: number; z1: number; floor: number }

export interface Flood {
  sources: Source[];
  slumps?: Slump[];
  drains?: Rect[];
  /** depth per second the sand soaks away (only where it's wet) */
  soak?: number;
  /** how readily fast water carries sand off (1 = normal, 0 = none) */
  erosion?: number;
}

// Erosion: water spreading across the flat or running down a channel is harmless; water pouring over an
// edge scours. "Pouring" = the water surface drops away steeply to a wet neighbour (a channel's surface
// slope is a few percent, an overtopped berm's back face is tens of percent). The sand it picks up rides
// with the flow and settles where it slows, so an overtopped berm gets a notch cut in it that the sand's
// own slumping widens into a breach, and the washed-out sand fans out downstream.
// S0: surface slope below which nothing moves; KC: carrying capacity per unit discharge x excess slope;
// KE / KD: how fast sand is picked up / dropped toward that capacity (per second).
export const EROSION = { S0: 0.15, KC: 4, KE: 3, KD: 1.5 };

// G: gravity; FRICTION: how fast flow loses speed (per second) — low enough that a swale really carries water
const G = 9.0, FRICTION = 0.3;

export class Water {
  readonly w: Float32Array;       // depth
  private fl: Float32Array; private fr: Float32Array; private fu: Float32Array; private fd: Float32Array;
  private drain: Uint8Array;
  /** cells where water is poured in (and a margin round them): no scouring there, it's the source's doing */
  private calm: Uint8Array;
  /** sand carried in the water (as a height of sand), and scratch for moving it */
  readonly sed: Float32Array;
  private sed2: Float32Array;
  private live: Uint8Array;
  private nb = new Int32Array(4); private out = new Float32Array(4);
  /** flow velocity per cell (units/s), worked out while eroding */
  readonly vx: Float32Array; readonly vz: Float32Array;
  erosion = 1;
  /** total sand washed off, and where (net cut minus fill per cell), for tuning */
  eroded = 0;
  readonly scour: Float32Array;
  /** the hardest any one cell was cut this step (height per second): a wall being washed out */
  maxCut = 0;
  private edgeCells: { k: number; s: Extract<Source, { kind: 'edge' }> }[] = [];
  private inflows: { ks: number[]; rate: number }[] = [];
  private hoseCells: { ks: number[]; rate: number; until?: number }[] = [];
  private rain = 0;
  private soak = 0;
  active = false;
  time = 0;
  /** what it looks like: water, or glowing lava (the volcano) that cools to a dark crust as `crust` goes 0 to 1.
   *  reset(null) puts it back to water, so lava can't leak into the next scene */
  tint: 'water' | 'lava' = 'water';
  crust = 0;
  readonly mesh: THREE.Mesh;
  private geo: THREE.PlaneGeometry;
  private colors: Float32Array;

  constructor(private t: Terrain, private wallTop: Float32Array) {
    const N = t.n * t.n;
    this.w = new Float32Array(N);
    this.fl = new Float32Array(N); this.fr = new Float32Array(N); this.fu = new Float32Array(N); this.fd = new Float32Array(N);
    this.drain = new Uint8Array(N);
    this.calm = new Uint8Array(N);
    this.scour = new Float32Array(N);
    this.sed = new Float32Array(N); this.sed2 = new Float32Array(N); this.live = new Uint8Array(N); this.vx = new Float32Array(N); this.vz = new Float32Array(N);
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
    this.sed.fill(0); this.vx.fill(0); this.vz.fill(0); this.eroded = 0; this.scour.fill(0); this.calm.fill(0);
    this.edgeCells = []; this.hoseCells = []; this.inflows = []; this.rain = 0; this.soak = 0; this.active = false; this.time = 0;
    this.mesh.visible = !!f;
    if (!f) { this.tint = 'water'; this.crust = 0; return; }
    const t = this.t, n = t.n;
    this.soak = f.soak ?? 0;
    this.slumps = f.slumps ?? [];
    this.erosion = f.erosion ?? 1;
    for (const s of f.sources) {
      if (s.kind === 'rain') this.rain += s.rate;
      else if (s.kind === 'hose') {
        const ks: number[] = [];
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.hypot(t.wx(i) - s.x, t.wz(j) - s.z) < 0.18) ks.push(t.idx(i, j));
        this.hoseCells.push({ ks, rate: s.rate, until: s.until });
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
    const near = (k: number, r: number) => {
      const i0 = k % n, j0 = (k / n) | 0;
      for (let j = Math.max(0, j0 - r); j <= Math.min(n - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(n - 1, i0 + r); i++) this.calm[t.idx(i, j)] = 1;
    };
    for (const e of this.edgeCells) near(e.k, 12);   // the held river level makes a steep surface near the edge: not real scour
    for (const f2 of [...this.hoseCells, ...this.inflows]) for (const k of f2.ks) near(k, 3);
    for (const r of f.drains ?? [])
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = t.wx(i), z = t.wz(j);
        if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) this.drain[t.idx(i, j)] = 1;
      }
  }

  /** the water surface (or the wall top, for solid cells) */
  private surf(k: number) { return this.t.solid[k] ? Math.max(this.wallTop[k], 9) : this.t.h[k] + this.w[k]; }

  private slumps: Slump[] = [];

  step(dt: number) {
    if (!this.active) return;
    this.time += dt;
    for (const s of this.slumps) if (this.time >= s.at && this.time <= s.at + s.dur + dt) this.slump(s, dt);
    const sub = 4, h = dt / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
    if (this.erosion > 0) this.erode(dt);
  }

  /** the bank sinks: lower the ground toward the slump's floor (planted walls stand firm) */
  private slump(s: Slump, dt: number) {
    const t = this.t, n = t.n, drop = Math.max(0.05, 0.9 / s.dur) * dt, edge = 0.5;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = t.wx(i), z = t.wz(j);
      const dx = Math.max(0, s.x0 - x, x - s.x1), dz = Math.max(0, s.z0 - z, z - s.z1), d = Math.hypot(dx, dz);
      if (d > edge * 3) continue;
      const k = t.idx(i, j);
      if (t.solid[k]) continue;
      const target = s.floor + d * 0.6;
      if (t.h[k] > target) t.h[k] = Math.max(target, t.h[k] - drop);
    }
  }

  /** seconds until the next slump, or how long since the last one started (negative), for the HUD */
  nextSlump(): Slump | null { return this.slumps.find(s => this.time < s.at + s.dur) ?? null; }

  /** pick sand up where water pours over an edge, carry it with the flow, drop it where it slows */
  private erode(dt: number) {
    const t = this.t, n = t.n, w = this.w, h = t.h, l = t.cell, sd = this.sed, vx = this.vx, vz = this.vz, live = this.live;
    const { S0, KC, KE, KD } = EROSION;
    this.maxCut = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const outflow = this.fl[k] + this.fr[k] + this.fu[k] + this.fd[k];
      // a sheet racing down a face is barely a millimetre deep but still moving: count it by its flow
      live[k] = !t.solid[k] && (w[k] > 0.002 || w[k] > 0.0002 && outflow > 1e-5) ? 1 : 0;
      if (!live[k]) {
        // dried up (or under a wall): whatever it carried settles here
        if (sd[k] > 0) { if (!t.solid[k]) { h[k] += sd[k]; this.scour[k] -= sd[k]; } sd[k] = 0; }
        vx[k] = vz[k] = 0; continue;
      }
      // flow through the cell from the pipes either side of it
      const qx = 0.5 * ((i > 0 ? this.fr[k - 1] : 0) - this.fl[k] + this.fr[k] - (i < n - 1 ? this.fl[k + 1] : 0));
      const qz = 0.5 * ((j > 0 ? this.fd[k - n] : 0) - this.fu[k] + this.fd[k] - (j < n - 1 ? this.fu[k + n] : 0));
      const d = Math.max(w[k], 0.002);
      vx[k] = qx / (l * d); vz[k] = qz / (l * d);
      // steepest drop of the water surface to a wet neighbour, or of the bed where water pours over a lip onto
      // dry sand; not across walls or into drains
      const sk = h[k] + w[k];
      let drop = 0;
      const nb = this.nb, out = this.out;   // scratch, no allocation per cell
      nb[0] = i > 0 ? k - 1 : -1; nb[1] = i < n - 1 ? k + 1 : -1; nb[2] = j > 0 ? k - n : -1; nb[3] = j < n - 1 ? k + n : -1;
      out[0] = this.fl[k]; out[1] = this.fr[k]; out[2] = this.fu[k]; out[3] = this.fd[k];
      for (let a = 0; a < 4; a++) {
        const q = nb[a];
        if (q < 0 || t.solid[q] || this.drain[q]) continue;
        if (w[q] > 0.002) drop = Math.max(drop, sk - h[q] - w[q]);
        else if (out[a] > 1e-5) drop = Math.max(drop, h[k] - h[q]);
      }
      const slope = Math.min(1, drop / l);
      // stream power: how much water goes through (per unit width) x how steeply it falls
      const unitQ = Math.min(0.1, outflow / l);
      const cap = this.drain[k] || this.calm[k] ? 0 : KC * this.erosion * unitQ * Math.max(0, slope - S0);
      if (sd[k] < cap) { const e = Math.min(KE * (cap - sd[k]) * dt, h[k], 0.004); h[k] -= e; sd[k] += e; this.eroded += e; this.scour[k] += e; this.maxCut = Math.max(this.maxCut, e / dt); }
      else { const dep = Math.min(sd[k], KD * (sd[k] - cap) * dt); h[k] += dep; sd[k] -= dep; this.scour[k] -= dep; }
    }
    // carry it along: look back upstream along the flow (semi-Lagrangian), sand in drains is gone
    const s2 = this.sed2, VMAX = 6;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (!live[k] || this.drain[k]) { s2[k] = 0; continue; }
      const ux = Math.max(-VMAX, Math.min(VMAX, vx[k])), uz = Math.max(-VMAX, Math.min(VMAX, vz[k]));
      const x = Math.min(n - 1.001, Math.max(0, i - ux * dt / l)), z = Math.min(n - 1.001, Math.max(0, j - uz * dt / l));
      const i0 = x | 0, j0 = z | 0, fx = x - i0, fz = z - j0, k0 = j0 * n + i0;
      s2[k] = (sd[k0] * (1 - fx) + sd[k0 + 1] * fx) * (1 - fz) + (sd[k0 + n] * (1 - fx) + sd[k0 + n + 1] * fx) * fz;
    }
    this.sed.set(s2);
  }

  private substep(dt: number) {
    const t = this.t, n = t.n, w = this.w, l = t.cell, A = l * l;
    // sources
    for (const e of this.edgeCells) {
      const lvl = Math.min(e.s.max ?? Infinity, e.s.level + e.s.rise * this.time);
      w[e.k] = Math.max(w[e.k], lvl - t.h[e.k]);
    }
    for (const hz of [...this.hoseCells, ...this.inflows] as { ks: number[]; rate: number; until?: number }[]) {
      if (hz.until !== undefined && this.time > hz.until) continue;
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

  /** a dollop of water (a water balloon bursting): `vol` spread over the open cells within r of (x, z) */
  pour(x: number, z: number, r: number, vol: number) {
    const t = this.t, ks: number[] = [];
    const i0 = Math.max(0, Math.floor(t.gi(x - r))), i1 = Math.min(t.n - 1, Math.ceil(t.gi(x + r)));
    const j0 = Math.max(0, Math.floor(t.gi(z - r))), j1 = Math.min(t.n - 1, Math.ceil(t.gi(z + r)));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = t.idx(i, j);
      if (!t.solid[k] && Math.hypot(t.wx(i) - x, t.wz(j) - z) <= r) ks.push(k);
    }
    if (!ks.length) return;
    const d = vol / (ks.length * t.cell * t.cell);
    for (const k of ks) this.w[k] += d;
    this.mesh.visible = true;
  }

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
    const mat = this.mesh.material as THREE.MeshStandardMaterial, lava = this.tint === 'lava', cr = Math.min(1, Math.max(0, this.crust));
    // (lava's not shiny like water, and its crust is rough rock)
    if (lava) { mat.emissive.setHex(0xff4a00); mat.emissiveIntensity = 0.5 * (1 - cr); mat.roughness = 0.45 + 0.5 * cr; } else { mat.emissiveIntensity = 0; mat.roughness = 0.08; }
    const n = this.t.n, tm = this.time;
    for (let k = 0; k < w.length; k++) {
      const d = w[k];
      pos.setY(k, d > 0.004 ? h[k] + d : h[k] - 0.02);
      const deep = Math.min(1, d / 0.25);
      if (lava) {
        // glowing orange, deeper red where it's thick, with hot yellow veins creeping along it; the thin front
        // is the hottest. It goes dark as it cools, the veins last, so the crust has glowing cracks for a bit
        const i = k % n, j = (k / n) | 0, f = 0.5 + 0.5 * Math.sin(i * 0.9 + j * 0.4 - tm * 3 + 1.5 * Math.sin(j * 0.5 + tm * 0.8));
        const vein = f * f * f * f, front = Math.max(0, 1 - d / 0.03);
        const r = 1 - 0.2 * deep, g = 0.42 - 0.22 * deep + 0.33 * vein + 0.25 * front, b = 0.05 + 0.12 * vein * front;
        const crack = vein * Math.sqrt(1 - cr) * Math.min(1, cr * 3);
        c[k * 4] = r + (0.2 - r) * cr + 0.75 * crack; c[k * 4 + 1] = g + (0.15 - g) * cr + 0.12 * crack; c[k * 4 + 2] = b + (0.13 - b) * cr;
        c[k * 4 + 3] = d > 0.004 ? 0.95 : 0;
        continue;
      }
      // water carrying sand runs muddy: you can see where a wall is being cut
      const mud = Math.min(1, this.sed[k] / 0.006);
      const r = 0.28 - deep * 0.2, g = 0.56 - deep * 0.26, b = 0.78 - deep * 0.22;
      c[k * 4] = r + (0.62 - r) * mud; c[k * 4 + 1] = g + (0.47 - g) * mud; c[k * 4 + 2] = b + (0.3 - b) * mud;
      c[k * 4 + 3] = d > 0.004 ? 0.6 + deep * 0.3 + mud * 0.1 : 0;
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
