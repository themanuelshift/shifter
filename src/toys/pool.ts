import * as THREE from 'three';
import { Figure } from '../people';
import type { Rect } from '../levels';
import type { Terrain } from '../terrain';
import { carModel } from '../shelf';
import { toyMat, solidRect, type Toy, type ToyCtx, type ToyStatus } from './index';
import { trex, dollhouse, lavaMaterial, plastic, type Trex, type Lava } from './props';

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
  /** reword it for a different job (watering the veg patch rather than filling a pool); hint follows the
   *  "only N% got there" on a shallow fail, and says what to build differently; leak is the soaked line for when
   *  the job got done first (look 'hydrant': the fire went out, then the water still got into the kennel) */
  text?: { goal: string; brief: string[]; win: string; shallow: string; soaked: string; hint?: string; leak?: string };
  /** the dolls jump in at the end (no jumping into a vegetable patch) */
  jump?: boolean;
  /** what it looks like: the dolls' pool and garden hose (default), a volcano spilling lava, or a fire hydrant */
  look?: 'pool' | 'volcano' | 'hydrant';
  /** the dollhouse (look 'hydrant'): solid, so the water stops at its walls */
  house?: Rect;
}

const SETTLE = 4;
/** how long the result plays out (the eggs hatch, the flames go out, the dinos run) before the verdict */
const BEAT = { win: 3.2, fail: 2.4 };
/** look 'hydrant': the firefighters shut the hydrant this long after the house gets its water (the fire's out, and it
 *  stays out), and it's a win if the kennel's still dry HOLD seconds after that (and at least EARLY seconds in) */
const FIRE = { shut: 0.5, hold: 2, early: 9 };

/** a look (volcano, hydrant): its own props, the run's show, and the funny ending */
interface Look {
  visuals(g: THREE.Group): void;
  idle(dt: number): void;
  start(focus: THREE.Vector3): void;
  /** every frame of the run (t: seconds in) */
  run(dt: number, t: number): void;
  /** where the camera looks */
  aim(f: THREE.Vector3, dt: number, t: number, done: boolean): void;
  /** the result beat, u seconds in */
  beat(dt: number, u: number, win: boolean, soaked: boolean): void;
  /** the water (or lava) stops coming at toy time t */
  shut?(t: number): void;
  stop(): void;
}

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
  private lk: Look | null;
  private res: 'win' | 'fail' | null = null;
  private beatT = 0;
  /** look 'hydrant': when the house got its water and the fire went out (-1: not yet) */
  private outAt = -1;

  constructor(private d: PoolDef, private c: ToyCtx) {
    this.goal = d.text?.goal ?? '🏊 Fill the dolls\' pool, keep the picnic dry';
    this.brief = d.text?.brief ?? ['🏊 The hose fills the dolls\' pool: it has to end up deep enough to splash in', 'It gives more water than the pool holds, and the spare runs downhill toward the picnic. Give it somewhere else to go'];
    const tints = d.look === 'hydrant' ? [0xd8342c, 0xf2b417, 0xd8342c] : [0xff7ac6, 0xf2b417, 0x47c4ff];
    this.figs = d.dolls.map((_, i) => new Figure(3 + i, 0.45, tints[i % 3], d.look === 'hydrant' ? 'firefighter' : undefined));
    this.lk = d.look === 'volcano' ? new VolcanoLook(d, c) : d.look === 'hydrant' ? new FireLook(d, c) : null;
  }

  setup() {
    this.c.water.reset(null);
    // the dollhouse stands in the sand: water can't get through its walls
    const r = this.d.house;
    if (r) solidRect(this.c.terrain, this.c.wallTop, r.x0, r.z0, r.x1, r.z1, houseBase(this.c.terrain, r) + 1.0);
  }

  visuals(g: THREE.Group) {
    if (this.lk) { this.lk.visuals(g); for (const f of this.figs) g.add(f.root); this.place(); return; }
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
    // the garden hose: wound on a toy hose reel standing on the sand (upright, so it can't be taken for the digger's
    // flat aim ring), the end wriggling across the sand to the nozzle over the pool. +x is toward the pool
    const green = toyMat(0x2e9a3c, 0.5), reelM = toyMat(0xf2b417, 0.4), frameM = toyMat(0xd8342c, 0.45), R = -0.5, Y = 0.2;
    const part = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0) => {
      const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; this.hoseMesh.add(o); return o;
    };
    part(new THREE.CylinderGeometry(0.115, 0.115, 0.17, 16), green, R, Y, 0, Math.PI / 2);   // the wound-up hose
    for (const z of [-0.055, 0, 0.055]) part(new THREE.TorusGeometry(0.118, 0.026, 6, 18), green, R, Y, z);   // its turns
    for (const z of [-0.1, 0.1]) {
      part(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 20), reelM, R, Y, z, Math.PI / 2);   // the reel's sides
      part(new THREE.BoxGeometry(0.03, Y + 0.02, 0.03), frameM, R, (Y - 0.02) / 2, z * 1.3);  // the stand
      part(new THREE.BoxGeometry(0.32, 0.025, 0.035), frameM, R, 0.0, z * 1.3);               // its feet
    }
    part(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 8), frameM, R, Y, 0, Math.PI / 2);   // the axle
    part(new THREE.BoxGeometry(0.025, 0.11, 0.02), frameM, R, Y + 0.05, 0.17);                // the crank
    part(new THREE.CylinderGeometry(0.016, 0.016, 0.06, 8), reelM, R, Y + 0.1, 0.2, Math.PI / 2);
    const run = new THREE.CatmullRomCurve3([[R + 0.1, Y - 0.06, 0], [R + 0.17, 0.03, 0.05], [-0.25, 0.025, -0.04], [-0.16, 0.05, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    part(new THREE.TubeGeometry(run, 16, 0.024, 6), green, 0, 0, 0);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.16, 8), reelM); noz.rotation.z = Math.PI / 2; noz.position.set(-0.08, 0.05, 0); this.hoseMesh.add(noz);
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
    // the hose reel stays on top of the sand (the digger dumps right by it)
    if (this.hoseMesh.children.length) {
      const [hx, hz] = this.d.hose, a = this.hoseMesh.rotation.y;
      this.hoseMesh.position.y = Math.max(t.heightAt(hx, hz), t.heightAt(hx - 0.5 * Math.cos(a), hz + 0.5 * Math.sin(a)));
    }
    this.blanket?.parent?.children.forEach(o => { const q = o.userData.picnic as [number, number] | undefined; if (q) o.position.set(mx + q[0], t.heightAt(mx + q[0], mz + q[1]) + 0.05, mz + q[1]); });
    this.d.dolls.forEach(([x, z], i) => {
      const r = this.figs[i].root; r.visible = true;
      r.position.set(x, t.heightAt(x, z), z);
      r.rotation.set(0, Math.atan2(this.d.pool[0] - x, this.d.pool[1] - z), 0);
    });
  }

  idle(dt: number) { this.place(); for (const f of this.figs) f.update(dt); this.lk?.idle(dt); }

  start() {
    this.place();
    this.t = 0; this.soaked = false; this.jump = -1; this.res = null; this.beatT = 0; this.outAt = -1;
    const [hx, hz] = this.d.hose;
    const [sx, sz] = this.d.source ?? [hx + (this.d.pool[0] - hx) * 0.65, hz + (this.d.pool[1] - hz) * 0.65];
    this.c.water.reset({ sources: [{ kind: 'hose', x: sx, z: sz, rate: this.d.rate, until: this.d.seconds }], drains: this.d.drain ? [this.d.drain] : [], soak: 0.0005, erosion: 0 });
    // (after the reset: reset(flood) keeps the tint, reset(null) puts it back to water)
    if (this.d.look === 'volcano') { this.c.water.tint = 'lava'; this.c.water.crust = 0; }
    this.c.water.active = true;
    this.lk?.start(this.focus);
  }

  update(dt: number): ToyStatus {
    this.t += dt;
    const w = this.c.water;
    w.step(dt);
    if (this.lk) return this.lookUpdate(dt);
    if (this.t < this.d.seconds) {
      // the hose sprays an arc into the pool
      const [hx, hz] = this.d.hose, dx = this.d.pool[0] - hx, dz = this.d.pool[1] - hz, dl = Math.hypot(dx, dz) || 1;
      for (let k = 0; k < 3; k++) this.c.fx.splash(hx + dx / dl * 0.1, this.c.terrain.heightAt(hx, hz) + 0.06, hz + dz / dl * 0.1, 1, dx / dl * 1.4, dz / dl * 1.4, 0.8, 0.016);
      this.c.sound.roll(60);
    }
    // the picnic gets wet: game over for the sandwiches ("Ewww! Soggy sandwiches!")
    if (!this.soaked && w.wetShare(this.d.picnic, 0.012) > 0.08) { this.soaked = true; this.c.sound.splash(0.6); this.c.sound.say('soggy'); this.figs.forEach(f => f.play('facepalm')); }
    const [px, pz] = this.d.pool;
    this.focus.set(px, this.c.terrain.heightAt(px, pz), pz);
    if (this.jump >= 0) {
      // the dolls hop in
      this.jump += dt;
      // "Wheee!" in mid-air (after the dolls' cheer has started), then a splash as each one lands
      if (this.jump >= 0.35 && this.jump - dt < 0.35) this.c.sound.fx('wheee', { gain: 0.75 });
      this.d.dolls.forEach(([x, z], i) => {
        const u = Math.min(1, Math.max(0, (this.jump - i * 0.2) / 0.6)), r = this.figs[i].root;
        const tx = x + (px - x) * 0.55, tz = z + (pz - z) * 0.55;
        r.position.set(x + (tx - x) * u, this.c.terrain.heightAt(x, z) + Math.sin(u * Math.PI) * 0.45 - u * 0.1, z + (tz - z) * u);
        if (u >= 1 && u < 1.05) this.c.fx.splash(tx, r.position.y + 0.1, tz, 10, 0, 0, 1, 0.025);
        if (u >= 1 && (this.jump - dt - i * 0.2) / 0.6 < 1) this.c.sound.fx(i ? 'splash' : 'bigsplash', { gap: 0.1 });
        this.figs[i].update(dt);
      });
      return this.jump > 2 ? 'win' : 'running';
    }
    for (const f of this.figs) f.update(dt);
    if (this.soaked) { this.failMsg = this.d.text?.soaked ?? 'OH NO, THE PICNIC!<small>The spare water ran onto the blanket. Give it somewhere else to go</small>'; return this.t > this.d.seconds * 0.5 ? 'fail' : 'running'; }
    if (this.t > this.d.seconds + SETTLE) {
      const deep = w.depthAt(px, pz);
      if (deep >= this.d.depth) {
        this.figs.forEach(f => f.play('cheer')); this.c.fx.confetti(px, this.focus.y + 0.5, pz, 100); this.winMsg = this.d.text?.win ?? 'Splash! Pool party!'; this.c.sound.say('yay');
        if (this.d.jump === false) return 'win';
        this.jump = 0; return 'running';
      }
      if (this.d.text) { this.failMsg = `${this.d.text.shallow}<small>Only ${Math.round(deep / this.d.depth * 100)}% deep enough.${this.d.text.hint ? ' ' + this.d.text.hint : ''}</small>`; return 'fail'; }
      this.failMsg = `TOO SHALLOW!<small>Only ${Math.round(deep / this.d.depth * 100)}% deep enough. Is the water all running away?</small>`;
      return 'fail';
    }
    return 'running';
  }

  /** a dressed-up scene (the volcano, the dollhouse fire): the same rules, its own show and a beat for the ending */
  private lookUpdate(dt: number): ToyStatus {
    const w = this.c.water, d = this.d, lk = this.lk!, t = this.t;
    // the lava cools to a dark crust once the volcano stops
    if (d.look === 'volcano') w.crust = Math.min(1, Math.max(0, (t - d.seconds) / 3));
    lk.run(dt, t);
    // (not once the verdict's in: a late trickle can't turn the ending into a different one)
    if (!this.res && !this.soaked && w.wetShare(d.picnic, 0.012) > 0.08) {
      this.soaked = true; this.figs.forEach(f => f.play('facepalm'));
      // lava in the nest hisses ("Oh no!"); water in the kennel is a big splash
      if (d.look === 'volcano') { this.c.sound.fx('sizzle', { gap: 0.05 }); this.c.sound.say('ohno'); } else this.c.sound.splash(0.6);
    }
    const [px, pz] = d.pool, deep = w.depthAt(px, pz);
    if (d.look === 'hydrant' && !this.res && this.outAt < 0 && deep >= d.depth) {
      // the fire's out: the firefighters shut the hydrant, so the spare water doesn't keep running about
      // (Water keeps its hose sources private: reach in and end this one early)
      this.outAt = t;
      for (const h of (w as unknown as { hoseCells?: { until?: number }[] }).hoseCells ?? []) h.until = Math.min(h.until ?? Infinity, w.time + FIRE.shut);
      lk.shut?.(t + FIRE.shut);
      this.figs.forEach((f, i) => f.play(i ? 'thumbsup' : 'point'));
      this.c.sound.say('firesout');
    }
    for (const f of this.figs) f.update(dt);
    lk.aim(this.focus, dt, t, !!this.res || this.soaked);
    if (this.res) {
      this.beatT += dt;
      lk.beat(dt, this.beatT, this.res === 'win', this.soaked);
      return this.beatT >= BEAT[this.res] ? this.res : 'running';
    }
    if (this.soaked) {
      this.failMsg = (this.outAt >= 0 ? d.text?.leak : undefined) ?? d.text?.soaked ?? 'OH NO!';
      if (t > d.seconds * 0.5) this.res = 'fail';
      return 'running';
    }
    const early = this.outAt >= 0 && t >= Math.max(FIRE.early, this.outAt + FIRE.shut + FIRE.hold);
    if (early || t > d.seconds + SETTLE) {
      if (early || deep >= d.depth) { this.figs.forEach(f => f.play('cheer')); this.winMsg = d.text?.win ?? 'Hooray!'; this.c.sound.go(); this.res = 'win'; }
      else {
        const pc = Math.round(deep / d.depth * 100);
        this.failMsg = `${d.text?.shallow ?? 'NOT ENOUGH!'}<small>${pc < 5 ? 'Hardly any water got there.' : `Only ${pc}% of the water it needs got there.`}${d.text?.hint ? ' ' + d.text.hint : ''}</small>`;
        this.figs.forEach(f => f.play('facepalm')); this.res = 'fail';
      }
    }
    return 'running';
  }

  trace() { const [px, pz] = this.d.pool; return `pool=${this.c.water.depthAt(px, pz).toFixed(3)} picnic=${this.c.water.wetShare(this.d.picnic, 0.012).toFixed(3)} total=${this.c.water.total().toFixed(3)}`; }
  stop() { this.c.water.reset(null); this.figs.forEach(f => f.pose()); this.lk?.stop(); }
}

// ---------------------------------------------------------------------------------------------------------------
// little helpers for the looks

/** the lowest sand under a rectangle: where a house built on it stands */
function houseBase(t: Terrain, r: Rect) {
  let lo = 9;
  for (let x = r.x0; x <= r.x1 + 1e-6; x += 0.1) for (let z = r.z0; z <= r.z1 + 1e-6; z += 0.1) lo = Math.min(lo, t.heightAt(x, z));
  return lo;
}

/** a flat disc that lies on the sand (rings so it can bend over the bumps); lay() drapes it again */
function sandDisc(r: number, mat: THREE.Material, rings = 4, segs = 28) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0, r, segs, rings).rotateX(-Math.PI / 2), mat);
  m.receiveShadow = true; return m;
}
/** a ragged flat patch (old cold lava) that lies on the sand; lay() drapes it */
function blob(r: number, seed: number, mat: THREE.Material) {
  const geo = new THREE.RingGeometry(0, r, 22, 3).rotateX(-Math.PI / 2), p = geo.attributes.position as THREE.BufferAttribute;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), z = p.getZ(k), a = Math.atan2(z, x), e = 1 + 0.2 * Math.sin(a * 3 + seed) + 0.1 * Math.sin(a * 7 + seed * 2);
    p.setX(k, x * e); p.setZ(k, z * e);
  }
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; return m;
}
function lay(m: THREE.Mesh, t: Terrain, lift: number) {
  const p = m.geometry.attributes.position as THREE.BufferAttribute, x0 = m.position.x, z0 = m.position.z, sx = m.scale.x, sz = m.scale.z;
  m.position.y = 0;
  for (let k = 0; k < p.count; k++) p.setY(k, t.heightAt(x0 + p.getX(k) * sx, z0 + p.getZ(k) * sz) + lift);
  p.needsUpdate = true; m.geometry.computeVertexNormals();
}
function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
const glow = (color: number, i = 0.9) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, roughness: 0.5 });
const ease = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
/** a turn toward an angle, the short way round */
const turnTo = (a: number, b: number, k: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * Math.min(1, k); };
/** big chunky smoke for a volcano or a house fire: opaque low-poly puffs that rise, swell and shrink away (the
 *  game's own puffs are little exhaust wisps, too small to see from up here) */
class Plume {
  private ps: { m: THREE.Mesh; v: THREE.Vector3; age: number; life: number; size: number }[] = [];
  private mats: Record<'black' | 'grey' | 'white', THREE.MeshStandardMaterial>;
  private next = 0;
  constructor(g: THREE.Group, n = 48) {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mk = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true });
    this.mats = { black: mk(0x3b3638), grey: mk(0x8f8a88), white: mk(0xf2f4f6) };
    for (let k = 0; k < n; k++) { const m = new THREE.Mesh(geo, this.mats.grey); m.visible = false; g.add(m); this.ps.push({ m, v: new THREE.Vector3(), age: 0, life: 0, size: 0 }); }
  }
  puff(x: number, y: number, z: number, size: number, kind: 'black' | 'grey' | 'white', rise = 0.6) {
    const p = this.ps[this.next]; this.next = (this.next + 1) % this.ps.length;
    p.m.material = this.mats[kind]; p.m.position.set(x, y, z); p.m.visible = true; p.m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    p.v.set((Math.random() - 0.5) * 0.15 + 0.06, rise * (0.8 + Math.random() * 0.4), (Math.random() - 0.5) * 0.15);
    p.age = 0; p.life = 1.4 + Math.random() * 0.8; p.size = size * (0.7 + Math.random() * 0.6); p.m.scale.setScalar(0.001);
  }
  update(dt: number) {
    for (const p of this.ps) {
      if (!p.m.visible) continue;
      p.age += dt; const u = p.age / p.life;
      if (u >= 1) { p.m.visible = false; continue; }
      p.m.position.addScaledVector(p.v, dt); p.v.multiplyScalar(1 - 0.5 * dt);
      p.m.scale.setScalar(p.size * Math.pow(Math.sin(Math.PI * u), 0.7) * (0.6 + u * 0.8));
      p.m.rotation.y += dt * 0.5;
    }
  }
  clear() { for (const p of this.ps) p.m.visible = false; }
}

/** a lump of dark lava rock */
const rockGeo = () => { const g = new THREE.DodecahedronGeometry(1, 0); const p = g.attributes.position as THREE.BufferAttribute; for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) * 0.6); g.computeVertexNormals(); return g; };

// ---------------------------------------------------------------------------------------------------------------
// VOLCANO! The sand cone (it's in the terrain) erupts; the lava runs down the old path; Mama T-rex and a
// triceratops guard a nest of spotty eggs. Dry nest: the eggs hatch. Lava in the nest: everyone runs for it.

/** where the hatched babies stand on the nest's rim (nest-local): on the side the camera looks from (+x +z), so
 *  you can see them; FACE turns them to look at it */
const RIM: [number, number][] = [[0.03, 0.37], [0.37, 0.03], [0.3, 0.3]], FACE = Math.PI / 4;

interface Egg { g: THREE.Group; top: THREE.Group; baby: Trex; at: [number, number]; v: THREE.Vector3; hatched: boolean; spin: number; peeped?: boolean }

class VolcanoLook implements Look {
  private g: THREE.Group | null = null;
  private mama!: Trex; private trike!: Trex;
  private eggs: Egg[] = [];
  private nestMat!: THREE.Mesh; private nest!: THREE.Group;
  private lake!: THREE.Mesh; private crater!: THREE.Mesh; private ash!: THREE.Mesh;
  private lavas: Lava[] = [];
  private rocks: THREE.Mesh[] = [];
  private spots: { dino: Trex; x: number; z: number; face: number }[] = [];
  private tick = 0; private puffT = 0; private bombT = 0; private hissT = 0; private scanT = 0; private relay = 0;
  private plume: Plume | null = null;
  private front = new THREE.Vector3();
  private roared = false; private ran = false;
  private signs: THREE.Group[] = [];
  private scorch: THREE.Mesh[] = [];
  private won = false;
  // the sounds' own timers: lava bombs "pchoo", lava "bloop"s, the dinos' footsteps; the lake's first hiss; the eggs' nervous tapping
  private pchooT = 0; private bloopT = 0; private stepT = 0; private nb = 0; private lakeHot = false; private tapped = false;
  constructor(private d: PoolDef, private c: ToyCtx) {}

  private get nestAt(): [number, number] { const p = this.d.picnic; return [(p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2]; }
  private craterY() { const [x, z] = this.d.hose; return this.c.terrain.heightAt(x, z); }

  visuals(g: THREE.Group) {
    this.g = g; this.plume = new Plume(g, 64);
    const t = this.c.terrain, [nx, nz] = this.nestAt, [vx, vz] = this.d.hose;
    // the nest: a patch of straw over the whole nest (that's what has to stay dry), a twiggy ring, three spotty eggs
    this.nestMat = sandDisc(0.74, toyMat(0xe3c06a, 0.95)); this.nestMat.position.set(nx, 0, nz); g.add(this.nestMat);
    this.nest = new THREE.Group(); g.add(this.nest);
    // a lumpy ring of straw (flat-shaded and jiggled, so it's a nest and not a doughnut)
    const ringGeo = new THREE.TorusGeometry(0.36, 0.1, 6, 22).rotateX(Math.PI / 2), rp = ringGeo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < rp.count; k++) { const x = rp.getX(k), z = rp.getZ(k), n = 0.025 * Math.sin(x * 41 + z * 23) + 0.02 * Math.cos(z * 37 - x * 17); rp.setXYZ(k, x * (1 + n), rp.getY(k) * 0.8 + n * 0.6, z * (1 + n)); }
    ringGeo.computeVertexNormals();
    const straw = new THREE.MeshStandardMaterial({ color: 0xc99a4a, roughness: 1, flatShading: true });
    mesh(this.nest, ringGeo, straw, 0, 0.06, 0);
    mesh(this.nest, new THREE.CircleGeometry(0.34, 20).rotateX(-Math.PI / 2), toyMat(0xf0d690, 0.95), 0, 0.025, 0);
    const twigs = [toyMat(0x7a4f26, 0.9), toyMat(0xa87a3c, 0.9), toyMat(0xe0bd6a, 0.9)];
    for (let k = 0; k < 34; k++) {
      // twigs and straws poking every which way round the ring
      const a = k / 34 * Math.PI * 2 + (k % 3) * 0.07, j = (k * 0.618 % 1 - 0.5) * 1.3, rr = 0.32 + (k * 0.37 % 1) * 0.1;
      const s = mesh(this.nest, new THREE.CylinderGeometry(0.009, 0.009, 0.16 + (k % 4) * 0.04, 4), twigs[k % 3], Math.cos(a) * rr, 0.07 + (k % 5) * 0.018, Math.sin(a) * rr);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.sin(a + j), (k % 3 - 1) * 0.35, Math.cos(a + j)).normalize());
    }
    // the eggs, each with a baby dino curled up inside
    const shell = toyMat(0xfff1d2, 0.4), spot = toyMat(0x5fb85a, 0.5), R = 0.075, SY = 1.3;
    const babyCol = [0x8be04f, 0xffa24a, 0xb48cff];
    ([[-0.14, -0.08], [0.15, -0.06], [0.0, 0.15]] as [number, number][]).forEach((at, i) => {
      const eg = new THREE.Group(); this.nest.add(eg); eg.position.set(at[0], 0.03, at[1]);
      const bot = mesh(eg, new THREE.SphereGeometry(R, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, SY, 1), shell, 0, R * SY, 0);
      const top = new THREE.Group(); top.position.y = R * SY; eg.add(top);
      mesh(top, new THREE.SphereGeometry(R, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, SY, 1), shell);
      // spots, poking out of the shell
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4 + i, up = (k % 3 - 1) * 0.55 + 0.15, cy = Math.cos(a), sy = Math.sin(a);
        const dx = Math.cos(up) * cy, dz = Math.cos(up) * sy, dy = Math.sin(up);
        const s = mesh(up > 0 ? top : bot, new THREE.SphereGeometry(0.017, 8, 6).scale(1, 1, 0.45), spot, dx * R * 0.97, dy * R * SY * 0.97, dz * R * 0.97);
        s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dx, dy / SY, dz).normalize());
      }
      const baby = trex(0.5, babyCol[i]); baby.g.visible = false; eg.add(baby.g);
      this.eggs.push({ g: eg, top, baby, at, v: new THREE.Vector3(), hatched: false, spin: 0 });
    });
    // Mama T-rex and the triceratops, either side of the nest, keeping an eye on the volcano
    this.mama = trex(1.0); g.add(this.mama.g);
    this.trike = trex(0.78, 0x6f8ff0); g.add(this.trike.g);
    const frill = new THREE.MeshStandardMaterial({ color: 0xff9f40, roughness: 0.45, side: THREE.DoubleSide }), horn = toyMat(0xfff3d6, 0.35);
    mesh(this.trike.head, new THREE.CircleGeometry(0.19, 18, 0, Math.PI), frill, 0, 0.1, -0.04).rotation.x = -0.35;
    for (let k = 0; k < 5; k++) { const a = 0.35 + k * 0.6, b = mesh(this.trike.head, new THREE.SphereGeometry(0.028, 8, 6), horn, Math.cos(a) * 0.18, 0.1 + Math.sin(a) * 0.17 * Math.cos(0.35), -0.04 - Math.sin(a) * 0.17 * Math.sin(0.35)); b.scale.set(1, 1, 0.6); }
    for (const s of [-1, 1]) { const h = mesh(this.trike.head, new THREE.ConeGeometry(0.022, 0.15, 8), horn, s * 0.06, 0.2, 0.12); h.rotation.x = 0.9; }
    const nh = mesh(this.trike.head, new THREE.ConeGeometry(0.02, 0.08, 8), horn, 0, 0.12, 0.3); nh.rotation.x = 0.5;
    this.trike.head.getObjectByName('teeth')!.visible = false;
    this.spots = [{ dino: this.mama, x: nx + 1.15, z: nz - 0.75, face: 0 }, { dino: this.trike, x: nx + 1.05, z: nz + 0.85, face: 0 }];
    for (const s of this.spots) s.face = Math.atan2(vx - s.x, vz - s.z) + 0.5;
    // the lava lake in the corner, where the old gully ends, ringed with lava rocks
    const rock = rockGeo(), dark = toyMat(0x3b3436, 0.9);
    if (this.d.drain) {
      const r = this.d.drain, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, lv = lavaMaterial(0.95); this.lavas.push(lv);
      this.lake = sandDisc(0.5, lv.mat, 3); this.lake.position.set(cx, 0, cz); this.lake.scale.set((r.x1 - r.x0) * 0.85, 1, (r.z1 - r.z0) * 0.8); g.add(this.lake);
      for (let k = 0; k < 11; k++) {
        const a = k / 11 * Math.PI * 2, x = cx + Math.cos(a) * (r.x1 - r.x0) * 0.47, z = cz + Math.sin(a) * (r.z1 - r.z0) * 0.44;
        if (x > 6.05) continue;
        const m = mesh(g, rock, dark, x, 0, z); m.scale.setScalar(0.07 + (k % 3) * 0.025); m.rotation.y = k; this.rocks.push(m);
      }
    }
    // wooden arrow signs along the old gully: "this way to the lava lake"
    const post = toyMat(0x9a6a3c, 0.8), board = toyMat(0xffd23a, 0.5), paint = toyMat(0xe0413a, 0.5);
    const arrow = new THREE.Shape([[-0.13, -0.035], [0.05, -0.035], [0.05, -0.075], [0.14, 0], [0.05, 0.075], [0.05, 0.035], [-0.13, 0.035]].map(([x, y]) => new THREE.Vector2(x, y)));
    const arrowGeo = new THREE.ExtrudeGeometry(arrow, { depth: 0.02, bevelEnabled: false }).translate(0, 0, -0.01);
    for (const [x, z, tx, tz] of [[-1.9, 0.85, -0.6, 3.2], [-1.15, 3.55, 1.5, 3.9], [3.2, 3.55, 5.5, 4.2]]) {
      const sg = new THREE.Group(); g.add(sg); sg.userData.sign = [x, z]; sg.scale.setScalar(1.6);
      mesh(sg, new THREE.CylinderGeometry(0.018, 0.022, 0.36, 6), post, 0, 0.18, 0);
      const b = mesh(sg, arrowGeo, board, 0, 0.32, 0); b.rotation.x = -Math.PI / 2 + 0.5;
      mesh(b, new THREE.CircleGeometry(0.026, 10), paint, -0.04, 0, 0.011);
      sg.rotation.y = Math.atan2(-(tz - z), tx - x);   // the arrow (its +x) points down the gully
      this.signs.push(sg);
    }
    // the old lava path: dark patches of cold old lava from the foot of the volcano right up to the nest
    const old = new THREE.MeshStandardMaterial({ color: 0x4a3d39, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    ([[-2.45, 0.02, 0.24], [-1.85, -0.05, 0.2], [-1.2, 0.04, 0.23], [-0.55, -0.03, 0.21], [0.1, 0.05, 0.22], [0.72, -0.02, 0.19]] as [number, number, number][]).forEach(([x, z, r], i) => {
      const m = blob(r, i * 1.7, old); m.position.set(x, 0, z); m.scale.set(1.5, 1, 0.85); g.add(m); this.scorch.push(m);
      if (i % 2 === 0) { const k = mesh(g, rock, dark, x + r * 0.6, 0, z - r * 0.3); k.scale.setScalar(0.035); k.rotation.y = i; this.rocks.push(k); }
    });
    // the crater glows, and lava rocks lie about on the volcano's sides (not in the lava's way down the east side)
    // a cap of dark ash over the top of the volcano, ragged at the edge, so it reads as a volcano from up above
    const ashGeo = new THREE.RingGeometry(0, 1.0, 64, 12).rotateX(-Math.PI / 2), ap = ashGeo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < ap.count; k++) {
      const x = ap.getX(k), z = ap.getZ(k), r = Math.hypot(x, z), a = Math.atan2(z, x);
      // ragged, and it runs a little way down the east side where the lava spills
      const edge = 0.8 + 0.06 * Math.sin(a * 5) + 0.04 * Math.sin(a * 11 + 1) + 0.3 * Math.max(0, Math.cos(a)) ** 8;
      if (r > 0) ap.setXYZ(k, x / 1.0 * edge, 0, z / 1.0 * edge);
    }
    this.ash = new THREE.Mesh(ashGeo, new THREE.MeshStandardMaterial({ color: 0x6a5850, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); this.ash.receiveShadow = true;
    this.ash.position.set(vx, 0, vz); g.add(this.ash);
    const cl = lavaMaterial(0.95); this.lavas.push(cl);
    this.crater = sandDisc(0.3, cl.mat, 2, 20); this.crater.position.set(vx, 0, vz); g.add(this.crater);
    for (let k = 0; k < 14; k++) {
      const a = 0.7 + k / 14 * (Math.PI * 2 - 1.4), r = 0.62 + (k * 0.37 % 1) * 0.8;
      const m = mesh(g, rock, dark, vx + Math.cos(a) * r, 0, vz + Math.sin(a) * r); m.scale.setScalar(0.05 + (k % 4) * 0.02); m.rotation.y = k * 1.7; this.rocks.push(m);
    }
    this.reset();
  }

  /** everything back where it waits (and sat back down on the sand) */
  private reset() {
    if (!this.g) return;
    for (const e of this.eggs) {
      e.g.position.set(e.at[0], 0.03, e.at[1]); e.g.rotation.set(0, 0, 0); e.g.scale.setScalar(1);
      e.top.position.set(0, 0.075 * 1.3, 0); e.top.rotation.set(0, 0, 0); e.top.visible = true; e.hatched = false;
      e.baby.g.visible = false; e.baby.g.position.set(0, 0, 0); e.baby.g.scale.setScalar(0.4); e.baby.jaw.rotation.x = 0;
      if (e.g.parent !== this.nest) this.nest.add(e.g);
    }
    for (const s of this.spots) {
      s.dino.g.rotation.set(0, s.face, 0); s.dino.jaw.rotation.x = 0; s.dino.head.rotation.set(0, 0, 0);
      s.dino.legs[0].rotation.x = s.dino.legs[1].rotation.x = 0;
    }
    this.roared = this.ran = false;
    this.lay();
  }

  private lay() {
    if (!this.g) return;
    const t = this.c.terrain, [nx, nz] = this.nestAt;
    lay(this.nestMat, t, 0.012);
    this.nest.position.set(nx, t.heightAt(nx, nz), nz);
    if (this.lake) lay(this.lake, t, 0.02);
    lay(this.ash, t, 0.02); lay(this.crater, t, 0.03);
    for (const m of this.scorch) lay(m, t, 0.006);
    for (const r of this.rocks) r.position.y = t.heightAt(r.position.x, r.position.z) + 0.01;
    for (const sg of this.signs) { const [x, z] = sg.userData.sign as [number, number]; sg.position.set(x, t.heightAt(x, z) - 0.03, z); }
    for (const s of this.spots) if (!this.ran) s.dino.g.position.set(s.x, t.heightAt(s.x, s.z), s.z);
  }

  idle(dt: number) {
    if (!this.g) return;
    this.tick += dt; this.relay -= dt;
    if (this.relay <= 0) { this.relay = 0.25; this.lay(); }
    for (const l of this.lavas) l.tick(dt);
    this.plume!.update(dt);
    const T = this.tick, [vx, vz] = this.d.hose;
    // the volcano smokes a little while it waits
    this.puffT -= dt;
    if (this.puffT <= 0) { this.puffT = 0.4; this.plume!.puff(vx + (Math.random() - 0.5) * 0.2, this.craterY() + 0.1, vz + (Math.random() - 0.5) * 0.2, 0.09, 'grey', 0.45); }
    this.breathe(T);
    // now and then an egg gives a little wiggle
    this.eggs.forEach((e, i) => { e.g.rotation.z = Math.pow(Math.max(0, Math.sin(T * 0.8 + i * 2.1)), 12) * 0.18 * Math.sin(T * 26); });
    // the volcano grumbles while you build; the first egg's wiggle (every 8 s or so) goes tk-tk-tk
    this.c.sound.loop('rumble', 0.18, 0.85);
    const wig = (u: number) => Math.pow(Math.max(0, Math.sin(u * 0.8)), 12);
    if (wig(T) > 0.3 && wig(T - dt) <= 0.3) this.c.sound.fx('tiktik', { gain: 0.45 });
  }

  /** the big dinos sway their tails and look about */
  private breathe(T: number) {
    this.spots.forEach((s, i) => {
      const r = s.dino;
      r.tail.rotation.y = Math.sin(T * 1.4 + i) * 0.18; (r.tail.getObjectByName('tailTip') as THREE.Object3D).rotation.y = Math.sin(T * 1.4 + i - 0.6) * 0.25;
      r.head.rotation.y = Math.sin(T * 0.6 + i * 2) * 0.25; r.body.scale.y = r.body.scale.x * (1 + 0.012 * Math.sin(T * 2.2 + i));
    });
  }

  start(focus: THREE.Vector3) {
    this.reset();
    this.tick = 0; this.puffT = 0; this.bombT = 0; this.hissT = 0; this.scanT = 0; this.res0 = this.won = false;
    this.pchooT = 1.4; this.bloopT = 2.2; this.stepT = 0; this.nb = 0; this.lakeHot = this.tapped = false;
    const [vx, vz] = this.d.hose, y = this.craterY();
    focus.set(vx, y, vz); this.front.set(vx, y, vz);
    // KABOOM!
    this.c.sound.say('kaboom'); this.c.shake(0.15);
    for (let k = 0; k < 14; k++) this.plume?.puff(vx + (Math.random() - 0.5) * 0.5, y + 0.1 + Math.random() * 0.4, vz + (Math.random() - 0.5) * 0.5, 0.22, 'black', 1.1);
    for (let k = 0; k < 28; k++) this.bomb(vx, y, vz, 1.4);
  }

  /** a glowing blob of lava flung out of the crater */
  private bomb(x: number, y: number, z: number, s = 1) {
    const a = Math.random() * Math.PI * 2, r = (0.3 + Math.random() * 0.7) * s;
    this.c.fx.spawn({ x, y: y + 0.1, z, vx: Math.cos(a) * r, vy: (2 + Math.random() * 1.6) * Math.sqrt(s), vz: Math.sin(a) * r,
      size: 0.03 + Math.random() * 0.03, life: 1.6, gravity: 6, drag: 0.2, grow: 0, ground: true, color: Math.random() < 0.5 ? 0xff6a1a : 0xffc43a });
  }

  run(dt: number, t: number) {
    const [vx, vz] = this.d.hose, w = this.c.water;
    if (t < 1.5) this.c.shake(0.15);
    else if (t < this.d.seconds && Math.random() < dt * 0.8) this.c.shake(0.05);
    if (t < this.d.seconds) this.c.sound.roll(40);
    // the eruption's rumble: a full roar at first, rumbling on while the lava comes, dying away as it cools
    const S = this.d.seconds, rum = t < 1.5 ? 1 : t < S ? 0.65 : 0.65 * Math.max(0, 1 - (t - S) / 3);
    if (rum > 0.01) this.c.sound.loop('rumble', rum, t < S ? 1 : 0.9);
    if (t < S) {
      // lava bombs flying out ("pchoo!") and the lava running down ("bloop"), each every second and a half or so
      // (not every bomb), in between each other
      this.pchooT -= dt; this.bloopT -= dt;
      if (this.pchooT <= 0) { this.nb++; this.pchooT = 1.3 + 0.12 * (this.nb * 7 % 5); this.c.sound.fx('pchoo', { gain: 0.5, rate: 0.9 + 0.05 * (this.nb % 4) }); }
      if (this.bloopT <= 0) { this.bloopT = 1.6 + 0.15 * (this.nb * 3 % 4); this.c.sound.fx('bloop', { gain: 0.6 }); }
    }
    if (!this.g) return;
    this.tick += dt;
    for (const l of this.lavas) l.tick(dt);
    this.plume!.update(dt);
    const y = this.craterY();
    // it keeps erupting while the lava comes: black smoke and lava bombs
    this.puffT -= dt; this.bombT -= dt; this.hissT -= dt;
    if (t < this.d.seconds) {
      if (this.puffT <= 0) { this.puffT = 0.1; this.plume!.puff(vx + (Math.random() - 0.5) * 0.3, y + 0.2, vz + (Math.random() - 0.5) * 0.3, 0.16 + 0.06 * Math.random(), 'black', 0.9); }
      if (this.bombT <= 0) { this.bombT = 0.1; this.bomb(vx, y, vz); }
    } else if (this.puffT <= 0) { this.puffT = 0.45; this.plume!.puff(vx, y + 0.12, vz, 0.1, 'grey', 0.5); }
    // lava hissing into the lava lake: white steam
    if (this.hissT <= 0 && this.d.drain) {
      this.hissT = 0.18;
      const r = this.d.drain;
      for (let k = 0; k < 6; k++) {
        const x = r.x0 + (r.x1 - r.x0) * (0.2 + 0.6 * Math.random()), z = r.z0 + Math.random() * 0.6;
        if (w.depthAt(x, z) > 0.003) {
          this.plume!.puff(x, this.c.terrain.heightAt(x, z) + 0.05, z, 0.1, 'white', 0.5);
          // TSSSS: loud the first time the lava gets to the lake, then a quiet hiss now and then
          this.c.sound.fx('sizzle', this.lakeHot ? { gain: 0.35, gap: 4 } : { gain: 0.8 }); this.lakeHot = true;
          break;
        }
      }
    }
    if (!this.res0) this.breathe(this.tick);
    // the eggs get nervous as the lava comes
    this.eggs.forEach((e, i) => { if (!e.hatched && !this.ran) e.g.rotation.z = Math.sin(this.tick * 20 + i) * 0.05; });
  }
  private res0 = false;

  aim(f: THREE.Vector3, dt: number, t: number, done: boolean) {
    const w = this.c.water, tr = this.c.terrain, [nx, nz] = this.nestAt;
    if (done) { const x = nx + (this.won ? 0.15 : 0.4), z = nz + (this.won ? 0.15 : 0); f.lerp(new THREE.Vector3(x, tr.heightAt(x, z), z), 1 - Math.exp(-2.5 * dt)); return; }
    // follow the lava front: the lava farthest from the crater
    this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = 0.2;
      const [vx, vz] = this.d.hose, n = tr.n; let best = -1, bk = -1;
      for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) {
        const k = tr.idx(i, j); if (w.w[k] < 0.012) continue;
        const d2 = (tr.wx(i) - vx) ** 2 + (tr.wz(j) - vz) ** 2; if (d2 > best) { best = d2; bk = k; }
      }
      if (bk >= 0 && t > 1.2) this.front.set(Math.min(4.2, tr.wx(bk % n)), tr.h[bk], Math.min(3.2, tr.wz((bk / n) | 0)));
    }
    f.lerp(this.front, 1 - Math.exp(-1.6 * dt));
  }

  beat(dt: number, u: number, win: boolean) {
    this.res0 = true; this.won = win;
    if (!this.g) return;
    const t = this.c.terrain, [nx, nz] = this.nestAt;
    if (win) {
      // the eggs wobble (tk-tk-tk), crack, and out pop the babies, squeaking; Mama roars, hooray!
      this.breathe(this.tick);
      if (!this.tapped && u > 0.1) { this.tapped = true; this.c.sound.fx('tiktik', { gain: 0.7 }); }
      this.eggs.forEach((e, i) => {
        const at = 0.8 + i * 0.25;
        if (u < at) { e.g.rotation.z = Math.sin(u * 30 + i) * 0.25 * Math.min(1, u / at); return; }
        // (each baby squeaks a moment after its shell cracks)
        if (e.hatched && !e.peeped && u >= at + 0.1) { e.peeped = true; this.c.sound.fx('eep', { rate: 1.1 }); }
        if (!e.hatched) {
          e.hatched = true; e.peeped = false; e.g.rotation.z = 0; e.baby.g.visible = true; this.c.sound.fx('crack');
          e.v.set((Math.random() - 0.5) * 0.8, 1.6, (Math.random() - 0.5) * 0.8); e.spin = (Math.random() - 0.5) * 12;
          this.c.fx.spawn({ x: nx + e.at[0], y: this.nest.position.y + 0.2, z: nz + e.at[1], vy: 0.6, size: 0.03, life: 0.5, grow: 0, color: 0xfff1d2 });
        }
        // the top of the shell flies off and lands in the straw
        e.v.y -= 6 * dt; e.top.position.addScaledVector(e.v, dt); e.top.rotation.x += e.spin * dt;
        if (e.top.position.y < 0.02) { e.top.position.y = 0.02; e.v.set(0, 0, 0); e.spin = 0; }
        const k = ease((u - at) / 0.25), h = ease((u - at - 0.25) / 0.4), [rx, rz] = RIM[i];
        const bounce = u - at > 0.65 ? Math.abs(Math.sin((u - at - 0.65) * 9 + i)) * 0.05 : 0;
        e.baby.g.scale.setScalar(0.4 + 0.6 * k);
        e.baby.g.position.set((rx - e.at[0]) * h, 0.04 * k + 0.08 * h + Math.sin(h * Math.PI) * 0.22 + bounce, (rz - e.at[1]) * h);
        e.baby.g.rotation.y = (1 - h) * Math.sin((u - at) * 4 + i) * 0.6 + h * (FACE + (rz - rx) * 0.6 + Math.sin(u * 6 + i) * 0.15);
        e.baby.jaw.rotation.x = Math.max(0, Math.sin((u - at) * 14)) * 0.5;
      });
      if (u > 1.9 && !this.roared) {
        this.roared = true; this.c.sound.say('roar');
        this.c.fx.confetti(nx, t.heightAt(nx, nz) + 0.6, nz, 140);
      }
      if (this.roared) {
        const k = ease((u - 1.9) / 0.3) * (u < 2.9 ? 1 : ease((3.2 - u) / 0.3));
        this.mama.jaw.rotation.x = 0.6 * k; this.mama.head.rotation.x = -0.4 * k;
        this.trike.g.position.y = t.heightAt(this.spots[1].x, this.spots[1].z) + Math.abs(Math.sin((u - 1.9) * 8)) * 0.08;
      }
      return;
    }
    // lava in the nest: grab the eggs and RUN (hot hot hot! once the "oh no!" is out)
    if (!this.ran) {
      this.ran = true; this.c.sound.say('hothot', { wait: 1.7 });   // (waits out the longest "oh no!")
      for (const e of this.eggs) { const p = e.g.getWorldPosition(new THREE.Vector3()); this.g.add(e.g); e.g.position.copy(p); e.g.rotation.set(0, 0, 0); }
    }
    const run = Math.max(0, u - 0.35), go = Math.min(2.8, run * 1.3 + run * run * 0.25);
    // big dino feet thumping off (a stomp every few strides, not every one)
    if (u > 0.35 && (this.stepT -= dt) <= 0) { this.stepT = 0.38; this.c.sound.fx('stomp', { gain: 0.6 }); }
    this.spots.forEach((s, i) => {
      // Mama off up the box, the triceratops off down it, away from the lava
      const hd = i ? 0.95 : 2.3, r = s.dino, x = s.x + Math.sin(hd) * go, z = s.z + Math.cos(hd) * go;
      r.g.rotation.y = turnTo(r.g.rotation.y, hd, dt * 8);
      r.g.position.set(x, t.heightAt(x, z) + Math.abs(Math.sin(u * 16 + i)) * 0.05, z);
      r.legs[0].rotation.x = Math.sin(u * 16 + i) * 0.7; r.legs[1].rotation.x = -r.legs[0].rotation.x;
      r.jaw.rotation.x = 0.35; r.head.rotation.x = -0.2;
      if (Math.random() < dt * 12) this.plume!.puff(x - Math.sin(hd) * 0.15, t.heightAt(x, z) + 0.04, z - Math.cos(hd) * 0.15, 0.06, 'grey', 0.4);
    });
    // the eggs hop up onto their backs and ride along
    this.eggs.forEach((e, i) => {
      const s = this.spots[i < 2 ? 0 : 1], r = s.dino.g, k = ease(u / 0.5), fw = r.rotation.y, side = i === 0 ? -0.07 : i === 1 ? 0.07 : 0;
      const home = new THREE.Vector3(nx + e.at[0], t.heightAt(nx, nz) + 0.03, nz + e.at[1]);
      const ride = new THREE.Vector3(r.position.x - Math.sin(fw) * 0.1 + Math.cos(fw) * side, r.position.y + (i < 2 ? 0.62 : 0.5), r.position.z - Math.cos(fw) * 0.1 - Math.sin(fw) * side);
      e.g.position.lerpVectors(home, ride, k); e.g.position.y += Math.sin(k * Math.PI) * 0.35;
    });
  }

  stop() { this.res0 = this.won = false; this.plume?.clear(); this.reset(); }
}

// ---------------------------------------------------------------------------------------------------------------
// DOLLHOUSE FIRE! A fire hydrant instead of the hose; the dollhouse's roof is on fire, and each flame shrinks as the
// water gets to the house (they go pfft into steam); the puppy's kennel has to stay dry (puppy hates baths).

interface Flame { g: THREE.Group; out: boolean; f: number }

class FireLook implements Look {
  private g: THREE.Group | null = null;
  private hydrant!: THREE.Group; private cap!: THREE.Mesh; private capV = new THREE.Vector3(); private capSpin = 0;
  private house!: THREE.Group; private flames: Flame[] = []; private chimney!: THREE.Object3D;
  private dolls: { g: THREE.Group; arms: THREE.Object3D[] }[] = [];
  private kennel!: THREE.Group; private puppy!: THREE.Group; private tail!: THREE.Object3D; private mat!: THREE.Mesh;
  private engine!: THREE.Group; private ladder!: THREE.Group;
  private cones: THREE.Group[] = [];
  private tick = 0; private smokeT = 0; private relay = 0; private yelled = false;
  /** the second line of a result beat (the dolls' "woo-hoo", the puppy's shake, "hot hot hot"); the dolls' and the
   *  puppy's chatter while you build, and their "help!" as the run starts */
  private yelled2 = false; private chatT = 3; private chat = 0; private helped = false;
  private plume: Plume | null = null;
  private nozzle = new THREE.Vector3(); private aimDir = new THREE.Vector3(1, 0, 0);
  constructor(private d: PoolDef, private c: ToyCtx) {}

  visuals(g: THREE.Group) {
    this.g = g; this.plume = new Plume(g, 40);
    const t = this.c.terrain, d = this.d;
    // the fire hydrant: chunky and red, with a silver cap on the nozzle that points at the job
    const red = plastic(0xd8342c, 0.35), silver = plastic(0xd9dde2, 0.25, 0.5), [hx, hz] = d.hose, [sx, sz] = d.source ?? d.pool;
    this.hydrant = new THREE.Group(); g.add(this.hydrant);
    mesh(this.hydrant, new THREE.CylinderGeometry(0.11, 0.12, 0.04, 14), red, 0, 0.02, 0);
    mesh(this.hydrant, new THREE.CylinderGeometry(0.075, 0.08, 0.24, 14), red, 0, 0.16, 0);
    mesh(this.hydrant, new THREE.CylinderGeometry(0.09, 0.09, 0.03, 14), red, 0, 0.27, 0);
    mesh(this.hydrant, new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), red, 0, 0.28, 0);
    mesh(this.hydrant, new THREE.CylinderGeometry(0.022, 0.03, 0.04, 5), silver, 0, 0.37, 0);
    for (const s of [-1, 1]) mesh(this.hydrant, new THREE.CylinderGeometry(0.028, 0.028, 0.05, 10).rotateX(Math.PI / 2), silver, 0, 0.17, s * 0.09);
    mesh(this.hydrant, new THREE.CylinderGeometry(0.04, 0.04, 0.05, 12).rotateZ(Math.PI / 2), red, 0.095, 0.15, 0);
    this.cap = mesh(this.hydrant, new THREE.CylinderGeometry(0.046, 0.046, 0.035, 12).rotateZ(Math.PI / 2), silver, 0.135, 0.15, 0);
    this.hydrant.position.set(hx, t.heightAt(hx, hz), hz);
    this.hydrant.rotation.y = Math.atan2(-(sz - hz), sx - hx);   // its +x (the nozzle) points at where the water goes in
    this.aimDir.set(sx - hx, 0, sz - hz).normalize();
    // the dollhouse, front door toward you, and its roof on fire
    const r = d.house!, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, W = r.x1 - r.x0, D = r.z1 - r.z0, H = 0.6;
    const dh = dollhouse({ w: W, d: D, h: H }); this.house = dh.g; g.add(dh.g);
    dh.g.position.set(cx, houseBase(t, r), cz);
    this.chimney = dh.roof.getObjectByName('chimney')!;
    const rf = W * 0.3, ta = rf / (W / 2);
    ([[-0.24, 0.3, 1], [0.22, 0.32, 0.85], [-0.2, -0.32, 0.7], [0.04, -0.02, 0.55]] as [number, number, number][]).forEach(([fx, fz, f], i) => {
      const fl = this.flame(1 - i * 0.08); fl.position.set(fx * W, H + rf - Math.abs(fx * W) * ta + 0.04, fz * D); dh.g.add(fl);
      this.flames.push({ g: fl, out: false, f });
    });
    // two dolls at the upstairs windows (help!)
    const skin = plastic(0xf6cfa6, 0.5);
    ([[-1, 0xff7ac6, 0xf2c14e], [1, 0x47c4ff, 0x6b3f22]] as [number, number, number][]).forEach(([s, shirt, hair]) => {
      const dg = new THREE.Group(); dh.g.add(dg);
      dg.position.set(s * W * 0.3, H * 0.72 - 0.06, D / 2 + 0.035);
      mesh(dg, new THREE.CapsuleGeometry(0.032, 0.03, 3, 8), plastic(shirt, 0.5), 0, 0.0, 0);
      mesh(dg, new THREE.SphereGeometry(0.042, 12, 10), skin, 0, 0.07, 0);
      mesh(dg, new THREE.SphereGeometry(0.046, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), plastic(hair, 0.6), 0, 0.075, -0.006);
      for (const e of [-1, 1]) mesh(dg, new THREE.SphereGeometry(0.007, 6, 4), plastic(0x15151a, 0.2), e * 0.015, 0.075, 0.039);
      const arms = [-1, 1].map(e => {
        const sh = new THREE.Group(); sh.position.set(e * 0.04, 0.025, 0); dg.add(sh);
        mesh(sh, new THREE.CapsuleGeometry(0.011, 0.05, 3, 6).translate(0, 0.035, 0), plastic(shirt, 0.5));
        return sh;
      });
      this.dolls.push({ g: dg, arms });
    });
    // the puppy's kennel (the puppy HATES baths): a blue blanket over the whole patch, a doghouse, a bowl and a bone
    const p = d.picnic, pw = p.x1 - p.x0, pd = p.z1 - p.z0;
    let mm: THREE.Material = toyMat(0x7cc4f2, 0.9);
    if (typeof document !== 'undefined') {
      const cv = document.createElement('canvas'); cv.width = cv.height = 8;
      const c2 = cv.getContext('2d')!; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c2.fillStyle = (i + j) % 2 ? '#3f8fdc' : '#eef7ff'; c2.fillRect(i * 2, j * 2, 2, 2); }
      const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter;
      mm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
    }
    this.mat = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd, 6, 6).rotateX(-Math.PI / 2), mm); this.mat.receiveShadow = true; this.mat.position.set((p.x0 + p.x1) / 2, 0, (p.z0 + p.z1) / 2); g.add(this.mat);
    this.kennel = new THREE.Group(); g.add(this.kennel);
    const kw = 0.42, kh = 0.26, kd = 0.36, wood = plastic(0xf2b417, 0.55), roofM = plastic(0xd8342c, 0.45);
    mesh(this.kennel, new THREE.BoxGeometry(kw, kh, kd), wood, 0, kh / 2, 0);
    for (const s of [-1, 1]) { const sl = mesh(this.kennel, new THREE.BoxGeometry(kw * 0.62, 0.025, kd + 0.08), roofM, s * kw * 0.25, kh + 0.08, 0); sl.rotation.z = -s * 0.62; }
    const tri = new THREE.Shape([new THREE.Vector2(-kw / 2, 0), new THREE.Vector2(kw / 2, 0), new THREE.Vector2(0, 0.15)]);
    mesh(this.kennel, new THREE.ExtrudeGeometry(tri, { depth: kd, bevelEnabled: false }).translate(0, 0, -kd / 2), wood, 0, kh, 0);
    const arch = new THREE.Shape(); arch.moveTo(-0.08, 0); arch.lineTo(-0.08, 0.1); arch.absarc(0, 0.1, 0.08, Math.PI, 0, true); arch.lineTo(0.08, 0); arch.lineTo(-0.08, 0);
    mesh(this.kennel, new THREE.ShapeGeometry(arch), plastic(0x2a1e18, 0.9), 0, 0.005, kd / 2 + 0.003);
    mesh(this.kennel, new THREE.BoxGeometry(0.12, 0.05, 0.012), plastic(0xfffaf3, 0.5), 0, kh - 0.04, kd / 2 + 0.006);
    const bowl = mesh(this.kennel, new THREE.CylinderGeometry(0.06, 0.045, 0.04, 14), plastic(0xd8342c, 0.4), kw * 0.75, 0.02, kd * 0.55);
    bowl.userData.k = 1;
    const bone = new THREE.Group(); bone.position.set(-kw * 0.65, 0.015, kd * 0.75); bone.rotation.y = 0.6; this.kennel.add(bone);
    const ivory = plastic(0xfffaf0, 0.5);
    mesh(bone, new THREE.CylinderGeometry(0.012, 0.012, 0.1, 6).rotateZ(Math.PI / 2), ivory);
    for (const s of [-1, 1]) for (const e of [-1, 1]) mesh(bone, new THREE.SphereGeometry(0.017, 6, 5), ivory, s * 0.05, 0, e * 0.012);
    // the puppy: floppy ears, a waggy tail
    this.puppy = new THREE.Group(); this.puppy.scale.setScalar(1.5); g.add(this.puppy);
    const fur = plastic(0xc68a4c, 0.6), ear = plastic(0x6b4325, 0.6), ink = plastic(0x15151a, 0.25);
    mesh(this.puppy, new THREE.CapsuleGeometry(0.045, 0.08, 4, 10).rotateX(Math.PI / 2), fur, 0, 0.085, 0);
    for (const [lx, lz] of [[-0.03, 0.045], [0.03, 0.045], [-0.03, -0.045], [0.03, -0.045]]) mesh(this.puppy, new THREE.CylinderGeometry(0.014, 0.014, 0.06, 6), fur, lx, 0.03, lz);
    const hd = new THREE.Group(); hd.position.set(0, 0.15, 0.08); this.puppy.add(hd);
    mesh(hd, new THREE.SphereGeometry(0.048, 12, 10), fur);
    mesh(hd, new THREE.SphereGeometry(0.026, 10, 8).scale(1, 0.8, 1.2), plastic(0xe8c39a, 0.6), 0, -0.012, 0.042);
    mesh(hd, new THREE.SphereGeometry(0.011, 8, 6), ink, 0, -0.002, 0.072);
    for (const s of [-1, 1]) {
      mesh(hd, new THREE.SphereGeometry(0.008, 6, 5), ink, s * 0.02, 0.014, 0.042);
      const e = mesh(hd, new THREE.SphereGeometry(0.024, 8, 6).scale(0.5, 1.3, 0.9), ear, s * 0.045, -0.005, -0.005); e.rotation.z = s * 0.3;
    }
    this.tail = new THREE.Group(); this.tail.position.set(0, 0.11, -0.085); this.puppy.add(this.tail);
    mesh(this.tail, new THREE.CapsuleGeometry(0.01, 0.05, 3, 6).translate(0, 0.03, 0), fur).rotation.x = -0.5;
    // the fire engine (from the toy shelf), parked out front, with a ladder that goes up to the roof when it's out
    this.engine = carModel('fire'); this.engine.scale.setScalar(2.4); g.add(this.engine);
    this.ladder = new THREE.Group(); g.add(this.ladder); this.ladder.rotation.order = 'YXZ';
    // (it lies right on top of the engine's own ladder until it goes up)
    const white = plastic(0xf4f4f0, 0.4), L = 0.78;
    for (const s of [-1, 1]) mesh(this.ladder, new THREE.BoxGeometry(0.022, 0.024, L), white, s * 0.08, 0, L / 2);
    for (let k = 0.05; k < L; k += 0.075) mesh(this.ladder, new THREE.BoxGeometry(0.16, 0.014, 0.016), white, 0, 0, k);
    // little traffic cones round the spot by the house where the water has to get to
    const orange = plastic(0xff7a1a, 0.45);
    for (let k = 0; k < 7; k++) {
      const cg = new THREE.Group(); g.add(cg);
      mesh(cg, new THREE.BoxGeometry(0.07, 0.012, 0.07), orange, 0, 0.006, 0);
      mesh(cg, new THREE.ConeGeometry(0.028, 0.09, 10), orange, 0, 0.055, 0);
      mesh(cg, new THREE.CylinderGeometry(0.019, 0.023, 0.016, 10), white, 0, 0.055, 0);
      cg.userData.a = Math.PI * (0.55 + k / 6 * 0.9); this.cones.push(cg);
    }
    this.reset();
  }

  /** a cartoon flame: a big orange tongue with yellow ones round it, all glowing */
  private flame(s: number) {
    const g = new THREE.Group();
    const pts = [[0, 0], [0.05, 0.015], [0.075, 0.06], [0.068, 0.12], [0.045, 0.19], [0.02, 0.25], [0, 0.3]].map(([x, y]) => new THREE.Vector2(x, y));
    const tongue = new THREE.LatheGeometry(pts, 12);
    mesh(g, tongue, glow(0xff5a14, 0.9));
    for (const [x, z, k, c] of [[0.05, 0.02, 0.6, 0xffa21a], [-0.05, 0.01, 0.55, 0xffa21a], [0.0, 0.05, 0.45, 0xffe45a]] as [number, number, number, number][]) {
      const m = mesh(g, tongue, glow(c, 1.0), x, 0, z); m.scale.setScalar(k); m.rotation.z = -x * 6;
    }
    g.scale.setScalar(s); g.userData.s = s;
    g.traverse(o => { o.castShadow = false; });
    return g;
  }

  private reset() {
    if (!this.g) return;
    this.cap.position.set(0.135, 0.15, 0); this.cap.rotation.set(0, 0, 0); this.capV.set(0, 0, 0); this.capSpin = 0;
    for (const f of this.flames) { f.out = false; f.g.visible = true; }
    this.dolls.forEach(dl => { dl.g.position.z = this.d.house!.z1 - (this.d.house!.z0 + this.d.house!.z1) / 2 + 0.035; dl.g.rotation.set(0, 0, 0); });
    this.yelled = this.yelled2 = this.helped = false;
    this.lay();
    this.ladderUp(0);
  }

  private lay() {
    if (!this.g) return;
    const t = this.c.terrain, p = this.d.picnic, [hx, hz] = this.d.hose, [px, pz] = this.d.pool;
    lay(this.mat, t, 0.012);
    const kx = (p.x0 + p.x1) / 2 - 0.15, kz = p.z0 + 0.26;
    this.kennel.position.set(kx, t.heightAt(kx, kz), kz);
    const ux = (p.x0 + p.x1) / 2 + 0.25, uz = p.z1 - 0.3;
    this.puppy.position.set(ux, t.heightAt(ux, uz), uz); this.puppy.rotation.set(0, 0.5, 0);
    this.hydrant.position.y = t.heightAt(hx, hz);
    const r = this.d.house!, ex = (r.x0 + r.x1) / 2 + 0.2, ez = r.z1 + 0.75;
    this.engine.position.set(ex, t.heightAt(ex, ez), ez); this.engine.rotation.y = -Math.PI / 2;
    for (const c of this.cones) {
      const a = c.userData.a as number, x = px + Math.cos(a) * (this.d.poolR + 0.06), z = pz + Math.sin(a) * (this.d.poolR + 0.06);
      c.position.set(x, t.heightAt(x, z), z);
    }
  }

  /** the ladder: lying on the engine (0), up against the dollhouse roof (1) */
  private ladderUp(k: number) {
    const e = this.engine.position, r = this.d.house!, rear = 0.38;
    this.ladder.position.set(e.x + rear, e.y + 0.315, e.z);
    const yaw = Math.atan2((r.x0 + r.x1) / 2 - this.ladder.position.x, (r.z0 + r.z1) / 2 + 0.2 - this.ladder.position.z);
    this.ladder.rotation.y = turnTo(-Math.PI / 2, yaw, ease(k * 1.6));
    this.ladder.rotation.x = -0.8 * ease(k * 1.6 - 0.5);
  }

  private flicker(dt: number, boost = 1) {
    this.tick += dt; this.plume!.update(dt);
    const T = this.tick;
    this.flames.forEach((f, i) => {
      const s = f.g.userData.s as number, k = (f.g.userData.k as number | undefined) ?? 1;
      f.g.scale.set(s * k * boost * (1 + 0.08 * Math.sin(T * 17 + i * 2)), s * k * boost * (1 + 0.18 * Math.sin(T * 11 + i)), s * k * boost * (1 + 0.08 * Math.cos(T * 15 + i)));
      f.g.rotation.y = T * 2 + i; f.g.rotation.z = 0.12 * Math.sin(T * 7 + i * 3);
    });
    // black smoke out of the chimney while it burns, the dolls waving for help, the puppy wagging
    this.smokeT -= dt;
    if (this.smokeT <= 0 && this.flames.some(f => !f.out)) {
      this.smokeT = 0.4;
      const p = this.chimney.getWorldPosition(new THREE.Vector3());
      this.plume!.puff(p.x, p.y + 0.12, p.z, 0.08, 'black', 0.5);
      const f = this.flames.filter(f => !f.out)[Math.floor(Math.random() * 4)]; if (f) { const q = f.g.getWorldPosition(new THREE.Vector3()); this.plume!.puff(q.x, q.y + 0.3, q.z, 0.07, 'grey', 0.5); }
    }
    this.dolls.forEach((dl, i) => { dl.arms[0].rotation.z = 2.6 + Math.sin(T * 9 + i) * 0.5; dl.arms[1].rotation.z = -0.3; });
    this.tail.rotation.z = Math.sin(T * 14) * 0.6;
  }

  idle(dt: number) {
    if (!this.g) return;
    this.relay -= dt;
    if (this.relay <= 0) { this.relay = 0.25; this.lay(); }
    this.flames.forEach(f => { f.g.userData.k = 1; f.g.visible = true; });
    this.flicker(dt);
    // the roof crackles while you build; now and then the dolls cry "help!" or the puppy yaps (taking turns), less
    // often the longer the build goes on: 8 s apart, then 12, 16, 20, then every 24 s
    this.c.sound.loop('crackle', 0.4);
    if ((this.chatT -= dt) <= 0) { const n = this.chat++; this.chatT = 8 + 4 * Math.min(4, n); this.c.sound.say(n % 2 ? 'arf' : 'help', { prio: 1 }); }
  }

  start(focus: THREE.Vector3) {
    this.reset(); this.tick = 0; this.ending = this.wet = false; this.shutAt = Infinity;
    const [px, pz] = this.d.pool; focus.set(px + 0.2, this.c.terrain.heightAt(px, pz), pz + 0.2);
  }

  /** the firefighters close the hydrant */
  shut(t: number) { this.shutAt = t; }
  private shutAt = Infinity;

  run(dt: number, t: number) {
    const gush = t < Math.min(this.d.seconds, this.shutAt);
    if (gush) this.c.sound.roll(60);
    else if (t - dt < this.shutAt && t >= this.shutAt) this.c.sound.fx('clunk');   // clunk: shut
    // the dolls at the windows: "Help! Heeelp!" (once "let's see" is said)
    if (!this.helped && t > 1.4) { this.helped = true; this.c.sound.say('help', { prio: 3 }); }
    // the flames crackle as loud as they're big (and stop when they're out)
    let burn = 0; for (const f of this.flames) if (!f.out && f.g.visible) burn += (f.g.userData.k as number | undefined) ?? 1;
    if (burn > 0.02) this.c.sound.loop('crackle', Math.min(0.85, 0.12 + 0.13 * burn));
    if (!this.g) return;
    const [hx, hz] = this.d.hose, a = this.aimDir;
    // pop! the cap flies off, and the hydrant gushes
    if (t < dt * 1.5) { this.capV.set(1.2, 1.6, 0); this.capSpin = 9; this.c.sound.hit(0.4); }
    if (this.capV.lengthSq() > 0) {
      this.capV.y -= 6 * dt; this.cap.position.addScaledVector(this.capV, dt); this.cap.rotation.z += this.capSpin * dt;
      const gy = this.c.terrain.heightAt(...this.capWorld()) - this.hydrant.position.y + 0.02;
      if (this.cap.position.y < gy) { this.cap.position.y = gy; this.capV.set(0, 0, 0); }
    }
    if (gush) {
      this.nozzle.set(hx + a.x * 0.17, this.hydrant.position.y + 0.15, hz + a.z * 0.17);
      for (let k = 0; k < 4; k++) this.c.fx.splash(this.nozzle.x, this.nozzle.y, this.nozzle.z, 1, a.x * 1.5, a.z * 1.5, 0.75, 0.018);
    }
    // each flame shrinks as the water gets to the house, and goes pfft when it's out
    const [px, pz] = this.d.pool, deep = this.c.water.depthAt(px, pz);
    if (!this.ending) for (const f of this.flames) {
      const k = Math.max(0, 1 - deep / (this.d.depth * f.f));
      f.g.userData.k = k;
      if (k <= 0.02 && !f.out) {
        f.out = true; f.g.visible = false; this.c.sound.fx('sizzle', { gain: 0.7, gap: 0.25 });   // pfft, into steam
        const q = f.g.getWorldPosition(new THREE.Vector3());
        for (let n = 0; n < 5; n++) this.plume!.puff(q.x + (Math.random() - 0.5) * 0.12, q.y + 0.05 + n * 0.04, q.z + (Math.random() - 0.5) * 0.12, 0.09, 'white', 0.6);
      } else if (k > 0.1 && f.out && t < this.shutAt) { f.out = false; f.g.visible = true; }   // (once it's shut, out is out)
    }
    this.flicker(dt);
  }

  private capWorld(): [number, number] { const p = this.cap.getWorldPosition(new THREE.Vector3()); return [p.x, p.z]; }

  aim(f: THREE.Vector3, dt: number, _t: number, done: boolean) {
    const t = this.c.terrain, [px, pz] = this.d.pool, p = this.d.picnic;
    const tx = done && this.puppyWet() ? (p.x0 + p.x1) / 2 : px + 0.2, tz = done && this.puppyWet() ? (p.z0 + p.z1) / 2 : pz + 0.2;
    f.lerp(new THREE.Vector3(tx, t.heightAt(tx, tz), tz), 1 - Math.exp(-2 * dt));
  }
  private wet = false; private ending = false;
  private puppyWet() { return this.wet; }

  beat(dt: number, u: number, win: boolean, soaked: boolean) {
    this.wet = !win && soaked; this.ending = true;
    if (!this.g) return;
    const T = this.tick;
    if (win) {
      // it's out! the dolls lean out and wave, the ladder goes up, hooray
      for (const f of this.flames) f.g.visible = false;
      this.dolls.forEach((dl, i) => {
        dl.g.position.z = this.d.house!.z1 - (this.d.house!.z0 + this.d.house!.z1) / 2 + 0.035 + 0.04 * ease(u / 0.3);
        dl.arms[0].rotation.z = 2.7 + Math.sin(u * 14 + i) * 0.4; dl.arms[1].rotation.z = -2.7 - Math.sin(u * 14 + i + 1) * 0.4;
      });
      this.ladderUp(Math.min(1, u / 1.6));
      if (!this.yelled && u > 0.4) {
        this.yelled = true;
        const p = this.house.position; this.c.fx.confetti(p.x, p.y + 1.1, p.z, 140);
      }
      // "Woo-HOO!" from the windows, once the horn's had its beep beep
      if (!this.yelled2 && u > 0.9) { this.yelled2 = true; this.c.sound.say('woohoo'); }
      this.tail.rotation.z = Math.sin(T * 20) * 0.8;
      if (u < 1.2 && Math.random() < dt * 10) this.plume!.puff(this.house.position.x + (Math.random() - 0.5) * 0.6, this.house.position.y + 0.85, this.house.position.z + (Math.random() - 0.5) * 0.6, 0.08, 'white', 0.5);
      return;
    }
    if (soaked) {
      // SPLASH, PUPPY! up onto the kennel roof ("arf! arf!"), and a big shake ("brrrr-RUFF!", cutting in)
      if (!this.yelled) { this.yelled = true; this.c.sound.say('arf'); }
      if (!this.yelled2 && u > 0.6) { this.yelled2 = true; this.c.sound.say('dogshake', { prio: 5.5 }); }
      const k = ease(u / 0.5), kp = this.kennel.position, p0 = this.puppy.position;
      const p = this.d.picnic, ux = (p.x0 + p.x1) / 2 + 0.25, uz = p.z1 - 0.3, gy = this.c.terrain.heightAt(ux, uz);
      p0.set(ux + (kp.x - ux) * k, gy + (kp.y + 0.4 - gy) * k + Math.sin(k * Math.PI) * 0.3, uz + (kp.z - uz) * k);
      this.puppy.rotation.z = u > 0.6 ? Math.sin(u * 40) * 0.35 : 0;
      if (u > 0.6 && Math.random() < dt * 30) this.c.fx.splash(p0.x, p0.y + 0.1, p0.z, 2, 0, 0, 0.6, 0.014);
      return;
    }
    // STILL BURNING: the flames flare right back up (FWOOSH), then "hot hot hot!"
    if (!this.yelled) { this.yelled = true; this.c.sound.fx('fwoosh'); }
    if (!this.yelled2 && u > 0.4) { this.yelled2 = true; this.c.sound.say('hothot'); }
    for (const f of this.flames) { f.g.visible = true; f.out = false; f.g.userData.k = ease(u / 0.4) * (1.25 + 0.1 * Math.sin(u * 10)); }
  }

  stop() { this.wet = this.ending = false; this.plume?.clear(); this.reset(); this.chat = 0; this.chatT = 8; }
}
