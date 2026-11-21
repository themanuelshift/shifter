import * as THREE from 'three';
import { solidRect, toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';

export interface TrainDef {
  kind: 'train';
  /** the track runs straight from one tunnel to the other, at `bed` height where it leaves each tunnel */
  from: [number, number]; to: [number, number]; bedFrom: number; bedTo: number;
  /** steepest grade the engine can pull, and how sharp a change of grade the carriages can take */
  maxGrade: number; maxKink: number;
}

const STEP = 0.1, SPEED = 1.4, CARS = [0, -0.62, -1.18];   // engine, then two carriages (distance behind)

/** Toy train: grade a smooth bed for the track, then watch it chug through (or derail on your bumps). */
export class TrainToy implements Toy {
  readonly goal = '🚂 Get the toy train from tunnel to tunnel';
  readonly brief = ['🚂 Grade a smooth bed for the track: no humps, no dips, nothing too steep', 'The train has to make it from one tunnel to the other'];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private len: number;
  private dir: THREE.Vector2;
  private prof: number[] = [];      // track height every STEP along the line
  private rails!: THREE.Mesh;
  private sleepers!: THREE.InstancedMesh;
  private cars: THREE.Group[] = [];
  private s = 0;                    // engine position along the line
  private redrawT = 0;
  private derail: { i: number; t: number } | null = null;
  private stall = 0;
  private puff = 0;

  constructor(private d: TrainDef, private c: ToyCtx) {
    const dx = d.to[0] - d.from[0], dz = d.to[1] - d.from[1];
    this.len = Math.hypot(dx, dz); this.dir = new THREE.Vector2(dx / this.len, dz / this.len);
    this.buildTrain();
  }

  private at(s: number) { return { x: this.d.from[0] + this.dir.x * s, z: this.d.from[1] + this.dir.y * s }; }

  private buildTrain() {
    const mk = (body: number, engine: boolean) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.5), toyMat(0x2b2b2e, 0.7)); base.position.y = 0.09; g.add(base);
      if (engine) {
        const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.34, 14), toyMat(body, 0.35)); boiler.rotation.x = Math.PI / 2; boiler.position.set(0, 0.22, 0.07); g.add(boiler);
        const cab = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.16), toyMat(0xf2b417, 0.4)); cab.position.set(0, 0.24, -0.16); g.add(cab);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.2), toyMat(0x2b2b2e, 0.6)); roof.position.set(0, 0.36, -0.16); g.add(roof);
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.12, 10), toyMat(0x2b2b2e, 0.6)); stack.position.set(0, 0.36, 0.17); g.add(stack);
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.44), toyMat(body, 0.4)); box.position.y = 0.2; g.add(box);
      }
      for (const z of [-0.16, 0.16]) for (const x of [-0.12, 0.12]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12), toyMat(0x1d1d1f, 0.7)); w.rotation.z = Math.PI / 2; w.position.set(x, 0.06, z); g.add(w);
      }
      g.traverse(o => { o.castShadow = true; });
      return g;
    };
    this.cars = [mk(0x2f86d8, true), mk(0xe0413a, false), mk(0x3fa35a, false)];
  }

  setup() {
    // the tunnel mouths: the track leaves each one on a fixed pad you have to meet
    const t = this.c.terrain, pad = 0.5;
    for (const [p, bed, sgn] of [[this.d.from, this.d.bedFrom, 1], [this.d.to, this.d.bedTo, -1]] as const) {
      const ex = p[0] + this.dir.x * pad * sgn, ez = p[1] + this.dir.y * pad * sgn;
      solidRect(t, this.c.wallTop, Math.min(p[0], ex) - 0.22, Math.min(p[1], ez) - 0.22, Math.max(p[0], ex) + 0.22, Math.max(p[1], ez) + 0.22, bed);
    }
  }

  visuals(g: THREE.Group) {
    // tunnel portals: stone arches over each end
    for (const [p, bed, sgn] of [[this.d.from, this.d.bedFrom, 1], [this.d.to, this.d.bedTo, -1]] as const) {
      const arch = new THREE.Group();
      const stone = toyMat(0x9b9387, 0.9);
      for (const sx of [-0.3, 0.3]) { const col = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.22), stone); col.position.set(sx, 0.25, 0); arch.add(col); }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.14, 0.22), stone); lintel.position.y = 0.55; arch.add(lintel);
      const dark = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.48), new THREE.MeshBasicMaterial({ color: 0x141414 })); dark.position.set(0, 0.24, -0.08 * sgn); arch.add(dark);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.5), toyMat(0x7a6a58, 0.9)); deck.position.set(0, -0.02, 0.25 * sgn); arch.add(deck);
      arch.position.set(p[0], bed, p[1]);
      arch.rotation.y = Math.atan2(this.dir.x, this.dir.y);
      arch.traverse(o => { o.castShadow = true; });
      g.add(arch);
    }
    // the track: two rails and sleepers, lying on the sand (redrawn as you reshape it)
    this.rails = new THREE.Mesh(new THREE.BufferGeometry(), toyMat(0xb0b4b8, 0.3));
    this.rails.castShadow = true;
    this.sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.025, 0.06), toyMat(0x8a5a3a, 0.8), Math.ceil(this.len / 0.2) + 2);
    g.add(this.rails, this.sleepers);
    for (const car of this.cars) g.add(car);
    this.profile(); this.drawTrack();
  }

  /** the bed under the track: the sand (or pads) averaged across the width of the sleepers */
  private profile() {
    const n = Math.ceil(this.len / STEP) + 1, t = this.c.terrain;
    const px = -this.dir.y, pz = this.dir.x;
    this.prof = [];
    for (let i = 0; i < n; i++) {
      const s = Math.min(this.len, i * STEP), { x, z } = this.at(s);
      let sum = 0;
      for (const o of [-0.12, 0, 0.12]) sum += this.floor(x + px * o, z + pz * o);
      this.prof.push(sum / 3);
    }
  }
  private floor(x: number, z: number) {
    const t = this.c.terrain, i = Math.round(t.gi(x)), j = Math.round(t.gi(z));
    if (!t.inBounds(i, j)) return 0;
    const k = t.idx(i, j);
    return t.solid[k] ? this.c.wallTop[k] : t.heightAt(x, z);
  }
  private h(s: number) {
    const f = Math.max(0, Math.min(this.prof.length - 1.001, s / STEP)), i = Math.floor(f);
    return this.prof[i] + (this.prof[i + 1] - this.prof[i]) * (f - i);
  }
  /** grade over a wheelbase, and how sharply it changes (a hump or a dip) */
  private grade(s: number, w = 0.3) { return (this.h(s + w / 2) - this.h(s - w / 2)) / w; }
  private kink(s: number) { return Math.abs(this.grade(s + 0.25) - this.grade(s - 0.25)); }

  private drawTrack() {
    if (!this.rails) return;   // headless (no visuals)
    const pos: number[] = [], idx: number[] = [], px = -this.dir.y, pz = this.dir.x;
    const n = this.prof.length;
    for (const off of [-0.1, 0.1]) {
      const base = pos.length / 3;
      for (let i = 0; i < n; i++) {
        const s = Math.min(this.len, i * STEP), { x, z } = this.at(s), y = this.prof[i] + 0.04;
        for (const [ox, oy] of [[-0.012, 0], [0.012, 0], [0.012, 0.025], [-0.012, 0.025]]) pos.push(x + px * (off + ox), y + oy, z + pz * (off + ox));
      }
      for (let i = 0; i < n - 1; i++) for (let f = 0; f < 4; f++) {
        const a = base + i * 4 + f, b = base + i * 4 + (f + 1) % 4, a2 = a + 4, b2 = b + 4;
        idx.push(a, a2, b, b, a2, b2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    this.rails.geometry.dispose(); this.rails.geometry = geo;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let c = 0;
    for (let s = 0.1; s < this.len - 0.05; s += 0.2) {
      const { x, z } = this.at(s);
      q.setFromEuler(e.set(-Math.atan(this.grade(s)), Math.atan2(this.dir.x, this.dir.y), 0, 'YXZ'));
      m.compose(new THREE.Vector3(x, this.h(s) + 0.012, z), q, new THREE.Vector3(1, 1, 1));
      this.sleepers.setMatrixAt(c++, m);
    }
    this.sleepers.count = c; this.sleepers.instanceMatrix.needsUpdate = true;
  }

  /** put each car on the track at its place behind the engine */
  private placeCars(s: number) {
    this.cars.forEach((car, i) => {
      const cs = Math.max(0, s + CARS[i]), { x, z } = this.at(cs);
      car.visible = s + CARS[i] > -0.3 && s + CARS[i] < this.len + 0.3;
      car.position.set(x, this.h(cs), z);
      car.rotation.set(-Math.atan(this.grade(cs, 0.4)), Math.atan2(this.dir.x, this.dir.y), 0, 'YXZ');
    });
  }

  idle(dt: number) {
    // the sand moves under the track as you work: re-lay it a few times a second
    this.redrawT -= dt;
    if (this.redrawT <= 0) { this.redrawT = 0.25; this.profile(); this.drawTrack(); }
    this.placeCars(-0.2);   // waiting just inside the first tunnel, nose poking out
  }

  start() { this.profile(); this.drawTrack(); this.s = -0.3; this.derail = null; this.stall = 0; this.c.sound.go(); }

  update(dt: number): ToyStatus {
    if (this.derail) {
      // the carriages go over, one after another
      this.derail.t += dt;
      this.cars.forEach((car, i) => { if (i >= this.derail!.i) { car.rotation.z = Math.min(1.5, (this.derail!.t - (i - this.derail!.i) * 0.15) * 5); car.position.y -= dt * 0.15; } });
      return this.derail.t > 1.4 ? 'fail' : 'running';
    }
    // the engine pulls at a steady speed, but a climb that's too steep stalls it
    const g = this.grade(Math.max(0, this.s), 0.5);
    if (g > this.d.maxGrade) {
      this.stall += dt;
      if (this.stall > 1.2) { this.failMsg = 'UH OH!<small>Too steep! The train can\'t pull up that</small>'; return 'fail'; }
    } else this.stall = Math.max(0, this.stall - dt);
    this.s += SPEED * dt * (this.stall > 0 ? 0.15 : 1);
    this.placeCars(this.s);
    // any car riding over a hump or a dip that's too sharp jumps the rails
    for (let i = 0; i < CARS.length; i++) {
      const cs = this.s + CARS[i];
      if (cs < 0.6 || cs > this.len - 0.6) continue;
      if (this.kink(cs) > this.d.maxKink) {
        this.derail = { i, t: 0 }; this.failMsg = 'CRASH!<small>Derailed on a bump. Make the bed smoother</small>';
        this.c.sound.hit(0.05); const { x, z } = this.at(cs); this.c.fx.dust(x, this.h(cs), z, 10, 0.8);
        return 'running';
      }
    }
    // chuff chuff
    this.puff -= dt;
    if (this.puff <= 0) { this.puff = 0.35; const e = this.cars[0].position; this.c.fx.smoke(e.x + this.dir.x * 0.17, e.y + 0.45, e.z + this.dir.y * 0.17, 0, 1); }
    this.c.sound.roll(120);
    this.focus.copy(this.cars[0].position);
    if (this.s > this.len + 1.4) { this.winMsg = 'Choo choo! All the way through.'; return 'win'; }
    return 'running';
  }

  stop() { this.derail = null; this.cars.forEach(c => { c.rotation.z = 0; }); }
}
