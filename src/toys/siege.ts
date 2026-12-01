import * as THREE from 'three';
import { Figure } from '../people';
import { toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';

export interface SiegeDef {
  kind: 'siege';
  /** where the toy soldiers stand guard */
  soldiers: [number, number][];
  /** big sister's water balloons: where each lands, when (seconds in), and how much water is in it */
  balloons: { x: number; z: number; t: number; vol: number }[];
  /** where she throws from (just outside the sandbox) */
  from: [number, number];
}

const FLIGHT = 0.9, SETTLE = 5;
/** the soldiers' hoo-RAH plays out (cheer, confetti) before the result card comes up */
const BEAT = 1.5;
/** each landing spot's chalk X: arm length and width */
const MARK = { len: 0.34, w: 0.055 };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);

/** Sandcastle siege: build the soldiers a fort before the water balloons start flying. */
export class SiegeToy implements Toy {
  readonly goal = '🎈 Keep the toy soldiers dry';
  readonly brief = ['🎈 Big sister is coming with water balloons: build the soldiers a fort', 'Water runs downhill and pours over low walls, and running water cuts sand: walls tall and thick, or a moat to lead it away'];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private figs: Figure[] = [];
  private down: boolean[] = [];
  private balls: THREE.Mesh[] = [];
  private t = 0;
  private landed: boolean[] = [];
  /** when the verdict came in (-1: not yet), and what it was: the cheer plays out for BEAT before it's handed over */
  private endAt = -1;
  private res: ToyStatus = 'running';
  /** faint chalk X's where the balloons will land, so you know where to build (relaid on the sand as you push it) */
  private marks: THREE.InstancedMesh | null = null;
  private markT = 0;

  constructor(private d: SiegeDef, private c: ToyCtx) {
    this.figs = d.soldiers.map((_, i) => new Figure(1 + (i % 6), 0.42, 0x4b6b3a));
    const cols = [0xff5a8a, 0x47c4ff, 0xf2b417, 0x7bd35a];
    this.balls = d.balloons.map((_, i) => new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), toyMat(cols[i % cols.length], 0.25)));
  }

  setup() { this.c.water.reset(null); }

  visuals(g: THREE.Group) {
    for (const f of this.figs) g.add(f.root);
    for (const b of this.balls) { b.visible = false; b.castShadow = true; g.add(b); }
    const m = this.marks = new THREE.InstancedMesh(new THREE.BoxGeometry(MARK.w, 0.006, MARK.len),
      new THREE.MeshBasicMaterial({ color: 0xfffbf0, transparent: true, opacity: 0.55 }), this.d.balloons.length * 2);
    m.name = 'landing'; this.relayMarks(); g.add(m);
  }

  /** lay each X back down on the sand: both arms tipped to the slope under them (the second a hair higher, so they
   *  don't flicker where they cross) */
  private relayMarks() {
    const m = this.marks, t = this.c.terrain; if (!m) return;
    this.d.balloons.forEach((b, i) => [Math.PI / 4, -Math.PI / 4].forEach((an, k) => {
      const dx = Math.sin(an) * MARK.len / 2, dz = Math.cos(an) * MARK.len / 2, h0 = t.heightAt(b.x - dx, b.z - dz), h1 = t.heightAt(b.x + dx, b.z + dz);
      _e.set(-Math.atan2(h1 - h0, MARK.len), an, 0, 'YXZ');
      m.setMatrixAt(i * 2 + k, _m.compose(_p.set(b.x, (h0 + h1) / 2 + 0.006 + k * 0.002, b.z), _q.setFromEuler(_e), _one));
    }));
    m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere();
  }

  private stand() {
    this.d.soldiers.forEach(([x, z], i) => {
      const r = this.figs[i].root;
      r.visible = true; r.position.set(x, this.c.terrain.heightAt(x, z), z);
      r.rotation.set(0, Math.atan2(this.d.from[0] - x, this.d.from[1] - z), 0);   // facing the enemy
    });
  }

  idle(dt: number) {
    this.stand(); for (const f of this.figs) f.update(dt); for (const b of this.balls) b.visible = false;
    if (this.marks) { this.marks.visible = true; if ((this.markT -= dt) <= 0) { this.markT = 0.25; this.relayMarks(); } }
  }

  start() {
    this.stand();
    this.t = 0; this.down = this.d.soldiers.map(() => false); this.landed = this.d.balloons.map(() => false);
    this.endAt = -1; this.res = 'running';
    if (this.marks) this.marks.visible = false;   // (they're for building: the real balloons are coming now)
    this.c.water.reset({ sources: [], soak: 0.0012 });
    this.c.water.active = true;
    this.c.sound.say('incoming');
  }

  update(dt: number): ToyStatus {
    this.t += dt;
    const [sx, sz] = this.d.from, top = 2.4;
    // balloons in the air, and the ones that land burst
    let fly = -1;
    this.d.balloons.forEach((b, i) => {
      const u = (this.t - b.t) / FLIGHT, m = this.balls[i];
      if (u < 0 || this.landed[i]) { m.visible = false; return; }
      const gy = this.c.terrain.heightAt(b.x, b.z);
      if (u >= 1) {
        this.landed[i] = true; m.visible = false;
        this.c.water.pour(b.x, b.z, 0.4, b.vol);
        this.c.fx.splash(b.x, gy + 0.05, b.z, 26, 0, 0, 1.5, 0.03);
        this.c.sound.splash(0.9);
        return;
      }
      if (u < 0.75) fly = Math.max(fly, u);
      m.visible = true;
      m.position.set(sx + (b.x - sx) * u, (1 - u) * top + u * gy + Math.sin(u * Math.PI) * 1.4, sz + (b.z - sz) * u);
    });
    // a falling-bomb whistle while one's in the air, louder and lower as it comes down. It lets go just before the
    // splash (so it's gone by the next throw, and that one whistles from the top again)
    if (fly >= 0) this.c.sound.loop('whistle', 0.35 + 0.6 * fly, 1.15 - 0.4 * fly);
    this.c.water.step(dt);
    // a soldier standing in water goes over: whoa! (one at a time: the mouth's busy with the first). Not once
    // they're cheering: a late trickle can't spoil the ending
    this.d.soldiers.forEach(([x, z], i) => {
      const r = this.figs[i].root;
      if (!this.down[i] && this.endAt < 0 && this.c.water.depthAt(x, z) > 0.02) { this.down[i] = true; this.c.sound.hit(0.01); this.c.sound.say('whoa', { wait: 0.6 }); }
      if (this.down[i]) r.rotation.x = Math.min(Math.PI / 2, r.rotation.x + dt * 6);
      this.figs[i].update(dt);
    });
    // look at the fort
    const cx = this.d.soldiers.reduce((a, s) => a + s[0], 0) / this.d.soldiers.length, cz = this.d.soldiers.reduce((a, s) => a + s[1], 0) / this.d.soldiers.length;
    this.focus.set(cx, this.c.terrain.heightAt(cx, cz), cz);
    // the verdict's in: let the cheer play out before the result card
    if (this.endAt >= 0) return this.t >= this.endAt + BEAT ? this.res : 'running';
    const last = Math.max(...this.d.balloons.map(b => b.t)) + FLIGHT;
    if (this.t > last + SETTLE) {
      const wet = this.down.filter(Boolean).length;
      if (!wet) {
        // hoo-RAH! (the happy take: an fx, so it rides along under the game's win cheer)
        this.figs.forEach(f => f.play('cheer')); this.c.fx.confetti(cx, this.focus.y + 0.6, cz, 120); this.c.sound.fx('hoorah', { take: 1, gain: 0.75 });
        this.winMsg = 'Every soldier stayed dry!'; this.res = 'win'; this.endAt = this.t; return 'running';
      }
      // (nothing starts here: the soaked soldiers went over when the water got to them, seconds ago)
      this.failMsg = `SPLOOSH!<small>${wet} soldier${wet > 1 ? 's' : ''} got soaked. Taller walls, or a moat to lead the water away</small>`;
      return 'fail';
    }
    return 'running';
  }

  trace() { return this.d.soldiers.map(([x, z], i) => `${this.down[i] ? 'X' : 'o'}${this.c.water.depthAt(x, z).toFixed(3)}`).join(' ') + ` total=${this.c.water.total().toFixed(3)}`; }
  stop() {
    this.c.water.reset(null); this.figs.forEach(f => { f.root.rotation.x = 0; f.pose(); });
    if (this.marks) { this.marks.visible = true; this.relayMarks(); }
  }
}
