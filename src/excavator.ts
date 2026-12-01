import * as THREE from 'three';
import { Terrain } from './terrain';
import { Frame } from './input';
import { Tracked, Gear, Cam, wrap, clamp, upgrades } from './machine';
import { Rock, ROCK_LIFT_MAX } from './rocks';

// Excavator: the tracks drive like the dozer; the house swings to the aim point and the arm reaches for it.
// Gears trade hydraulic power (dig rate) for travel speed: dig in 1st, travel in 3rd.
interface ExGear extends Gear { dig: number }
export const EX_GEARS: ExGear[] = [
  { name: '1', speed: 0.5, climb: 0.8, turn: 1.6, dig: 0.4, desc: 'full hydraulics, crawl' },
  { name: '2', speed: 1.2, climb: 0.6, turn: 1.9, dig: 0.2, desc: 'balanced' },
  { name: '3', speed: 2.4, climb: 0.45, turn: 2.2, dig: 0.07, desc: 'travel fast, weak dig' },
];

const CAP = 0.03;               // bucket volume
const R_MIN = 0.6, R_MAX = 1.9; // reach from machine centre
const SLEW = 1.35;              // rad/s
const DIG_R = 0.2;              // bucket footprint radius
// the bucket is over the aim ring (close enough to scoop or dump there): swing within this, reach within this
const ON_YAW = 0.1, ON_REACH = 0.15;
const ON_SLACK = 1.6;           // once it's there it can trail a dragged ring by a bit more without lifting
const PIVOT = new THREE.Vector3(0, 0.42, 0.2);
const L1 = 1.0, L2 = 0.85;

export class Excavator extends Tracked {
  readonly kind = 'excavator';
  /** bucket volume, with the shop's big bucket */
  private get cap() { return CAP * upgrades.bucket; }
  title = 'Toy Excavator';
  readonly baseName = 'Excavator';
  readonly icon = '🦾';
  readonly gears = EX_GEARS;
  readonly meterLabel = 'BUCKET';
  houseYaw = 0;     // world yaw of the upper house
  private slewV = 0;
  /** something that can catch a dump (a truck bed): returns volume accepted */
  catcher: ((x: number, z: number, y: number, vol: number) => number) | null = null;
  spilled = 0;
  held: Rock | null = null;
  /** a truck bed that will take a rock: returns true if it did */
  rockCatcher: ((x: number, z: number, y: number, rock: Rock) => boolean) | null = null;
  reach = 1.0;
  bucket = new THREE.Vector3();  // world position of the bucket
  fill = 0;
  digging = false;
  dumping = false;
  inReach = true;
  /** the bucket has swung over to the aim ring: scooping and dumping wait for it, so they happen at the ring */
  onTarget = false;
  private waitT = 0;   // seconds a button has been held while the arm is still swinging over
  private curl = 0;
  private house = new THREE.Group();
  private boomPivot = new THREE.Group();
  private stickPivot = new THREE.Group();
  private bucketPivot = new THREE.Group();
  private load3d: THREE.Mesh;

  constructor(t: Terrain, private solidTop: (x: number, z: number) => number | null) {
    super(t);
    this.hull = 0.34;
    this.footprint = [[0.45, 0.4], [0.45, -0.4], [-0.45, 0.4], [-0.45, -0.4], [0, 0.4], [0, -0.4]];
    // visuals come from src/models; these are the gameplay pivots the IK drives
    this.house.position.y = 0.2;
    this.body.add(this.house);
    this.eye.position.set(0.17, 0.46, 0.24); this.house.add(this.eye);     // defaults; models move these to their cab
    this.eyeLook.position.set(0.1, 0.18, 1.2); this.house.add(this.eyeLook);
    this.boomPivot.position.copy(PIVOT).setY(PIVOT.y - 0.2);
    this.house.add(this.boomPivot);
    this.stickPivot.position.z = L1;
    this.boomPivot.add(this.stickPivot);
    this.bucketPivot.position.z = L2;
    this.stickPivot.add(this.bucketPivot);
    this.load3d = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.12, 0.17), new THREE.MeshStandardMaterial({ color: 0xd8b67e, flatShading: true }));
    this.load3d.position.set(-0.05, -0.06, -0.02);
    this.bucketPivot.add(this.load3d);
  }

  protected pivots() { return { body: this.body, house: this.house, boom: this.boomPivot, stick: this.stickPivot, bucket: this.bucketPivot }; }
  protected modelDims() { return { L1, L2 }; }
  /** arm out and a loaded bucket raise the centre of mass: less lean before it goes */
  protected tipLimits() {
    const out = Math.max(0, this.reach - 1.0) * 0.12 + (this.fill / this.cap) * 0.06 + (this.held ? 0.08 : 0);
    return { roll: 0.58 - out, pitch: 0.66 - out };
  }
  protected onRolled() {
    if (this.held && this.rocks) { this.rocks.drop(this.held, this.bucket.x, this.bucket.z, 1); this.held = null; }
    this.fill = 0;
  }

  protected cabFacesBack() { return Math.abs(wrap(this.houseYaw - this.heading)) > Math.PI / 2; }

  protected onPlace() {
    this.held = null;
    this.houseYaw = this.heading;
    this.reach = 1.0;
    this.fill = 0;
    this.onTarget = false; this.waitT = 0;
    this.bucket.set(this.pos.x + Math.sin(this.heading) * this.reach, this.groundY + 0.5, this.pos.y + Math.cos(this.heading) * this.reach);
  }

  private surfaceAt(x: number, z: number) {
    const top = this.solidTop(x, z);
    return top ?? this.t.heightAt(x, z);
  }

  update(dt: number, inp: Frame, cam: Cam, swamped: boolean, aim: THREE.Vector3 | null) {
    this.handleGears(inp, swamped);
    const g = this.gears[this.gear];
    const throttle = this.steer(dt, inp, cam, swamped);
    this.drive(dt, throttle, 1);
    this.follow(dt);

    // swing + reach toward the aim point
    if (aim && !swamped) {
      const dx = aim.x - this.pos.x, dz = aim.z - this.pos.y;
      const want = Math.atan2(dx, dz);
      const diff = wrap(want - this.houseYaw);
      // heavy house: ramps up to swing speed and eases in, rather than snapping
      const wantV = clamp(diff * 3, -SLEW, SLEW);
      this.slewV += clamp(wantV - this.slewV, -4 * dt, 4 * dt);
      this.houseYaw = wrap(this.houseYaw + this.slewV * dt);
      const dist = Math.hypot(dx, dz);
      this.inReach = dist >= R_MIN - 0.05 && dist <= R_MAX + 0.05;
      const r = clamp(dist, R_MIN, R_MAX);
      this.reach += clamp(r - this.reach, -1.3 * dt, 1.3 * dt);
      const s = this.onTarget ? ON_SLACK : 1;
      this.onTarget = Math.abs(wrap(want - this.houseYaw)) < ON_YAW * s && Math.abs(r - this.reach) < ON_REACH * s;
    } else this.onTarget = false;   // (parked, or swamped: nothing to dig with anyway)
    const bx = this.pos.x + Math.sin(this.houseYaw) * this.reach;
    const bz = this.pos.y + Math.cos(this.houseYaw) * this.reach;
    const surf = this.surfaceAt(bx, bz);
    const overWall = this.solidTop(bx, bz) !== null;

    // a rock under the bucket? small ones can be grabbed
    const rockHere = this.rocks?.nearest(bx, bz, 0.05) ?? null;
    // (nothing happens mid-swing: the bucket stays up until it's over the ring, then a held button scoops / dumps)
    const ready = this.onTarget && !swamped;
    const grabbing = inp.cut && ready && this.fill === 0 && !this.held && rockHere !== null && rockHere.r <= ROCK_LIFT_MAX;
    this.digging = inp.cut && ready && this.fill < this.cap && !overWall;
    this.dumping = inp.raise && ready && this.fill > 0;
    const waiting = !swamped && !this.onTarget && ((inp.cut && this.fill < this.cap) || (inp.raise && this.fill > 0));
    this.waitT = waiting ? this.waitT + dt : 0;
    const carryY = Math.max(surf + 0.35, this.groundY + 0.55) + (this.held ? this.held.r : 0);
    const wantY = grabbing ? surf - 0.02 : this.digging ? surf - 0.03 : carryY;
    const by = this.bucket.y + clamp(wantY - this.bucket.y, -1.0 * dt, 1.0 * dt);
    this.bucket.set(bx, by, bz);

    // dig: scoop sand from under the bucket while it's down in the dirt
    this.hint = '';
    if (grabbing && rockHere && by <= surf + 0.04) {
      this.rocks!.lift(rockHere);
      this.held = rockHere; this.fill = this.cap;
      this.emitAt('dig', { x: bx, y: surf, z: bz }, 0.002);
    }
    if (inp.cut && this.onTarget && rockHere && rockHere.r > ROCK_LIFT_MAX) this.hint = 'Too heavy for the bucket — shove it with the dozer in 1st';
    if (this.held) {
      this.held.mesh.position.set(bx, by - 0.08, bz);
      if (this.dumping) {
        const rock = this.held;
        const caught = this.rockCatcher ? this.rockCatcher(bx, bz, by, rock) : false;
        if (caught || this.rocks!.drop(rock, bx, bz, 0.4)) {
          this.held = null; this.fill = 0;
          this.emitAt('tip', { x: bx, y: by, z: bz }, 0.01);
        } else this.hint = 'No room to set the rock down here';
      }
    }
    if (this.digging && by <= surf + 0.05) {
      const take = this.scoop(bx, bz, g.dig * dt, this.cap - this.fill);
      this.fill += take;
      if (take > 0) this.emitAt('dig', { x: bx, y: surf, z: bz }, take);
      this.rpm = Math.min(1, this.rpm + dt * 2);
      if (this.gear > 0) this.hint = 'Weak hydraulics in this gear — shift down to dig (Q / LB)';
    }
    if (this.dumping && !this.held) {
      const amt = Math.min(this.fill, 0.09 * dt);
      const caught = this.catcher ? this.catcher(bx, bz, by, amt) : 0;
      if (caught > 0) { this.fill -= caught; this.emitAt('dump', { x: bx, y: by, z: bz }, -caught); }
      else if (this.drop(bx, bz, amt)) { this.fill -= amt; this.emitAt('dump', { x: bx, y: by, z: bz }, amt); }
      if (this.fill < 1e-5) this.fill = 0;
    }
    if (this.waitT > 0.15) this.hint = 'Swinging over…';
    if (this.fill > 0 && !this.held && Math.abs(this.v) > 0.7 && !this.dumping) {
      const slop = Math.min(this.fill, (Math.abs(this.v) - 0.7) * 0.02 * dt);
      if (this.drop(bx, bz, slop)) { this.fill -= slop; this.spilled += slop; if (Math.random() < 0.3) this.emitAt('dump', { x: bx, y: by, z: bz }, slop); }
      this.hint = 'Sand is slopping out of the bucket — slow down, or load a truck';
    }
    if (inp.cut && this.fill >= this.cap) this.hint = 'Bucket full — swing and dump (Shift / RMB / LT)';
    if (inp.cut && this.onTarget && overWall && !rockHere && !this.held) this.hint = "Can't dig through a wall";
    if (this.gear === 0 && Math.abs(throttle) > 0.5) this.emptyRun += dt; else this.emptyRun = 0;
    if (this.emptyRun > 2.5) this.hint = 'Long drive? Shift up to travel (E / RB)';

    this.meter = this.fill / this.cap;
    this.curl += ((this.dumping ? -1.1 : this.digging ? 0.2 : 0.75) - this.curl) * Math.min(1, dt * 6);
    this.pose(dt);
  }

  /** remove up to `rate` depth (at the centre) from cells under the bucket; returns volume taken */
  private scoop(x: number, z: number, rate: number, room: number) {
    const t = this.t, h = t.h, A = t.cell * t.cell;
    const floor = Math.max(0, this.groundY - 1.0);
    const cells: [number, number][] = [];
    this.around(x, z, DIG_R, (k, w) => cells.push([k, w]));
    let want = 0;
    for (const [k, w] of cells) want += Math.max(0, Math.min(h[k] - floor, rate * w)) * A;
    if (want <= 0) return 0;
    const s = Math.min(1, room / want);
    let got = 0;
    for (const [k, w] of cells) {
      const d = Math.max(0, Math.min(h[k] - floor, rate * w)) * s;
      h[k] -= d; got += d * A;
    }
    return got;
  }

  private drop(x: number, z: number, vol: number) {
    const t = this.t, A = t.cell * t.cell;
    const cells: [number, number][] = [];
    let wsum = 0;
    this.around(x, z, 0.16, (k, w) => { cells.push([k, w]); wsum += w; });
    if (!cells.length) this.around(x, z, 0.3, (k, w) => { cells.push([k, w]); wsum += w; });
    if (!cells.length) return false;
    for (const [k, w] of cells) t.h[k] += (vol * w) / wsum / A;
    return true;
  }

  private around(x: number, z: number, r: number, cb: (k: number, w: number) => void) {
    const t = this.t;
    const i0 = Math.max(0, Math.floor(t.gi(x - r))), i1 = Math.min(t.n - 1, Math.ceil(t.gi(x + r)));
    const j0 = Math.max(0, Math.floor(t.gi(z - r))), j1 = Math.min(t.n - 1, Math.ceil(t.gi(z + r)));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(t.wx(i) - x, t.wz(j) - z);
      const k = t.idx(i, j);
      if (d < r && !t.solid[k]) cb(k, 1 - d / r * 0.6);
    }
  }

  private ctlPrev = { reach: 1, y: 0, curl: 0 };
  private pose(dt: number) {
    this.poseMesh(dt, 0.6);
    this.house.rotation.y = this.houseYaw - this.heading;
    // two-link IK in the house's vertical plane
    const dx = this.reach - PIVOT.z;
    const dy = this.bucket.y + 0.12 - (this.groundY + PIVOT.y);
    const d = clamp(Math.hypot(dx, dy), 0.3, L1 + L2 - 0.001);
    const a = Math.atan2(dy, dx);
    const s = a + Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    const ex = L1 * Math.cos(s), ey = L1 * Math.sin(s);
    const s2 = Math.atan2(d * Math.sin(a) - ey, d * Math.cos(a) - ex);
    this.boomPivot.rotation.x = -s;
    this.stickPivot.rotation.x = -(s2 - s);
    // backhoe bucket: teeth face the cab, it digs by curling in and dumps by swinging out
    this.bucketPivot.rotation.x = s2 + this.curl;
    // ISO joysticks: left = stick (fwd/back) + swing, right = boom (forward lowers) + bucket
    const inv = dt > 0 ? 1 / dt : 0;
    this.setCtl('swing', this.slewV / SLEW);
    this.setCtl('stick', (this.reach - this.ctlPrev.reach) * inv / 1.2);
    this.setCtl('boom', -(this.bucket.y - this.ctlPrev.y) * inv / 1.2);
    this.setCtl('bucket', (this.curl - this.ctlPrev.curl) * inv / 2);
    this.ctlPrev = { reach: this.reach, y: this.bucket.y, curl: this.curl };
    const f = this.fill / this.cap;
    this.load3d.visible = f > 0.02 && !this.held;
    this.load3d.scale.set(1, Math.max(0.05, f), 1);
  }
}
