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

// ---- operator controls (animated by the machine through ctl_* node names, see Tracked.setCtl) ----

const screen = new THREE.MeshStandardMaterial({ color: 0x8fd6ff, emissive: 0x2c6c8c, emissiveIntensity: 0.9, roughness: 0.3, flatShading: true });

/** joystick on a boot: tilts forward/back with channel `fb`, sideways with channel `lr` */
export function joystick(p: P, x: number, y: number, z: number, fb: string | null, lr: string | null, s = 1, knob: THREE.Material = pm.seat) {
  cyl(p, 0.012 * s, 0.012 * s, pm.rubber, x, y, z, 'y', 8, 0.008 * s);             // boot
  const a = new THREE.Group(); a.name = fb ? `ctl_${fb}` : 'joystick'; a.position.set(x, y, z); p.add(a);
  const b = new THREE.Group(); b.name = lr ? `ctl_${lr}_z` : 'joystick_tilt'; a.add(b);
  cyl(b, 0.005 * s, 0.05 * s, mat.dark, 0, 0.025 * s, 0, 'y', 6);
  rbx(b, 0.018 * s, 0.03 * s, 0.02 * s, 0.006 * s, knob, 0, 0.055 * s, 0.003 * s);
  bx(b, 0.006 * s, 0.006 * s, 0.004 * s, pm.tail, 0, 0.065 * s, 0.013 * s);           // thumb button
  return a;
}

/** a hand lever pivoting at its base about X with channel `ch` (travel levers, hand throttles) */
export function lever(p: P, x: number, y: number, z: number, ch: string, len: number, knob: THREE.Material = pm.seat) {
  const a = new THREE.Group(); a.name = `ctl_${ch}`; a.position.set(x, y, z); p.add(a);
  cyl(a, 0.004, len, mat.dark, 0, len / 2, 0, 'y', 6);
  cyl(a, 0.008, 0.02, knob, 0, len, 0, 'y', 8);
  return a;
}

/** steering wheel on a column tilted back by `tilt`; spins with the `turn` channel */
export function steeringWheel(p: P, x: number, y: number, z: number, r: number, tilt = 0.9) {
  const col = new THREE.Group(); col.position.set(x, y, z); col.rotation.x = -tilt; p.add(col);
  cyl(col, 0.006, 0.08, mat.dark, 0, -0.04, 0, 'y', 6);
  const w = new THREE.Group(); w.name = 'ctl_turn_y'; col.add(w);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.12, 5, 14), pm.seat); ring.rotation.x = Math.PI / 2; w.add(ring);
  for (const a of [0, 2.1, 4.2]) bx(w, r * 0.9, 0.005, 0.008, mat.dark, Math.cos(a) * r * 0.45, 0, Math.sin(a) * r * 0.45, 0, -a);
  bx(w, 0.006, 0.006, 0.006, pm.tail, r, 0.004, 0);                                  // spinner knob, so turns read
}

/** armrest console under a joystick */
export function console_(p: P, x: number, y: number, z: number, s = 1) {
  bx(p, 0.04 * s, 0.05 * s, 0.13 * s, pm.seat, x, y - 0.025 * s, z - 0.03 * s);
}

/** little lit display */
export function monitor(p: P, x: number, y: number, z: number, ry = 0, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(-0.35, ry, 0); p.add(g);
  bx(g, 0.06 * s, 0.042 * s, 0.012 * s, mat.dark, 0, 0, 0);
  bx(g, 0.05 * s, 0.032 * s, 0.002 * s, screen, 0, 0, -0.007 * s);
  cyl(p, 0.004 * s, 0.05 * s, mat.dark, x, y - 0.035 * s, z, 'y', 5);
}

/** operator seat facing +z */
export function seat(p: P, x: number, y: number, z: number, s = 1) {
  rbx(p, 0.14 * s, 0.035 * s, 0.13 * s, 0.012 * s, pm.seat, x, y, z);
  rbx(p, 0.14 * s, 0.15 * s, 0.035 * s, 0.012 * s, pm.seat, x, y + 0.08 * s, z - 0.07 * s, -0.15);
}

/** Flexible hydraulic hose from `a` (in p's frame) to `b` (any object), sagging/bulging by `bulge` (p's frame).
 *  Like Ram, it re-shapes whenever the scene graph updates, so it follows the joint it crosses. */
export class Hose extends THREE.Group {
  private segs: THREE.Mesh[] = [];
  private A: THREE.Vector3; private bulge: THREE.Vector3;
  private B = new THREE.Vector3(); private C = new THREE.Vector3();
  private p0 = new THREE.Vector3(); private p1 = new THREE.Vector3(); private d = new THREE.Vector3();
  private inv = new THREE.Matrix4();
  private static Y = new THREE.Vector3(0, 1, 0);
  constructor(a: [number, number, number], private b: THREE.Object3D, bulge: [number, number, number], r: number, m: THREE.Material, n = 5) {
    super();
    this.name = 'hose';
    this.A = new THREE.Vector3(...a); this.bulge = new THREE.Vector3(...bulge);
    const g = new THREE.CylinderGeometry(r, r, 1, 5);
    for (let i = 0; i < n; i++) { const s = new THREE.Mesh(g, m); s.castShadow = true; this.segs.push(s); this.add(s); }
  }
  private at(t: number, out: THREE.Vector3) {
    const u = 1 - t;
    return out.copy(this.A).multiplyScalar(u * u).addScaledVector(this.C, 2 * u * t).addScaledVector(this.B, t * t);
  }
  updateMatrixWorld(force?: boolean) {
    const p = this.parent;
    if (p) {
      this.b.getWorldPosition(this.B).applyMatrix4(this.inv.copy(p.matrixWorld).invert());
      this.C.copy(this.A).add(this.B).multiplyScalar(0.5).add(this.bulge);
      const n = this.segs.length;
      for (let i = 0; i < n; i++) {
        this.at(i / n, this.p0); this.at((i + 1) / n, this.p1);
        const s = this.segs[i];
        this.d.subVectors(this.p1, this.p0);
        const len = this.d.length();
        s.position.copy(this.p0).add(this.p1).multiplyScalar(0.5);
        s.scale.set(1, len + 0.004, 1);
        if (len > 1e-6) s.quaternion.setFromUnitVectors(Hose.Y, this.d.divideScalar(len));
      }
    }
    super.updateMatrixWorld(force);
  }
}
export function hose(p: P, a: [number, number, number], b: THREE.Object3D, bulge: [number, number, number], r = 0.008, m: THREE.Material = pm.rubber) {
  const h = new Hose(a, b, bulge, r, m); p.add(h); return h;
}

/** rigid steel line through points (in p's frame) */
export function line(p: P, pts: [number, number, number][], r = 0.007, m: THREE.Material = mat.steel) {
  for (let i = 1; i < pts.length; i++) rod(p, r, m, pts[i - 1], pts[i], 5);
}

/** excavator quick-coupler: wedge frame on the bucket top with two pin bosses and a safety latch */
export function quickCoupler(p: P, x: number, w: number, body: THREE.Material, latch: THREE.Material = pm.red) {
  prism(p, [[-0.07, 0.03], [-0.06, 0.075], [0.09, 0.075], [0.1, 0.03], [0.07, 0.0], [-0.05, 0.0]], w, body, x);
  for (const z of [0.0, 0.1]) cyl(p, 0.022, w + 0.03, mat.steel, x, z === 0 ? 0 : 0.04, z, 'x', 8);   // pins at the stick and link
  bx(p, w * 0.5, 0.012, 0.03, latch, x, 0.075, -0.035);                                // latch
  for (const s of [1, -1]) bx(p, 0.006, 0.05, 0.13, body, x + s * (w / 2 + 0.003), 0.04, 0.02);   // side cheeks
}
