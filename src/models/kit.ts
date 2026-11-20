import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Low-poly building blocks for the procedural machine models.
// Machine-local axes: +z forward, +y up, +x to the machine's left.

/** paint the theme recolours per tier (main.ts applyTheme) */
export const mat = {
  yellow: new THREE.MeshStandardMaterial({ color: 0xf2b417, flatShading: true, roughness: 0.6 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2b2b2e, flatShading: true, roughness: 0.9 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x9fd3e6, flatShading: true, roughness: 0.2 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x8a8f96, flatShading: true, roughness: 0.4, metalness: 0.4 }),
};

const M = (color: number, roughness = 0.6, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness, ...extra });

/** fixed accent colours (not recoloured by the theme) */
export const pm = {
  // toy plastics: glossy and loud
  red: M(0xe23b33, 0.35), blue: M(0x2f74e0, 0.35), white: M(0xf6f3ea, 0.4), black: M(0x202024, 0.5),
  toyGlass: M(0x6cc8ff, 0.15), toyYellow: M(0xffd21f, 0.35), green: M(0x35a046, 0.4),
  // real-world bits
  rubber: M(0x1b1b1d, 0.95), seat: M(0x26272a, 0.85), chrome: M(0xdfe3e8, 0.2, { metalness: 0.7 }),
  galv: M(0xaeb4b9, 0.45, { metalness: 0.35 }), grime: M(0x3a352e, 0.95),
  cartGreen: M(0x3e7d3a, 0.55), cartRim: M(0x2d5e2b, 0.6), hubYellow: M(0xf2c12e, 0.5),
  beacon: M(0xff8a00, 0.35, { emissive: 0xff6a00, emissiveIntensity: 0.6 }),
  lamp: M(0xfff4cf, 0.25, { emissive: 0x6d6440, emissiveIntensity: 0.6 }),
  tail: M(0xc8231b, 0.35, { emissive: 0x5a0000, emissiveIntensity: 0.6 }),
  reflector: M(0xff6a1a, 0.3, { emissive: 0x501800 }),
};

type P = THREE.Object3D;
function put<T extends THREE.Object3D>(p: P, o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z);
  o.castShadow = true; o.receiveShadow = true;
  p.add(o);
  return o;
}

/** plain box */
export function bx(p: P, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
  const o = put(p, new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), x, y, z);
  o.rotation.set(rx, ry, rz);
  return o;
}

/** chamfered box — reads as moulded plastic / pressed panels under flat shading */
export function rbx(p: P, w: number, h: number, d: number, r: number, m: THREE.Material, x: number, y: number, z: number, rx = 0) {
  const o = put(p, new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2, h / 2, d / 2) * 0.999), m), x, y, z);
  o.rotation.x = rx;
  return o;
}

/** cylinder along an axis */
export function cyl(p: P, r: number, len: number, m: THREE.Material, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', seg = 10, r2 = r) {
  const o = put(p, new THREE.Mesh(new THREE.CylinderGeometry(r2, r, len, seg), m), x, y, z);
  if (axis === 'x') o.rotation.z = Math.PI / 2;
  if (axis === 'z') o.rotation.x = Math.PI / 2;
  return o;
}

/** rod between two points (rams, rails, posts) */
export function rod(p: P, r: number, m: THREE.Material, a: [number, number, number], b: [number, number, number], seg = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const o = put(p, new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
  return o;
}

/** side profile (points as [z, y]) extruded across x, centred on x */
export function prism(p: P, pts: [number, number][], width: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const s = new THREE.Shape(pts.map(([pz, py]) => new THREE.Vector2(pz, py)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false, curveSegments: 1 });
  g.rotateY(-Math.PI / 2);
  g.translate(width / 2, 0, 0);
  return put(p, new THREE.Mesh(g, m), x, y, z);
}

/** points on an arc in the z-y plane, angles in radians */
export function arc(cz: number, cy: number, r: number, a0: number, a1: number, n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cz + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}

/** oval crawler track loop, sitting on y=0, centred at z */
export function track(p: P, len: number, h: number, w: number, m: THREE.Material, x: number, z = 0, n = 3) {
  const r = h / 2, e = len / 2 - r;
  return prism(p, [...arc(e, r, r, -Math.PI / 2, Math.PI / 2, n), ...arc(-e, r, r, Math.PI / 2, Math.PI * 1.5, n)], w, m, x, 0, z);
}

/** a named wheel: origin at the axle, gameplay spins it about local x */
export function wheel(p: P, name: string, r: number, w: number, tire: THREE.Material, hub: THREE.Material, x: number, y: number, z: number, opts: { seg?: number; hubR?: number; tread?: boolean } = {}) {
  const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); p.add(g);
  const seg = opts.seg ?? 12;
  cyl(g, r, w, tire, 0, 0, 0, 'x', seg);
  const side = Math.sign(x) || 1;
  cyl(g, r * (opts.hubR ?? 0.55), w * 0.25, hub, side * w * 0.45, 0, 0, 'x', 8);
  if (opts.tread) for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    bx(g, w * 1.04, r * 0.18, r * 0.22, tire, 0, Math.sin(a) * r, Math.cos(a) * r, -a);
  }
  return g;
}

/** an empty named marker, e.g. the exhaust tip `stack` */
export function marker(p: P, name: string, x: number, y: number, z: number) {
  const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); p.add(o); return o;
}

/** a fresh named group */
export function part(name: string) { const g = new THREE.Group(); g.name = name; return g; }

/** operator's eye (first-person cab camera) and the point it looks at: empties named `eye` and `eyeLook` */
export function cabEye(p: P, x: number, y: number, z: number, lx: number, ly: number, lz: number) {
  marker(p, 'eye', x, y, z); marker(p, 'eyeLook', lx, ly, lz);
}

/** Hydraulic ram that stays pinned between two moving parts. The barrel is pinned at `a` (in p's frame), the
 *  rod at `b` (any object, usually a marker in another part). It re-aims every time the scene graph updates. */
export class Ram extends THREE.Group {
  private barrel: THREE.Mesh;
  private rodM: THREE.Mesh;
  private v = new THREE.Vector3();
  private inv = new THREE.Matrix4();
  private static Y = new THREE.Vector3(0, 1, 0);
  constructor(private b: THREE.Object3D, r: number, private barrelLen: number, barrelMat: THREE.Material, rodMat: THREE.Material) {
    super();
    this.name = 'ram';
    const bg = new THREE.CylinderGeometry(r, r, 1, 8); bg.translate(0, 0.5, 0);
    const rg = new THREE.CylinderGeometry(r * 0.55, r * 0.55, 1, 6); rg.translate(0, -0.5, 0);
    this.barrel = new THREE.Mesh(bg, barrelMat);
    this.rodM = new THREE.Mesh(rg, rodMat);
    for (const m of [this.barrel, this.rodM]) { m.castShadow = true; m.receiveShadow = true; this.add(m); }
  }
  updateMatrixWorld(force?: boolean) {
    // mounted after the gameplay pivots, so the target's world matrix is already current this frame
    const p = this.parent;
    if (p) {
      this.b.getWorldPosition(this.v);
      this.v.applyMatrix4(this.inv.copy(p.matrixWorld).invert()).sub(this.position);
      const d = Math.max(1e-4, this.v.length());
      this.quaternion.setFromUnitVectors(Ram.Y, this.v.divideScalar(d));
      this.barrel.scale.y = Math.min(this.barrelLen, d - 0.015);
      this.rodM.position.y = d;
      this.rodM.scale.y = Math.max(0.02, d - this.barrelLen * 0.85);
    }
    super.updateMatrixWorld(force);
  }
}
export function ram(p: P, a: [number, number, number], b: THREE.Object3D, r: number, barrelLen: number, barrelMat: THREE.Material = mat.dark, rodMat: THREE.Material = pm.chrome) {
  const o = new Ram(b, r, barrelLen, barrelMat, rodMat);
  o.position.set(...a); p.add(o); return o;
}
