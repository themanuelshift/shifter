import * as THREE from 'three';
import { Terrain } from './terrain';
import { Frame } from './input';
import { Tracked, Gear, Cam, box, mat, clamp } from './machine';
import { Rock, ROCK_LIFT_MAX, rockMass } from './rocks';

// Skid steer: the jack of all trades. Its front bucket pushes like a little blade, scoops as it goes,
// lifts high to dump over walls or into a hauler — and if you carry a heavy load up high while
// driving fast or downhill, it noses over.
interface SkidGear extends Gear { torque: number }
export const SKID_GEARS: SkidGear[] = [
  { name: '1', speed: 0.75, torque: 0.12, climb: 0.75, turn: 3.0, desc: 'creep — safe with a raised load' },
  { name: '2', speed: 1.7, torque: 0.07, climb: 0.55, turn: 2.8, desc: 'balanced' },
  { name: '3', speed: 3.0, torque: 0.035, climb: 0.4, turn: 2.5, desc: 'zippy — tips easily loaded' },
];

const CAP = 0.045;
const B_F0 = 0.42, B_F1 = 0.58, B_DEP = 0.78, B_W = 0.66;
const LIFT_MAX = 0.95;     // bucket edge height at full lift (above ground)

export class SkidSteer extends Tracked {
  readonly kind = 'skid';
  title = 'Toy Skid Steer';
  readonly baseName = 'Skid Steer';
  readonly icon = '🚧';
  readonly gears = SKID_GEARS;
  readonly meterLabel = 'BUCKET';
  fill = 0;
  held: Rock | null = null;
  lift = 0;          // 0 = bucket on the ground, 1 = arms fully up
  curl = 0;          // + tipped back (carrying), - dumped
  tipped = 0;        // seconds left nosed-over
  noseDives = 0;
  risk = 0;
  load = 0;
  catcher: ((x: number, z: number, y: number, vol: number) => number) | null = null;
  rockCatcher: ((x: number, z: number, y: number, rock: Rock) => boolean) | null = null;
  private holdLift = 0;
  private lug = 0;
  private arms = new THREE.Group();
  private bucketG = new THREE.Group();
  private load3d: THREE.Mesh;
  private wheels: THREE.Mesh[] = [];
  private nose = 0;

  constructor(t: Terrain) {
    super(t);
    this.hull = 0.3;
    this.footprint = [[0.36, 0.33], [0.36, -0.33], [-0.4, 0.33], [-0.4, -0.33], [0.46, 0.3], [0.46, -0.3]];
    this.hitR = 0.36;
    const b = this.body;
    const wg = new THREE.CylinderGeometry(0.13, 0.13, 0.12, 12);
    for (const f of [0.2, -0.22]) for (const l of [0.3, -0.3]) {
      const w = new THREE.Mesh(wg, mat.dark); w.rotation.z = Math.PI / 2; w.position.set(l, 0.13, f); w.castShadow = true;
      b.add(w); this.wheels.push(w);
    }
    b.add(box(0.46, 0.22, 0.72, mat.yellow, 0, 0.27, -0.03));    // body
    b.add(box(0.4, 0.3, 0.36, mat.glass, 0, 0.53, 0.0));          // cab
    b.add(box(0.44, 0.04, 0.42, mat.yellow, 0, 0.7, -0.02));      // roof
    for (const l of [0.2, -0.2]) b.add(box(0.03, 0.32, 0.03, mat.dark, l, 0.54, 0.17)); // cage posts
    b.add(box(0.46, 0.18, 0.12, mat.dark, 0, 0.32, -0.42));       // engine / counterweight
    b.add(box(0.04, 0.14, 0.04, mat.dark, 0.14, 0.48, -0.36));    // stack
    this.stack.position.set(0.14, 0.56, -0.36); b.add(this.stack);
    this.eye.position.set(0, 0.62, 0.2); b.add(this.eye);
    this.eyeLook.position.set(0, 0.2, 1.3); b.add(this.eyeLook);
    // loader arms pivot high at the back of the cab
    this.arms.position.set(0, 0.58, -0.28);
    b.add(this.arms);
    for (const l of [0.27, -0.27]) {
      const a = box(0.05, 0.08, 0.78, mat.yellow, l, -0.12, 0.36); a.rotation.x = 0.35; this.arms.add(a);
    }
    this.bucketG.position.set(0, -0.42, 0.74);
    this.arms.add(this.bucketG);
    this.bucketG.add(box(B_W, 0.03, 0.2, mat.steel, 0, -0.1, 0.08));   // floor / cutting edge
    this.bucketG.add(box(B_W, 0.2, 0.03, mat.steel, 0, 0.0, -0.02));   // back
    this.bucketG.add(box(0.03, 0.18, 0.2, mat.steel, B_W / 2, -0.02, 0.08));
    this.bucketG.add(box(0.03, 0.18, 0.2, mat.steel, -B_W / 2, -0.02, 0.08));
    this.load3d = new THREE.Mesh(new THREE.BoxGeometry(B_W - 0.06, 0.12, 0.16), new THREE.MeshStandardMaterial({ color: 0xd8b67e, flatShading: true }));
    this.load3d.position.set(0, -0.03, 0.08);
    this.bucketG.add(this.load3d);
    // full-size extras: beacon, lift ram
    this.realBits.add(box(0.06, 0.05, 0.06, new THREE.MeshStandardMaterial({ color: 0xff8a00, emissive: 0xff6a00, emissiveIntensity: 0.6 }), 0, 0.74, -0.1));
    for (const l of [0.25, -0.25]) { const r = box(0.04, 0.04, 0.34, mat.steel, l, 0.36, -0.12); r.rotation.x = -0.6; this.realBits.add(r); }
  }

  protected onPlace() { this.fill = 0; this.held = null; this.lift = 0.15; this.curl = 0.4; this.tipped = 0; this.noseDives = 0; this.risk = 0; this.load = 0; }

  /** world position of the bucket lip and its height above our ground */
  bucketWorld() {
    const f = 0.55 + this.lift * 0.2;
    const p = this.local(f, 0);
    return { x: p.x, z: p.z, y: this.groundY + 0.02 + this.lift * LIFT_MAX };
  }

  update(dt: number, inp: Frame, cam: Cam, swamped: boolean) {
    const g = this.gears[this.gear];
    const nosed = this.tipped > 0;
    this.tipped = Math.max(0, this.tipped - dt);
    if (!nosed) this.handleGears(inp, swamped);
    const throttle = nosed ? 0 : this.steer(dt, inp, cam, swamped);

    // bucket: hold Cut to drop it to the dirt; hold Lift to raise — keep holding to dump
    const cut = inp.cut && !nosed && !swamped, up = inp.raise && !nosed && !swamped;
    if (up) this.holdLift += dt; else this.holdLift = 0;
    const wantLift = cut ? 0 : up ? 1 : (this.fill > 0 || this.held ? 0.18 : 0.12);
    this.lift += clamp(wantLift - this.lift, -1.6 * dt, 0.75 * dt);
    const dumping = up && this.holdLift > 0.35;
    const wantCurl = dumping ? -1.0 : cut ? 0 : 0.45;
    this.curl += clamp(wantCurl - this.curl, -3 * dt, 3 * dt);

    const bucketDown = this.lift < 0.06;
    const bottom = Math.max(0, this.groundY - (cut ? 0.035 : 0));
    let pile = 0;
    const pushing = bucketDown && (this.v > 0.01 || throttle > 0) ? this.rocksAtBucket() : [];
    if (bucketDown && (this.v > 0.01 || throttle > 0)) pile = this.measurePile(bottom);
    for (const r of pushing) pile += rockMass(r.r) * 1.9;
    this.load = pile / g.torque;
    this.meter = this.held ? 1 : this.fill / CAP;
    let factor = 1;
    if (throttle > 0 && bucketDown) factor = this.load < 1 ? 1 - 0.35 * this.load : Math.max(0, 0.65 * (1.7 - this.load) / 0.7);
    if (this.gear > 0 && throttle > 0 && this.load > 1.35) this.lug += dt; else this.lug = Math.max(0, this.lug - dt * 2);
    if (this.lug > 0.7) { this.stall = 1.4; this.lug = 0; this.stalls++; this.v = 0; this.emitAt('stall', this.stackWorld(), 1); }

    this.drive(dt, throttle, factor, () => {
      if (this.v > 0 && bucketDown) this.scoopAndPush(bottom);
    }, (nx, nz, step) => {
      if (step <= 0 || !bucketDown) return;
      const s = Math.sin(this.heading), c = Math.cos(this.heading);
      for (const r of pushing) {
        // small rocks roll into an empty bucket; anything else gets shoved
        if (!this.held && this.fill < CAP * 0.3 && r.r <= ROCK_LIFT_MAX && cut) {
          this.rocks!.lift(r); this.held = r; this.fill = 0; continue;
        }
        const dx = r.x - this.pos.x, dz = r.z - this.pos.y;
        let l = dx * c - dz * s;
        if (Math.abs(l) > B_W / 2 - r.r * 0.3) l += Math.sign(l) * step * 0.9;
        const f = Math.max(dx * s + dz * c - step, B_F1 + r.r * 0.85 + 0.03);
        const tx = nx + s * f + c * l, tz = nz + c * f - s * l;
        const ox = r.x, oz = r.z;
        if (this.rocks!.move(r, tx, tz)) this.rocks!.roll(r, Math.hypot(tx - ox, tz - oz), s, c);
      }
    });
    this.follow(dt);

    // dump wherever the bucket is: on the ground, over a wall, or into a hauler
    const bw = this.bucketWorld();
    if (dumping && (this.fill > 0 || this.held)) {
      if (this.held) {
        const rock = this.held;
        if ((this.rockCatcher && this.rockCatcher(bw.x, bw.z, bw.y, rock)) || this.rocks!.drop(rock, bw.x + Math.sin(this.heading) * 0.15, bw.z + Math.cos(this.heading) * 0.15, 0.5)) {
          this.held = null;
          this.emitAt('tip', { x: bw.x, y: bw.y, z: bw.z }, 0.01);
        }
      } else {
        const amt = Math.min(this.fill, 0.12 * dt);
        const caught = this.catcher ? this.catcher(bw.x, bw.z, bw.y, amt) : 0;
        if (caught > 0) { this.fill -= caught; this.emitAt('dump', { x: bw.x, y: bw.y, z: bw.z }, -caught); }
        else {
          const p = this.local(0.66 + this.lift * 0.3, 0);
          if (this.pourAt(p.x, p.z, amt)) { this.fill -= amt; this.emitAt('dump', { x: p.x, y: bw.y, z: p.z }, amt); }
        }
        if (this.fill < 1e-6) this.fill = 0;
      }
    }
    if (this.held) {
      const p = this.local(0.46, 0);
      this.held.mesh.position.set(p.x, bw.y + 0.05 + this.held.r * 0.3, p.z);
    }

    // nose-over risk: heavy + high + fast/downhill/braking
    const loadF = this.held ? Math.min(1.4, rockMass(this.held.r) / 0.02) : this.fill / CAP;
    const accel = Math.abs(throttle) < 0.05 ? Math.abs(this.v) : 0;   // coasting to a stop pitches you forward
    this.risk = loadF * this.lift * (0.55 + Math.max(0, -this.slope * Math.sign(this.v)) * 2.5 + Math.abs(this.v) * 0.35 + accel * 0.6 + this.gear * 0.15);
    if (!nosed && this.risk > 1) this.noseOver();

    this.hint = this.tipped > 0 ? 'NOSED OVER! Keep heavy loads low when you move'
      : this.risk > 0.7 ? 'Load up high — lower the bucket or slow down!'
      : this.stall > 0 ? 'STALLED! Too much to push in that gear — shift down (Q / LB)'
      : this.load > 1.1 && this.gear > 0 ? 'Bogging down — shift down (Q / LB)'
      : this.fill >= CAP - 1e-4 && !up ? 'Bucket full — lift and hold to dump (Shift / RMB / LT)' : '';
    if (this.gear === 0 && Math.abs(throttle) > 0.5 && this.load < 0.15 && this.lift < 0.5) this.emptyRun += dt; else this.emptyRun = 0;
    if (!this.hint && this.emptyRun > 2.5) this.hint = 'Running empty? Shift up (E / RB)';

    this.pose(dt);
  }

  private noseOver() {
    this.tipped = 1.8; this.v = 0; this.noseDives++;
    const p = this.local(0.75, 0);
    if (this.held) { this.rocks!.drop(this.held, p.x, p.z, 0.8); this.held = null; }
    if (this.fill > 0) { this.pourAt(p.x, p.z, this.fill); this.fill = 0; }
    this.emitAt('stall', this.stackWorld(), 1);
  }

  private rocksAtBucket(): Rock[] {
    if (!this.rocks) return [];
    const s = Math.sin(this.heading), c = Math.cos(this.heading), out: Rock[] = [];
    for (const r of this.rocks.list) {
      if (r.held) continue;
      const dx = r.x - this.pos.x, dz = r.z - this.pos.y;
      const f = dx * s + dz * c, l = dx * c - dz * s;
      if (f - r.r * 0.85 < B_F1 + 0.08 && f > B_F0 && Math.abs(l) < B_W / 2 + r.r * 0.4) out.push(r);
    }
    return out;
  }

  private measurePile(bottom: number) {
    let s = 0;
    this.forCells(B_F0, B_DEP + 0.1, -B_W / 2, B_W / 2, k => { s += Math.max(0, this.t.h[k] - bottom); });
    return Math.max(0, s * this.t.cell * this.t.cell - (CAP - this.fill) * 0.5);
  }

  /** cut what's above the lip: into the bucket until it's full, then shoved ahead like a blade */
  private scoopAndPush(bottom: number) {
    const h = this.t.h, A = this.t.cell * this.t.cell;
    const ahead: number[] = [];
    this.forCells(B_F1, B_DEP, -B_W / 2, B_W / 2, k => ahead.push(k));
    if (!ahead.length) return;
    let carry = 0;
    this.forCells(B_F0, B_F1, -B_W / 2, B_W / 2, k => {
      const ex = h[k] - bottom;
      if (ex > 0) { h[k] -= ex; carry += ex; }
    });
    if (carry <= 0) return;
    const room = this.held ? 0 : Math.max(0, CAP - this.fill);
    const into = Math.min(room, carry * A);
    this.fill += into;
    carry -= into / A;
    const lip = this.local(0.6, (Math.random() - 0.5) * B_W);
    this.emitAt('cut', { x: lip.x, y: bottom + 0.1, z: lip.z }, carry + into / A);
    if (carry <= 0) return;
    let tallest = 0;
    for (const k of ahead) tallest = Math.max(tallest, h[k]);
    const top = Math.max(bottom + 0.26, tallest);
    let roomA = 0;
    for (const k of ahead) roomA += Math.max(0, top - h[k]);
    const f = roomA > 0 ? Math.min(1, carry / roomA) : 0;
    for (const k of ahead) h[k] += Math.max(0, top - h[k]) * f;
    const rest = carry - roomA * f;
    if (rest > 1e-6) { // nowhere to go: stays at the lip
      const strip: number[] = [];
      this.forCells(B_F0, B_F1, -B_W / 2, B_W / 2, k => strip.push(k));
      for (const k of strip) h[k] += rest / strip.length;
    }
  }

  private pourAt(x: number, z: number, vol: number, r = 0.22): boolean {
    const t = this.t, A = t.cell * t.cell;
    const cells: [number, number][] = [];
    let ws = 0;
    for (let j = Math.floor(t.gi(z - r)); j <= Math.ceil(t.gi(z + r)); j++)
      for (let i = Math.floor(t.gi(x - r)); i <= Math.ceil(t.gi(x + r)); i++) {
        if (!t.inBounds(i, j)) continue;
        const k = t.idx(i, j), d = Math.hypot(t.wx(i) - x, t.wz(j) - z);
        if (d < r && !t.solid[k]) { const w = 1 - d / r * 0.7; cells.push([k, w]); ws += w; }
      }
    if (!cells.length) {
      // dumped onto the top of a wall: it spills off both sides — mostly forward
      if (r < 0.5) { const f = this.fwd(); return this.pourAt(x + f.x * 0.2, z + f.y * 0.2, vol, r + 0.15); }
      return false;
    }
    for (const [k, w] of cells) t.h[k] += (vol * w) / ws / A;
    return true;
  }

  private pose(dt: number) {
    this.poseMesh(dt, 0.8);
    // nose-over: pitch onto the bucket, then rock back
    const wantNose = this.tipped > 0.4 ? 0.42 : 0;
    this.nose += (wantNose - this.nose) * Math.min(1, dt * (wantNose > this.nose ? 12 : 4));
    this.body.rotation.x += this.nose;
    // arms swing from ~-0.25 (bucket on the ground) up to ~-1.15 rad
    this.arms.rotation.x = 0.25 - this.lift * 1.3;
    this.bucketG.rotation.x = -this.arms.rotation.x - this.curl * 0.9 + 0.1;
    this.load3d.visible = this.fill > 1e-4;
    this.load3d.scale.y = Math.max(0.1, this.fill / CAP);
    for (const w of this.wheels) w.rotation.x = this.odo / 0.13;
  }
}
