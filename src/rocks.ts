import * as THREE from 'three';
import { Terrain } from './terrain';

// Boulders: rigid, solid to sand (it flows around them), sitting on whatever sand is under them.
// The sand under a rock is kept (just hidden) — when the rock moves off, it reappears and slumps.

export interface Rock {
  id: number;
  x: number; z: number; y: number;
  r: number;
  cells: number[];
  mesh: THREE.Mesh;
  held: boolean;      // in a bucket or truck bed: not on the ground
  spin: THREE.Euler;
}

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
    const rock: Rock = { id, x, z, y: 0, r, cells: [], mesh, held: false, spin: new THREE.Euler(0, Math.random() * 6, 0) };
    this.group.add(mesh);
    this.list.push(rock);
    if (!this.settle(rock, x, z)) this.forcePlace(rock, x, z);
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
    rock.x = x; rock.z = z; rock.y = base;
    rock.cells = cells;
    for (const k of cells) { this.t.solid[k] = 1; this.wallTop[k] = base + rock.r * 0.75; }
    rock.held = false;
    this.pose(rock);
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
  move(rock: Rock, x: number, z: number) {
    const old = rock.cells;
    this.unmark(rock);
    if (this.settle(rock, x, z)) return true;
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

  /** follow sand changes underneath (rocks sink into holes dug next to them, rise if buried) */
  update() {
    for (const r of this.list) if (!r.held) this.pose(r);
  }

  pose(rock: Rock, at?: THREE.Vector3) {
    if (at) rock.mesh.position.copy(at);
    else rock.mesh.position.set(rock.x, rock.y + rock.r * 0.45, rock.z);
    rock.mesh.rotation.copy(rock.spin);
  }

  roll(rock: Rock, dist: number, dirX: number, dirZ: number) {
    // rotate about the axis perpendicular to travel, so pushed rocks tumble a little
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dirZ, 0, -dirX).normalize(), dist / rock.r * 0.35);
    const cur = new THREE.Quaternion().setFromEuler(rock.spin);
    rock.spin.setFromQuaternion(q.multiply(cur));
  }
}
