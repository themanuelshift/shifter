import * as THREE from 'three';
import { floorAt, solidRect, toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';

export interface DeliveryDef {
  kind: 'delivery';
  /** where the loaded toy dump truck starts, and the raised building site it has to deliver to */
  start: [number, number];
  site: { x0: number; z0: number; x1: number; z1: number; top: number };
  /** steepest grade it can climb, how much side tilt it takes before it tips, the step its wheels get up onto the site */
  maxGrade: number; maxTilt: number; maxStep: number;
}

const STEP = 0.1, SPEED = 1.1;

/** Delivery Day: the toy dump truck drives itself to the building site along the best road you've made. */
export class DeliveryToy implements Toy {
  readonly goal = '🚚 Get the dump truck up to the building site';
  readonly brief = ['🚚 The loaded toy dump truck has to reach the building site on the platform and tip its load', 'It needs a road: gentle enough to climb, level side to side or it tips over, and a way through the dune'];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private truck = new THREE.Group();
  private bed = new THREE.Group();
  private load!: THREE.Mesh;
  private wheels: THREE.Mesh[] = [];
  private path: THREE.Vector3[] = [];
  private reached = false;
  private s = 0;                      // distance along the path
  private segLen: number[] = [];
  private phase: 'drive' | 'tip' | 'stuck' = 'drive';
  private phaseT = 0;
  private yaw = 0;
  private why = '';

  constructor(private d: DeliveryDef, private c: ToyCtx) { this.build(); }

  private build() {
    const yellow = toyMat(0xf2b417, 0.4), red = toyMat(0xd8342c, 0.4), black = toyMat(0x1d1d1f, 0.8);
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.62), toyMat(0x2b2b2e, 0.6)); chassis.position.y = 0.1; this.truck.add(chassis);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.18), yellow); cab.position.set(0, 0.23, 0.22); this.truck.add(cab);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.02), toyMat(0x2b3f55, 0.1)); glass.position.set(0, 0.27, 0.315); this.truck.add(glass);
    // the tipper: hinged at the back
    const tub = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.4), red); tub.position.set(0, 0.07, 0.2); this.bed.add(tub);
    this.load = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), toyMat(0xe3c48a, 0.95));
    this.load.scale.set(0.9, 0.5, 1.15); this.load.position.set(0, 0.14, 0.2); this.bed.add(this.load);
    this.bed.position.set(0, 0.13, -0.3); this.truck.add(this.bed);
    for (const [x, z] of [[-0.16, 0.2], [0.16, 0.2], [-0.16, -0.2], [0.16, -0.2]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 12), black); w.rotation.z = Math.PI / 2; w.position.set(x, 0.075, z); this.truck.add(w); this.wheels.push(w);
    }
    this.truck.traverse(o => { o.castShadow = true; });
  }

  setup() { const w = this.d.site; solidRect(this.c.terrain, this.c.wallTop, w.x0, w.z0, w.x1, w.z1, w.top); }

  visuals(g: THREE.Group) {
    const w = this.d.site, cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2;
    const base = this.c.terrain.heightAt(w.x0 - 0.4, cz);
    // the building site: a wooden toy platform with a little sandcastle started on it and a flag
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - w.x0, w.top - base + 0.3, w.z1 - w.z0), toyMat(0xb07a45, 0.85));
    deck.position.set(cx, (w.top + base - 0.3) / 2, cz); deck.castShadow = deck.receiveShadow = true; g.add(deck);
    for (let k = 0; k < 5; k++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - w.x0 + 0.02, 0.012, 0.02), toyMat(0x8a5a3a, 0.9));
      plank.position.set(cx, w.top + 0.006, w.z0 + (w.z1 - w.z0) * (k + 0.5) / 5); g.add(plank);
    }
    const castle = new THREE.Group(), sand = toyMat(0xe3c48a, 0.95);
    const keep = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.22), sand); keep.position.y = 0.09; castle.add(keep);
    for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.24, 7), sand); t.position.set(x, 0.12, z); castle.add(t); }
    castle.position.set(w.x1 - 0.35, w.top, w.z1 - 0.35); castle.traverse(o => { o.castShadow = true; }); g.add(castle);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 6), toyMat(0xf4f4f0)); pole.position.set(w.x0 + 0.2, w.top + 0.3, w.z0 + 0.2); g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), new THREE.MeshStandardMaterial({ color: 0xff7a1a, side: THREE.DoubleSide })); flag.position.set(w.x0 + 0.32, w.top + 0.52, w.z0 + 0.2); g.add(flag);
    g.add(this.truck);
  }

  private floor(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }

  idle() {
    const [x, z] = this.d.start, w = this.d.site;
    this.truck.visible = true;
    this.yaw = Math.atan2((w.x0 + w.x1) / 2 - x, (w.z0 + w.z1) / 2 - z);
    this.pose(x, z);
    this.bed.rotation.x = 0; this.load.visible = true;
  }

  /** sit on the sand: height under the middle, pitched along its length and rolled across its width */
  private pose(x: number, z: number) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), e = 0.25;
    const front = this.floor(x + fx * e, z + fz * e), back = this.floor(x - fx * e, z - fz * e);
    const left = this.floor(x + fz * 0.15, z - fx * 0.15), right = this.floor(x - fz * 0.15, z + fx * 0.15);
    this.truck.position.set(x, Math.max(front, back, (front + back) / 2), z);
    this.truck.rotation.set(-Math.atan2(front - back, 2 * e), this.yaw, Math.atan2(left - right, 0.3), 'YXZ');
  }

  start() {
    this.findPath();
    this.s = 0; this.phase = 'drive'; this.phaseT = 0;
    this.c.sound.go();
  }

  /** A* for a truck: a gentle grade, level enough side to side, room for its wheels, and a small kerb up onto the site */
  private findPath() {
    const t = this.c.terrain, half = t.size / 2 - 0.3, n = Math.floor((half * 2) / STEP) + 1;
    const X = (i: number) => -half + i * STEP;
    const H = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = this.floor(X(i), X(j));
    const w = this.d.site, gx = (w.x0 + w.x1) / 2, gz = (w.z0 + w.z1) / 2;
    const idx = (x: number, z: number) => Math.round((z + half) / STEP) * n + Math.round((x + half) / STEP);
    const start = idx(this.d.start[0], this.d.start[1]);
    const onSite = (x: number, z: number) => x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1;
    const goal = (k: number) => Math.hypot(X(k % n) - gx, X((k / n) | 0) - gz) < 0.35;
    const heur = (k: number) => Math.hypot(X(k % n) - gx, X((k / n) | 0) - gz);
    const g = new Float32Array(n * n).fill(Infinity), f = new Float32Array(n * n), came = new Int32Array(n * n).fill(-1), closed = new Uint8Array(n * n);
    const heap: number[] = [];
    const push = (k: number) => { heap.push(k); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[heap[i]]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l; if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    g[start] = 0; f[start] = heur(start); push(start);
    let best = start, bestD = heur(start), found = -1;
    // why the closest point is a dead end (for the kid's line)
    let steep = 0, tilt = 0;
    while (heap.length) {
      const k = pop();
      if (closed[k]) continue; closed[k] = 1;
      if (goal(k)) { found = k; break; }
      const dk = heur(k); if (dk < bestD) { bestD = dk; best = k; }
      const ki = k % n, kj = (k / n) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ki + di, nj = kj + dj; if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
        const nk = nj * n + ni; if (closed[nk]) continue;
        const x = X(ni), z = X(nj), l = Math.hypot(di, dj), ux = di / l, uz = dj / l;
        const run = STEP * l, rise = H[nk] - H[k];
        const site = onSite(x, z), wasSite = onSite(X(ki), X(kj));
        if (site && !wasSite) { if (rise > this.d.maxStep) continue; }             // the kerb up onto the platform
        else if (!site) {
          if (t.isSolidAt(x, z)) continue;
          // room for the wheels: nothing solid (a stick, the frame, the platform's side) just either side
          if (t.isSolidAt(x + uz * 0.18, z - ux * 0.18) && !onSite(x + uz * 0.18, z - ux * 0.18)) continue;
          if (t.isSolidAt(x - uz * 0.18, z + ux * 0.18) && !onSite(x - uz * 0.18, z + ux * 0.18)) continue;
          const grade = (this.floor(x + ux * 0.2, z + uz * 0.2) - this.floor(x - ux * 0.2, z - uz * 0.2)) / 0.4;
          const side = (this.floor(x + uz * 0.18, z - ux * 0.18) - this.floor(x - uz * 0.18, z + ux * 0.18)) / 0.36;
          if (Math.abs(grade) > this.d.maxGrade) { steep++; continue; }
          if (Math.abs(side) > this.d.maxTilt) { tilt++; continue; }
          if (rise > run * this.d.maxGrade * 1.6) continue;
        }
        const ng = g[k] + run + Math.max(0, rise) * 3;
        if (ng < g[nk]) { g[nk] = ng; came[nk] = k; f[nk] = ng + heur(nk); push(nk); }
      }
    }
    this.reached = found >= 0;
    this.why = tilt > steep * 0.6 ? 'it would tip over sideways' : 'it\'s too steep';
    const pts: THREE.Vector3[] = [];
    for (let k = found >= 0 ? found : best; k >= 0; k = came[k]) pts.push(new THREE.Vector3(X(k % n), H[k], X((k / n) | 0)));
    pts.reverse();
    // smooth the corners a little so it drives like a truck, not a chess piece
    const sm = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)];
      return i === 0 || i === pts.length - 1 ? p.clone() : new THREE.Vector3((a.x + p.x * 2 + b.x) / 4, p.y, (a.z + p.z * 2 + b.z) / 4);
    });
    this.path = sm;
    this.segLen = [];
    for (let i = 1; i < sm.length; i++) this.segLen.push(Math.hypot(sm[i].x - sm[i - 1].x, sm[i].z - sm[i - 1].z));
  }

  private along(s: number) {
    let i = 0, acc = 0;
    while (i < this.segLen.length && acc + this.segLen[i] < s) { acc += this.segLen[i]; i++; }
    if (i >= this.segLen.length) return { p: this.path[this.path.length - 1], dir: this.yaw, end: true };
    const a = this.path[i], b = this.path[i + 1], u = (s - acc) / (this.segLen[i] || 1);
    return { p: new THREE.Vector3(a.x + (b.x - a.x) * u, 0, a.z + (b.z - a.z) * u), dir: Math.atan2(b.x - a.x, b.z - a.z), end: false };
  }

  update(dt: number): ToyStatus {
    const tr = this.truck;
    this.focus.copy(tr.position);
    if (this.phase === 'drive') {
      this.s += SPEED * dt;
      const a = this.along(this.s);
      let dy = a.dir - this.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      this.yaw += dy * Math.min(1, dt * 6);
      this.pose(a.p.x, a.p.z);
      for (const wl of this.wheels) wl.rotation.x += SPEED * dt / 0.075;
      this.c.sound.roll(90);
      if (a.end) { this.phase = this.reached ? 'tip' : 'stuck'; this.phaseT = 0; }
      return 'running';
    }
    this.phaseT += dt;
    if (this.phase === 'tip') {
      // tip the load out onto the site
      this.bed.rotation.x = -Math.min(0.9, this.phaseT * 1.4);
      if (this.phaseT > 0.6 && this.load.visible) {
        this.load.visible = false;
        const p = tr.position, bx = p.x - Math.sin(this.yaw) * 0.5, bz = p.z - Math.cos(this.yaw) * 0.5;
        this.c.fx.dust(bx, p.y + 0.1, bz, 14, 0.8); this.c.sound.hit(0.02);
        this.c.fx.confetti(p.x, p.y + 0.6, p.z, 110);
      }
      if (this.phaseT > 2.2) { this.winMsg = 'Delivered! The castle gets built.'; return 'win'; }
      return 'running';
    }
    // can't go on: wheels spin at the bottom of the bad bit, then it rolls back a little
    const k = this.phaseT < 0.8 ? 0 : Math.min(1, (this.phaseT - 0.8) / 0.5);
    const last = this.path[this.path.length - 1];
    this.pose(last.x - Math.sin(this.yaw) * 0.2 * k, last.z - Math.cos(this.yaw) * 0.2 * k);
    for (const wl of this.wheels) wl.rotation.x += dt * 30 * (1 - k);
    if (this.phaseT < 0.8 && Math.random() < dt * 20) this.c.fx.dust(last.x, last.y, last.z, 2, 0.5);
    if (this.phaseT > 2.0) { this.failMsg = `STUCK!<small>It can't get there: ${this.why}. A gentler road, level side to side</small>`; return 'fail'; }
    return 'running';
  }

  stop() { this.bed.rotation.x = 0; this.load.visible = true; }
  trace() { const l = this.path[this.path.length - 1]; return `reached=${this.reached} why=${this.why} end=(${l?.x.toFixed(2)},${l?.y.toFixed(2)},${l?.z.toFixed(2)}) phase=${this.phase}`; }
}
