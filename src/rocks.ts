import * as THREE from 'three';
import { Terrain } from './terrain';

// Boulders: rigid, solid to sand (it flows around them), sitting on whatever sand is under them.
// The sand under a rock is kept (just hidden) — when the rock moves off, it reappears and slumps.
//
// They have heft: a shoved rock carries momentum and grinds to a stop, a rock undermined on a steep face
// starts to roll and picks up speed, rocks knock into each other (sharing momentum by mass), dropped rocks
// fall and thud. The visual follows smoothly; the grid cells only ever describe where the rock is now.

export interface Rock {
  id: number;
  x: number; z: number; y: number;
  r: number;
  cells: number[];
  mesh: THREE.Mesh;
  held: boolean;      // in a bucket or truck bed: not on the ground
  spin: THREE.Euler;
  vx: number; vz: number;      // ground velocity
  px: number; pz: number;      // position last frame (pushed rocks get their velocity from this)
  driven: boolean;             // moved by a blade/bucket this frame
  visY: number; vy: number;    // visual height while falling
  rolling: boolean;            // set off by gravity on a steep face
}

export interface RockEvent { kind: 'ground' | 'rock' | 'wall' | 'machine' | 'land'; x: number; y: number; z: number; energy: number; rock: Rock; other?: Rock }

const G = 4.0;            // game gravity (units/s^2): real g at these scales looks frantic
const MU_K = 1.2;         // sliding friction: a boulder shoved through sand stops quickly
const START_SLOPE = 0.72; // a resting rock only sets off on a face steeper than this
const VMAX = 3.2;

export const ROCK_LIFT_MAX = 0.31;   // biggest rock the excavator bucket can pick up
export const rockMass = (r: number) => r * r * r;

let geoCache: THREE.BufferGeometry[] = [];
function rockGeo(seed: number) {
  if (!geoCache.length) {
    for (let s = 0; s < 5; s++) {
      const g = new THREE.IcosahedronGeometry(1, 1);
      const p = g.attributes.position as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        // hash by position so shared corners move together (no cracks)
        const h = Math.sin(v.x * 12.9898 + v.y * 78.233 + v.z * 37.719 + s * 4.1) * 43758.5453;
        const k = 0.78 + (h - Math.floor(h)) * 0.38;
        v.multiplyScalar(k); v.y *= 0.72;
        p.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      geoCache.push(g);
    }
  }
  return geoCache[seed % geoCache.length];
}
const rockMats = [0x8d8a84, 0x9b9387, 0x7d7a76, 0xa39a8c].map(c => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.95 }));

export class Rocks {
  list: Rock[] = [];
  readonly group = new THREE.Group();
  private nextId = 0;

  constructor(private t: Terrain, private wallTop: Float32Array) {}

  clear() {
    for (const r of this.list) this.group.remove(r.mesh);
    this.list = [];
  }

  add(x: number, z: number, r: number) {
    const id = this.nextId++;
    const mesh = new THREE.Mesh(rockGeo(id), rockMats[id % rockMats.length]);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.scale.setScalar(r);
    const rock: Rock = { id, x, z, y: 0, r, cells: [], mesh, held: false, spin: new THREE.Euler(0, Math.random() * 6, 0),
      vx: 0, vz: 0, px: x, pz: z, driven: false, visY: 0, vy: 0, rolling: false };
    this.group.add(mesh);
    this.list.push(rock);
    if (!this.settle(rock, x, z)) this.forcePlace(rock, x, z);
    rock.px = rock.x; rock.pz = rock.z; rock.visY = rock.y;
    rock.mesh.position.set(rock.x, rock.y + rock.r * 0.45, rock.z);
    rock.mesh.rotation.copy(rock.spin);
    return rock;
  }

  private cellsAt(x: number, z: number, r: number) {
    const t = this.t, out: number[] = [], rr = r * 0.85;
    for (let j = Math.floor(t.gi(z - rr)); j <= Math.ceil(t.gi(z + rr)); j++)
      for (let i = Math.floor(t.gi(x - rr)); i <= Math.ceil(t.gi(x + rr)); i++) {
        if (!t.inBounds(i, j)) return null;
        if (Math.hypot(t.wx(i) - x, t.wz(j) - z) <= rr) out.push(t.idx(i, j));
      }
    return out;
  }

  private unmark(rock: Rock) {
    for (const k of rock.cells) { this.t.solid[k] = 0; this.wallTop[k] = 0; }
    rock.cells = [];
  }

  /** put the rock down at (x,z) if there's room; false (and nothing changes) if not */
  private settle(rock: Rock, x: number, z: number) {
    const cells = this.cellsAt(x, z, rock.r);
    if (!cells || cells.some(k => this.t.solid[k])) return false;
    let top = 0, sum = 0;
    for (const k of cells) { top = Math.max(top, this.t.h[k]); sum += this.t.h[k]; }
    const base = cells.length ? (top * 0.3 + (sum / cells.length) * 0.7) - rock.r * 0.08 : this.t.heightAt(x, z);
    if (rock.held) {
      // coming down out of a bucket or bed: fall from where the mesh is now
      rock.visY = rock.mesh.position.y - rock.r * 0.45; rock.vy = 0;
      rock.px = x; rock.pz = z; rock.vx = rock.vz = 0;
    }
    rock.x = x; rock.z = z; rock.y = base;
    rock.cells = cells;
    for (const k of cells) { this.t.solid[k] = 1; this.wallTop[k] = base + rock.r * 0.75; }
    rock.held = false;
    return true;
  }

  private forcePlace(rock: Rock, x: number, z: number) {
    // level design overlap: shove it out in a little spiral until it fits
    for (let ring = 1; ring < 20; ring++) for (let a = 0; a < 8; a++) {
      const ang = a / 8 * Math.PI * 2, d = ring * 0.1;
      if (this.settle(rock, x + Math.cos(ang) * d, z + Math.sin(ang) * d)) return true;
    }
    return false;
  }

  /** slide a rock on the ground; false if something's in the way */
  move(rock: Rock, x: number, z: number, driven = true, depth = 0): boolean {
    const old = rock.cells;
    this.unmark(rock);
    if (this.settle(rock, x, z)) { if (driven) rock.driven = true; return true; }
    // shoved into another rock: it gets shoved too (a short chain), then we try again
    if (driven && depth < 2) {
      const dx = x - rock.x, dz = z - rock.z;
      const blockers = this.list.filter(o => o !== rock && !o.held && Math.hypot(o.x - x, o.z - z) < (o.r + rock.r) * 0.9 + 0.05);
      if (blockers.length) {
        for (const k of old) { this.t.solid[k] = 1; this.wallTop[k] = rock.y + rock.r * 0.75; }
        rock.cells = old;
        let moved = false;
        for (const o of blockers) {
          const d = Math.hypot(o.x - rock.x, o.z - rock.z) || 1, push = Math.max(0, (dx * (o.x - rock.x) + dz * (o.z - rock.z)) / d);
          if (push > 0) moved = this.move(o, o.x + (o.x - rock.x) / d * push, o.z + (o.z - rock.z) / d * push, true, depth + 1) || moved;
        }
        if (moved) return this.move(rock, x, z, driven, depth + 1);
        return false;
      }
    }
    for (const k of old) { this.t.solid[k] = 1; this.wallTop[k] = rock.y + rock.r * 0.75; }
    rock.cells = old;
    return false;
  }

  /** take a rock off the ground (into a bucket or bed) */
  lift(rock: Rock) { this.unmark(rock); rock.held = true; }

  /** set a held rock down near (x,z), searching outward for room */
  drop(rock: Rock, x: number, z: number, maxR = 0.8) {
    if (this.settle(rock, x, z)) return true;
    for (let d = 0.1; d <= maxR; d += 0.1) for (let a = 0; a < 10; a++) {
      const ang = a / 10 * Math.PI * 2;
      if (this.settle(rock, x + Math.cos(ang) * d, z + Math.sin(ang) * d)) return true;
    }
    return false;
  }

  nearest(x: number, z: number, within: number, filter: (r: Rock) => boolean = () => true) {
    let best: Rock | null = null, bd = within;
    for (const r of this.list) {
      if (r.held || !filter(r)) continue;
      const d = Math.hypot(r.x - x, r.z - z) - r.r;
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }

  events: RockEvent[] = [];
  /** total ground speed of sliding/rolling rocks this frame (for the scrape sound) */
  scrape = 0;
  /** machines rocks can run into */
  obstacles: () => { hits(x: number, z: number): boolean }[] = () => [];

  /** downhill gradient around a rock, sampled on a ring just outside it */
  private slopeAt(r: Rock) {
    const d = r.r * 0.85 + 0.15, t = this.t;
    const gx = (t.heightAt(r.x + d, r.z) - t.heightAt(r.x - d, r.z)) / (2 * d);
    const gz = (t.heightAt(r.x, r.z + d) - t.heightAt(r.x, r.z - d)) / (2 * d);
    return { gx, gz, s: Math.hypot(gx, gz) };
  }

  update(dt: number) {
    this.scrape = 0;
    if (dt <= 0) return;
    for (const r of this.list) {
      if (r.held) continue;
      if (r.driven) {
        // pushed by a machine: inherit its velocity, so it keeps a little momentum when the push stops
        const keep = Math.max(0.12, 0.5 - rockMass(r.r) * 5);   // heavy rocks stop almost as soon as you do
        r.vx = Math.max(-1, Math.min(1, (r.x - r.px) / dt * keep));
        r.vz = Math.max(-1, Math.min(1, (r.z - r.pz) / dt * keep));
        r.driven = false;
        this.scrape += Math.hypot(r.vx, r.vz) * r.r;
      } else {
        const { gx, gz, s } = this.slopeAt(r);
        let speed = Math.hypot(r.vx, r.vz);
        if (!r.rolling && speed < 0.05 && s > START_SLOPE) r.rolling = true;
        if (r.rolling || speed > 0.01) {
          // gravity down the face, friction against the motion
          if (r.rolling) { r.vx -= gx * G * dt; r.vz -= gz * G * dt; }
          speed = Math.hypot(r.vx, r.vz);
          const fr = MU_K * G * dt * (r.rolling ? 0.5 : 1);   // rolling loses less than sliding
          if (speed <= fr) { r.vx = r.vz = 0; } else { r.vx -= r.vx / speed * fr; r.vz -= r.vz / speed * fr; }
          speed = Math.hypot(r.vx, r.vz);
          if (speed > VMAX) { r.vx *= VMAX / speed; r.vz *= VMAX / speed; speed = VMAX; }
          if (speed < 0.03 && s < START_SLOPE * 0.8) { r.vx = r.vz = 0; r.rolling = false; }
          if (speed > 0) this.step(r, dt);
          this.scrape += speed * r.r;
        }
      }
      r.px = r.x; r.pz = r.z;
    }
    for (const r of this.list) if (!r.held) this.pose(r, undefined, dt);
  }

  /** move a free rock by its velocity, resolving bumps with rocks, walls and machines */
  private step(r: Rock, dt: number) {
    const nx = r.x + r.vx * dt, nz = r.z + r.vz * dt;
    const m1 = rockMass(r.r), speed = Math.hypot(r.vx, r.vz);
    for (const ob of this.obstacles()) {
      if (ob.hits(nx + r.vx / speed * r.r * 0.8, nz + r.vz / speed * r.r * 0.8)) {
        this.events.push({ kind: 'machine', x: nx, y: r.y + r.r * 0.5, z: nz, energy: m1 * speed * speed, rock: r });
        r.vx *= -0.2; r.vz *= -0.2; r.rolling = false;
        return;
      }
    }
    const dist = speed * dt;
    if (this.move(r, nx, nz, false)) { this.roll(r, dist, r.vx / speed, r.vz / speed); return; }
    // blocked: another rock takes a share of the momentum, a wall just stops it
    const other = this.list.find(o => o !== r && !o.held && Math.hypot(o.x - nx, o.z - nz) < (o.r + r.r) * 0.9 + 0.05);
    const e = m1 * speed * speed;
    if (other) {
      const m2 = rockMass(other.r), k = (2 * m1) / (m1 + m2) * 0.8;
      other.vx += r.vx * k; other.vz += r.vz * k;
      if (Math.hypot(other.vx, other.vz) > 0.05) other.rolling = other.rolling || speed > 0.6;
      const keep = (m1 - m2) / (m1 + m2) * 0.5;
      r.vx *= keep; r.vz *= keep;
      this.events.push({ kind: 'rock', x: (r.x + other.x) / 2, y: r.y + r.r * 0.5, z: (r.z + other.z) / 2, energy: e, rock: r, other });
    } else {
      r.vx *= -0.15; r.vz *= -0.15; r.rolling = false;
      this.events.push({ kind: 'wall', x: nx, y: r.y + r.r * 0.5, z: nz, energy: e, rock: r });
    }
  }

  /** smooth visual: glide to the cell position, fall from a drop, tumble as it rolls */
  pose(rock: Rock, at?: THREE.Vector3, dt = 1) {
    if (at) { rock.mesh.position.copy(at); rock.mesh.rotation.copy(rock.spin); return; }
    if (rock.visY > rock.y + 1e-3) {
      rock.vy -= 9 * dt; rock.visY += rock.vy * dt;
      if (rock.visY <= rock.y) {
        const e = rockMass(rock.r) * rock.vy * rock.vy;
        rock.visY = rock.y; rock.vy = 0;
        this.events.push({ kind: 'land', x: rock.x, y: rock.y, z: rock.z, energy: e, rock });
      }
    } else rock.visY += (rock.y - rock.visY) * Math.min(1, dt * 10);
    const k = Math.min(1, dt * 18);
    const p = rock.mesh.position;
    p.x += (rock.x - p.x) * k; p.z += (rock.z - p.z) * k; p.y = rock.visY + rock.r * 0.45;
    rock.mesh.rotation.copy(rock.spin);
  }

  roll(rock: Rock, dist: number, dirX: number, dirZ: number) {
    // true rolling: turn by distance / radius about the axis perpendicular to travel
    if (dist <= 0) return;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dirZ, 0, -dirX).normalize(), dist / rock.r * 0.8);
    const cur = new THREE.Quaternion().setFromEuler(rock.spin);
    rock.spin.setFromQuaternion(q.multiply(cur));
  }
}
