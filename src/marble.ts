import * as THREE from 'three';
import { Terrain } from './terrain';

// The marble test: a glass marble rolls over whatever you've shaped. It rolls downhill, carries its speed
// (so it climbs the outside of a bend and flies off a crest), bounces off walls and sticks, and either drops
// into the toy cup or rolls to a stop somewhere else. The sand never moves for it: it's the judge, not a tool.

export interface MarbleTest {
  /** where the kid lets it go (on top of the sand there) */
  start: [number, number];
  /** the toy cup sunk in the sand: centre and radius */
  cup: [number, number]; cupR: number;
}

export type MarbleOutcome = 'rolling' | 'cup' | 'stopped' | 'lost';
export interface MarbleEvent { kind: 'bounce' | 'land' | 'wall'; energy: number; x: number; y: number; z: number }

const G = 14;          // game gravity (units/s^2): slower than real at toy scale, so you can follow it
const ROLL = 0.035;    // rolling resistance (fraction of g)
const SUB = 8;

export class Marble {
  readonly mesh: THREE.Group;
  readonly r = 0.13;
  p = new THREE.Vector3();
  v = new THREE.Vector3();
  outcome: MarbleOutcome = 'rolling';
  airborne = false;
  /** seconds spent so slow it's clearly not going anywhere */
  private still = 0;
  private age = 0;
  events: MarbleEvent[] = [];
  private spin = new THREE.Quaternion();
  private ball: THREE.Mesh;

  constructor(private t: Terrain, private wallTop: Float32Array) {
    this.mesh = new THREE.Group();
    // glass with a coloured swirl inside
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, roughness: 0.05, metalness: 0, transmission: 0.6, thickness: 0.2, transparent: true, opacity: 0.85, clearcoat: 1 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(this.r, 24, 16), glass);
    const swirl = new THREE.Mesh(new THREE.TorusKnotGeometry(this.r * 0.42, this.r * 0.13, 48, 6, 2, 3), new THREE.MeshStandardMaterial({ color: 0xff5a3d, roughness: 0.4, emissive: 0x401008 }));
    this.ball.add(swirl);
    this.ball.castShadow = true;
    this.mesh.add(this.ball);
    this.mesh.visible = false;
  }

  /** the floor the marble rolls on: sand, or the top of a solid cell (the cup's floor is solid and low) */
  ground(x: number, z: number) {
    const t = this.t, i = Math.round(t.gi(x)), j = Math.round(t.gi(z));
    if (!t.inBounds(i, j)) return -9;
    const k = t.idx(i, j);
    return t.solid[k] ? this.wallTop[k] : t.heightAt(x, z);
  }
  private solidTop(x: number, z: number) {
    const t = this.t, i = Math.round(t.gi(x)), j = Math.round(t.gi(z));
    if (!t.inBounds(i, j)) return 9;
    const k = t.idx(i, j);
    return t.solid[k] ? this.wallTop[k] : null;
  }

  /** put it in the kid's hand above the start, ready to drop */
  ready(test: MarbleTest) {
    const [x, z] = test.start;
    this.p.set(x, this.ground(x, z) + this.r + 0.35, z);
    this.v.set(0, 0, 0);
    this.outcome = 'rolling'; this.airborne = true; this.still = 0; this.age = 0; this.events = [];
    this.mesh.position.copy(this.p);
    this.mesh.visible = true;
  }

  update(dt: number, test: MarbleTest) {
    if (this.outcome !== 'rolling') return;
    this.age += dt;
    const h = dt / SUB, n = new THREE.Vector3();
    for (let s = 0; s < SUB; s++) {
      // gravity, then move
      this.v.y -= G * h;
      const nx = this.p.x + this.v.x * h, nz = this.p.z + this.v.z * h;
      // walls (frame, sticks, the castle): bounce off anything solid that stands taller than the marble's middle
      const wx = this.solidTop(nx, this.p.z), wz = this.solidTop(this.p.x, nz);
      if (wx !== null && wx > this.p.y - this.r * 0.4) { this.hitWall(Math.abs(this.v.x)); this.v.x *= -0.45; }
      if (wz !== null && wz > this.p.y - this.r * 0.4) { this.hitWall(Math.abs(this.v.z)); this.v.z *= -0.45; }
      this.p.x += this.v.x * h; this.p.z += this.v.z * h; this.p.y += this.v.y * h;
      // the ground: if we've sunk into it, sit on it and lose the into-the-ground part of the velocity
      const g = this.ground(this.p.x, this.p.z) + this.r;
      if (this.p.y <= g) {
        this.p.y = g;
        this.normal(this.p.x, this.p.z, n);
        const vn = this.v.dot(n);
        if (vn < 0) {
          const bounce = -vn > 1.6 ? 0.25 : 0;
          if (this.airborne && -vn > 0.8) this.events.push({ kind: 'land', energy: vn * vn, x: this.p.x, y: this.p.y, z: this.p.z });
          this.v.addScaledVector(n, -vn * (1 + bounce));
        }
        this.airborne = false;
        // rolling resistance, against the direction of travel
        const sp = this.v.length();
        if (sp > 1e-4) this.v.multiplyScalar(Math.max(0, sp - ROLL * G * n.y * h) / sp);
      } else if (this.p.y > g + 0.03) this.airborne = true;
    }
    // look: roll the ball the way it's going
    const sp = Math.hypot(this.v.x, this.v.z);
    if (sp > 1e-3) {
      const axis = new THREE.Vector3(this.v.z, 0, -this.v.x).normalize();
      this.spin.setFromAxisAngle(axis, sp * dt / this.r);
      this.ball.quaternion.premultiply(this.spin);
    }
    this.mesh.position.copy(this.p);
    // judging
    const [cx, cz] = test.cup;
    const inCup = Math.hypot(this.p.x - cx, this.p.z - cz) < test.cupR && this.p.y < this.ground(cx, cz) + this.r + 0.08;
    if (inCup && this.v.length() < 1.2) this.outcome = 'cup';
    else if (!this.t.inBounds(Math.round(this.t.gi(this.p.x)), Math.round(this.t.gi(this.p.z))) || this.p.y < -1) this.outcome = 'lost';
    else {
      this.still = this.v.length() < 0.18 && !this.airborne ? this.still + dt : 0;
      if (this.still > 1.0 || this.age > 30) this.outcome = 'stopped';
    }
  }

  private hitWall(speed: number) {
    if (speed > 0.4) this.events.push({ kind: 'wall', energy: speed * speed, x: this.p.x, y: this.p.y, z: this.p.z });
  }

  private normal(x: number, z: number, out: THREE.Vector3) {
    const e = 0.07;
    const hx = (this.ground(x + e, z) - this.ground(x - e, z)) / (2 * e);
    const hz = (this.ground(x, z + e) - this.ground(x, z - e)) / (2 * e);
    return out.set(-hx, 1, -hz).normalize();
  }

  speed() { return this.v.length(); }
  hide() { this.mesh.visible = false; }
}
