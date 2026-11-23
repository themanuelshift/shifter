import * as THREE from 'three';
import { Figure } from '../people';
import { floorAt, solidRect, toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';

export interface TruckDef {
  kind: 'truck';
  /** where the pull-back truck sits, which way it faces, and how fast it lets go */
  start: [number, number]; heading: number; speed: number;
  /** the toy river it has to jump (a strip it can't drive through), and the finish flag zone beyond it.
   *  No river: it's just a toy car driving across whatever you've built (the first scene's road). */
  river?: { x0: number; z0: number; x1: number; z1: number };
  finish: { x0: number; z0: number; x1: number; z1: number };
  /** draw a dotted chalk line from the start to the flag, so you can see where it's going to drive */
  path?: boolean;
  /** a battery car: it keeps driving straight at `speed` over bumps and lumps, rather than coasting to a stop */
  motor?: boolean;
  /** a ditch across its way: anywhere in here lower than `floor` and the car drops in and is stuck */
  pit?: { x0: number; z0: number; x1: number; z1: number; floor: number };
  /** a soapbox racer (a wooden box car with an action figure at the wheel) instead of the monster truck */
  look?: 'soapbox';
  /** the finish is a little toy garage: walls round the finish zone (solid to sand and machines), open on the
   *  west side for the car to roll in, instead of the flag and the tape */
  garage?: boolean;
  /** reword it for another scene */
  text?: { goal?: string; brief?: string[]; win?: string; stuck?: string; slow?: string };
}

const G = 10, ROLL = 0.06, GRIP = 10;

/** Monster truck jump: wind it up, let go, it drives straight off whatever ramp you've built. */
export class TruckToy implements Toy {
  readonly goal: string;
  readonly brief: string[];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private body = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private p = new THREE.Vector3();
  private v = new THREE.Vector3();
  private yaw = 0;
  private air = false;
  private t = 0;
  private slow = 0;
  private flip = 0;      // crash tumble
  private crashed = false;
  private pitT = 0;      // bogged down in an unfilled ditch
  private driver: Figure | null = null;

  constructor(private d: TruckDef, private c: ToyCtx) {
    this.goal = d.text?.goal ?? '🚙 Jump the monster truck over the river';
    this.brief = d.text?.brief ?? ['🚙 The pull-back monster truck has to jump the river and reach the flag', 'Build it a launch ramp, and somewhere soft to land'];
    this.build();
  }

  private build() {
    if (this.d.look === 'soapbox') { this.buildSoapbox(); return; }
    const red = toyMat(0xd8342c, 0.35), black = toyMat(0x1d1d1f, 0.8), chrome = toyMat(0xd9dde0, 0.2);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.5), red); cab.position.y = 0.3; this.body.add(cab);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.24), red); top.position.set(0, 0.43, -0.04); this.body.add(top);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.02), toyMat(0x2b3f55, 0.1)); glass.position.set(0, 0.43, 0.085); this.body.add(glass);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.04), chrome); bar.position.set(0, 0.24, 0.27); this.body.add(bar);
    for (const [x, z] of [[-0.21, 0.17], [0.21, 0.17], [-0.21, -0.17], [0.21, -0.17]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 14), black);
      w.rotation.z = Math.PI / 2; w.position.set(x, 0.12, z); this.body.add(w); this.wheels.push(w);
    }
    this.body.traverse(o => { o.castShadow = true; });
  }

  /** a soapbox racer: a wooden crate on pram wheels, a red nose, a number, and Captain Sandy standing in it */
  private buildSoapbox() {
    const wood = toyMat(0xc08a52, 0.85), dark = toyMat(0x5a3b22, 0.9), red = toyMat(0xd8342c, 0.4), black = toyMat(0x1d1d1f, 0.8);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.5), wood); crate.position.set(0, 0.17, -0.02); this.body.add(crate);
    for (const z of [-0.14, 0.02, 0.18]) { const slat = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.012, 0.03), dark); slat.position.set(0, 0.17, z); this.body.add(slat); }
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.15, 0.2, 4), red); nose.rotation.set(Math.PI / 2, Math.PI / 4, 0); nose.position.set(0, 0.17, 0.33); this.body.add(nose);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), toyMat(0xfff6e3, 0.6));
    for (const sx of [-1, 1]) { const d = disc.clone(); d.position.set(sx * 0.152, 0.17, -0.02); d.rotation.y = sx * Math.PI / 2; this.body.add(d); }
    for (const [x, z] of [[-0.19, 0.17], [0.19, 0.17], [-0.19, -0.19], [0.19, -0.19]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.035, 14), black);
      w.rotation.z = Math.PI / 2; w.position.set(x, 0.09, z); this.body.add(w); this.wheels.push(w);
    }
    for (const z of [0.17, -0.19]) { const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 6), dark); axle.rotation.z = Math.PI / 2; axle.position.set(0, 0.09, z); this.body.add(axle); }
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 6, 14), black); wheel.position.set(0, 0.28, 0.12); wheel.rotation.x = -0.6; this.body.add(wheel);
    this.driver = new Figure(2, 0.4, 0x2e7d32);   // Captain Sandy, from The Big Climb
    this.driver.root.position.set(0, 0.12, -0.06); this.body.add(this.driver.root);
    this.body.traverse(o => { o.castShadow = true; });
  }

  /** the garage's three walls (north, south, back) and their top, from the finish zone */
  private garageWalls() {
    const f = this.d.finish, t = this.c.terrain, W = 0.08, x0 = f.x0 + 0.1;
    let g = 0; for (const [x, z] of [[f.x0, f.z0], [f.x1, f.z0], [f.x0, f.z1], [f.x1, f.z1]]) g = Math.max(g, t.heightAt(x, z));
    const top = g + 0.45;
    return { top, walls: [[x0, f.z0 - W, f.x1 + W, f.z0], [x0, f.z1, f.x1 + W, f.z1 + W], [f.x1, f.z0 - W, f.x1 + W, f.z1 + W]] as [number, number, number, number][] };
  }

  setup() {
    if (this.d.garage) { const { top, walls } = this.garageWalls(); for (const [a, b, c, d] of walls) solidRect(this.c.terrain, this.c.wallTop, a, b, c, d, top); }
    // the river: a blue ribbon the sand can't fill and the machines can't drive into
    const r = this.d.river, t = this.c.terrain;
    if (!r) return;
    const low = Math.min(t.heightAt(r.x0, (r.z0 + r.z1) / 2), t.heightAt(r.x1, (r.z0 + r.z1) / 2)) - 0.15;
    solidRect(t, this.c.wallTop, r.x0, r.z0, r.x1, r.z1, low);
  }

  visuals(g: THREE.Group) {
    const r = this.d.river, t = this.c.terrain;
    if (r) {
      const y = Math.min(t.heightAt(r.x0, (r.z0 + r.z1) / 2), t.heightAt(r.x1, (r.z0 + r.z1) / 2)) - 0.13;
      const water = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0, 0.04, r.z1 - r.z0), new THREE.MeshStandardMaterial({ color: 0x3f8fe0, roughness: 0.1, metalness: 0.1 }));
      water.position.set((r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2); water.receiveShadow = true; g.add(water);
      // wavy white lines on the toy river
      for (let k = 0; k < 6; k++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry((r.x1 - r.x0) * 0.25, 0.005, 0.03), new THREE.MeshBasicMaterial({ color: 0xe8f4ff }));
        s.position.set(r.x0 + (r.x1 - r.x0) * (0.2 + (k % 3) * 0.3), y + 0.025, r.z0 + (r.z1 - r.z0) * ((k + 0.5) / 6)); g.add(s);
      }
    }
    if (this.d.path) {
      // chalk dashes along the car's way to the flag, laid on the sand as it starts (the ditch's dip shows in it)
      const [sx, sz] = this.d.start, f = this.d.finish, ex = (f.x0 + f.x1) / 2, ez = (f.z0 + f.z1) / 2;
      const L = Math.hypot(ex - sx, ez - sz), chalk = new THREE.MeshBasicMaterial({ color: 0xfffbf0, transparent: true, opacity: 0.8 });
      for (let s = 0.6; s < L - 0.3; s += 0.32) {
        const x = sx + (ex - sx) * s / L, z = sz + (ez - sz) * s / L;
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.006, 0.16), chalk);
        dash.position.set(x, t.heightAt(x, z) + 0.006, z); dash.rotation.y = Math.atan2(ex - sx, ez - sz); g.add(dash);
      }
    }
    if (this.d.garage) { this.garageVisuals(g); g.add(this.body); return; }
    // the finish: a chequered flag on a post at the far side of the zone
    const f = this.d.finish, fx = (f.x0 + f.x1) / 2, fz = (f.z0 + f.z1) / 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8, 6), toyMat(0xf4f4f0)); post.position.set(f.x1, t.heightAt(f.x1, fz) + 0.4, fz); g.add(post);
    const cv = document.createElement('canvas'); cv.width = cv.height = 8;
    const cx = cv.getContext('2d')!; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { cx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; cx.fillRect(i * 2, j * 2, 2, 2); }
    const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.22), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    flag.position.set(f.x1, t.heightAt(f.x1, fz) + 0.68, fz + 0.16); flag.rotation.y = Math.PI / 2; g.add(flag);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, f.z1 - f.z0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    tape.position.set(f.x0, t.heightAt(f.x0, fz) + 0.02, fz); g.add(tape);
    void fx;
    g.add(this.body);
  }

  /** a toy garage: cream walls, a red canopy over the back, and a chequered banner across the open door */
  private garageVisuals(g: THREE.Group) {
    const f = this.d.finish, t = this.c.terrain, { top, walls } = this.garageWalls();
    const cream = toyMat(0xf4e4c1, 0.7), red = toyMat(0xd8342c, 0.45), post = toyMat(0xf4f4f0, 0.5);
    for (const [a, b, c, d] of walls) {
      const base = Math.min(t.heightAt(a, b), t.heightAt(c, d)) - 0.05;
      const w = new THREE.Mesh(new THREE.BoxGeometry(c - a, top - base, d - b), cream);
      w.position.set((a + c) / 2, (top + base) / 2, (b + d) / 2); w.castShadow = w.receiveShadow = true; g.add(w);
    }
    // no roof (you'd never see him roll in): a tall back wall with a red gable, like the front of a toy garage,
    // and red trim along the side walls
    const cz = (f.z0 + f.z1) / 2, back = f.x1 + 0.04, len = f.z1 - f.z0 + 0.16;
    const gableBase = t.heightAt(back, cz) - 0.05, gableTop = top + 0.3;
    const facade = new THREE.Mesh(new THREE.BoxGeometry(0.08, gableTop - gableBase, len), cream);
    facade.position.set(back, (gableTop + gableBase) / 2, cz); facade.castShadow = true; g.add(facade);
    const tri = new THREE.Shape([new THREE.Vector2(-len / 2, 0), new THREE.Vector2(len / 2, 0), new THREE.Vector2(0, len * 0.32)]);
    const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.08, bevelEnabled: false }), red);
    gable.rotation.y = Math.PI / 2; gable.position.set(back - 0.04, gableTop, cz); gable.castShadow = true; g.add(gable);
    for (const [a, b, c, d] of walls.slice(0, 2)) { const trim = new THREE.Mesh(new THREE.BoxGeometry(c - a + 0.02, 0.04, d - b + 0.02), red); trim.position.set((a + c) / 2, top + 0.02, (b + d) / 2); g.add(trim); }
    // the door: two posts and a chequered banner, which is the finish line
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 4;
    const cx = cv.getContext('2d')!; for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { cx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; cx.fillRect(i * 2, j * 2, 2, 2); }
    const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter;
    const dx = f.x0 + 0.1;
    for (const z of [f.z0 - 0.04, f.z1 + 0.04]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, top - t.heightAt(dx, z) + 0.25, 6), post); p.position.set(dx, (top + t.heightAt(dx, z) + 0.25) / 2, z); p.castShadow = true; g.add(p); }
    const chequer = new THREE.MeshBasicMaterial({ map: tex });   // on the banner's two broad faces (+x and -x)
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, f.z1 - f.z0 + 0.1), [chequer, chequer, post, post, post, post]);
    banner.position.set(dx, top + 0.18, cz); g.add(banner);
  }

  private floor(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }

  idle(dt = 0) {
    this.driver?.update(dt);
    const [x, z] = this.d.start;
    this.body.visible = true;
    this.body.position.set(x, this.floor(x, z), z);
    this.body.rotation.set(0, this.d.heading, 0);
    // wound up and trembling
    this.body.position.y += Math.abs(Math.sin(performance.now() * 0.03)) * 0.01;
  }

  start() {
    const [x, z] = this.d.start;
    this.yaw = this.d.heading; this.p.set(x, this.floor(x, z), z);
    this.v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(this.d.speed);
    this.air = false; this.t = 0; this.slow = 0; this.flip = 0; this.crashed = false; this.pitT = 0;
    this.c.sound.go();
    this.driver?.pose();
  }

  update(dt: number): ToyStatus {
    this.t += dt;
    this.driver?.update(dt);
    if (this.crashed) {
      // tumble a moment so you see it go over, then call it
      this.flip += dt;
      this.body.rotation.z += dt * 9; this.body.position.y += (0.25 - this.flip) * dt * 2;
      return this.flip > 1.1 ? 'fail' : 'running';
    }
    const SUB = 6, h = dt / SUB, n = new THREE.Vector3();
    for (let s = 0; s < SUB; s++) {
      this.v.y -= G * h;
      this.p.addScaledVector(this.v, h);
      const g = this.floor(this.p.x, this.p.z);
      if (this.p.y <= g) {
        this.normal(this.p.x, this.p.z, n);
        const vn = this.v.dot(n);
        // landing: hit the ground too hard (or nose-first into a slope) and it goes over
        if (this.air && vn < -4.0) { this.crash(this.inRiver() ? 'SPLASH!<small>Straight into the river</small>' : 'CRASH!<small>Too hard a landing. Give it a slope to land on</small>'); return 'running'; }
        if (this.air && -vn > 0.8) { this.c.sound.hit(Math.min(0.04, vn * vn * 0.003)); this.c.fx.dust(this.p.x, g, this.p.z, 5, 0.6); }
        this.p.y = g;
        if (vn < 0) this.v.addScaledVector(n, -vn);
        this.air = false;
        // tyres: it goes where it's pointing (sideways slip dies fast), and turns to follow where it's going
        const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        fwd.addScaledVector(n, -fwd.dot(n)).normalize();
        const along = this.v.dot(fwd);
        const lat = this.v.clone().addScaledVector(fwd, -along);
        lat.multiplyScalar(Math.exp(-GRIP * h));
        let sp = Math.max(0, Math.abs(along) - ROLL * G * h) * Math.sign(along);
        // a battery car keeps driving at its speed, lumps and all; a pull-back one just coasts
        if (this.d.motor) sp += (this.d.speed - sp) * Math.min(1, h * 4);
        this.v.copy(fwd.multiplyScalar(sp)).add(lat);
        const hv = Math.hypot(this.v.x, this.v.z);
        // (a battery car's wheels are set straight: it keeps to its line however the lumps nudge it)
        if (hv > 0.3 && along > 0 && !this.d.motor) {
          let want = Math.atan2(this.v.x, this.v.z) - this.yaw;
          while (want > Math.PI) want -= 2 * Math.PI; while (want < -Math.PI) want += 2 * Math.PI;
          this.yaw += want * Math.min(1, h * 8);
        }
      } else if (this.p.y > g + 0.04) this.air = true;
      // walls and sticks: bounce off
      const i = Math.round(this.c.terrain.gi(this.p.x)), j = Math.round(this.c.terrain.gi(this.p.z));
      if (!this.c.terrain.inBounds(i, j)) { this.crash('OUT OF THE SANDBOX!'); return 'running'; }
      const k = this.c.terrain.idx(i, j);
      if (this.c.terrain.solid[k] && this.c.wallTop[k] > this.p.y + 0.12) { this.v.multiplyScalar(-0.3); this.p.addScaledVector(this.v, h * 2); this.c.sound.hit(0.03); }
    }
    if (this.inRiver() && !this.air && this.p.y < this.floor(this.p.x, this.p.z) + 0.02) { this.crash('SPLASH!<small>It fell in the river. Higher ramp, or more run-up?</small>'); return 'running'; }
    const pit = this.d.pit;
    if (pit && (this.pitT > 0 || (!this.air && this.p.x >= pit.x0 && this.p.x <= pit.x1 && this.p.z >= pit.z0 && this.p.z <= pit.z1 && this.p.y < pit.floor))) {
      // down in the ditch: the wheels bog in, a moment to see it, then it's stuck
      if (this.pitT === 0) { this.c.sound.hit(0.03); this.c.fx.dust(this.p.x, this.p.y, this.p.z, 8, 0.8); }
      this.pitT += dt; this.v.multiplyScalar(Math.exp(-dt * 12));
      this.body.position.copy(this.p); this.focus.copy(this.p);
      if (this.pitT > 0.7) { this.failMsg = this.d.text?.stuck ?? 'STUCK!'; return 'fail'; }
      return 'running';
    }
    // pose: sit on the ground's slope, or nose along the jump in the air
    this.body.position.copy(this.p);
    const pitch = this.air ? -Math.atan2(this.v.y, Math.hypot(this.v.x, this.v.z)) : -this.slope();
    this.body.rotation.set(pitch, this.yaw, 0, 'YXZ');
    const sp = Math.hypot(this.v.x, this.v.z);
    for (const w of this.wheels) w.rotation.x += sp * dt / 0.12;
    this.c.sound.roll(this.air ? 0 : Math.min(300, sp * 80));
    this.focus.copy(this.p);
    const f = this.d.finish;
    if (!this.air && this.p.x >= f.x0 && this.p.x <= f.x1 && this.p.z >= f.z0 && this.p.z <= f.z1) {
      this.c.fx.confetti(this.p.x, this.p.y + 0.4, this.p.z, 120);
      this.driver?.play('cheer');
      this.winMsg = this.d.text?.win ?? 'Monster truck JUMP!'; return 'win';
    }
    this.slow = sp < 0.15 && !this.air ? this.slow + dt : 0;
    if (this.slow > 0.8) { this.failMsg = this.d.text?.slow ?? 'UH OH!<small>It ran out of go. Less uphill, or a smoother run</small>'; return 'fail'; }
    if (this.t > 20) { this.failMsg = 'UH OH!'; return 'fail'; }
    return 'running';
  }

  private crash(msg: string) {
    this.crashed = true; this.flip = 0; this.failMsg = msg;
    this.driver?.play('facepalm');
    this.c.sound.hit(0.05); this.c.fx.dust(this.p.x, this.p.y, this.p.z, 10, 1);
    if (this.inRiver()) { this.c.fx.splash(this.p.x, this.p.y, this.p.z, 20, 0, 0, 1.4); this.c.sound.splash(0.8); }
  }
  private inRiver() { const r = this.d.river; return !!r && this.p.x >= r.x0 && this.p.x <= r.x1 && this.p.z >= r.z0 && this.p.z <= r.z1; }
  private normal(x: number, z: number, out: THREE.Vector3) {
    // ground slope under the wheels; a sample that falls off an edge (the riverbank, a drop) is ignored, so
    // the lip of a ramp still reads as the ramp and not as a cliff
    const e = 0.1, c = this.floor(x, z);
    const pair = (a: number, b: number) => { if (a < c - 0.12) a = 2 * c - b; if (b < c - 0.12) b = 2 * c - a; return (a - b) / (2 * e); };
    const hx = pair(this.floor(x + e, z), this.floor(x - e, z)), hz = pair(this.floor(x, z + e), this.floor(x, z - e));
    return out.set(-hx, 1, -hz).normalize();
  }
  private slope() {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), e = 0.2;
    return Math.atan2(this.floor(this.p.x + fx * e, this.p.z + fz * e) - this.floor(this.p.x - fx * e, this.p.z - fz * e), 2 * e);
  }

  stop() { this.crashed = false; this.driver?.pose(); }
  trace() { return `v=(${this.v.x.toFixed(2)},${this.v.y.toFixed(2)}) air=${this.air} yaw=${this.yaw.toFixed(2)}`; }
}
