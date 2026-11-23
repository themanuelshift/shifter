import * as THREE from 'three';
import { Terrain } from './terrain';
import { Frame } from './input';
import type { Rocks } from './rocks';
import type { TierId } from './themes';
import { mat } from './models/kit';
import { buildModel, loadGlbParts, Dims, Parts, PartName } from './models';

export { mat };

export interface Gear { name: string; speed: number; climb: number; turn: number; desc: string }

export interface Cam { fwd: THREE.Vector2; right: THREE.Vector2 }

/** things that happened this frame, for particles / sound / shake (drained by main) */
export interface FxEvent { type: 'cut' | 'shift' | 'stall' | 'dig' | 'dump' | 'horn' | 'tip' | 'roll'; x: number; y: number; z: number; a: number; dx: number; dz: number }

/** what the machines can feel of the world beyond the sand: water depth (the game sets this while a flood is on) */
export const world = { waterDepth: (_x: number, _z: number) => 0 };

/** gear bought in the shop (see career.ts): multipliers every machine reads; all 1 = stock */
export const upgrades = { speed: 1, blade: 1, bucket: 1, grip: 1 };

/** Shared tracked-vehicle behaviour: gears, tank/screen steering, terrain following, burial. */
export abstract class Tracked {
  abstract readonly kind: 'dozer' | 'excavator' | 'truck' | 'wagon' | 'skid';
  /** has an exhaust stack (the wagon doesn't) */
  exhaust = true;
  abstract title: string;
  abstract readonly baseName: string;
  /** extra detail shown on full-size machines */
  readonly realBits = new THREE.Group();
  abstract readonly icon: string;
  abstract readonly gears: Gear[];
  abstract readonly meterLabel: string;
  pos = new THREE.Vector2();
  heading = 0;
  v = 0;
  gear = 0;
  groundY = 0;
  slope = 0;
  burial = 0;
  blocked = false;
  rpm = 0;
  stall = 0;            // seconds left of a stalled engine
  stalls = 0;
  emptyRun = 0;         // seconds crawling around in 1st with nothing to do (for the shift-up hint)
  meter = 0;            // 0..1+ for the HUD (dozer: load, excavator: bucket fill)
  hint = '';            // contextual coaching line
  gearsUsed = new Set<number>();
  fx: FxEvent[] = [];
  /** exhaust stack tip */
  readonly stack = new THREE.Object3D();
  /** distance travelled (for track-mark stamping) */
  odo = 0;
  private prevV = 0;
  private lurch = 0;
  private squash = 0;
  readonly mesh = new THREE.Group();
  protected body = new THREE.Group();
  protected hull = 0.32;
  /** multiplies the gear's climb limit (a loaded truck climbs worse) */
  protected climbMul = 1;
  /** grade resistance: speed lost per unit of slope driving uphill, and gained going down, whichever way the
   *  machine faces (a real site's grade factor; tools/realism.ts checks it) */
  protected gradeK = 0.8;
  /** a full machine feels the slope more: haulers and loaders scale the grade by how loaded they are */
  protected gradeLoad() { return 1; }
  /** depth of water under the machine: wading drags it down, up to about a third of its speed near hull depth */
  wading = 0;
  /** other machines on the job, for collisions */
  others: () => Tracked[] = () => [];
  rocks: Rocks | null = null;
  /** radius of the two bump circles */
  protected hitR = 0.42;
  protected footprint: number[][] = [[0.5, 0.4], [0.5, -0.4], [-0.5, 0.35], [-0.5, -0.35], [0, 0.36], [0, -0.36]];

  constructor(protected t: Terrain) {
    this.mesh.add(this.body);
    this.body.add(this.realBits);
    this.realBits.visible = false;
    this.body.add(this.stack);
    this.stack.position.set(0, 0.5, 0);
  }

  // ---- per-tier visual model (see src/models) ----
  tier: TierId | null = null;
  /** spinning wheel nodes of the mounted model (`wheel_*`) */
  protected wheels: THREE.Object3D[] = [];
  /** gameplay pivots that model parts mount on */
  protected pivots(): Partial<Record<PartName, THREE.Object3D>> { return { body: this.body }; }
  /** gameplay dimensions the model must line up with */
  protected abstract modelDims(): Dims[Tracked['kind']];
  private mounted: THREE.Object3D[] = [];
  private built = new Map<TierId, Parts>();

  /** swap the visual model for a tier; gameplay state is untouched */
  setTier(tier: TierId) {
    if (this.tier === tier) return;
    this.tier = tier;
    let parts = this.built.get(tier);
    if (!parts) { parts = buildModel(this.kind, tier, this.modelDims()); this.built.set(tier, parts); }
    this.mount(parts);
    loadGlbParts(this.kind, tier).then(glb => {
      if (!glb) return;
      this.built.set(tier, glb);
      if (this.tier === tier) this.mount(glb);
    });
  }

  /** where the subclass put an anchor before any model claimed it */
  private pivotHomes = new Map<THREE.Object3D, THREE.Vector3>();
  private homes = new Map<THREE.Object3D, { parent: THREE.Object3D; pos: THREE.Vector3 }>();
  private mount(parts: Parts) {
    // anchors the model can claim with an empty of the same name; otherwise they stay where gameplay put them
    const anchors: [string, THREE.Object3D][] = [['stack', this.stack], ['eye', this.eye], ['eyeLook', this.eyeLook]];
    for (const [, a] of anchors) {
      if (!this.homes.has(a)) this.homes.set(a, { parent: a.parent ?? this.body, pos: a.position.clone() });
      const h = this.homes.get(a)!;
      h.parent.add(a); a.position.copy(h.pos);
    }
    for (const o of this.mounted) o.removeFromParent();
    this.mounted = [];
    const piv = this.pivots();
    // a model may draw the machine smaller than its gameplay footprint (body.userData.visualScale, scaled
    // about the ground point at z = visualOriginZ); moving parts and their pivots shrink with it
    const vs: number = parts.body?.userData.visualScale ?? 1, vz: number = parts.body?.userData.visualOriginZ ?? 0;
    for (const [name, pivot] of Object.entries(piv) as [PartName, THREE.Object3D][]) {
      if (name !== 'body' && pivot.parent === this.body) {
        if (!this.pivotHomes.has(pivot)) this.pivotHomes.set(pivot, pivot.position.clone());
        const h = this.pivotHomes.get(pivot)!;
        pivot.position.set(h.x * vs, h.y * vs, vz + (h.z - vz) * vs);
        pivot.scale.setScalar(vs);
      }
      const o = parts[name];
      if (!o) continue;
      if (name === 'body') { o.scale.setScalar(vs); o.position.set(0, 0, vz * (1 - vs)); }
      pivot.add(o);
      this.mounted.push(o);
    }
    this.wheels = [];
    const found = new Map<string, THREE.Object3D>();
    for (const o of this.mounted) o.traverse(c => {
      if (/^wheel/i.test(c.name)) this.wheels.push(c);
      else if (!found.has(c.name)) found.set(c.name, c);
    });
    // operator controls: ctl_<channel> tilts about local X, ctl_<channel>_z sideways, ctl_<channel>_y spins (wheels)
    this.ctlNodes = [];
    for (const o of this.mounted) o.traverse(c => {
      const m = /^ctl_([a-z]+)(?:_([xyz]))?$/.exec(c.name);
      if (m) { const axis = (m[2] ?? 'x') as 'x' | 'y' | 'z'; this.ctlNodes.push({ o: c, ch: m[1], axis, rest: c.rotation[axis] }); }
    });
    for (const [name, a] of anchors) {
      const m = found.get(name);
      if (m) { m.add(a); a.position.set(0, 0, 0); }
    }
  }

  place(x: number, z: number, heading: number) {
    this.pos.set(x, z);
    this.heading = heading;
    this.v = 0;
    this.gear = 0;
    this.gearsUsed = new Set([0]);
    this.stall = 0; this.stalls = 0; this.emptyRun = 0; this.burial = 0; this.meter = 0;
    this.tipLean = 0; this.tipRisk = 0; this.rolled = false; this.rolledAt = 0; this.rollSide = 1;
    this.groundY = this.support(x, z, heading).mid;
    this.onPlace();
  }
  protected onPlace() {}

  // ── stability: drive across too steep a face, or carry weight high, and the machine starts to go over
  /** 0 = planted; climbs while past the limit; at 1 it's gone over */
  tipLean = 0;
  tipRisk = 0;
  rolled = false;
  rolledAt = 0;
  private rollSide = 1;
  private overAngle = 0;
  /** how far it can lean (radians) before it starts to tip; heavier / taller / loaded machines override */
  protected tipLimits(): { roll: number; pitch: number } { return { roll: 0.62, pitch: 0.7 }; }
  /** called when the machine goes over (subclasses drop their load) */
  protected onRolled() {}
  /** the kid picks the toy back up */
  rightItself() { this.rolled = false; this.tipLean = 0; this.overAngle = 0; this.v = 0; }

  abstract update(dt: number, inp: Frame, cam: Cam, swamped: boolean, aim: THREE.Vector3 | null): void;
  /** cells this machine physically blocks from slumping */
  markBlade(mask: Uint8Array) { mask.fill(0); }
  get buriedRatio() { return this.burial / this.hull; }

  protected fwd(h = this.heading) { return new THREE.Vector2(Math.sin(h), Math.cos(h)); }
  protected local(f: number, l: number, x = this.pos.x, z = this.pos.y, h = this.heading) {
    // l = local +x (left when facing +z)
    return { x: x + Math.sin(h) * f + Math.cos(h) * l, z: z + Math.cos(h) * f - Math.sin(h) * l };
  }

  /** Rigid chassis resting on the front and rear halves of the tracks. */
  protected support(x: number, z: number, h: number) {
    // max keeps us perched on a ditch edge; mean keeps slumped crumbs from lifting us
    let F = 0, R = 0, Fm = 0, Rm = 0;
    for (const f of [0.08, 0.24, 0.4]) for (const l of [0.25, -0.25]) {
      const p = this.local(f, l, x, z, h); const a = this.t.heightAt(p.x, p.z); F = Math.max(F, a); Fm += a / 6;
      const q = this.local(-f, l, x, z, h); const b = this.t.heightAt(q.x, q.z); R = Math.max(R, b); Rm += b / 6;
    }
    F = F * 0.4 + Fm * 0.6; R = R * 0.4 + Rm * 0.6;
    return { mid: (F + R) / 2, slope: clamp((F - R) / 0.5, -1.2, 1.2) };
  }

  /** rough body shape for machine-vs-machine bumps: two circles along the heading */
  hits(x: number, z: number) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    for (const f of [-0.33, 0.33]) if (Math.hypot(x - (this.pos.x + s * f), z - (this.pos.y + c * f)) < this.hitR) return true;
    return false;
  }

  protected footprintClear(x: number, z: number, h: number) {
    for (const [f, l] of this.footprint) {
      const p = this.local(f, l, x, z, h);
      if (this.t.isSolidAt(p.x, p.z)) return false;
      for (const o of this.others()) if (o !== this && o.hits(p.x, p.z)) return false;
    }
    return true;
  }

  protected handleGears(inp: Frame, swamped: boolean) {
    if (swamped) return false;
    const before = this.gear;
    if (inp.gearUp && this.gear < this.gears.length - 1) this.gear++;
    if (inp.gearDown && this.gear > 0) this.gear--;
    this.gearsUsed.add(this.gear);
    if (before !== this.gear) {
      this.squash = 1;
      this.emitAt('shift', this.stackWorld(), this.gear > before ? 1 : 0);
    }
    return before !== this.gear;
  }

  /** true when the operator's seat faces the tracks' rear (an excavator swung round) — W should still mean "where I'm looking" */
  protected cabFacesBack() { return false; }
  /** operator's eye, parented to the cab; FPV camera rides here */
  readonly eye = new THREE.Object3D();
  readonly eyeLook = new THREE.Object3D();

  /** steering input → throttle in [-1,1] (also turns the machine) */
  protected steer(dt: number, inp: Frame, cam: Cam, swamped: boolean) {
    const g = this.gears[this.gear];
    const stalled = this.stall > 0;
    this.stall = Math.max(0, this.stall - dt);
    if (stalled || swamped || this.rolled) return 0;
    if (inp.tank) {
      // keyboard tank controls: A/D slew the tracks, W/S throttle
      this.heading = wrap(this.heading + inp.turn * g.turn * dt);
      return inp.throttle * (this.cabFacesBack() ? -1 : 1);
    }
    const mag = Math.hypot(inp.moveX, inp.moveY);
    if (mag <= 0.1) return 0;
    // gamepad: screen-relative steering — turn toward stick, reverse if it points behind us
    const wx = cam.right.x * inp.moveX + cam.fwd.x * inp.moveY;
    const wz = cam.right.y * inp.moveX + cam.fwd.y * inp.moveY;
    const target = Math.atan2(wx, wz);
    let diff = wrap(target - this.heading);
    let dir = 1;
    if (Math.abs(diff) > 2.0) { diff = wrap(target + Math.PI - this.heading); dir = -1; }
    this.heading = wrap(this.heading + clamp(diff, -g.turn * dt, g.turn * dt));
    return mag * dir * Math.max(0, Math.cos(diff) * 1.3 - 0.3);
  }

  /** accelerate toward throttle*speed*factor and move, respecting walls and climb limits */
  protected drive(dt: number, throttle: number, factor: number, onMoved?: () => void, preMove?: (nx: number, nz: number, step: number) => void) {
    const g = this.gears[this.gear];
    this.wading = world.waterDepth(this.pos.x, this.pos.y);
    const wade = 1 - 0.65 * Math.min(1, this.wading / (this.hull * 0.8));
    const grade = throttle === 0 ? 1 : clamp(1 - this.gradeK * this.gradeLoad() * this.slope * Math.sign(throttle), 0.3, 1.6);
    const target = throttle * g.speed * factor * upgrades.speed * wade * grade;
    const accel = throttle === 0 ? 6 : 3.5 - this.gear * 0.6;
    this.v += clamp(target - this.v, -accel * dt * 1.6, accel * dt);
    this.blocked = false;
    if (Math.abs(this.v) > 1e-4) {
      const step = this.v * dt;
      const f = this.fwd();
      const nx = this.pos.x + f.x * step, nz = this.pos.y + f.y * step;
      preMove?.(nx, nz, step);
      this.nudgeRocks(nx, nz, step);
      const front = this.local(Math.sign(step) * 0.5, 0, nx, nz);
      const back = this.local(-Math.sign(step) * 0.5, 0, nx, nz);
      const rise = this.t.heightAt(front.x, front.z) - this.t.heightAt(back.x, back.z);
      const fpOk = this.footprintClear(nx, nz, this.heading);
      if (!fpOk || rise > g.climb * this.climbMul * upgrades.grip) {
        this.blocked = true;
        this.v *= -0.15;
        this.squash = Math.max(this.squash, 0.6);
      } else {
        this.pos.set(nx, nz);
        onMoved?.();
      }
    }
    const want = this.stall > 0 ? 0 : Math.abs(throttle) > 0 ? 0.35 + 0.65 * Math.abs(this.v) / g.speed : 0.12;
    this.rpm += (want - this.rpm) * Math.min(1, dt * 5);
  }

  /** rocks grazing our sides get shouldered out of the way (huge ones don't budge) */
  protected nudgeRocks(nx: number, nz: number, step: number) {
    if (!this.rocks) return;
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    let halfL = 0, halfW = 0;
    for (const [f, l] of this.footprint) { halfL = Math.max(halfL, Math.abs(f)); halfW = Math.max(halfW, Math.abs(l)); }
    for (const r of this.rocks.list) {
      if (r.held || r.r > 0.36) continue;              // boulders don't get shouldered aside: they stop you
      const dx = r.x - nx, dz = r.z - nz;
      const f = dx * s + dz * c, l = dx * c - dz * s, rr = r.r * 0.85 + 0.03;
      const overF = halfL + rr - Math.abs(f), overL = halfW + rr - Math.abs(l);
      if (overF <= 0 || overL <= 0) continue;
      // heavier rocks give way less; nothing moves further than we just did
      const give = r.r < 0.25 ? 1 : r.r < 0.31 ? 0.6 : 0.35;
      const maxMove = Math.abs(step) * give + 0.004;
      let mf = 0, ml = 0;
      if (overL < overF) ml = Math.sign(l || 1) * Math.min(overL, maxMove);   // glancing: ease it sideways
      else mf = Math.sign(f) * Math.min(overF, maxMove);                     // head-on: shove it along
      this.rocks.move(r, r.x + s * mf + c * ml, r.z + c * mf - s * ml);
    }
  }

  /** ground following. Sand landing on a parked machine buries it. */
  protected follow(dt: number) {
    const sup = this.support(this.pos.x, this.pos.y, this.heading);
    this.slope += (sup.slope - this.slope) * Math.min(1, dt * 10);
    const climbRate = 0.04 + Math.abs(this.v) * 1.2;
    if (sup.mid < this.groundY) this.groundY += (sup.mid - this.groundY) * Math.min(1, dt * 12);
    else this.groundY += Math.min(sup.mid - this.groundY, climbRate * dt);
    this.burial = Math.max(0, sup.mid - this.groundY);
  }

  emitAt(type: FxEvent['type'], p: { x: number; y: number; z: number }, a: number) {
    const f = this.fwd();
    this.fx.push({ type, x: p.x, y: p.y, z: p.z, a, dx: f.x, dz: f.y });
  }
  stackWorld() { this.mesh.updateMatrixWorld(); return this.stack.getWorldPosition(new THREE.Vector3()); }

  protected poseMesh(dt: number, shakeMul = 1) {
    const lf = this.local(0, 0.3), rt = this.local(0, -0.3);
    const pitch = Math.atan(this.slope);
    const roll = Math.atan2(this.t.heightAt(lf.x, lf.z) - this.t.heightAt(rt.x, rt.z), 0.6);
    this.mesh.position.set(this.pos.x, this.groundY, this.pos.y);
    this.mesh.rotation.order = 'YXZ';
    this.mesh.rotation.y = this.heading;
    const k = Math.min(1, dt * 8);
    // lurch: nose lifts when accelerating, dips when braking; springy
    const acc = dt > 0 ? (this.v - this.prevV) / dt : 0;
    this.prevV = this.v;
    this.lurch += (clamp(acc * 0.035, -0.12, 0.12) - this.lurch) * Math.min(1, dt * 6);
    // tipping: past the limit the lean builds; ease off and it settles back. Turning hard on a slope helps it over.
    const lim = this.tipLimits();
    const turnKick = Math.abs(this.v) * 0.04;
    this.tipRisk = Math.max(Math.abs(roll) / lim.roll, Math.abs(pitch) / lim.pitch) + turnKick;
    if (!this.rolled) {
      if (this.tipRisk > 1) this.tipLean += (this.tipRisk - 1) * dt * 4 + dt * 0.4;
      else this.tipLean = Math.max(0, this.tipLean - dt * 1.5);
      if (Math.abs(roll) / lim.roll >= Math.abs(pitch) / lim.pitch) this.rollSide = roll >= 0 ? 1 : -1;
      if (this.tipLean >= 1) {
        this.rolled = true; this.v = 0; this.rolledAt = performance.now();
        this.emitAt('roll', { x: this.pos.x, y: this.groundY + 0.3, z: this.pos.y }, 1);
        this.onRolled();
      }
    }
    // lean visibly toward the drop while it's going; flop right over once it's gone
    const want = this.rolled ? 1.65 : this.tipLean * 0.25;
    this.overAngle += (want - this.overAngle) * Math.min(1, dt * (this.rolled ? 3 : 10));
    this.body.rotation.x += (-pitch - this.lurch - this.body.rotation.x) * k;
    this.body.rotation.z += (roll + this.rollSide * this.overAngle - this.body.rotation.z) * k * (this.rolled ? 2 : 1);
    this.body.position.y = (Math.random() - 0.5) * this.rpm * 0.006 * shakeMul;
    // squash & stretch pop on gear change
    this.squash = Math.max(0, this.squash - dt * 4);
    const sq = Math.sin(this.squash * Math.PI) * 0.07;
    this.body.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
    this.odo += Math.abs(this.v) * dt;
    // what the operator's hands are doing, for the cab controls
    const g = this.gears[this.gear];
    const turn = dt > 0 ? wrap(this.heading - this.prevHeading) / dt / g.turn : 0;
    this.prevHeading = this.heading;
    const drive = this.v / g.speed;
    this.setCtl('drive', drive); this.setCtl('turn', turn);
    this.setCtl('left', drive - turn); this.setCtl('right', drive + turn);
    this.applyControls(dt);
  }

  // ---- animated cab controls ----
  private ctlNodes: { o: THREE.Object3D; ch: string; axis: 'x' | 'y' | 'z'; rest: number }[] = [];
  private ctlTarget: Record<string, number> = {};
  private ctlVal: Record<string, number> = {};
  private prevHeading = 0;
  /** set a control channel, -1..1 (forward / left positive) */
  protected setCtl(ch: string, v: number) { this.ctlTarget[ch] = clamp(v, -1, 1); }
  private applyControls(dt: number) {
    const k = Math.min(1, dt * 12);
    for (const ch in this.ctlTarget) this.ctlVal[ch] = (this.ctlVal[ch] ?? 0) + (this.ctlTarget[ch] - (this.ctlVal[ch] ?? 0)) * k;
    for (const n of this.ctlNodes) {
      const v = this.ctlVal[n.ch] ?? 0;
      n.o.rotation[n.axis] = n.rest + v * (n.axis === 'y' ? 1.8 : n.axis === 'z' ? -0.35 : 0.35);
    }
  }

  /** iterate non-solid cells inside a rectangle in machine-local (forward, left) coords */
  protected forCells(f0: number, f1: number, l0: number, l1: number, cb: (k: number) => void) {
    const t = this.t;
    const r = Math.max(Math.abs(f0), Math.abs(f1)) + Math.max(Math.abs(l0), Math.abs(l1));
    const i0 = Math.max(0, Math.floor(t.gi(this.pos.x - r))), i1 = Math.min(t.n - 1, Math.ceil(t.gi(this.pos.x + r)));
    const j0 = Math.max(0, Math.floor(t.gi(this.pos.y - r))), j1 = Math.min(t.n - 1, Math.ceil(t.gi(this.pos.y + r)));
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = t.wx(i) - this.pos.x, dz = t.wz(j) - this.pos.y;
        const f = dx * s + dz * c, l = dx * c - dz * s;
        if (f >= f0 && f < f1 && l >= l0 && l < l1) {
          const k = t.idx(i, j);
          if (!t.solid[k]) cb(k);
        }
      }
  }
}

export function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true;
  return b;
}

export function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
