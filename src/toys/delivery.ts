import * as THREE from 'three';
import { Figure } from '../people';
import { dollhouse, plastic, type Dollhouse } from './props';
import { floorAt, solidRect, toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';

export interface DeliveryDef {
  kind: 'delivery';
  /** where the loaded toy dump truck starts, and the raised building site it has to deliver to */
  start: [number, number];
  site: { x0: number; z0: number; x1: number; z1: number; top: number };
  /** steepest grade it can climb, how much side tilt it takes before it tips, the step its wheels get up onto the site */
  maxGrade: number; maxTilt: number; maxStep: number;
  /** 'house': Dollhouse Moving Day. The truck carries the dolls' house (dolls on the roof) to its new plot */
  look?: 'house';
  text?: { goal?: string; brief?: string[]; win?: string; steep?: string; tip?: string };
}

const STEP = 0.1, SPEED = 1.1;
const HS = 0.32;   // the dollhouse's scale on the truck

/** something flying through the air on an arc: furniture tumbling out, a doll hopping down */
interface Fly { o: THREE.Object3D; a: THREE.Vector3; b: THREE.Vector3; t0: number; dur: number; h: number; q0: THREE.Quaternion; q1: THREE.Quaternion; spins: number; axis: THREE.Vector3 }

/** Delivery Day: the toy dump truck drives itself to the building site along the best road you've made.
 *  look 'house': Dollhouse Moving Day, and the load is the dolls' whole house. */
export class DeliveryToy implements Toy {
  readonly goal: string;
  readonly brief: string[];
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
  private roll = 0;
  private why: 'steep' | 'tip' = 'steep';
  // moving day: the house, its two dolls and the furniture that falls out
  private house: Dollhouse | null = null;
  private mount = new THREE.Group();
  private dolls: Figure[] = [];
  private stuff: THREE.Group[] = [];
  private flies: Fly[] = [];
  private g: THREE.Group | null = null;
  private glass: THREE.MeshStandardMaterial | null = null;
  private side = 1;
  private p0 = new THREE.Vector3();   // where it got to
  private idleT = 0;
  /** the dolls' "byee!" while you build (8 s apart at first, less often as it goes on), and when the piano lands in a WHOOPSIE */
  private byeT = 3; private byeN = 0; private pianoAt = Infinity;

  constructor(private d: DeliveryDef, private c: ToyCtx) {
    this.goal = d.text?.goal ?? '🚚 Get the dump truck up to the building site';
    this.brief = d.text?.brief ?? ['🚚 The loaded toy dump truck has to reach the building site on the platform and tip its load', 'It needs a road: gentle enough to climb, level side to side or it tips over, and a way through the dune'];
    this.build();
  }

  private get home() { return this.d.look === 'house'; }

  private build() {
    const yellow = toyMat(0xf2b417, 0.4), red = toyMat(0xd8342c, 0.4), black = toyMat(0x1d1d1f, 0.8);
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.62), toyMat(0x2b2b2e, 0.6)); chassis.position.y = 0.1; this.truck.add(chassis);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.18), yellow); cab.position.set(0, 0.23, 0.22); this.truck.add(cab);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.02), toyMat(0x2b3f55, 0.1)); glass.position.set(0, 0.27, 0.315); this.truck.add(glass);
    // the tipper: hinged at the back
    if (this.home) {
      // a flat bed with little side rails, for carrying a house
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.42), red); deck.position.set(0, 0.015, 0.2); this.bed.add(deck);
      for (const s of [-1, 1]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.42), red); rail.position.set(s * 0.16, 0.045, 0.2); this.bed.add(rail); }
      this.mount.position.set(0, 0.03, 0.2); this.bed.add(this.mount);
    } else {
      const tub = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.4), red); tub.position.set(0, 0.07, 0.2); this.bed.add(tub);
    }
    this.load = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), toyMat(0xe3c48a, 0.95));
    this.load.scale.set(0.9, 0.5, 1.15); this.load.position.set(0, 0.14, 0.2); this.bed.add(this.load);
    this.load.visible = !this.home;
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
    // the site: a wooden toy platform
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - w.x0, w.top - base + 0.3, w.z1 - w.z0), toyMat(0xb07a45, 0.85));
    deck.position.set(cx, (w.top + base - 0.3) / 2, cz); deck.castShadow = deck.receiveShadow = true; g.add(deck);
    for (let k = 0; k < 5; k++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - w.x0 + 0.02, 0.012, 0.02), toyMat(0x8a5a3a, 0.9));
      plank.position.set(cx, w.top + 0.006, w.z0 + (w.z1 - w.z0) * (k + 0.5) / 5); g.add(plank);
    }
    if (this.home) this.plot(g); else this.castle(g);
    g.add(this.truck);
  }

  /** Delivery Day's site: a little sandcastle started on it, and a flag */
  private castle(g: THREE.Group) {
    const w = this.d.site;
    const castle = new THREE.Group(), sand = toyMat(0xe3c48a, 0.95);
    const keep = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.22), sand); keep.position.y = 0.09; castle.add(keep);
    for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.24, 7), sand); t.position.set(x, 0.12, z); castle.add(t); }
    castle.position.set(w.x1 - 0.35, w.top, w.z1 - 0.35); castle.traverse(o => { o.castShadow = true; }); g.add(castle);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 6), toyMat(0xf4f4f0)); pole.position.set(w.x0 + 0.2, w.top + 0.3, w.z0 + 0.2); g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), new THREE.MeshStandardMaterial({ color: 0xff7a1a, side: THREE.DoubleSide })); flag.position.set(w.x0 + 0.32, w.top + 0.52, w.z0 + 0.2); g.add(flag);
  }

  /** Moving Day's site: the new plot. A lawn, a white picket fence, a mailbox and a HOME flag; and the house, its
   *  dolls and its furniture, ready to go */
  private plot(g: THREE.Group) {
    this.g = g;
    const w = this.d.site, cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2, y = w.top;
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - w.x0 - 0.3, 0.02, w.z1 - w.z0 - 0.3), plastic(0x6fcf4f, 0.8));
    lawn.position.set(cx, y + 0.01, cz); lawn.receiveShadow = true; g.add(lawn);
    // the picket fence along the two far sides
    const white = plastic(0xfffaf3, 0.45), pick: THREE.BufferGeometry[] = [];
    const fence = (x0: number, z0: number, x1: number, z1: number) => {
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 0.08), ang = Math.atan2(x1 - x0, z1 - z0);
      for (let k = 0; k <= n; k++) { const u = k / n; pick.push(new THREE.BoxGeometry(0.03, 0.13, 0.012).translate(x0 + (x1 - x0) * u, y + 0.075, z0 + (z1 - z0) * u)); }
      for (const h of [0.05, 0.11]) pick.push(new THREE.BoxGeometry(0.012, 0.018, L).rotateY(ang).translate((x0 + x1) / 2, y + h, (z0 + z1) / 2));
    };
    fence(w.x0 + 0.1, w.z0 + 0.1, w.x1 - 0.1, w.z0 + 0.1);
    fence(w.x0 + 0.1, w.z0 + 0.1, w.x0 + 0.1, w.z1 - 0.1);
    const fm = new THREE.Mesh(mergeAll(pick), white); fm.castShadow = true; g.add(fm);
    // the HOME flag
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.7, 6), white); pole.position.set(w.x0 + 0.28, y + 0.35, w.z0 + 0.28); pole.castShadow = true; g.add(pole);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), plastic(0xffd23a, 0.3)); knob.position.set(w.x0 + 0.28, y + 0.71, w.z0 + 0.28); g.add(knob);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.2), new THREE.MeshStandardMaterial({ map: homeSign(), side: THREE.DoubleSide, roughness: 0.7 }));
    flag.position.set(w.x0 + 0.28 + 0.12, y + 0.58, w.z0 + 0.28 + 0.12); flag.rotation.y = Math.PI / 4; g.add(flag);
    // a mailbox by the gate
    const mb = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.16, 0.025), plastic(0x8a5a3a, 0.8)); post.position.y = 0.08; mb.add(post);
    const box = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.11, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), plastic(0x3d8bfd, 0.4));
    box.position.y = 0.17; mb.add(box);
    const boxB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.11), plastic(0x3d8bfd, 0.4)); boxB.position.y = 0.155; mb.add(boxB);
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.05, 0.02), plastic(0xe0413a, 0.4)); tab.position.set(0.045, 0.2, -0.02); mb.add(tab);
    mb.position.set(w.x0 + 0.3, y, w.z1 - 0.25); mb.traverse(o => { o.castShadow = true; }); g.add(mb);
    // the house itself, on the back of the truck, door facing out the back
    const h = dollhouse({ w: 1.0, d: 1.1, h: 0.62 }); this.house = h;
    h.g.scale.setScalar(HS); h.g.rotation.y = Math.PI; this.mount.add(h.g);
    this.glass = (h.windows[0].material as THREE.MeshStandardMaterial).clone();
    for (const m of h.windows) m.material = this.glass;
    h.g.traverse(o => { o.castShadow = true; });
    // two tiny dolls riding on the roof
    this.dolls = [new Figure(3, 0.18, 0xff7ab8), new Figure(4, 0.18, 0x7ac8ff)];
    // the furniture inside: a bath, a bed, a sofa and a piano (they only come out if the house falls off)
    this.stuff = [bath(), bed(), sofa(), piano()];
    for (const s of this.stuff) { s.visible = false; s.scale.setScalar(1.3); s.traverse(o => { o.castShadow = true; }); g.add(s); }
  }

  private floor(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }

  /** put the house back on the truck, the dolls on its roof and the furniture away */
  private loadUp() {
    const h = this.house; if (!h) return;
    if (h.g.parent !== this.mount) this.mount.add(h.g);
    h.g.position.set(0, 0, 0); h.g.rotation.set(0, Math.PI, 0); h.g.scale.setScalar(HS);
    h.door.rotation.y = 0;
    if (this.glass) { this.glass.emissive.set(0x15304a); this.glass.emissiveIntensity = 1; }
    this.dolls.forEach((f, k) => {
      if (f.root.parent !== h.g) h.g.add(f.root);
      f.root.scale.setScalar(1 / HS);
      f.root.position.set(0, 0.9, k ? 0.28 : -0.28); f.root.rotation.set(0, k ? 0.6 : -0.6 + Math.PI, 0);
    });
    for (const s of this.stuff) s.visible = false;
    this.flies = [];
  }

  idle(dt: number) {
    const [x, z] = this.d.start, w = this.d.site;
    this.truck.visible = true;
    this.yaw = Math.atan2((w.x0 + w.x1) / 2 - x, (w.z0 + w.z1) / 2 - z);
    this.pose(x, z);
    this.bed.rotation.x = 0; this.load.visible = !this.home;
    if (!this.house) return;
    if (this.house.g.parent !== this.mount || this.flies.length) this.loadUp();
    this.house.g.rotation.z = -this.roll * 0.8;
    // the dolls wave from the roof now and then
    const was = this.idleT; this.idleT += dt; this.byeT -= dt;
    this.dolls.forEach((f, k) => {
      const at = (this.idleT + k * 1.7) % 5, before = (was + k * 1.7) % 5;
      if (at < before) {
        f.play('wave');
        // waving goodbye to their old house: "Byeee!" (8 s apart, then less often the longer the build goes on)
        if (this.byeT <= 0) { this.byeT = 8 + 4 * Math.min(4, this.byeN++); this.c.sound.say('byee', { prio: 1 }); }
      }
      f.update(dt);
    });
  }

  /** sit on the sand: height under the middle, pitched along its length and rolled across its width */
  private pose(x: number, z: number) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), e = 0.25;
    const front = this.floor(x + fx * e, z + fz * e), back = this.floor(x - fx * e, z - fz * e);
    const left = this.floor(x + fz * 0.15, z - fx * 0.15), right = this.floor(x - fz * 0.15, z + fx * 0.15);
    this.roll = Math.atan2(left - right, 0.3);
    this.truck.position.set(x, Math.max(front, back, (front + back) / 2), z);
    this.truck.rotation.set(-Math.atan2(front - back, 2 * e), this.yaw, this.roll, 'YXZ');
  }

  start() {
    this.findPath();
    this.s = 0; this.phase = 'drive'; this.phaseT = 0; this.pianoAt = Infinity;
    if (this.house) { this.loadUp(); this.dolls.forEach(f => f.pose()); }
  }

  /** where the truck goes: the best road you've made. If there isn't one, it looks again letting itself break the rules
   *  (as little as it can) to find out what's wrong with your road, and drives it up to the bad bit */
  private findPath() {
    const d = this.d, strict = this.search(d.maxGrade, d.maxTilt);
    this.reached = strict.found;
    let pts = strict.pts;
    this.why = 'steep';
    if (!strict.found) {
      // a bit too steep but level side to side would do? Then it's TOO STEEP (the usual one). Only if that doesn't get
      // there but leaning would: the road leans, WHOOPSIE. Neither: it's far too steep
      const steep = this.search(d.maxGrade * 1.6, d.maxTilt, true), lean = steep.found ? null : this.search(d.maxGrade, 9, true);
      if (lean?.found) this.why = 'tip';
      const soft = steep.found ? steep : lean?.found ? lean : this.search(d.maxGrade * 2, 9, true);
      if (soft.found) { const cut = this.upTo(soft.pts, this.why); if (cut) pts = cut; }
    }
    // smooth the corners a little so it drives like a truck, not a chess piece
    const sm = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)];
      return i === 0 || i === pts.length - 1 ? p.clone() : new THREE.Vector3((a.x + p.x * 2 + b.x) / 4, p.y, (a.z + p.z * 2 + b.z) / 4);
    });
    this.path = sm;
    this.segLen = [];
    for (let i = 1; i < sm.length; i++) this.segLen.push(Math.hypot(sm[i].x - sm[i - 1].x, sm[i].z - sm[i - 1].z));
  }

  /** a road found with the rules bent: cut it off where it first breaks them (too steep: just before; leaning: just
   *  into it). Each point is judged along the step that reached it, just as search() judged it */
  private upTo(pts: THREE.Vector3[], why: 'steep' | 'tip') {
    const w = this.d.site, onSite = (x: number, z: number) => x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i], q = pts[i - 1], l = Math.hypot(p.x - q.x, p.z - q.z) || 1, ux = (p.x - q.x) / l, uz = (p.z - q.z) / l;
      if (onSite(p.x, p.z)) { if (!onSite(q.x, q.z) && p.y - q.y > this.d.maxStep) return pts.slice(0, i); continue; }
      const grade = (this.floor(p.x + ux * 0.2, p.z + uz * 0.2) - this.floor(p.x - ux * 0.2, p.z - uz * 0.2)) / 0.4;
      const side = (this.floor(p.x + uz * 0.18, p.z - ux * 0.18) - this.floor(p.x - uz * 0.18, p.z + ux * 0.18)) / 0.36;
      if (why === 'steep' && (Math.abs(grade) > this.d.maxGrade || p.y - q.y > l * this.d.maxGrade * 1.6)) return pts.slice(0, Math.max(2, i));
      if (why === 'tip' && Math.abs(side) > this.d.maxTilt) return pts.slice(0, i + 2);
    }
    return null;
  }

  /** A* for a truck: a gentle grade, level enough side to side, room for its wheels, and a small kerb up onto the site */
  private search(maxGrade: number, maxTilt: number, soft = false) {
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
        let bad = 0;
        if (site && !wasSite) { if (rise > this.d.maxStep) continue; }             // the kerb up onto the platform
        else if (!site) {
          if (t.isSolidAt(x, z)) continue;
          // room for the wheels: nothing solid (a stick, the frame, the platform's side) just either side
          if (t.isSolidAt(x + uz * 0.18, z - ux * 0.18) && !onSite(x + uz * 0.18, z - ux * 0.18)) continue;
          if (t.isSolidAt(x - uz * 0.18, z + ux * 0.18) && !onSite(x - uz * 0.18, z + ux * 0.18)) continue;
          const grade = (this.floor(x + ux * 0.2, z + uz * 0.2) - this.floor(x - ux * 0.2, z - uz * 0.2)) / 0.4;
          const side = (this.floor(x + uz * 0.18, z - ux * 0.18) - this.floor(x - uz * 0.18, z + ux * 0.18)) / 0.36;
          if (Math.abs(grade) > maxGrade || Math.abs(side) > maxTilt) continue;
          if (rise > run * maxGrade * 1.6) continue;
          // bending the rules costs a lot, so it only does where it has to
          if (soft && (Math.abs(grade) > this.d.maxGrade || Math.abs(side) > this.d.maxTilt)) bad = 20;
        }
        const ng = g[k] + run + Math.max(0, rise) * 3 + bad;
        if (ng < g[nk]) { g[nk] = ng; came[nk] = k; f[nk] = ng + heur(nk); push(nk); }
      }
    }
    const pts: THREE.Vector3[] = [];
    for (let k = found >= 0 ? found : best; k >= 0; k = came[k]) pts.push(new THREE.Vector3(X(k % n), H[k], X((k / n) | 0)));
    pts.reverse();
    return { found: found >= 0, pts };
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
    this.flyAll();
    if (this.phase === 'drive') {
      this.s += SPEED * dt;
      // beep beep, off it goes (once "let's see" is said)
      if (this.s >= SPEED * 1.3 && this.s - SPEED * dt < SPEED * 1.3) this.c.sound.go();
      const a = this.along(this.s);
      let dy = a.dir - this.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      this.yaw += dy * Math.min(1, dt * 6);
      this.pose(a.p.x, a.p.z);
      for (const wl of this.wheels) wl.rotation.x += SPEED * dt / 0.075;
      this.c.sound.roll(90);
      // brrrm-brrrm: the toy truck's motor, working harder uphill
      const up = Math.max(0, -this.truck.rotation.x);
      this.c.sound.loop('truckloop', 0.55, 0.95 + Math.min(0.2, up * 0.8));
      // the house leans further than the truck does, so a tippy road shows (and creaks)
      if (this.house) {
        this.house.g.rotation.z = -this.roll * 0.8; this.dolls.forEach(f => f.update(dt));
        if (Math.abs(this.roll) > 0.14) this.c.sound.fx('creak', { gain: 0.45, gap: 3 });
      }
      if (a.end) { this.phase = this.reached ? 'tip' : 'stuck'; this.phaseT = 0; this.p0.copy(tr.position); this.c.sound.roll(0); }
      return 'running';
    }
    this.phaseT += dt;
    if (this.phase === 'tip') return this.home ? this.moveIn(dt) : this.tipLoad();
    if (this.home && this.why === 'tip') return this.slideOff(dt);
    // can't go on: wheels spin at the bottom of the bad bit, then it rolls back a little
    const k = this.phaseT < 0.8 ? 0 : Math.min(1, (this.phaseT - 0.8) / 0.5);
    const last = this.path[this.path.length - 1];
    this.pose(last.x - Math.sin(this.yaw) * 0.2 * k, last.z - Math.cos(this.yaw) * 0.2 * k);
    for (const wl of this.wheels) wl.rotation.x += dt * 30 * (1 - k);
    // wheels spinning: "nnnngghh"
    if (this.phaseT < 0.9) this.c.sound.loop('struggle', 0.6, 1.1);
    if (this.phaseT < 0.8 && Math.random() < dt * 20) {
      this.c.fx.dust(last.x, last.y, last.z, 2, 0.5);
      // spinning wheels fling sand out the back
      if (this.home) this.c.fx.clods(last.x - Math.sin(this.yaw) * 0.3, last.y + 0.05, last.z - Math.cos(this.yaw) * 0.3, 3, -Math.sin(this.yaw), -Math.cos(this.yaw), 1.4);
    }
    if (this.house) {
      // the house rocks on the back, and the dolls hang on
      this.house.g.rotation.z = -this.roll * 0.8;
      this.house.g.rotation.x = Math.sin(this.phaseT * 22) * 0.05 * (1 - k);
      if (this.phaseT >= 1.3 && this.phaseT - dt < 1.3) { this.dolls.forEach(f => f.play('facepalm')); this.c.sound.say('eep'); }
      this.dolls.forEach(f => f.update(dt));
    }
    if (this.phaseT > (this.home ? 2.6 : 2.0)) {
      this.failMsg = this.home ? this.d.text?.steep ?? 'TOO STEEP!' : `STUCK!<small>It can't get there: ${this.why === 'tip' ? 'it would tip over sideways' : 'it\'s too steep'}. A gentler road, level side to side</small>`;
      return 'fail';
    }
    return 'running';
  }

  /** Delivery Day: tip the load out onto the site */
  private tipLoad(): ToyStatus {
    const tr = this.truck;
    this.bed.rotation.x = -Math.min(0.9, this.phaseT * 1.4);
    if (this.phaseT > 0.6 && this.load.visible) {
      this.load.visible = false;
      const p = tr.position, bx = p.x - Math.sin(this.yaw) * 0.5, bz = p.z - Math.cos(this.yaw) * 0.5;
      this.c.fx.dust(bx, p.y + 0.1, bz, 14, 0.8); this.c.sound.hit(0.02);
      this.c.fx.confetti(p.x, p.y + 0.6, p.z, 110);
    }
    if (this.phaseT > 2.2) { this.winMsg = this.d.text?.win ?? 'Delivered! The castle gets built.'; return 'win'; }
    return 'running';
  }

  /** Moving Day: ease the house down off the back, open the door, lights on, and the dolls hop down and clap */
  private moveIn(dt: number): ToyStatus {
    const T = this.phaseT, h = this.house, g = this.g, w = this.d.site;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), ease = (u: number) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
    // the truck creeps on a little (staying on the platform) while the bed tips and the house slides off the back
    const go = 0.45 * ease(T / 1.4), nx = this.p0.x + fx * go, nz = this.p0.z + fz * go;
    if (nx > w.x0 + 0.25 && nx < w.x1 - 0.25 && nz > w.z0 + 0.25 && nz < w.z1 - 0.25) this.pose(nx, nz);
    if (T < 1.4) for (const wl of this.wheels) wl.rotation.x += dt * 4;
    this.bed.rotation.x = -0.35 * ease(T / 0.5) * (1 - ease((T - 1.5) * 2));
    // the bed tips up ("wheee-bluurp"), the motor ticking over as it creeps on, then dying away
    if (T < dt * 1.5) this.c.sound.fx('tip', { gain: 0.55 });
    if (T < 1.4) this.c.sound.loop('truckloop', 0.4 * (1 - T / 1.4), 0.9);
    // the moving-in sounds, in turn: the door creaks open, "Home sweet hoooome!", the lights go ding, the dolls hop down
    if (T >= 1.5 && T - dt < 1.5) this.c.sound.fx('creak', { gain: 0.55 });
    if (T >= 1.7 && T - dt < 1.7) this.c.sound.say('homesweet');
    if (T >= 1.9 && T - dt < 1.9) this.c.sound.fx('ding', { take: 2 });
    for (const at of [2.0, 2.2]) if (T >= at && T - dt < at) this.c.sound.fx('hup', { gain: 0.6 });
    if (T > 4.0) { this.winMsg = this.d.text?.win ?? 'Home sweet home!'; return 'win'; }
    if (!h || !g) return 'running';
    if (T >= 0.5 && h.g.parent === this.mount) {
      // off the truck: it's the lawn's now ("shhhh-woop")
      g.attach(h.g);
      const to = new THREE.Vector3(this.p0.x - fx * 0.1, w.top + 0.02, this.p0.z - fz * 0.1);
      this.fly(h.g, to, T, 0.8, 0.04, new THREE.Euler(0, this.yaw + Math.PI, 0));
      this.dolls.forEach(f => f.play('cheer'));
      this.c.sound.fx('slideoff');
    }
    if (T >= 1.3 && T - dt < 1.3) { const p = h.g.position; this.c.fx.dust(p.x, p.y, p.z, 12, 0.6); this.c.sound.hit(0.02); this.c.shake(0.04); }
    // the door swings open and the lights come on
    if (T > 1.5) h.door.rotation.y = Math.min(1.4, (T - 1.5) * 4);
    if (this.glass && T > 1.9) { this.glass.emissive.set(0xffc94a); this.glass.emissiveIntensity = Math.min(1.3, (T - 1.9) * 3); }
    // the dolls hop down off the roof and stand by the door
    if (T >= 2.0 && this.dolls[0].root.parent === h.g) {
      const yaw = this.yaw + Math.PI, dx = Math.sin(yaw), dz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), p = h.g.position;
      this.dolls.forEach((f, k) => {
        g.attach(f.root);
        const side = k ? 1 : -1, to = new THREE.Vector3(p.x + dx * 0.3 + rx * side * 0.13, w.top + 0.02, p.z + dz * 0.3 + rz * side * 0.13);
        this.fly(f.root, to, T + k * 0.2, 0.5, 0.2, new THREE.Euler(0, yaw + side * 0.25, 0));
      });
    }
    // (they clap to "home sweet home", still going: no horn on top of it)
    if (T >= 2.9 && T - dt < 2.9) {
      this.dolls.forEach(f => f.play('clap'));
      const p = h.g.position; this.c.fx.confetti(p.x, p.y + 0.6, p.z, 110);
    }
    this.dolls.forEach(f => f.update(dt));
    this.focus.lerp(h.g.position, ease(T * 0.8));
    return 'running';
  }

  /** Moving Day, leaning too far: the house slides off sideways and everything falls out. The dolls land in the bath */
  private slideOff(dt: number): ToyStatus {
    const T = this.phaseT, h = this.house, g = this.g, tr = this.truck;
    const last = this.path[this.path.length - 1];
    if (T < dt * 1.5) { this.pose(last.x, last.z); this.side = this.roll >= 0 ? -1 : 1; if (h) h.g.rotation.x = 0; }
    if (T > 3.2) { this.failMsg = this.d.text?.tip ?? 'WHOOPSIE!'; return 'fail'; }
    if (!h || !g) return 'running';
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = Math.cos(this.yaw) * this.side, rz = -Math.sin(this.yaw) * this.side;
    // it leans more and more (eeeerrrk)...
    if (T < 0.6) { h.g.rotation.z = -this.roll * 0.8 + this.side * T * 0.7; for (const wl of this.wheels) wl.rotation.x += dt * 4; if (T < dt * 1.5) this.c.sound.fx('creak', { gain: 0.5 }); }
    else if (h.g.parent === this.mount) {
      // ...and off it goes, over onto its side in the sand: "Whoooaaa!"
      g.attach(h.g);
      const p = tr.position, to = new THREE.Vector3(p.x + rx * 0.5, 0, p.z + rz * 0.5); to.y = this.floor(to.x, to.z) + 0.13;
      this.fly(h.g, to, T, 0.55, 0.06, new THREE.Euler(0, this.yaw + Math.PI, this.side * 1.45, 'YXZ'));
      this.c.sound.say('whoa');
      // (the piano's the last thing out: PLONK-a-donk when it lands)
      this.pianoAt = T + 0.15 + 3 * 0.12 + 0.6;
      // out tumbles the furniture, the bath first, then the dolls fly off the roof and land in it
      let tub = new THREE.Vector3();
      this.stuff.forEach((s, k) => {
        s.visible = true; s.position.copy(h.g.position); s.position.y += 0.12; s.rotation.set(0, this.yaw, 0);
        const along = (k - 1.5) * 0.3, out = 0.8 + (k % 2) * 0.28;
        const b = new THREE.Vector3(p.x + rx * out + fx * along, 0, p.z + rz * out + fz * along); b.y = this.floor(b.x, b.z);
        if (!k) tub = b;
        this.fly(s, b, T + 0.15 + k * 0.12, 0.6, 0.32, new THREE.Euler(0, this.yaw + k * 0.7, 0), 1 + (k % 2));
      });
      this.dolls.forEach((f, k) => {
        g.attach(f.root);
        this.fly(f.root, new THREE.Vector3(tub.x + rx * (k ? 0.025 : -0.025), tub.y + 0.02, tub.z + fx * (k ? 0.02 : -0.02)), T + 0.55 + k * 0.15, 0.6, 0.4, new THREE.Euler(0, this.yaw + k * Math.PI, 0), 1);
      });
    }
    if (T >= 1.15 && T - dt < 1.15) { const p = h.g.position; this.c.fx.dust(p.x, p.y, p.z, 16, 0.8); this.c.sound.hit(0.03); this.c.sound.fx('crash'); this.c.shake(0.1); }
    if (T >= this.pianoAt && T - dt < this.pianoAt) this.c.sound.fx('piano', { gain: 0.75 });
    if (T >= 1.95 && T - dt < 1.95) { const d = this.dolls[0].root.position; this.c.fx.splash(d.x, d.y + 0.05, d.z, 14, 0, 0, 0.8); this.c.sound.splash(0.3); this.dolls.forEach(f => f.play('facepalm')); }
    this.dolls.forEach(f => f.update(dt));
    this.focus.lerp(h.g.position, Math.min(1, T * 0.7));
    return 'running';
  }

  /** send something flying on an arc to `to`, turning to `end` (and tumbling `spins` times on the way) */
  private fly(o: THREE.Object3D, to: THREE.Vector3, t0: number, dur: number, h: number, end: THREE.Euler, spins = 0) {
    this.flies.push({ o, a: o.position.clone(), b: to, t0, dur, h, q0: o.quaternion.clone(), q1: new THREE.Quaternion().setFromEuler(end), spins, axis: new THREE.Vector3(Math.random() - 0.5, 0.3, Math.random() - 0.5).normalize() });
  }

  /** move everything that's mid-air along its arc */
  private flyAll() {
    const T = this.phaseT, q = new THREE.Quaternion();
    for (const f of this.flies) {
      if (T < f.t0) continue;
      const u = Math.min(1, (T - f.t0) / f.dur), e = u * u * (3 - 2 * u);
      f.o.position.lerpVectors(f.a, f.b, f.h > 0.1 ? u : e); f.o.position.y += Math.sin(u * Math.PI) * f.h;
      f.o.quaternion.slerpQuaternions(f.q0, f.q1, e);
      if (f.spins && u < 1) f.o.quaternion.multiply(q.setFromAxisAngle(f.axis, u * Math.PI * 2 * f.spins));
    }
  }

  stop() { this.bed.rotation.x = 0; this.load.visible = !this.home; this.loadUp(); this.byeN = 0; this.byeT = 8; }
  trace() { const l = this.path[this.path.length - 1]; return `reached=${this.reached} why=${this.why} end=(${l?.x.toFixed(2)},${l?.y.toFixed(2)},${l?.z.toFixed(2)}) phase=${this.phase}`; }
}

/** the HOME flag's picture: pink, with HOME and a little heart */
function homeSign() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 150;
  const x = cv.getContext('2d')!;
  x.fillStyle = '#ff7ab8'; x.fillRect(0, 0, 256, 150);
  x.fillStyle = '#fff'; x.font = 'bold 74px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('HOME', 128, 70);
  x.fillStyle = '#e0244f'; x.beginPath(); x.arc(118, 122, 11, 0, Math.PI * 2); x.arc(138, 122, 11, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.moveTo(107, 127); x.lineTo(128, 146); x.lineTo(149, 127); x.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// the dolls' furniture, at doll size
function bath() {
  const g = new THREE.Group(), white = plastic(0xfffaf3, 0.3), gold = plastic(0xf2c14e, 0.3, 0.35);
  const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.06, 16, 1, true), white); tub.scale.set(1, 1, 0.6); tub.position.y = 0.045; g.add(tub);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16).rotateX(-Math.PI / 2), white); floor.scale.set(1, 1, 0.6); floor.position.y = 0.017; g.add(floor);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.072, 16).rotateX(-Math.PI / 2), plastic(0x8fd3ff, 0.15)); water.scale.set(1, 1, 0.6); water.position.y = 0.06; g.add(water);
  for (let k = 0; k < 7; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.012 + (k % 3) * 0.004, 8, 6), white); b.position.set(Math.cos(k * 2.4) * 0.05, 0.068, Math.sin(k * 2.4) * 0.028); g.add(b); }
  for (const [x, z] of [[-0.05, -0.025], [0.05, -0.025], [-0.05, 0.025], [0.05, 0.025]]) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 4), gold); f.position.set(x, 0.01, z); g.add(f); }
  return g;
}
function bed() {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.15), plastic(0xc48a52, 0.7)); frame.position.y = 0.015; g.add(frame);
  const quilt = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.022, 0.11), plastic(0xff7ab8, 0.6)); quilt.position.set(0, 0.04, 0.02); g.add(quilt);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.035), plastic(0xffffff, 0.6)); pillow.position.set(0, 0.04, -0.05); g.add(pillow);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.012), plastic(0xc48a52, 0.7)); head.position.set(0, 0.035, -0.075); g.add(head);
  return g;
}
function sofa() {
  const g = new THREE.Group(), m = plastic(0x4aa3ff, 0.6);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.06), m); seat.position.y = 0.025; g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.045, 0.018), m); back.position.set(0, 0.055, -0.025); g.add(back);
  for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.04, 0.06), m); arm.position.set(s * 0.065, 0.045, 0); g.add(arm); }
  const cush = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.01), plastic(0xffd23a, 0.6)); cush.position.set(0.03, 0.055, -0.012); cush.rotation.z = 0.3; g.add(cush);
  return g;
}
function piano() {
  const g = new THREE.Group(), black = plastic(0x1c1c22, 0.25);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.045), black); body.position.y = 0.055; g.add(body);
  const keys = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.008, 0.025), plastic(0xffffff, 0.3)); keys.position.set(0, 0.06, 0.033); g.add(keys);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.01, 0.03), black); shelf.position.set(0, 0.055, 0.03); g.add(shelf);
  for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.055, 0.01), black); leg.position.set(s * 0.05, 0.027, 0.04); g.add(leg); }
  return g;
}

/** merge plain geometries into one */
function mergeAll(list: THREE.BufferGeometry[]) {
  const parts = list.map(g => g.index ? g.toNonIndexed() : g);
  const pos: number[] = [], nor: number[] = [];
  for (const g of parts) { pos.push(...(g.attributes.position.array as Float32Array)); nor.push(...(g.attributes.normal.array as Float32Array)); }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return m;
}
