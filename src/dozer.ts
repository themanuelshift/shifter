import * as THREE from 'three';
import { Terrain } from './terrain';
import { Frame } from './input';

// "Easy realism": low gear = big torque, slow; high gear = fast, weak, spills.
export const GEARS = [
  // 1st crawls but never stalls; 3rd flies on empty runs but stalls if you shove a pile with it.
  { name: '1', speed: 0.65, torque: 0.20, climb: 0.85, spill: 0.0, turn: 2.3 },
  { name: '2', speed: 1.5, torque: 0.10, climb: 0.6, spill: 0.1, turn: 2.0 },
  { name: '3', speed: 3.0, torque: 0.045, climb: 0.4, spill: 0.3, turn: 1.7 },
];

const LEN = 1.0, WID = 0.7;
const BLADE_F0 = 0.52, BLADE_F1 = 0.68, DEPOSIT_F1 = 0.9, BLADE_W = 0.86;
const HULL = 0.32;

export type BladeMode = 'float' | 'cut' | 'raise';

export class Dozer {
  pos = new THREE.Vector2();
  heading = 0;
  v = 0;
  gear = 0;
  groundY = 0;
  blade: BladeMode = 'float';
  bladeY = 0;           // visual blade offset
  load = 0;             // ratio of pile resistance to gear torque
  burial = 0;
  blocked = false;
  rpm = 0;
  shiftFlash = 0;
  stall = 0;            // seconds left of a stalled engine
  private lug = 0;      // seconds spent overloaded in a high gear
  stalls = 0;
  emptyRun = 0;         // seconds crawling empty in 1st (for the shift-up hint)
  gearsUsed = new Set<number>();
  readonly mesh = new THREE.Group();
  private bladeMesh: THREE.Group;
  private body: THREE.Group;

  constructor(private t: Terrain) {
    const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b417, flatShading: true, roughness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2b2e, flatShading: true, roughness: 0.9 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x9fd3e6, flatShading: true, roughness: 0.2 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x8a8f96, flatShading: true, roughness: 0.4, metalness: 0.4 });
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true;
      return b;
    };
    this.body = new THREE.Group();
    // tracks
    this.body.add(box(0.2, 0.16, LEN * 0.95, dark, WID / 2 - 0.1, 0.08, -0.03));
    this.body.add(box(0.2, 0.16, LEN * 0.95, dark, -WID / 2 + 0.1, 0.08, -0.03));
    // body + engine + cab
    this.body.add(box(WID * 0.72, 0.18, LEN * 0.8, yellow, 0, 0.24, -0.05));
    this.body.add(box(WID * 0.6, 0.12, 0.34, yellow, 0, 0.38, 0.18));
    const cab = box(0.44, 0.26, 0.36, glass, 0, 0.46, -0.2);
    this.body.add(cab);
    this.body.add(box(0.5, 0.04, 0.42, yellow, 0, 0.6, -0.2));
    this.body.add(box(0.05, 0.22, 0.05, dark, 0.15, 0.52, 0.22));
    // push arms + blade
    this.bladeMesh = new THREE.Group();
    this.bladeMesh.add(box(BLADE_W, 0.22, 0.06, yellow, 0, 0.11, 0));
    this.bladeMesh.add(box(BLADE_W, 0.03, 0.08, steel, 0, 0.0, 0.02));
    this.bladeMesh.position.set(0, 0, BLADE_F0 + 0.03);
    this.body.add(this.bladeMesh);
    this.body.add(box(0.05, 0.05, 0.36, dark, WID / 2 - 0.08, 0.16, 0.36));
    this.body.add(box(0.05, 0.05, 0.36, dark, -WID / 2 + 0.08, 0.16, 0.36));
    this.mesh.add(this.body);
  }

  place(x: number, z: number, heading: number) {
    this.pos.set(x, z);
    this.heading = heading;
    this.v = 0;
    this.gear = 0;
    this.gearsUsed = new Set([0]);
    this.stall = 0; this.lug = 0; this.stalls = 0; this.emptyRun = 0;
    this.groundY = this.sampleGround(x, z, heading);
    this.burial = 0;
  }

  private fwd(h = this.heading) { return new THREE.Vector2(Math.sin(h), Math.cos(h)); }
  private local(f: number, l: number, x = this.pos.x, z = this.pos.y, h = this.heading) {
    // l = local +x (left when facing +z)
    return { x: x + Math.sin(h) * f + Math.cos(h) * l, z: z + Math.cos(h) * f - Math.sin(h) * l };
  }

  /** Rigid chassis resting on the highest points under the front and rear halves of the tracks. */
  private support(x: number, z: number, h: number) {
    // max keeps us perched on a ditch edge; mean keeps slumped crumbs from lifting us
    let F = 0, R = 0, Fm = 0, Rm = 0;
    for (const f of [0.08, 0.24, 0.4]) for (const l of [0.25, -0.25]) {
      const p = this.local(f, l, x, z, h); const a = this.t.heightAt(p.x, p.z); F = Math.max(F, a); Fm += a / 6;
      const q = this.local(-f, l, x, z, h); const b = this.t.heightAt(q.x, q.z); R = Math.max(R, b); Rm += b / 6;
    }
    F = F * 0.4 + Fm * 0.6; R = R * 0.4 + Rm * 0.6;
    return { mid: (F + R) / 2, front: F, slope: clamp((F - R) / 0.5, -1.2, 1.2) };
  }
  private sampleGround(x: number, z: number, h: number) { return this.support(x, z, h).mid; }
  slope = 0;

  private footprintClear(x: number, z: number, h: number) {
    for (const [f, l] of [[0.5, 0.4], [0.5, -0.4], [-0.5, 0.35], [-0.5, -0.35], [0.7, 0.42], [0.7, -0.42], [0, 0.36], [0, -0.36]]) {
      const p = this.local(f, l, x, z, h);
      if (this.t.isSolidAt(p.x, p.z)) return false;
    }
    return true;
  }

  update(dt: number, inp: Frame, camFwd: THREE.Vector2, camRight: THREE.Vector2, swamped: boolean) {
    const g = GEARS[this.gear];
    if (!swamped) {
      if (inp.gearUp && this.gear < GEARS.length - 1) { this.gear++; this.shiftFlash = 1; this.gearsUsed.add(this.gear); }
      if (inp.gearDown && this.gear > 0) { this.gear--; this.shiftFlash = 1; this.gearsUsed.add(this.gear); }
    }
    this.shiftFlash = Math.max(0, this.shiftFlash - dt * 3);
    this.blade = inp.cut ? 'cut' : inp.raise ? 'raise' : 'float';

    let throttle = 0;
    const mag = Math.hypot(inp.moveX, inp.moveY);
    const stalled = this.stall > 0;
    this.stall = Math.max(0, this.stall - dt);
    if (stalled || swamped) {
      // engine's dead: no drive
    } else if (inp.tank) {
      // keyboard tank controls: A/D slew the tracks, W/S throttle
      this.heading = wrap(this.heading + inp.turn * g.turn * dt);
      throttle = inp.throttle;
    } else if (mag > 0.1) {
      // gamepad: screen-relative steering — turn toward stick, reverse if it points behind us
      const wx = camRight.x * inp.moveX + camFwd.x * inp.moveY;
      const wz = camRight.y * inp.moveX + camFwd.y * inp.moveY;
      const target = Math.atan2(wx, wz);
      let diff = wrap(target - this.heading);
      let dir = 1;
      if (Math.abs(diff) > 2.0) { diff = wrap(target + Math.PI - this.heading); dir = -1; }
      const turnRate = g.turn;
      this.heading = wrap(this.heading + clamp(diff, -turnRate * dt, turnRate * dt));
      throttle = mag * dir * Math.max(0, Math.cos(diff) * 1.3 - 0.3);
    }

    const bladeOff = this.blade === 'cut' ? -0.09 : this.blade === 'raise' ? 0.2 : 0.0;
    this.bladeY += (bladeOff - this.bladeY) * Math.min(1, dt * 10);
    const bladeBottom = Math.max(0, this.groundY + Math.min(0, this.slope) * 0.25 + this.bladeY);

    // resistance from material piled in front of the blade
    let pile = 0;
    if (this.v > 0.01 || throttle > 0) pile = this.measurePile(bladeBottom);
    this.load = pile / g.torque;
    let factor = 1;
    if (throttle > 0) {
      factor = this.load < 1 ? 1 - 0.35 * this.load : Math.max(0, 0.65 * (1.7 - this.load) / 0.7);
    }
    // shoving a big pile in a high gear lugs the engine until it dies
    if (this.gear > 0 && throttle > 0 && this.load > 1.35) this.lug += dt; else this.lug = Math.max(0, this.lug - dt * 2);
    if (this.lug > 0.7) { this.stall = 1.6; this.lug = 0; this.stalls++; this.v = 0; }
    if (this.gear === 0 && Math.abs(throttle) > 0.5 && this.load < 0.15) this.emptyRun += dt; else if (this.load > 0.3 || this.gear > 0) this.emptyRun = 0;
    const target = throttle * g.speed * factor;
    const accel = throttle === 0 ? 6 : 3.5 - this.gear * 0.6;
    this.v += clamp(target - this.v, -accel * dt * 1.6, accel * dt);

    // move with blocking
    this.blocked = false;
    if (Math.abs(this.v) > 1e-4) {
      const step = this.v * dt;
      const f = this.fwd();
      const nx = this.pos.x + f.x * step, nz = this.pos.y + f.y * step;
      const front = this.local(Math.sign(step) * 0.5, 0, nx, nz);
      const back = this.local(-Math.sign(step) * 0.5, 0, nx, nz);
      const rise = (this.t.heightAt(front.x, front.z) - this.t.heightAt(back.x, back.z)) / 1.0;
      if (!this.footprintClear(nx, nz, this.heading) || rise > g.climb) {
        this.blocked = true;
        this.v *= -0.15;
      } else {
        this.pos.set(nx, nz);
        if (this.v > 0) this.doBlade(bladeBottom, g.spill + Math.max(0, this.load - 1) * 0.3);
      }
    }

    // ground following. Sand landing on a parked machine buries it.
    const sup = this.support(this.pos.x, this.pos.y, this.heading);
    const tgt = sup.mid;
    this.slope += (sup.slope - this.slope) * Math.min(1, dt * 10);
    const climbRate = 0.04 + Math.abs(this.v) * 1.2;
    if (tgt < this.groundY) this.groundY += (tgt - this.groundY) * Math.min(1, dt * 12);
    else this.groundY += Math.min(tgt - this.groundY, climbRate * dt);
    this.burial = Math.max(0, tgt - this.groundY);

    // engine rpm for audio/HUD
    const want = this.stall > 0 ? 0 : Math.abs(throttle) > 0 ? 0.35 + 0.65 * Math.abs(this.v) / g.speed : 0.12;
    this.rpm += (want - this.rpm) * Math.min(1, dt * 5);

    this.updateMesh(dt);
  }

  get buriedRatio() { return this.burial / HULL; }

  private forCells(f0: number, f1: number, l0: number, l1: number, cb: (k: number) => void) {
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

  /** Cells the blade physically occupies: sand can't slump through it. */
  markBlade(mask: Uint8Array) {
    mask.fill(0);
    if (this.blade === 'raise') return;
    this.forCells(BLADE_F0 - 0.04, BLADE_F1, -BLADE_W / 2, BLADE_W / 2, k => { mask[k] = 1; });
  }

  private measurePile(bottom: number) {
    let s = 0;
    this.forCells(BLADE_F0, DEPOSIT_F1 + 0.15, -BLADE_W / 2, BLADE_W / 2, k => { s += Math.max(0, this.t.h[k] - bottom); });
    return s * this.t.cell * this.t.cell;
  }

  private doBlade(bottom: number, spill: number) {
    const h = this.t.h;
    const ahead: number[] = [], sides: number[] = [];
    this.forCells(BLADE_F1, DEPOSIT_F1, -BLADE_W / 2, BLADE_W / 2, k => ahead.push(k));
    if (!ahead.length) return; // blade against a wall: nothing moves
    let carry = 0;
    this.forCells(BLADE_F0, BLADE_F1, -BLADE_W / 2, BLADE_W / 2, k => {
      const ex = h[k] - bottom;
      if (ex > 0) { h[k] -= ex; carry += ex; }
    });
    // with the blade down, sand that slumps in under the tracks gets crowded into the blade pile
    // instead of lifting the machine — so a dozer with its blade down pushes through, not over.
    if (this.blade !== 'raise') {
      const lim = this.groundY + 0.035;
      this.forCells(-0.45, BLADE_F0 - 0.04, -WID / 2, WID / 2, k => {
        const ex = h[k] - lim;
        if (ex > 0) { h[k] -= ex; carry += ex; }
      });
    }
    if (carry <= 0) return;
    this.forCells(BLADE_F0 - 0.1, BLADE_F1 + 0.05, -BLADE_W / 2 - 0.2, -BLADE_W / 2, k => sides.push(k));
    this.forCells(BLADE_F0 - 0.1, BLADE_F1 + 0.05, BLADE_W / 2, BLADE_W / 2 + 0.2, k => sides.push(k));
    const sp = sides.length ? Math.min(0.6, spill) : 0;
    for (const k of ahead) h[k] += (carry * (1 - sp)) / ahead.length;
    for (const k of sides) h[k] += (carry * sp) / sides.length;
  }

  private updateMesh(dt: number) {
    const p = this.pos;
    const lf = this.local(0, 0.3), rt = this.local(0, -0.3);
    const pitch = Math.atan(this.slope);
    const roll = Math.atan2(this.t.heightAt(lf.x, lf.z) - this.t.heightAt(rt.x, rt.z), 0.6);
    this.mesh.position.set(p.x, this.groundY, p.y);
    this.mesh.rotation.order = 'YXZ';
    this.mesh.rotation.y = this.heading;
    const k = Math.min(1, dt * 8);
    this.body.rotation.x += (-pitch - this.body.rotation.x) * k;
    this.body.rotation.z += (roll - this.body.rotation.z) * k;
    this.bladeMesh.position.y = this.bladeY;
    // engine shake
    const shake = this.rpm * 0.006 * (1 + this.load);
    this.body.position.y = (Math.random() - 0.5) * shake;
  }
}

export function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
