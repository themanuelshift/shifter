import * as THREE from 'three';
import { Figure } from '../people';
import { floorAt, solidRect, toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';

export interface ClimbDef {
  kind: 'climb';
  /** where the action figure starts, and the stone tower with the flag he has to plant on top */
  start: [number, number];
  tower: { x0: number; z0: number; x1: number; z1: number; top: number };
  /** steepest slope he can scramble up (rise over run), and the biggest step he can hop up */
  maxSlope: number; maxStep: number;
}

const STEP = 0.1;     // path grid spacing (the sand's own resolution, so a ramp's last step is judged fairly)
const HOP_T = 0.24;   // seconds per hop

/** The Big Climb: the action figure finds his own way up to the flag, as long as you've made one. */
export class ClimbToy implements Toy {
  readonly goal = '🧗 Get the action figure up to the flag';
  readonly brief = ['🧗 The action figure has to reach the top of the stone tower and plant the flag', 'He can only scramble up gentle slopes: sand piles up too steep on its own, so build him a ramp'];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private fig: Figure;
  private flag = new THREE.Group();
  private path: THREE.Vector3[] = [];
  private reached = false;
  private i = 0;
  private hopT = 0;
  private phase: 'go' | 'slip' | 'cheer' = 'go';
  private phaseT = 0;
  private flagY = 0;

  constructor(private d: ClimbDef, private c: ToyCtx) { this.fig = new Figure(2, 0.55, 0x2e7d32); }

  setup() { const w = this.d.tower; solidRect(this.c.terrain, this.c.wallTop, w.x0, w.z0, w.x1, w.z1, w.top); }

  visuals(g: THREE.Group) {
    const w = this.d.tower, cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2;
    const base = this.c.terrain.heightAt(w.x0 - 0.3, cz);
    // the stone: a lumpy grey block standing out of the sand
    const stone = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - w.x0, w.top - base + 0.3, w.z1 - w.z0, 3, 3, 3), toyMat(0x8d8a84, 0.95));
    const p = stone.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) { const s = Math.sin(p.getX(k) * 37 + p.getY(k) * 13 + p.getZ(k) * 23) * 0.02; p.setXYZ(k, p.getX(k) + s, p.getY(k), p.getZ(k) + s); }
    stone.geometry.computeVertexNormals();
    stone.position.set(cx, (w.top + base - 0.3) / 2, cz); stone.castShadow = stone.receiveShadow = true;
    (stone.material as THREE.MeshStandardMaterial).flatShading = true;
    g.add(stone);
    // the flag, rolled up on the stone, waiting to be planted
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 6), toyMat(0xf4f4f0)); pole.position.y = 0.3; this.flag.add(pole);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), new THREE.MeshStandardMaterial({ color: 0xe0413a, side: THREE.DoubleSide })); cloth.position.set(0.12, 0.5, 0); this.flag.add(cloth);
    this.flag.position.set(cx, w.top, cz); this.flagY = w.top;
    this.flag.traverse(o => { o.castShadow = true; });
    g.add(this.flag, this.fig.root);
  }

  private floor(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }

  idle(dt: number) {
    const [x, z] = this.d.start;
    this.fig.root.visible = true;
    this.fig.root.position.set(x, this.floor(x, z), z);
    const w = this.d.tower;
    this.fig.root.rotation.y = Math.atan2((w.x0 + w.x1) / 2 - x, (w.z0 + w.z1) / 2 - z);
    this.flag.position.y = this.flagY; this.flag.rotation.z = 1.4;   // lying down until he plants it
    this.fig.update(dt);
  }

  start() {
    this.fig.pose();
    this.findPath();
    this.i = 0; this.hopT = 0; this.phase = 'go'; this.phaseT = 0;
    this.c.sound.go();
  }

  /** A* over a coarse grid: he can walk anywhere he can climb, hop up small steps, and jump down a fair way */
  private findPath() {
    const t = this.c.terrain, half = t.size / 2 - 0.15, n = Math.floor((half * 2) / STEP) + 1;
    const X = (i: number) => -half + i * STEP;
    const H = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = this.floor(X(i), X(j));
    const w = this.d.tower, fx = (w.x0 + w.x1) / 2, fz = (w.z0 + w.z1) / 2;
    const idx = (x: number, z: number) => Math.round((z + half) / STEP) * n + Math.round((x + half) / STEP);
    const start = idx(this.d.start[0], this.d.start[1]);
    const goalNear = (k: number) => Math.hypot(X(k % n) - fx, X((k / n) | 0) - fz) < 0.3 && H[k] >= w.top - 0.01;
    const g = new Float32Array(n * n).fill(Infinity), came = new Int32Array(n * n).fill(-1);
    // a binary heap keyed on g + h
    const heap: number[] = [], f = new Float32Array(n * n);
    const push = (k: number) => { heap.push(k); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[heap[i]]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l; if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const heur = (k: number) => Math.hypot(X(k % n) - fx, X((k / n) | 0) - fz);
    g[start] = 0; f[start] = heur(start); push(start);
    let best = start, bestD = heur(start), found = -1;
    const closed = new Uint8Array(n * n);
    while (heap.length) {
      const k = pop();
      if (closed[k]) continue; closed[k] = 1;
      if (goalNear(k)) { found = k; break; }
      const dk = heur(k); if (dk < bestD) { bestD = dk; best = k; }
      const ki = k % n, kj = (k / n) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ki + di, nj = kj + dj; if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
        const nk = nj * n + ni; if (closed[nk]) continue;
        const run = STEP * Math.hypot(di, dj), rise = H[nk] - H[k];
        if (rise < -0.7) continue;                                              // downhill: he'll jump down a fair way
        if (rise > 0) {
          // up onto stone (the tower, a rock): a small step will do. Up sand: the slope he's walking up, judged
          // over a stride rather than cell by cell, has to be gentle
          const x = X(ni), z = X(nj), ux = di / Math.hypot(di, dj), uz = dj / Math.hypot(di, dj);
          const onStone = t.isSolidAt(x, z);
          const ok = onStone ? rise <= this.d.maxStep || rise / run <= this.d.maxSlope
            : (this.floor(x + ux * 0.15, z + uz * 0.15) - this.floor(x - ux * 0.15, z - uz * 0.15)) / 0.3 <= this.d.maxSlope && rise / run <= this.d.maxSlope * 1.6;
          if (!ok) continue;
        }
        const ng = g[k] + run + Math.max(0, rise) * 2;
        if (ng < g[nk]) { g[nk] = ng; came[nk] = k; f[nk] = ng + heur(nk); push(nk); }
      }
    }
    const end = found >= 0 ? found : best;
    this.reached = found >= 0;
    const pts: THREE.Vector3[] = [];
    for (let k = end; k >= 0; k = came[k]) pts.push(new THREE.Vector3(X(k % n), H[k], X((k / n) | 0)));
    pts.reverse();
    // hop every other grid step (and always land the last one)
    this.path = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
  }

  update(dt: number): ToyStatus {
    this.fig.update(dt);
    const r = this.fig.root;
    this.focus.copy(r.position);
    if (this.phase === 'go') {
      if (this.i >= this.path.length - 1) {
        this.phaseT = 0;
        if (this.reached) { this.phase = 'cheer'; this.fig.play('cheer'); this.c.sound.go(); }
        else { this.phase = 'slip'; }
        return 'running';
      }
      this.hopT += dt;
      const a = this.path[this.i], b = this.path[this.i + 1], u = Math.min(1, this.hopT / HOP_T);
      r.position.lerpVectors(a, b, u);
      r.position.y += Math.sin(u * Math.PI) * 0.09 + Math.max(0, b.y - a.y) * Math.sin(u * Math.PI) * 0.6;
      r.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      if (u >= 1) { this.i++; this.hopT = 0; this.c.sound.hit(0.004); }
      return 'running';
    }
    this.phaseT += dt;
    if (this.phase === 'cheer') {
      // plant the flag and wave it about
      this.flag.rotation.z = Math.max(0, 1.4 - this.phaseT * 5);
      if (this.phaseT > 0.35 && this.phaseT < 0.4) this.c.fx.confetti(this.flag.position.x, this.flag.position.y + 0.6, this.flag.position.z, 90);
      if (this.phaseT > 2.2) { this.winMsg = 'He made it to the top!'; return 'win'; }
      return 'running';
    }
    // can't get any further: try to scramble up toward the flag, and slide back down
    const w = this.d.tower, fx = (w.x0 + w.x1) / 2, fz = (w.z0 + w.z1) / 2;
    const last = this.path[this.path.length - 1];
    const dx = fx - last.x, dz = fz - last.z, dl = Math.hypot(dx, dz) || 1;
    const k = this.phaseT < 0.5 ? this.phaseT / 0.5 : Math.max(0, 1 - (this.phaseT - 0.5) / 0.4);
    r.position.set(last.x + dx / dl * 0.18 * k, last.y + 0.12 * k, last.z + dz / dl * 0.18 * k);
    r.rotation.y = Math.atan2(dx, dz);
    if (this.phaseT > 0.5 && this.phaseT < 0.55) { this.c.fx.dust(r.position.x, r.position.y, r.position.z, 6, 0.6); this.fig.play('facepalm'); }
    if (this.phaseT > 2.0) { this.failMsg = 'TOO STEEP!<small>He can\'t climb that. Make the ramp gentler</small>'; return 'fail'; }
    return 'running';
  }

  stop() { this.fig.pose(); }
  trace() { const l = this.path[this.path.length - 1]; return `reached=${this.reached} pathLen=${this.path.length} end=(${l?.x.toFixed(2)},${l?.y.toFixed(2)},${l?.z.toFixed(2)}) phase=${this.phase}`; }
}
