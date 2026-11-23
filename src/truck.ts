import * as THREE from 'three';
import { Terrain } from './terrain';
import { Frame } from './input';
import { Tracked, Gear, Cam, clamp } from './machine';
import type { Rock } from './rocks';

// Dump truck: fast on the flat, can't push sand. The excavator fills the bed; hold Lift to tip it out the back.
// Gears: 1st is low range (climbs ramps fully loaded), 3rd is highway speed but a loaded truck lugs and stalls uphill.
export const TRUCK_GEARS: Gear[] = [
  { name: '1', speed: 0.9, climb: 0.8, turn: 1.9, desc: 'low range — climbs loaded' },
  { name: '2', speed: 1.9, climb: 0.55, turn: 1.7, desc: 'balanced' },
  { name: '3', speed: 3.4, climb: 0.38, turn: 1.4, desc: 'fast empty, lugs loaded' },
];

const ROCK_VOL = 0.05;   // bed space one rock takes
const TIP_MAX = 0.95;

export class Truck extends Tracked {
  readonly kind: 'truck' | 'wagon';
  title: string;
  readonly baseName: string;
  readonly icon: string;
  // bed geometry (local): front/back, half width, floor height, capacity
  readonly bf0: number; readonly bf1: number; readonly bhw: number; readonly by: number; readonly cap: number;
  readonly gears = TRUCK_GEARS;
  readonly meterLabel = 'BED';
  fill = 0;
  tip = 0;
  dumped = 0;           // total volume tipped out (for patches)
  bedRocks: Rock[] = [];
  private rockCool = 0;
  private lug = 0;
  private hornCool = 0;
  private prevTip = 0;
  private bed = new THREE.Group();
  private load3d!: THREE.Mesh;

  constructor(t: Terrain, variant: 'truck' | 'wagon' = 'truck') {
    super(t);
    this.kind = variant;
    if (variant === 'wagon') {
      // little hauler: a tub on four wheels with a pull handle; tips out the back like a cart
      this.baseName = 'Wagon'; this.title = 'Toy Wagon'; this.icon = '🛒';
      this.bf0 = -0.42; this.bf1 = 0.38; this.bhw = 0.27; this.by = 0.26; this.cap = 0.08;
      this.exhaust = false;
      this.hull = 0.26;
      this.hitR = 0.3;
      this.footprint = [[0.5, 0.3], [0.5, -0.3], [-0.5, 0.3], [-0.5, -0.3], [0, 0.3], [0, -0.3]];
      this.buildBed(0.16);
      return;
    }
    this.baseName = 'Dump Truck'; this.title = 'Toy Dump Truck'; this.icon = '🚚';
    this.bf0 = -0.72; this.bf1 = 0.22; this.bhw = 0.33; this.by = 0.36; this.cap = 0.15;
    this.hull = 0.3;
    this.footprint = [[0.76, 0.37], [0.76, -0.37], [-0.76, 0.37], [-0.76, -0.37], [0, 0.37], [0, -0.37], [0.4, 0], [-0.4, 0]];
    this.eye.position.set(0, 0.62, 0.58); this.body.add(this.eye);         // defaults; models move these to their cab
    this.eyeLook.position.set(0, 0.3, 1.8); this.body.add(this.eyeLook);
    this.buildBed(0.24);
  }

  protected pivots() { return { body: this.body, bed: this.bed }; }
  protected modelDims() { return { bf0: this.bf0, bf1: this.bf1, bhw: this.bhw, by: this.by, wallH: this.loadH + 0.02 }; }

  private buildBed(wallH: number) {
    // tipping bed pivot, hinged at the back; its look comes from src/models
    this.bed.position.set(0, this.by - 0.05, this.bf0);
    this.body.add(this.bed);
    const L = this.bf1 - this.bf0, HW = this.bhw;
    this.load3d = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 - 0.02, wallH - 0.02, L - 0.06), new THREE.MeshStandardMaterial({ color: 0xd8b67e, flatShading: true }));
    this.load3d.position.set(0, wallH / 2 + 0.02, L / 2);
    this.bed.add(this.load3d);
    this.loadH = wallH - 0.02;
  }
  private loadH = 0.22;

  protected onPlace() { this.fill = 0; this.tip = 0; this.lug = 0; this.dumped = 0; this.climbMul = 1; this.bedRocks = []; }
  /** bed load including rocks, 0..1 */
  protected gradeLoad() { return 1 + 0.6 * this.loadFrac; }
  get loadFrac() { return Math.min(1, (this.fill + this.bedRocks.length * ROCK_VOL) / this.cap); }

  /** a loaded or tipped-up bed is top-heavy */
  protected tipLimits() {
    const top = this.loadFrac * 0.12 + this.tip * 0.25;
    return { roll: 0.52 - top, pitch: 0.66 - top * 0.6 };
  }

  /** height of the bed rim if (x,z) is over the bed, for the excavator's carry height */
  bedTop(x: number, z: number): number | null {
    const { f, l } = this.toLocal(x, z);
    if (f < this.bf0 - 0.1 || f > this.bf1 + 0.1 || Math.abs(l) > this.bhw + 0.1) return null;
    return this.groundY + this.by + 0.3;
  }

  /** excavator dumping over us: take what fits */
  catchLoad(x: number, z: number, y: number, vol: number) {
    const { f, l } = this.toLocal(x, z);
    if (f < this.bf0 || f > this.bf1 || Math.abs(l) > this.bhw || this.tip > 0.15) return 0;
    if (y < this.groundY + this.by) return 0;
    const take = Math.max(0, Math.min(vol, this.cap - this.fill - this.bedRocks.length * ROCK_VOL));
    this.fill += take;
    // heaped full: the rest rolls off the load and spills over the side boards
    const over = vol - take;
    if (over > 1e-7) {
      const side = l >= 0 ? 1 : -1;
      const fc = Math.max(this.bf0 + 0.1, Math.min(this.bf1 - 0.1, f));
      const a = this.local(fc, side * (this.bhw + 0.22)), b = this.local(fc, -side * (this.bhw + 0.22));
      const okA = this.spread(a.x, a.z, 0.2, over * 0.7), okB = this.spread(b.x, b.z, 0.2, over * 0.3);
      if (okA || okB) this.emitAt('tip', { x: a.x, y: this.groundY + this.by + 0.2, z: a.z }, over);
      this.spilled += over;
    }
    return vol;
  }
  /** sand that's gone over the side because the bed was full */
  spilled = 0;

  /** excavator swinging a rock over the bed */
  catchRock(x: number, z: number, y: number, rock: Rock) {
    const { f, l } = this.toLocal(x, z);
    if (f < this.bf0 || f > this.bf1 || Math.abs(l) > this.bhw || this.tip > 0.15 || y < this.groundY + this.by) return false;
    if (this.fill + (this.bedRocks.length + 1) * ROCK_VOL > this.cap + 1e-6) return false;
    this.bedRocks.push(rock);
    this.bed.attach(rock.mesh);
    const n = this.bedRocks.length - 1;
    rock.mesh.position.set(((n % 2) - 0.5) * 0.3, 0.12 + Math.floor(n / 2) * 0.15, 0.25 + (n % 3) * 0.2);
    return true;
  }

  private toLocal(x: number, z: number) {
    const dx = x - this.pos.x, dz = z - this.pos.y, s = Math.sin(this.heading), c = Math.cos(this.heading);
    return { f: dx * s + dz * c, l: dx * c - dz * s };
  }

  update(dt: number, inp: Frame, cam: Cam, swamped: boolean) {
    this.handleGears(inp, swamped);
    const loadF = this.loadFrac;
    this.climbMul = 1 - 0.45 * loadF;
    const throttle = this.steer(dt, inp, cam, swamped);

    // a loaded truck in a tall gear bogs down on any upslope
    const uphill = Math.max(0, this.slope * Math.sign(this.v || throttle));
    const strain = loadF * (this.gear / 2) * (0.4 + uphill * 4);
    if (this.gear > 0 && Math.abs(throttle) > 0 && strain > 0.9) this.lug += dt; else this.lug = Math.max(0, this.lug - dt * 2);
    if (this.lug > 1.0) { this.stall = 1.6; this.lug = 0; this.stalls++; this.v = 0; this.emitAt('stall', this.stackWorld(), 1); }
    // (the slope itself is grade resistance, in drive(): heavier the fuller the bed)
    const factor = 1 - 0.35 * loadF * (this.gear / 2);
    this.drive(dt, throttle, Math.max(0.2, factor));
    this.follow(dt);

    // tip the bed with Lift; sand pours out the back once it's steep enough
    const wantTip = inp.raise && !swamped ? TIP_MAX : 0;
    this.tip += clamp(wantTip - this.tip, -1.6 * dt, 1.0 * dt);
    if (this.tip > 0.4 && this.fill > 0) {
      const flow = Math.min(this.fill, this.cap * 0.9 * dt * (this.tip - 0.35));
      const back = this.local(-0.98, 0);
      if (this.spread(back.x, back.z, 0.3, flow)) {
        this.fill -= flow; this.dumped += flow;
        if (Math.random() < 0.6) this.emitAt('tip', { x: back.x, y: this.groundY + 0.35, z: back.z }, flow);
      }
    }
    if (this.fill < 1e-6) this.fill = 0;
    // rocks tumble out once the bed is steep
    this.rockCool -= dt;
    if (this.tip > 0.6 && this.bedRocks.length && this.rockCool <= 0 && this.rocks) {
      const rock = this.bedRocks[this.bedRocks.length - 1];
      const back = this.local(-1.05 - rock.r, (Math.random() - 0.5) * 0.3);
      this.rocks.group.attach(rock.mesh);
      if (this.rocks.drop(rock, back.x, back.z, 1.0)) {
        this.bedRocks.pop(); this.rockCool = 0.35;
        this.emitAt('tip', { x: back.x, y: this.groundY + 0.3, z: back.z }, 0.01);
      } else { this.bed.attach(rock.mesh); this.rockCool = 0.5; }
    }

    // horn on the action button — a truck has nothing to dig with
    this.hornCool -= dt;
    if (inp.cut && this.hornCool <= 0 && !swamped) { this.hornCool = 0.6; this.emitAt('horn', this.stackWorld(), 1); }

    this.meter = this.loadFrac;
    this.hint = this.stall > 0 ? 'STALLED! Loaded truck, tall gear — shift down for hills (Q / LB)'
      : this.lug > 0.3 ? 'Loaded and lugging — shift down! (Q / LB)'
      : this.loadFrac >= 0.999 && this.tip < 0.1 ? 'Full! Back it up to the drop and tip it (Shift / RMB / LT)'
      : '';
    if (this.gear === 0 && Math.abs(throttle) > 0.5 && this.fill === 0) this.emptyRun += dt; else this.emptyRun = 0;
    if (!this.hint && this.emptyRun > 2.5) this.hint = 'Running empty? Shift up (E / RB)';

    this.poseMesh(dt, 0.7);
    this.bed.rotation.x = -this.tip;
    this.setCtl('tip', dt > 0 ? -(this.tip - this.prevTip) / dt : 0); this.prevTip = this.tip;   // pull back to raise
    this.load3d.visible = this.fill > 1e-4;
    this.load3d.scale.y = Math.max(0.05, this.fill / this.cap);
    this.load3d.position.y = 0.02 + this.loadH / 2 * this.load3d.scale.y;
    for (const w of this.wheels) w.rotation.x = this.odo / 0.17;
  }

  /** pour sand on the ground around (x,z), skipping walls; false if there's nowhere to put it */
  private spread(x: number, z: number, r: number, vol: number) {
    const t = this.t, A = t.cell * t.cell;
    const cells: [number, number][] = [];
    let ws = 0;
    for (let j = Math.floor(t.gi(z - r)); j <= Math.ceil(t.gi(z + r)); j++)
      for (let i = Math.floor(t.gi(x - r)); i <= Math.ceil(t.gi(x + r)); i++) {
        if (!t.inBounds(i, j)) continue;
        const k = t.idx(i, j), d = Math.hypot(t.wx(i) - x, t.wz(j) - z);
        if (d < r && !t.solid[k]) { const w = 1 - d / r * 0.7; cells.push([k, w]); ws += w; }
      }
    if (!cells.length) return false;
    for (const [k, w] of cells) t.h[k] += (vol * w) / ws / A;
    return true;
  }
}
