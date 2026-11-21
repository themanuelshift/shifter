import * as THREE from 'three';
import { Figure } from '../people';
import type { Rect } from '../levels';
import { toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';

export interface PoolDef {
  kind: 'pool';
  /** the dolls' pool (a hollow in the sand), and how deep it has to be for a proper splash */
  pool: [number, number]; poolR: number; depth: number;
  /** the hose fills it: volume per second, for how long */
  hose: [number, number]; rate: number; seconds: number;
  /** the picnic blanket next to it, which must stay dry */
  picnic: Rect;
  dolls: [number, number][];
  /** a gap under the frame where spare water can run away */
  drain?: Rect;
  /** where the water comes out (default: from the hose's nozzle into the pool) */
  source?: [number, number];
  /** reword it for a different job (watering the veg patch rather than filling a pool) */
  text?: { goal: string; brief: string[]; win: string; shallow: string; soaked: string };
  /** the dolls jump in at the end (no jumping into a vegetable patch) */
  jump?: boolean;
}

const SETTLE = 4;

/** Dolls' pool party: fill the pool deep enough to splash in, without flooding the picnic. */
export class PoolToy implements Toy {
  readonly goal: string;
  readonly brief: string[];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private figs: Figure[];
  private t = 0;
  private soaked = false;
  private hoseMesh = new THREE.Group();
  private blanket!: THREE.Mesh;
  private jump = -1;

  constructor(private d: PoolDef, private c: ToyCtx) {
    this.goal = d.text?.goal ?? '🏊 Fill the dolls\' pool, keep the picnic dry';
    this.brief = d.text?.brief ?? ['🏊 The hose fills the dolls\' pool: it has to end up deep enough to splash in', 'It gives more water than the pool holds, and the spare runs downhill toward the picnic. Give it somewhere else to go'];
    const tints = [0xff7ac6, 0xf2b417, 0x47c4ff];
    this.figs = d.dolls.map((_, i) => new Figure(3 + i, 0.45, tints[i % 3]));
  }

  setup() { this.c.water.reset(null); }

  visuals(g: THREE.Group) {
    const t = this.c.terrain, p = this.d.picnic;
    // the picnic blanket: red and white checks
    const cv = document.createElement('canvas'); cv.width = cv.height = 8;
    const cx = cv.getContext('2d')!; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { cx.fillStyle = (i + j) % 2 ? '#d8342c' : '#fff6ee'; cx.fillRect(i * 2, j * 2, 2, 2); }
    const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter;
    this.blanket = new THREE.Mesh(new THREE.PlaneGeometry(p.x1 - p.x0, p.z1 - p.z0), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    this.blanket.rotation.x = -Math.PI / 2; this.blanket.receiveShadow = true; g.add(this.blanket);
    // a tiny teapot and cups on the blanket
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), toyMat(0xf4f4f0, 0.3)); pot.userData.picnic = [0, 0]; g.add(pot);
    for (const [ox, oz] of [[0.18, 0.12], [-0.16, 0.14], [0.1, -0.16]]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.04, 8), toyMat(0x47c4ff, 0.4)); cup.userData.picnic = [ox, oz]; g.add(cup); }
    // the hose, lying on the sand with its nozzle over the pool
    const green = toyMat(0x2e9a3c, 0.5);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 6, 20), green); coil.rotation.x = Math.PI / 2; coil.position.set(-0.35, 0.04, 0); this.hoseMesh.add(coil);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.16, 8), toyMat(0xf2b417, 0.4)); noz.rotation.z = Math.PI / 2; noz.position.set(-0.08, 0.05, 0); this.hoseMesh.add(noz);
    const [hx, hz] = this.d.hose;
    this.hoseMesh.position.set(hx, t.heightAt(hx, hz), hz);
    this.hoseMesh.rotation.y = Math.atan2(-(this.d.pool[1] - hz), this.d.pool[0] - hx);
    g.add(this.hoseMesh);
    // the drainpipe the spare water can go down: a grate in the sand
    if (this.d.drain) {
      const r = this.d.drain, gx = (r.x0 + r.x1) / 2, gz = (r.z0 + r.z1) / 2, y = t.heightAt(gx, gz) + 0.01;
      const steel = toyMat(0x3a3f44, 0.5);
      for (let k = 0; k <= 4; k++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, r.z1 - r.z0), steel); bar.position.set(r.x0 + (r.x1 - r.x0) * k / 4, y, gz); g.add(bar); }
    }
    // the pool's edge: a ring of little floats, so you can see where it is (and how big) before there's water in it
    if (this.d.jump === false) {
      // a vegetable patch: rows of little tomato plants instead of pool floats
      for (let k = 0; k < 12; k++) {
        const plant = new THREE.Group();
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), toyMat(0x3f8a3a, 0.8)); leaf.position.y = 0.08; plant.add(leaf);
        const tom = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), toyMat(0xd8342c, 0.4)); tom.position.set(0.04, 0.1, 0); plant.add(tom);
        const a = (k / 12) * Math.PI * 2, r = this.d.poolR * (k % 2 ? 0.45 : 0.85);
        plant.userData.spot = [Math.cos(a) * r, Math.sin(a) * r]; plant.traverse(o => { o.castShadow = true; });
        g.add(plant); this.floats.push(plant as unknown as THREE.Mesh);
      }
    } else for (let k = 0; k < 14; k++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), toyMat(k % 2 ? 0xffffff : 0x2f86d8, 0.3));
      b.userData.ring = (k / 14) * Math.PI * 2; b.castShadow = true; g.add(b); this.floats.push(b);
    }
    for (const f of this.figs) g.add(f.root);
    this.place();
  }

  private floats: THREE.Mesh[] = [];
  private place() {
    for (const b of this.floats) {
      const sp = b.userData.spot as [number, number] | undefined;
      if (sp) { const x = this.d.pool[0] + sp[0], z = this.d.pool[1] + sp[1]; b.position.set(x, this.c.terrain.heightAt(x, z), z); continue; }
      const a = b.userData.ring as number, x = this.d.pool[0] + Math.cos(a) * (this.d.poolR + 0.08), z = this.d.pool[1] + Math.sin(a) * (this.d.poolR + 0.08);
      b.position.set(x, Math.max(this.c.terrain.heightAt(x, z), this.c.terrain.heightAt(x, z) + this.c.water.depthAt(x, z)) + 0.04, z);
    }
    const t = this.c.terrain, p = this.d.picnic, mx = (p.x0 + p.x1) / 2, mz = (p.z0 + p.z1) / 2;
    this.blanket?.position.set(mx, t.heightAt(mx, mz) + 0.012, mz);
    this.blanket?.parent?.children.forEach(o => { const q = o.userData.picnic as [number, number] | undefined; if (q) o.position.set(mx + q[0], t.heightAt(mx + q[0], mz + q[1]) + 0.05, mz + q[1]); });
    this.d.dolls.forEach(([x, z], i) => {
      const r = this.figs[i].root; r.visible = true;
      r.position.set(x, t.heightAt(x, z), z);
      r.rotation.set(0, Math.atan2(this.d.pool[0] - x, this.d.pool[1] - z), 0);
    });
  }

  idle(dt: number) { this.place(); for (const f of this.figs) f.update(dt); }

  start() {
    this.place();
    this.t = 0; this.soaked = false; this.jump = -1;
    const [hx, hz] = this.d.hose;
    const [sx, sz] = this.d.source ?? [hx + (this.d.pool[0] - hx) * 0.65, hz + (this.d.pool[1] - hz) * 0.65];
    this.c.water.reset({ sources: [{ kind: 'hose', x: sx, z: sz, rate: this.d.rate, until: this.d.seconds }], drains: this.d.drain ? [this.d.drain] : [], soak: 0.0005, erosion: 0 });
    this.c.water.active = true;
    this.c.sound.go();
  }

  update(dt: number): ToyStatus {
    this.t += dt;
    const w = this.c.water;
    w.step(dt);
    if (this.t < this.d.seconds) {
      // the hose sprays an arc into the pool
      const [hx, hz] = this.d.hose, dx = this.d.pool[0] - hx, dz = this.d.pool[1] - hz, dl = Math.hypot(dx, dz) || 1;
      for (let k = 0; k < 3; k++) this.c.fx.splash(hx + dx / dl * 0.1, this.c.terrain.heightAt(hx, hz) + 0.06, hz + dz / dl * 0.1, 1, dx / dl * 1.4, dz / dl * 1.4, 0.8, 0.016);
      this.c.sound.roll(60);
    }
    // the picnic gets wet: game over for the sandwiches
    if (!this.soaked && w.wetShare(this.d.picnic, 0.012) > 0.08) { this.soaked = true; this.c.sound.splash(0.6); this.figs.forEach(f => f.play('facepalm')); }
    const [px, pz] = this.d.pool;
    this.focus.set(px, this.c.terrain.heightAt(px, pz), pz);
    if (this.jump >= 0) {
      // the dolls hop in
      this.jump += dt;
      this.d.dolls.forEach(([x, z], i) => {
        const u = Math.min(1, Math.max(0, (this.jump - i * 0.2) / 0.6)), r = this.figs[i].root;
        const tx = x + (px - x) * 0.55, tz = z + (pz - z) * 0.55;
        r.position.set(x + (tx - x) * u, this.c.terrain.heightAt(x, z) + Math.sin(u * Math.PI) * 0.45 - u * 0.1, z + (tz - z) * u);
        if (u >= 1 && u < 1.05) this.c.fx.splash(tx, r.position.y + 0.1, tz, 10, 0, 0, 1, 0.025);
        this.figs[i].update(dt);
      });
      return this.jump > 2 ? 'win' : 'running';
    }
    for (const f of this.figs) f.update(dt);
    if (this.soaked) { this.failMsg = this.d.text?.soaked ?? 'OH NO, THE PICNIC!<small>The spare water ran onto the blanket. Give it somewhere else to go</small>'; return this.t > this.d.seconds * 0.5 ? 'fail' : 'running'; }
    if (this.t > this.d.seconds + SETTLE) {
      const deep = w.depthAt(px, pz);
      if (deep >= this.d.depth) {
        this.figs.forEach(f => f.play('cheer')); this.c.fx.confetti(px, this.focus.y + 0.5, pz, 100); this.winMsg = this.d.text?.win ?? 'Splash! Pool party!'; this.c.sound.go();
        if (this.d.jump === false) return 'win';
        this.jump = 0; return 'running';
      }
      if (this.d.text) { this.failMsg = `${this.d.text.shallow}<small>Only ${Math.round(deep / this.d.depth * 100)}% of the water it needs got there</small>`; return 'fail'; }
      this.failMsg = `TOO SHALLOW!<small>Only ${Math.round(deep / this.d.depth * 100)}% deep enough. Is the water all running away?</small>`;
      return 'fail';
    }
    return 'running';
  }

  trace() { const [px, pz] = this.d.pool; return `pool=${this.c.water.depthAt(px, pz).toFixed(3)} picnic=${this.c.water.wetShare(this.d.picnic, 0.012).toFixed(3)} total=${this.c.water.total().toFixed(3)}`; }
  stop() { this.c.water.reset(null); this.figs.forEach(f => f.pose()); }
}
