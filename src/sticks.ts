import * as THREE from 'three';
import { Terrain } from './terrain';

// Player-placed popsicle-stick retaining walls. A placed stick turns a thin rotated strip of cells solid:
// sand can't flow through it, so it holds back slopes, shores up holes and dams spoil.

export const STICK_LEN = 1.2, STICK_H = 0.7;
const HALF_W = 0.1; // collision half-thickness — 2 cells, so diagonal leaks are impossible

export interface Placed { x: number; z: number; ang: number; cells: number[]; mesh: THREE.Group }

export type WallStyle = 'popsicle' | 'sleeper' | 'barrier';
const styleMats: Record<WallStyle, THREE.Material> = {
  popsicle: new THREE.MeshStandardMaterial({ color: 0xe9c98f, flatShading: true, roughness: 0.8 }),
  sleeper: new THREE.MeshStandardMaterial({ color: 0x7a5a3c, flatShading: true, roughness: 0.95 }),
  barrier: new THREE.MeshStandardMaterial({ color: 0xc9c6bd, flatShading: true, roughness: 0.9 }),
};
function wallMesh(mat: THREE.Material, style: WallStyle) {
  if (style === 'popsicle') return stickMesh(mat);
  const g = new THREE.Group();
  if (style === 'sleeper') {
    // two stacked timber sleepers
    for (const y of [0.18, 0.5]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, STICK_LEN), mat);
      b.position.y = y; b.rotation.z = (y - 0.3) * 0.05; g.add(b);
    }
  } else {
    // jersey barrier: wide foot, sloped face, narrow top
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, STICK_LEN), mat); foot.position.y = 0.08; g.add(foot);
    const mid = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, STICK_LEN), mat); mid.position.y = 0.31; g.add(mid);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, STICK_LEN), mat); top.position.y = 0.58; g.add(top);
  }
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
function stickMesh(mat: THREE.Material) {
  const g = new THREE.Group();
  const r = 0.16;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, STICK_H, STICK_LEN - 2 * r), mat);
  body.position.y = STICK_H / 2;
  g.add(body);
  const lo = new THREE.Mesh(new THREE.BoxGeometry(0.06, STICK_H - 2 * r, STICK_LEN), mat);
  lo.position.y = STICK_H / 2;
  g.add(lo);
  // rounded popsicle ends
  for (const s of [-1, 1]) for (const y of [r, STICK_H - r]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.06, 10), mat);
    c.rotation.z = Math.PI / 2;
    c.position.set(0, y, s * (STICK_LEN / 2 - r));
    g.add(c);
  }
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

export class Sticks {
  placed: Placed[] = [];
  left = 0;
  building = false;
  ang = 0;
  readonly group = new THREE.Group();
  private ghost: THREE.Group;
  private ghostMat = new THREE.MeshBasicMaterial({ color: 0x47c4ff, transparent: true, opacity: 0.45, depthWrite: false });
  private drops: { mesh: THREE.Group; t: number }[] = [];
  /** what the ghost would do right now */
  mode: 'place' | 'pickup' | 'blocked' | 'none' = 'none';
  private pickTarget: Placed | null = null;

  style: WallStyle = 'popsicle';
  constructor(private t: Terrain, private wallTop: Float32Array) {
    this.ghost = wallMesh(this.ghostMat, this.style);
    this.ghost.visible = false;
    this.group.add(this.ghost);
  }

  setStyle(style: WallStyle) {
    if (style === this.style) return;
    this.style = style;
    this.group.remove(this.ghost);
    this.ghost = wallMesh(this.ghostMat, style);
    this.ghost.visible = false;
    this.group.add(this.ghost);
  }

  reset(count: number) {
    for (const p of this.placed) this.group.remove(p.mesh);
    for (const d of this.drops) this.group.remove(d.mesh);
    this.placed = []; this.drops = [];
    this.left = count;
    this.building = false;
    this.ghost.visible = false;
  }

  /** cells covered by a stick at (x,z) running along angle `ang` (0 = along +z) */
  cellsFor(x: number, z: number, ang: number) {
    const t = this.t, out: number[] = [];
    const s = Math.sin(ang), c = Math.cos(ang), r = STICK_LEN / 2 + 0.1;
    const i0 = Math.floor(t.gi(x - r)), i1 = Math.ceil(t.gi(x + r));
    const j0 = Math.floor(t.gi(z - r)), j1 = Math.ceil(t.gi(z + r));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (!t.inBounds(i, j)) continue;
      const dx = t.wx(i) - x, dz = t.wz(j) - z;
      const along = dx * s + dz * c, across = dx * c - dz * s;
      if (Math.abs(along) <= STICK_LEN / 2 && Math.abs(across) <= HALF_W) out.push(t.idx(i, j));
    }
    return out;
  }

  /** update ghost; `machine` is the machine centre (can't plant a stick on yourself) */
  aimAt(x: number, z: number, y: number, mx: number, mz: number) {
    if (!this.building) { this.ghost.visible = false; this.mode = 'none'; return; }
    this.ghost.visible = true;
    this.ghost.position.set(x, 0, z);
    this.ghost.rotation.y = this.ang;
    // near one of ours? offer to pick it up
    this.pickTarget = null;
    for (const p of this.placed) if (Math.hypot(p.x - x, p.z - z) < 0.3) this.pickTarget = p;
    if (this.pickTarget) {
      this.mode = 'pickup';
      this.ghost.position.set(this.pickTarget.x, 0.05, this.pickTarget.z);
      this.ghost.rotation.y = this.pickTarget.ang;
      this.ghostMat.color.set(0xf2b417);
      return;
    }
    const cells = this.cellsFor(x, z, this.ang);
    const ends = [-1, 1].map(s => ({ x: x + Math.sin(this.ang) * s * STICK_LEN / 2, z: z + Math.cos(this.ang) * s * STICK_LEN / 2 }));
    const inBox = ends.every(e => { const i = Math.round(this.t.gi(e.x)), j = Math.round(this.t.gi(e.z)); return this.t.inBounds(i, j); });
    const onMe = segDist(mx, mz, ends[0].x, ends[0].z, ends[1].x, ends[1].z) < 0.6;
    const overSolid = cells.filter(k => this.t.solid[k]).length > cells.length * 0.4;
    const ok = this.left > 0 && inBox && !onMe && !overSolid && cells.length > 0;
    this.mode = ok ? 'place' : 'blocked';
    this.ghostMat.color.set(ok ? 0x47c4ff : 0xff6a3d);
    void y;
  }

  /** returns the event that happened, for juice */
  act(): { type: 'place' | 'pickup'; x: number; z: number } | null {
    if (this.mode === 'pickup' && this.pickTarget) {
      const p = this.pickTarget;
      for (const k of p.cells) { this.t.solid[k] = 0; this.wallTop[k] = 0; this.t.h[k] = 0; }
      this.fillSlot(p.cells);
      this.group.remove(p.mesh);
      this.placed = this.placed.filter(q => q !== p);
      this.left++;
      this.pickTarget = null;
      return { type: 'pickup', x: p.x, z: p.z };
    }
    if (this.mode !== 'place') return null;
    const { x, z } = this.ghost.position;
    const cells = this.cellsFor(x, z, this.ang).filter(k => !this.t.solid[k]);
    // shove the sand that was in the way out to both sides (volume is conserved)
    const t = this.t;
    for (const k of cells) { t.solid[k] = 1; this.wallTop[k] = STICK_H; }
    // spread it evenly over a band either side so it reads as a gentle shoulder, not a comb
    let vol = 0;
    for (const k of cells) { vol += t.h[k]; t.h[k] = 0; }
    const s = Math.sin(this.ang), c = Math.cos(this.ang);
    const band: number[] = [], wts: number[] = [];
    const R = STICK_LEN / 2 + 0.9;
    for (let j = Math.floor(t.gi(z - R)); j <= Math.ceil(t.gi(z + R)); j++)
      for (let i = Math.floor(t.gi(x - R)); i <= Math.ceil(t.gi(x + R)); i++) {
        if (!t.inBounds(i, j)) continue;
        const k = t.idx(i, j);
        if (t.solid[k]) continue;
        const dx = t.wx(i) - x, dz = t.wz(j) - z;
        const along = dx * s + dz * c, across = Math.abs(dx * c - dz * s);
        const off = Math.max(0, Math.abs(along) - STICK_LEN / 2);
        const w = Math.max(0, 1 - Math.hypot(across, off) / 0.8);
        if (w > 0) { band.push(k); wts.push(w); }
      }
    const wsum = wts.reduce((a, b) => a + b, 0);
    if (band.length) band.forEach((k, n) => { t.h[k] += vol * wts[n] / wsum; });
    else for (const k of cells) t.h[k] += vol / cells.length; // nowhere to go (shouldn't happen)
    const mesh = wallMesh(styleMats[this.style], this.style);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = this.ang;
    mesh.position.y = 1.5;
    this.group.add(mesh);
    this.drops.push({ mesh, t: 0 });
    this.placed.push({ x, z, ang: this.ang, cells, mesh });
    this.left--;
    return { type: 'place', x, z };
  }

  /** when a stick is pulled out, let the neighbours' sand fall into the slot */
  private fillSlot(cells: number[]) {
    const t = this.t;
    for (const k of cells) {
      const i = k % t.n, j = Math.floor(k / t.n);
      let sum = 0, n = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj;
        if (!t.inBounds(ii, jj)) continue;
        const q = t.idx(ii, jj);
        if (t.solid[q] || cells.includes(q)) continue;
        const take = t.h[q] * 0.2; t.h[q] -= take; sum += take; n++;
      }
      t.h[k] = sum;
    }
  }

  update(dt: number) {
    for (const d of this.drops) {
      d.t += dt;
      // fall, then a little bounce
      const u = Math.min(1, d.t / 0.22);
      d.mesh.position.y = (1 - u * u) * 1.5 + (u >= 1 ? Math.max(0, Math.sin((d.t - 0.22) * 25) * 0.04 * Math.exp(-(d.t - 0.22) * 8)) : 0);
    }
    this.drops = this.drops.filter(d => d.t < 0.8);
  }
}

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const vx = bx - ax, vz = bz - az;
  const u = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(px - (ax + vx * u), pz - (az + vz * u));
}
