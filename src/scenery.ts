import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TierId } from './themes';
import { SCALE } from './scale';

// The world around the work area, per tier, built to real-world scale (SCALE: 0.15 / 3 / 5 m per unit) so a tree
// towers over the toys in the Sandbox and is a garden tree on the job site. Static props are merged into a handful
// of vertex-coloured meshes; grass is instanced; foliage and grass sway in the wind. Everything stays outside the
// frame (|x|,|z| > 7.35). Tall things near the frame fade out when they come between the overhead camera and the machine.

const FRAME = 7.35;

// ---------- shared materials ----------
export const wind = { uTime: { value: 0 }, uWind: { value: 0.1 }, uGrass: { value: 0.1 } };

function withWind<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = wind.uTime; sh.uniforms.uWind = wind.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sway;\nuniform float uTime, uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float ph = position.x * .21 + position.z * .17;
          transformed.x += sway * uWind * (sin(uTime * 1.1 + ph) + .35 * sin(uTime * 2.9 + ph * 2.3));
          transformed.z += sway * uWind * .6 * cos(uTime * .9 + ph * 1.3); }`);
  };
  m.customProgramCacheKey = () => 'look-wind';
  return m;
}

type Mat = 'matte' | 'gloss' | 'metal' | 'glass' | 'glow' | 'leaf' | 'mesh';
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, ...o });
const MATS: Record<Mat, THREE.Material> = {
  matte: std({ roughness: 0.9 }),
  gloss: std({ roughness: 0.38 }),
  metal: std({ roughness: 0.4, metalness: 0.6 }),
  glass: std({ roughness: 0.06, metalness: 0.1 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(5, 5, 5) }),
  leaf: withWind(std({ roughness: 0.85 })),
  mesh: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }),
};

// ---------- small helpers ----------
export function rng(seed: number) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const h3 = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const shade = (c: number, f: number) => new THREE.Color(c).multiplyScalar(f).getHex();
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg);
const ico = (r: number, detail = 1) => new THREE.IcosahedronGeometry(r, detail);
const cone = (r: number, h: number, seg = 8) => new THREE.ConeGeometry(r, h, seg);
function prism(w: number, h: number, len: number) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }); g.translate(0, 0, -len / 2); return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

interface Opts {
  rx?: number; ry?: number; rz?: number; s?: number | [number, number, number];
  mat?: Mat; vary?: number;
  ao?: number;            // darken towards the ground over this height (cheap baked contact shadow)
  jitter?: number;        // wobble vertices (welded) for organic shapes
  sway?: number; swayBase?: number; // leaf only
}

/** collects primitives with baked colours and merges them into one mesh per material */
class Kit {
  private parts = new Map<Mat, THREE.BufferGeometry[]>();
  private parent = new THREE.Matrix4();
  private id = 0;
  constructor(public rnd: () => number) {}

  add(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, o: Opts = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    const pos = g.attributes.position as THREE.BufferAttribute;
    if (o.jitter) {
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
        const kx = Math.round(px * 331), ky = Math.round(py * 331), kz = Math.round(pz * 331);
        pos.setXYZ(i, px + (h3(kx, ky, kz) - .5) * o.jitter, py + (h3(ky, kz, kx) - .5) * o.jitter, pz + (h3(kz, kx, ky) - .5) * o.jitter);
      }
    }
    const s = o.s ?? 1;
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), typeof s === 'number' ? _s.setScalar(s) : _s.set(s[0], s[1], s[2]));
    _m.premultiply(this.parent);
    g.applyMatrix4(_m);
    g.computeVertexNormals();
    const n = pos.count, nrm = g.attributes.normal as THREE.BufferAttribute;
    const col = new Float32Array(n * 3), base = _c.set(color), vary = o.vary ?? 0.07, id = ++this.id;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) { const y = pos.getY(i); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    for (let f = 0; f < n; f += 3) {
      const v = 1 + (h3(Math.round(nrm.getX(f) * 9) + id * 7.3, Math.round(nrm.getY(f) * 9), Math.round(nrm.getZ(f) * 9)) - .5) * 2 * vary;
      for (let k = f; k < f + 3; k++) {
        const ao = o.ao ? 0.55 + 0.45 * sstep(0, o.ao, pos.getY(k)) : 1;
        col[k * 3] = base.r * v * ao; col[k * 3 + 1] = base.g * v * ao; col[k * 3 + 2] = base.b * v * ao;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = o.mat ?? 'matte';
    if (mat === 'leaf') {
      const sw = new Float32Array(n), b = o.swayBase ?? minY, amp = o.sway ?? 1;
      for (let i = 0; i < n; i++) sw[i] = amp * Math.min(1, Math.max(0, (pos.getY(i) - b) / Math.max(1e-3, maxY - b)));
      g.setAttribute('sway', new THREE.BufferAttribute(sw, 1));
    }
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat)!.push(g);
  }

  /** run fn with everything placed relative to (x, z) rotated by ry */
  at(x: number, z: number, ry: number, fn: () => void, y = 0) {
    const prev = this.parent.clone();
    this.parent.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
    fn();
    this.parent.copy(prev);
  }

  get empty() { return this.parts.size === 0; }

  build(o: { cast?: boolean; fade?: boolean } = {}): THREE.Group {
    const grp = new THREE.Group();
    for (const [k, list] of this.parts) {
      const geo = mergeGeometries(list)!;
      let mat = MATS[k];
      if (o.fade) { mat = mat.clone(); mat.transparent = true; if (k === 'leaf') withWind(mat); }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = (o.cast ?? true) && k !== 'glow' && k !== 'mesh';
      mesh.receiveShadow = k !== 'glow';
      mesh.matrixAutoUpdate = false;
      grp.add(mesh);
    }
    this.parts.clear();
    return grp;
  }
}

// ---------- grass ----------
const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
grassMat.onBeforeCompile = sh => {
  sh.uniforms.uTime = wind.uTime; sh.uniforms.uGrass = wind.uGrass;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime, uGrass;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
      #else
        vec3 ip = vec3(0.);
      #endif
      { float ph = ip.x * .43 + ip.z * .31, bend = position.y * position.y;
        transformed.x += bend * uGrass * (sin(uTime * 1.9 + ph) * .7 + sin(uTime * 4.3 + ph * 3.) * .3);
        transformed.z += bend * uGrass * .5 * cos(uTime * 1.6 + ph * 1.7); }`);
};
grassMat.customProgramCacheKey = () => 'look-grass';

/** a tuft of blades, 1 unit tall, both windings, normals up so it lights like the lawn it grows from */
function tuftGeo(rnd: () => number, blades = 7) {
  const pos: number[] = [], col: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = rnd() * Math.PI * 2, r = rnd() * 0.22, lean = 0.12 + rnd() * 0.4, h = 0.55 + rnd() * 0.45, w = 0.035 + rnd() * 0.03;
    const f = rnd() * Math.PI * 2, px = Math.cos(f), pz = Math.sin(f);
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const v0 = [bx - pz * w, 0, bz + px * w], v1 = [bx + pz * w, 0, bz - px * w], v2 = [bx + Math.cos(a) * lean, h, bz + Math.sin(a) * lean];
    const tip = 0.85 + rnd() * 0.3;
    for (const tri of [[v0, v1, v2], [v0, v2, v1]]) for (const v of tri) { pos.push(...v); const k = v[1] > 0 ? tip : 0.45; col.push(k, k, k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function grass(rnd: () => number, count: number, color: number, place: () => [number, number, number] | null) {
  const mesh = new THREE.InstancedMesh(tuftGeo(rnd), grassMat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  let n = 0;
  for (let tries = 0; n < count && tries < count * 4; tries++) {
    const p = place(); if (!p) continue;
    const [x, z, s] = p;
    q.setFromAxisAngle(up, rnd() * Math.PI * 2);
    m.compose(new THREE.Vector3(x, -0.02, z), q, new THREE.Vector3(s * (0.8 + rnd() * 0.5), s, s * (0.8 + rnd() * 0.5)));
    mesh.setMatrixAt(n, m);
    mesh.setColorAt(n, c.set(color).multiplyScalar(0.8 + rnd() * 0.45).offsetHSL((rnd() - 0.5) * 0.04, 0, 0));
    n++;
  }
  mesh.count = n;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

// ---------- reusable props (sizes in metres, u = units per metre) ----------
function treeRound(k: Kit, x: number, z: number, h: number, leaf: number, bark = 0x6b5442, spread = 1, trunk = 0.3) {
  const r = k.rnd, trunkH = h * trunk, tr = h * 0.03;
  const lean = (r() - 0.5) * 0.12;
  k.add(cyl(tr * 0.65, tr, trunkH * 1.15, 7), bark, x, trunkH * 0.55, z, { ao: trunkH * 0.4, rz: lean });
  for (let i = 0; i < 3; i++) {
    const a = r() * Math.PI * 2;
    k.add(cyl(tr * 0.28, tr * 0.45, h * 0.28, 5), bark, x + Math.cos(a) * h * 0.06, trunkH + h * 0.1, z + Math.sin(a) * h * 0.06, { rx: Math.sin(a) * 0.7, rz: -Math.cos(a) * 0.7 });
  }
  const cr = h * 0.34 * spread;
  const blobs = 5 + Math.floor(r() * 3);
  for (let i = 0; i < blobs; i++) {
    const a = r() * Math.PI * 2, d = (i === 0 ? 0 : 0.35 + r() * 0.45) * cr;
    const by = trunkH + cr * 0.75 + (r() - 0.3) * cr * 0.8 + (i === 0 ? cr * 0.25 : 0);
    const br = cr * (0.5 + r() * 0.3) * (i === 0 ? 1.2 : 1);
    k.add(ico(br, 1), shade(leaf, 0.82 + r() * 0.3), x + Math.cos(a) * d, by, z + Math.sin(a) * d,
      { mat: 'leaf', jitter: br * 0.3, sway: 1, swayBase: 0, s: [1, 0.92, 1], vary: 0.12 });
  }
}

function treeCone(k: Kit, x: number, z: number, h: number, leaf: number, bark = 0x5a4434) {
  const r = k.rnd, tr = h * 0.03;
  k.add(cyl(tr * 0.7, tr, h * 0.3, 6), bark, x, h * 0.15, z, { ao: h * 0.1 });
  const tiers = 3 + Math.floor(r() * 2);
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, rr = h * (0.26 - t * 0.17), hh = h * (0.42 - t * 0.12);
    k.add(cone(rr, hh, 8), shade(leaf, 0.85 + r() * 0.25), x, h * (0.18 + t * 0.62) + hh / 2, z,
      { mat: 'leaf', jitter: rr * 0.18, sway: 1, swayBase: 0, ry: r() * 3, vary: 0.1 });
  }
}

function bush(k: Kit, x: number, z: number, rad: number, leaf: number, flowers?: number) {
  const r = k.rnd;
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = rad * 0.5 * r(), br = rad * (0.55 + r() * 0.35);
    k.add(ico(br, 1), shade(leaf, 0.8 + r() * 0.35), x + Math.cos(a) * d, br * 0.7, z + Math.sin(a) * d,
      { mat: 'leaf', jitter: br * 0.35, sway: 0.35, swayBase: 0, s: [1, 0.85, 1], vary: 0.12, ao: rad * 0.8 });
  }
  if (flowers !== undefined) for (let i = 0; i < 6; i++) {
    const a = r() * Math.PI * 2, d = rad * (0.5 + r() * 0.4);
    k.add(ico(rad * 0.13, 0), flowers, x + Math.cos(a) * d, rad * (0.6 + r() * 0.7), z + Math.sin(a) * d, { mat: 'leaf', sway: 0.35, swayBase: 0 });
  }
}

/** a straight fence from (x0,z0) to (x1,z1): posts every `bay` m, lap boards or pickets */
function fence(k: Kit, u: number, x0: number, z0: number, x1: number, z1: number, o: { h: number; color: number; style?: 'lap' | 'picket' | 'board'; post?: number }) {
  const L = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0);
  const bay = 1.8 * u, n = Math.max(1, Math.round(L / bay)), seg = L / n, H = o.h * u;
  k.at(x0, z0, ry, () => {
    for (let i = 0; i <= n; i++) k.add(box(0.1 * u, H + 0.08 * u, 0.1 * u), o.post ?? shade(o.color, 0.8), i * seg, (H + 0.08 * u) / 2, 0, { ao: H * 0.5 });
    for (let i = 0; i < n; i++) {
      const cx = i * seg + seg / 2;
      if (o.style === 'picket') {
        k.add(box(seg, 0.07 * u, 0.025 * u), o.color, cx, H * 0.3, 0.05 * u);
        k.add(box(seg, 0.07 * u, 0.025 * u), o.color, cx, H * 0.75, 0.05 * u);
        const pk = Math.floor(seg / (0.14 * u));
        for (let j = 0; j < pk; j++) k.add(box(0.08 * u, H * 0.95, 0.02 * u), o.color, i * seg + (j + 0.5) * seg / pk, H * 0.475, 0.075 * u, { vary: 0.05 });
      } else if (o.style === 'board') {
        const nb = Math.floor(seg / (0.15 * u));
        for (let j = 0; j < nb; j++) k.add(box(seg / nb * 0.96, H * (0.94 + k.rnd() * 0.04), 0.02 * u), shade(o.color, 0.9 + k.rnd() * 0.18), i * seg + (j + 0.5) * seg / nb, H * 0.48, 0.06 * u, { ao: H * 0.5 });
      } else {
        const nb = 7;
        for (let j = 0; j < nb; j++) k.add(box(seg * 0.98, H / nb * 1.05, 0.03 * u), shade(o.color, 0.88 + (j % 2) * 0.1 + k.rnd() * 0.06), cx, (j + 0.5) * H / nb, 0.02 * u, { rx: -0.06, ao: H * 0.6 });
      }
    }
  });
}

function windowAt(k: Kit, u: number, x: number, y: number, z: number, w: number, h: number, trim = 0xf2efe8) {
  k.add(box((w + 0.12) * u, (h + 0.12) * u, 0.06 * u), trim, x, y, z);
  k.add(box(w * u, h * u, 0.03 * u), 0x31475e, x, y, z + 0.03 * u, { mat: 'glass', vary: 0.02 });
  k.add(box(0.05 * u, h * u, 0.04 * u), trim, x, y, z + 0.05 * u);
  k.add(box((w + 0.2) * u, 0.06 * u, 0.12 * u), trim, x, y - (h / 2 + 0.06) * u, z + 0.05 * u);
}

/** back of a house; facade faces local +z. w, d in metres */
function house(k: Kit, u: number, x: number, z: number, ry: number, o: { w: number; d: number; storeys: number; wall: number; roof: number; trim?: number; door?: number; lamp?: boolean }) {
  const trim = o.trim ?? 0xf2efe8;
  k.at(x, z, ry, () => {
    const W = o.w * u, D = o.d * u, H = (o.storeys * 2.7 + 0.4) * u;
    k.add(box(W, H, D), o.wall, 0, H / 2, 0, { ao: 1.2 * u, vary: 0.03 });
    k.add(box(W + 0.06 * u, 0.45 * u, D + 0.06 * u), 0x8b8176, 0, 0.225 * u, 0, { vary: 0.03 });
    k.add(prism(D + 0.7 * u, D * 0.42, W + 0.5 * u), o.roof, 0, H, 0, { ry: Math.PI / 2, vary: 0.04 });
    k.add(box(W + 0.5 * u, 0.12 * u, 0.14 * u), 0x3b3d40, 0, H - 0.02 * u, D / 2 + 0.38 * u);   // gutter
    k.add(cyl(0.05 * u, 0.05 * u, H, 6), 0x3b3d40, W / 2 - 0.4 * u, H / 2, D / 2 + 0.1 * u);   // downpipe
    k.add(box(0.7 * u, 1.6 * u, 0.6 * u), shade(o.wall, 0.85), -W * 0.3, H + D * 0.32, -D * 0.1);   // chimney
    const cols = Math.max(2, Math.floor(o.w / 3));
    for (let s = 0; s < o.storeys; s++) for (let c = 0; c < cols; c++) {
      const wx = -W / 2 + (c + 0.5) * W / cols;
      if (s === 0 && c === Math.floor(cols / 2) && o.door !== undefined) {
        k.add(box(1.9 * u, 2.25 * u, 0.06 * u), trim, wx, 1.13 * u + 0.1 * u, D / 2);
        k.add(box(1.7 * u, 2.1 * u, 0.04 * u), 0x31475e, wx, 1.1 * u + 0.1 * u, D / 2 + 0.03 * u, { mat: 'glass', vary: 0.02 });
        k.add(box(0.06 * u, 2.1 * u, 0.06 * u), trim, wx, 1.15 * u, D / 2 + 0.05 * u);
        k.add(box(2.6 * u, 0.12 * u, 0.6 * u), 0x9c968c, wx, 0.06 * u, D / 2 + 0.3 * u);   // step
        if (o.lamp) k.add(box(0.15 * u, 0.22 * u, 0.1 * u), 0xffe2a8, wx + 1.3 * u, 2.3 * u, D / 2 + 0.08 * u, { mat: 'glow' });
      } else windowAt(k, u, wx, (s * 2.7 + 1.45) * u, D / 2, 1.2, 1.25, trim);
    }
  });
}

function shed(k: Kit, u: number, x: number, z: number, ry: number, wall = 0x7b9478, roof = 0x3a3b3e) {
  k.at(x, z, ry, () => {
    const W = 2.4 * u, D = 1.8 * u, H = 2.0 * u;
    k.add(box(W, H, D), wall, 0, H / 2 + 0.08 * u, 0, { ao: 0.8 * u, vary: 0.03 });
    k.add(box(W + 0.1 * u, 0.12 * u, D + 0.1 * u), 0x5c4a3a, 0, 0.06 * u, 0);
    for (let i = 0; i < 12; i++) k.add(box(0.02 * u, H, 0.02 * u), shade(wall, 0.82), -W / 2 + (i + 0.5) * W / 12, H / 2 + 0.08 * u, D / 2 + 0.01 * u, { vary: 0.02 });
    k.add(box(W + 0.4 * u, 0.08 * u, D + 0.5 * u), roof, 0, H + 0.25 * u, 0, { rx: 0.13 });
    k.add(box(0.85 * u, 1.75 * u, 0.05 * u), shade(wall, 0.75), -W * 0.22, 0.95 * u, D / 2 + 0.03 * u);
    k.add(box(0.05 * u, 0.15 * u, 0.06 * u), 0x2a2a2a, -W * 0.22 + 0.3 * u, 1.0 * u, D / 2 + 0.07 * u, { mat: 'metal' });
    windowAt(k, u, W * 0.25, 1.35 * u, D / 2 + 0.02 * u, 0.7, 0.55, 0xe9e4d8);
  });
}

/** low-poly hill ring with optional conifer treeline */
function hills(k: Kit, r0: number, r1: number, hMax: number, color: number, seed: number, trees?: { n: number; h: number; color: number }) {
  const noise = (a: number) => 0.5 + 0.3 * Math.sin(a * 3 + seed) + 0.2 * Math.sin(a * 7.3 + seed * 2.1) + 0.12 * Math.sin(a * 17.1 + seed * 0.7);
  const height = (a: number, v: number) => Math.pow(Math.sin(v * Math.PI), 1.3) * hMax * Math.max(0.15, noise(a)) * (0.85 + 0.15 * Math.sin(v * 9 + a * 5));
  const g = new THREE.PlaneGeometry(1, 1, 120, 6);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const a = (p.getX(i) + 0.5) * Math.PI * 2, v = p.getY(i) + 0.5, rr = r0 + v * (r1 - r0);
    p.setXYZ(i, Math.cos(a) * rr, height(a, v) - 0.03, Math.sin(a) * rr);
  }
  k.add(g, color, 0, 0, 0, { vary: 0.08 });
  if (trees) for (let i = 0; i < trees.n; i++) {
    const a = k.rnd() * Math.PI * 2, v = 0.05 + k.rnd() * 0.5, rr = r0 + v * (r1 - r0);
    const th = trees.h * (0.7 + k.rnd() * 0.6);
    k.add(cone(th * 0.28, th, 6), shade(trees.color, 0.8 + k.rnd() * 0.35), Math.cos(a) * rr, height(a, v) + th * 0.45, Math.sin(a) * rr, { vary: 0.1 });
  }
}

/** smooth heaped stockpiles (indexed, smooth normals) on the ground-detail material, merged into one mesh */
export const pileMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
function piles(rnd: () => number, list: [number, number, number, number, number][]) {
  const geos: THREE.BufferGeometry[] = [];
  for (const [x, z, r, h, col] of list) {
    const g = new THREE.CircleGeometry(r, 28, 0, Math.PI * 2);
    g.rotateX(-Math.PI / 2);
    const rings = 7, segs = 28, pos: number[] = [], idx: number[] = [], cols: number[] = [];
    const c = new THREE.Color(col), stretch = 0.8 + rnd() * 0.4, rot = rnd() * 3, ph = rnd() * 10;
    pos.push(x, h, z); cols.push(c.r, c.g, c.b);
    for (let i = 1; i <= rings; i++) for (let j = 0; j < segs; j++) {
      const t = i / rings, a = j / segs * Math.PI * 2, wob = 1 + 0.12 * Math.sin(a * 3 + ph) + 0.06 * Math.sin(a * 7 + ph * 2);
      const rr = r * t * wob, px = Math.cos(a) * rr * stretch, pz = Math.sin(a) * rr;
      const hh = h * Math.pow(1 - Math.pow(t, 1.7), 1.15) * (1 + 0.05 * Math.sin(a * 5 + ph + t * 4));
      pos.push(px * Math.cos(rot) - pz * Math.sin(rot) + x, Math.max(0, hh) - 0.01, px * Math.sin(rot) + pz * Math.cos(rot) + z);
      const k = 0.9 + 0.12 * t + (rnd() - 0.5) * 0.06; cols.push(c.r * k, c.g * k, c.b * k);
    }
    const v = (i: number, j: number) => i === 0 ? 0 : 1 + (i - 1) * segs + (j % segs);
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      if (i === 0) idx.push(0, v(1, j + 1), v(1, j));
      else idx.push(v(i, j), v(i, j + 1), v(i + 1, j), v(i, j + 1), v(i + 1, j + 1), v(i + 1, j));
    }
    g.dispose();
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    pg.setIndex(idx); pg.computeVertexNormals();
    geos.push(pg);
  }
  const m = new THREE.Mesh(mergeGeometries(geos)!, pileMat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

// ---------- the scenery object ----------
interface Fade { obj: THREE.Object3D; center: THREE.Vector3; radius: number; mats: THREE.Material[]; cur: number }

interface Ctx {
  u: number;                 // units per metre
  rnd: () => number;
  near: Kit;                 // casts shadows
  far: Kit;                  // no shadows
  group: THREE.Group;
  item: (fn: (k: Kit) => void) => void;   // a separately fadeable prop near the frame
}

export class Scenery {
  readonly group = new THREE.Group();
  private fades: Fade[] = [];
  private decorFades: Fade[] = [];

  constructor(readonly id: TierId, ground: number) {
    this.group.userData.scenery = true;
    const u = 1 / SCALE[id].metersPerUnit;
    const rnd = rng(id === 'Sandbox' ? 11 : id === 'Backyard' ? 22 : 33);
    const ctx: Ctx = {
      u, rnd, near: new Kit(rnd), far: new Kit(rnd), group: this.group,
      item: fn => { const k = new Kit(rnd); fn(k); const g = k.build({ fade: true }); this.group.add(g); this.register(g, this.fades); },
    };
    if (id === 'Sandbox') sandbox(ctx, ground);
    else if (id === 'Backyard') backyard(ctx, ground);
    else jobSite(ctx, ground);
    if (!ctx.near.empty) this.group.add(ctx.near.build({ cast: true }));
    if (!ctx.far.empty) this.group.add(ctx.far.build({ cast: false }));
  }

  private register(obj: THREE.Object3D, list: Fade[], own = true) {
    const b = new THREE.Box3().setFromObject(obj);
    const sph = b.getBoundingSphere(new THREE.Sphere());
    const mats: THREE.Material[] = [];
    obj.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (!own) { m.material = (m.material as THREE.Material).clone(); (m.material as THREE.Material).transparent = true; }
      mats.push(m.material as THREE.Material);
    });
    list.push({ obj, center: sph.center, radius: sph.radius, mats, cur: 1 });
  }

  /** make the tier's decor props (from themes.ts) fade too, if they are tall and close */
  adoptDecor(decor: THREE.Object3D) {
    this.decorFades = [];
    decor.updateMatrixWorld(true);
    for (const c of decor.children) {
      const b = new THREE.Box3().setFromObject(c);
      if (b.isEmpty() || b.max.y < 0.6) continue;
      const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
      if (Math.hypot(cx, cz) > 24 || b.max.x - b.min.x > 4.5 || b.max.z - b.min.z > 4.5) continue;   // skips the long tape-measure / scale-prop groups
      this.register(c, this.decorFades, false);
    }
  }

  private seg = new THREE.Line3(); private tmp = new THREE.Vector3();
  update(dt: number, camPos: THREE.Vector3, focus: THREE.Vector3, overhead: boolean) {
    this.seg.set(camPos, this.tmp.copy(focus).setY(focus.y + 0.3));
    const p = new THREE.Vector3();
    for (const f of this.fades.concat(this.decorFades)) {
      let target = 1;
      if (overhead) {
        this.seg.closestPointToPoint(f.center, true, p);
        if (p.distanceTo(f.center) < f.radius * 0.85 + 0.5) target = 0.12;
      }
      if (Math.abs(target - f.cur) < 0.001) continue;
      f.cur += (target - f.cur) * Math.min(1, dt * 7);
      if (Math.abs(target - f.cur) < 0.01) f.cur = target;
      for (const m of f.mats) { m.opacity = f.cur; m.depthWrite = f.cur > 0.9; }
    }
  }
}

// ---------- Sandbox: a real back garden around a toy sandbox (1 unit = 15 cm, so ~6.7 units per metre) ----------
function sandbox(c: Ctx, ground: number) {
  const { u, rnd, near, far } = c;
  // the house, seven metres behind the sandbox, with a paved patio and a stepping-stone path
  house(far, u, -12, -52 - 4.5 * u, 0, { w: 14, d: 9, storeys: 2, wall: 0xe9dfcb, roof: 0x8a4b3c, door: 1, lamp: true });
  const patio = { x0: -6.4 * u, x1: 3.2 * u, z0: -52, z1: -52 + 2.4 * u };
  for (let x = patio.x0; x < patio.x1 - 1; x += 0.6 * u) for (let z = patio.z0; z < patio.z1 - 1; z += 0.6 * u)
    far.add(box(0.58 * u, 0.05 * u, 0.58 * u), shade(0xc9bfae, 0.9 + rnd() * 0.15), x + 0.3 * u, 0.02 * u, z + 0.3 * u, { vary: 0.02 });
  // patio furniture: table, two chairs, pots
  far.at(-28, -48, 0.2, () => {
    far.add(cyl(0.45 * u, 0.45 * u, 0.04 * u, 16), 0x8c6a4a, 0, 0.74 * u, 0);
    far.add(cyl(0.04 * u, 0.06 * u, 0.72 * u, 6), 0x3a3a3a, 0, 0.36 * u, 0, { mat: 'metal' });
    for (const s of [-1, 1]) {
      far.add(box(0.45 * u, 0.04 * u, 0.45 * u), 0x8c6a4a, s * 0.8 * u, 0.45 * u, 0.1 * u);
      far.add(box(0.45 * u, 0.5 * u, 0.04 * u), 0x8c6a4a, s * 0.8 * u, 0.72 * u, (0.1 - s * 0.0 - 0.22) * u, { rx: -0.15 });
      for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) far.add(box(0.035 * u, 0.45 * u, 0.035 * u), 0x6b4f37, s * 0.8 * u + lx * u, 0.225 * u, (0.1 + lz) * u);
    }
  });
  for (const [x, z, s] of [[-46, -49, 1], [24, -49, 0.8], [-6, -48.5, 0.7]]) {
    far.add(cyl(0.28 * s * u, 0.2 * s * u, 0.45 * s * u, 10), 0xb8613e, x, 0.225 * s * u, z, { ao: 0.2 * u });
    far.at(x, z, 0, () => bush(far, 0, 0, 0.32 * s * u, 0x4f8a3a, rnd() < 0.5 ? 0xf26fa0 : 0xf5d33c), 0.35 * s * u);
  }
  for (let i = 0; i < 6; i++) {
    const t = i / 5, x = -10 + (-4 - -10) * t + Math.sin(t * 3) * 3, z = -38 + (-12 - -38) * t;
    near.add(cyl(1.6 + rnd() * 0.4, 1.7 + rnd() * 0.4, 0.3, 9), shade(0xb3aca0, 0.9 + rnd() * 0.15), x, 0.05, z, { ry: rnd() * 3, jitter: 0.2 });
  }
  // the big tree off to the west, with roots and leaf litter
  treeRound(far, -48, 22, 11 * u, 0x4f8a3a, 0x6a5444, 1.1);
  for (let i = 0; i < 5; i++) { const a = rnd() * Math.PI * 2; far.add(box(5, 1.4, 1.6), 0x6a5444, -48 + Math.cos(a) * 4, 0.3, 22 + Math.sin(a) * 4, { ry: -a, rz: 0.25, jitter: 0.5 }); }
  for (let i = 0; i < 140; i++) {
    const a = rnd() * Math.PI * 2, d = 6 + rnd() * 30;
    far.add(box(0.9, 0.05, 0.6), [0xc98b3c, 0xa8622f, 0xd4b04a, 0x7f8f3a][i % 4], -48 + Math.cos(a) * d, 0.02, 22 + Math.sin(a) * d, { ry: rnd() * 6, rx: (rnd() - .5) * .3 });
  }
  // a hedge down the east side, wooden fences south and west, a shed in the north-east corner
  for (let z = -50; z < 52; z += 4.5) bush(far, 52 + (rnd() - 0.5) * 2, z, 6.5, 0x3d7434);
  fence(far, u, -78, 62, 60, 62, { h: 1.8, color: 0x8a6446, style: 'lap' });
  fence(far, u, -78, -52, -78, 62, { h: 1.8, color: 0x8a6446, style: 'lap' });
  shed(far, u, 34, -44, -0.35);
  // beyond the fence: neighbours' trees and a rooftop
  for (const [x, z, h] of [[-20, 95, 13], [25, 105, 15], [-95, 30, 12], [-100, -30, 14], [70, 95, 11], [95, -40, 16], [90, 20, 12]] as const)
    treeRound(far, x, z, h * u, 0x467f3a, 0x6b5442, 1.15, 0.16);   // low canopies, so they read over the hedge from the kid's-eye view
  house(far, u, 90, -95, -0.6, { w: 10, d: 8, storeys: 2, wall: 0xd9c9b0, roof: 0x6e4a3c });
  // toys on the lawn (the bucket, spade and ball come from themes.ts)
  c.item(k => {   // red toy pickup, ~30 cm
    k.at(12.5, -1.5, 0.7, () => {
      k.add(box(1.2, 0.5, 2.1), 0xd8342c, 0, 0.55, 0, { mat: 'gloss' });
      k.add(box(1.1, 0.5, 0.8), 0xd8342c, 0, 1.05, 0.35, { mat: 'gloss' });
      k.add(box(1.0, 0.34, 0.05), 0x2b3f55, 0, 1.08, 0.77, { mat: 'glass' });
      for (const [wx, wz] of [[-0.62, 0.65], [0.62, 0.65], [-0.62, -0.65], [0.62, -0.65]]) k.add(cyl(0.3, 0.3, 0.22, 12), 0x1d1d1f, wx, 0.3, wz, { rz: Math.PI / 2 });
    });
  });
  near.at(-11.5, 9.5, 0.4, () => {   // green watering can
    near.add(cyl(0.6, 0.65, 1.2, 12), 0x3fa35a, 0, 0.6, 0, { mat: 'gloss' });
    near.add(cyl(0.08, 0.14, 1.4, 6), 0x3fa35a, 0.85, 0.75, 0, { rz: -0.9, mat: 'gloss' });
    near.add(new THREE.TorusGeometry(0.4, 0.07, 6, 12, Math.PI), 0x3fa35a, -0.1, 1.2, 0, { mat: 'gloss' });
  });
  near.add(cyl(0.8, 0.8, 0.08, 16), 0x2f86d8, -13, 0.1, -11.5, { mat: 'gloss', rx: 0.1 });   // frisbee
  near.add(ico(0.75, 1), 0xf3f1ea, 17, 0.73, 11, { mat: 'gloss', vary: 0.18 });               // football
  near.at(9.5, 13, -0.4, () => {   // orange toy rake
    near.add(box(0.12, 0.1, 3.2), 0xff7a1a, 0, 0.06, 0, { mat: 'gloss' });
    near.add(box(1.2, 0.12, 0.2), 0xff7a1a, 0, 0.08, 1.7, { mat: 'gloss' });
  });
  far.at(-22, -36, 0.5, () => {    // garden gnome by the patio
    far.add(cyl(0.45, 0.55, 1.1, 8), 0x2f6fb5, 0, 0.55, 0);
    far.add(ico(0.32, 1), 0xf0c8a0, 0, 1.35, 0);
    far.add(cone(0.4, 1.0, 8), 0xd8342c, 0, 2.0, 0);
    far.add(cone(0.3, 0.5, 8), 0xf3f1ea, 0, 1.15, 0.2, { rx: 2.6 });
  });
  // flowers and daisies in the lawn
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2, d = 9 + Math.pow(rnd(), 1.4) * 40, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (z < -45 || (z < -34 && x > patio.x0 - 2 && x < patio.x1 + 2)) continue;
    if (Math.hypot(x + 8.6, z + 3.5) < 1.3 || Math.hypot(x - 8.8, z - 5.2) < 1.0) continue;
    const daisy = rnd() < 0.7, hh = 0.5 + rnd() * 0.5;
    far.add(cyl(0.025, 0.03, hh, 3), 0x4f8a3a, x, hh / 2, z, { mat: 'leaf', sway: 1 });
    far.add(cyl(0.16, 0.12, 0.05, 7), daisy ? 0xf6f4ee : 0xf5c518, x, hh, z, { mat: 'leaf', sway: 1, swayBase: 0 });
    if (daisy) far.add(cyl(0.06, 0.06, 0.06, 5), 0xf5c518, x, hh + 0.03, z, { mat: 'leaf', sway: 1, swayBase: 0 });
  }
  // grass: tall to a toy, dense near the frame and thinning out (none growing up through the bucket and ball)
  const underToy = (x: number, z: number) => Math.hypot(x + 8.6, z + 3.5) < 1.3 || Math.hypot(x - 8.8, z - 5.2) < 1.0;
  const g = grass(rnd, 7000, shade(ground, 1.05), () => {
    const a = rnd() * Math.PI * 2, d = FRAME + 0.25 + Math.pow(rnd(), 1.7) * 46;
    const x = Math.cos(a) * d * 1.15, z = Math.sin(a) * d;
    if (Math.max(Math.abs(x), Math.abs(z)) < FRAME + 0.2) return null;
    if (underToy(x, z)) return null;
    if (z < -47 && x > patio.x0 - 2 && x < patio.x1 + 2) return null;
    if (z < -54) return null;
    return [x, z, 0.45 + rnd() * 0.55];
  });
  c.group.add(g);
  wind.uGrass.value = 0.16;
}

// ---------- Backyard: a suburban garden, 1 unit = 3 m ----------
function backyard(c: Ctx, ground: number) {
  const { u, rnd, near, far } = c;
  // the homeowners' house to the west with a patio, parasol and pots; fences round the plot; neighbours beyond
  house(far, u, -17.6, 0, Math.PI / 2, { w: 11, d: 8, storeys: 2, wall: 0xc9a383, roof: 0x5b4b45, door: 1, lamp: true });
  for (let x = -16.2; x < -13.4; x += 0.3) for (let z = -2.4; z < 2.4; z += 0.3)
    far.add(box(0.29, 0.03, 0.29), shade(0xbdb3a2, 0.9 + rnd() * 0.15), x + 0.15, 0.0, z + 0.15, { vary: 0.02 });
  far.at(-14.3, 1.2, 0, () => {
    far.add(cyl(0.012, 0.012, 0.75, 5), 0xdddddd, 0, 0.375, 0, { mat: 'metal' });
    far.add(cone(0.45, 0.16, 8), 0xe8e2d0, 0, 0.78, 0);
    far.add(cyl(0.18, 0.18, 0.01, 10), 0x8c6a4a, 0, 0.25, 0);
  });
  for (const [x, z] of [[-13.6, -2.2], [-13.6, 2.3], [-13.4, -1.6]]) {
    far.add(cyl(0.11, 0.08, 0.18, 8), 0xb8613e, x, 0.09, z);
    far.at(x, z, 0, () => bush(far, 0, 0, 0.12, 0x4f8a3a, 0xf26fa0), 0.14);
  }
  far.add(new THREE.TorusGeometry(0.2, 0.035, 5, 14), 0x2f9a4f, -14.1, 0.03, -2.6, { rx: Math.PI / 2, mat: 'gloss' });   // the hose
  fence(far, u, -14.5, -13, 15, -13, { h: 1.8, color: 0x8a6446, style: 'lap' });
  fence(far, u, -14.5, 13, 15, 13, { h: 1.8, color: 0x8a6446, style: 'lap' });
  fence(far, u, 15, -13, 15, 13, { h: 1.8, color: 0x7a5a40, style: 'board' });
  for (let i = 0; i < 4; i++) house(far, u, -10 + i * 9, -24 - (i % 2) * 2, Math.PI * (i % 2 ? 0 : 0.02), { w: 10 + (i % 3), d: 8, storeys: 2, wall: [0xd8cbb5, 0xc29a7c, 0xe5e0d6, 0xb88f74][i], roof: [0x5b4b45, 0x6e4a3c, 0x494a4f, 0x7a5040][i] });
  for (let i = 0; i < 3; i++) house(far, u, 26 + (i % 2) * 2, -9 + i * 9, -Math.PI / 2, { w: 10, d: 8, storeys: i === 1 ? 1 : 2, wall: [0xe5e0d6, 0xd8cbb5, 0xc29a7c][i], roof: [0x494a4f, 0x5b4b45, 0x6e4a3c][i] });
  for (let i = 0; i < 4; i++) house(far, u, -8 + i * 9, 25 + (i % 2) * 2, Math.PI, { w: 10, d: 8, storeys: 2, wall: [0xc29a7c, 0xe5e0d6, 0xd8cbb5, 0xc9a383][i], roof: [0x6e4a3c, 0x494a4f, 0x5b4b45, 0x5b4b45][i] });
  // garden: shed, washing line, trampoline, trees and shrubs along the fences
  shed(far, u, 12.6, -11.4, Math.PI * 0.75);
  c.item(k => {   // rotary washing line with a few things drying
    k.at(10.5, 9.5, 0.3, () => {
      k.add(cyl(0.012, 0.015, 0.62, 5), 0xc8ccd0, 0, 0.31, 0, { mat: 'metal' });
      for (let i = 0; i < 4; i++) k.add(box(0.5, 0.008, 0.008), 0xc8ccd0, Math.cos(i * Math.PI / 2) * 0.25, 0.6, Math.sin(i * Math.PI / 2) * 0.25, { ry: -i * Math.PI / 2, mat: 'metal' });
      for (const [a, col] of [[0.3, 0xf3f1ea], [1.2, 0x4a7fc1], [2.0, 0xe0413a], [3.6, 0xf2c418], [4.6, 0xf3f1ea]] as const)
        k.add(box(0.18, 0.2, 0.01), col, Math.cos(a) * 0.32, 0.5, Math.sin(a) * 0.32, { ry: -a + Math.PI / 2, mat: 'leaf', sway: 1, swayBase: 0.6 });
    });
  });
  near.at(-10.6, 9.6, 0, () => {   // trampoline
    near.add(cyl(0.6, 0.6, 0.01, 20), 0x1d1d1f, 0, 0.3, 0);
    near.add(new THREE.TorusGeometry(0.62, 0.04, 5, 24), 0x2f6fb5, 0, 0.31, 0, { rx: Math.PI / 2 });
    for (let i = 0; i < 6; i++) near.add(box(0.03, 0.3, 0.03), 0x6a6d72, Math.cos(i) * 0.58, 0.15, Math.sin(i) * 0.58, { mat: 'metal' });
  });
  c.item(k => treeRound(k, -11, -10.5, 13 * u, 0x4a8a3c));     // oak in the corner
  c.item(k => treeRound(k, 11.5, 3.2, 6 * u, 0x5b9a40));       // apple tree
  c.item(k => { treeRound(k, 9.8, -10, 9 * u, 0x6aa24a, 0xd9d4c8, 0.7); });  // birch by the shed
  c.item(k => treeCone(k, -12, 4.5, 8 * u, 0x2f5f33));
  for (let i = 0; i < 46; i++) {
    const side = i % 3, t = rnd();
    const [x, z] = side === 0 ? [-13 + t * 27, -12.5] : side === 1 ? [-13 + t * 27, 12.5] : [14.5, -12 + t * 24];
    if (Math.hypot(x - 12.6, z + 11.4) < 1.6) continue;
    bush(far, x, z, 0.25 + rnd() * 0.3, rnd() < 0.5 ? 0x3d7434 : 0x56873a, rnd() < 0.35 ? [0xf26fa0, 0xf5d33c, 0xffffff, 0xa86fe0][i % 4] : undefined);
  }
  // neighbours' trees above the fences and a treeline beyond the houses
  for (let i = 0; i < 34; i++) {
    const a = rnd() * Math.PI * 2, d = 17 + rnd() * 22;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (x < -15 && Math.abs(z) < 7) continue;
    (rnd() < 0.3 ? treeCone : treeRound)(far, x, z, (8 + rnd() * 10) * u, rnd() < 0.5 ? 0x4a8a3c : 0x3f7a37);
  }
  hills(far, 45, 110, 6, 0x5e8a48, 4, { n: 160, h: 4.5, color: 0x3f6a38 });
  // long grass at the fence bottoms and round the trees
  const g = grass(rnd, 2600, shade(ground, 1.15), () => {
    const r = rnd();
    let x: number, z: number;
    if (r < 0.75) { const side = Math.floor(rnd() * 3), t = rnd(); [x, z] = side === 0 ? [-14 + t * 29, -12.8 + rnd() * 0.5] : side === 1 ? [-14 + t * 29, 12.3 + rnd() * 0.5] : [14.3 + rnd() * 0.6, -13 + t * 26]; }
    else { const a = rnd() * Math.PI * 2, d = rnd() * 1.2; const tr = [[-11, -10.5], [11.5, 3.2], [9.8, -10]][Math.floor(rnd() * 3)]; x = tr[0] + Math.cos(a) * d; z = tr[1] + Math.sin(a) * d; }
    return [x, z, 0.1 + rnd() * 0.12];
  });
  c.group.add(g);
  wind.uGrass.value = 0.035;
}

// ---------- Job Site: full-size civil works, 1 unit = 5 m ----------
function jobSite(c: Ctx, ground: number) {
  const { u, rnd, near, far } = c;
  void ground;
  // site hoarding: mesh panels on concrete feet with a gap for the gate on the east side
  const panels = (x0: number, z0: number, x1: number, z1: number) => {
    const L = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0), n = Math.round(L / (3.5 * u)), seg = L / n;
    far.at(x0, z0, ry, () => {
      for (let i = 0; i < n; i++) {
        const cx = i * seg + seg / 2, H = 2 * u;
        far.add(box(0.7 * u, 0.14 * u, 0.25 * u), 0xb5b2aa, i * seg, 0.07 * u, 0);
        far.add(box(0.05 * u, H, 0.05 * u), 0xb9bec4, i * seg, H / 2, 0, { mat: 'metal' });
        far.add(box(seg, 0.04 * u, 0.04 * u), 0xb9bec4, cx, H, 0, { mat: 'metal' });
        far.add(box(seg, 0.04 * u, 0.04 * u), 0xb9bec4, cx, 0.2 * u, 0, { mat: 'metal' });
        far.add(box(seg, H - 0.2 * u, 0.01), i % 5 === 2 ? 0x2f5a3a : 0xc4cacf, cx, H / 2 + 0.1 * u, 0, { mat: i % 5 === 2 ? 'matte' : 'mesh' });
      }
    });
  };
  const F = 13.5;
  panels(-F, -F, F, -F); panels(-F, F, F, F); panels(-F, -F, -F, F); panels(F, -F, F, 1.2); panels(F, 6.8, F, F);
  // access road through the gate and a gravel yard
  far.add(box(70, 0.02, 1.3), 0x3d3d40, F + 35, -0.01, 4, { vary: 0.02 });
  far.add(box(70, 0.021, 0.06), 0xe8e4d8, F + 35, -0.005, 3.3, { vary: 0 });
  for (const z of [2.9, 5.1]) for (let i = 0; i < 4; i++) far.add(cone(0.07, 0.14, 8), 0xff6a1a, F + 1 + i * 1.6, 0.07, z, { mat: 'gloss' });
  // two-storey site cabins with stairs (the hi-vis crew from scale.ts stands in front)
  c.item(k => {
    k.at(10.5, -4.1, 0, () => {
      for (let s = 0; s < 2; s++) {
        k.add(box(1.25, 0.52, 0.5), s ? 0xe9e4d6 : 0x2f6fb5, 0, 0.27 + s * 0.53, 0, { ao: s ? 0 : 0.2 });
        for (let w = 0; w < 3; w++) windowAt(k, u, -0.4 + w * 0.4, 0.3 + s * 0.53, 0.25, 1.0, 0.9, 0xd5d5d5);
      }
      k.add(box(0.12, 0.02, 0.5), 0x6a6d72, -0.7, 0.53, 0, { mat: 'metal' });
      k.add(box(0.12, 0.02, 0.62), 0x6a6d72, -0.7, 0.27, 0.12, { rx: 0.75, mat: 'metal' });
      k.add(box(0.5, 0.06, 0.08), 0xf2c418, 0, 1.08, 0.26);
    });
  });
  // shipping container, toilets, skip, pallets of blocks
  far.at(10.2, -10.2, 0.1, () => {
    far.add(box(1.22, 0.52, 0.49), 0xa8432f, 0, 0.26, 0, { ao: 0.2 });
    for (let i = 0; i < 24; i++) far.add(box(0.012, 0.48, 0.5), 0x8f3828, -0.58 + i * 0.05, 0.26, 0);
  });
  for (let i = 0; i < 3; i++) far.add(box(0.22, 0.46, 0.22), i === 1 ? 0x3a8f4a : 0x2f6fb5, 12.2, 0.23, -6.8 + i * 0.26, { ao: 0.2 });
  far.at(-10.2, 11.3, 0.3, () => {
    far.add(box(0.72, 0.3, 0.36), 0xf2b417, 0, 0.17, 0, { ao: 0.15 });
    far.add(box(0.6, 0.06, 0.3), 0x6a5a48, 0, 0.3, 0, { jitter: 0.06 });
  });
  for (let i = 0; i < 6; i++) {
    const x = -11.8 + (i % 3) * 0.3, z = -11.8 + Math.floor(i / 3) * 0.3;
    far.add(box(0.24, 0.03, 0.24), 0x9c7a52, x, 0.015, z);
    far.add(box(0.22, 0.2, 0.22), 0x9a9792, x, 0.13, z, { vary: 0.05 });
  }
  // stockpiles: sand, gravel, topsoil
  c.group.add(piles(rnd, [[-10.8, -5.6, 2.2, 1.1, 0xc9a46a], [-11.2, 0.4, 2.0, 0.9, 0x8f8d88], [11, 10.8, 2.0, 1.1, 0x5a4532], [-6, -11.4, 1.6, 0.6, 0xb98a52]]));
  // concrete pipes for the drainage run
  for (let i = 0; i < 4; i++) far.add(cyl(0.12, 0.12, 0.5, 12), 0xa9a69f, -3 + i * 0.27, 0.12, 11.5, { rx: Math.PI / 2, vary: 0.04 });
  for (let i = 0; i < 3; i++) far.add(cyl(0.12, 0.12, 0.5, 12), 0xa9a69f, -2.86 + i * 0.27, 0.35, 11.5, { rx: Math.PI / 2, vary: 0.04 });
  // light towers: trailer, mast, four lamps that glow
  for (const [x, z, ry] of [[9.6, 0, 0.6], [-9.8, -9.6, 2.3], [-9.8, 8.8, -2.3]] as const) c.item(k => k.at(x, z, ry, () => {
    k.add(box(0.5, 0.18, 0.28), 0xf2b417, 0, 0.18, 0, { ao: 0.12 });
    for (const s of [-1, 1]) k.add(cyl(0.07, 0.07, 0.05, 10), 0x1d1d1f, 0, 0.07, s * 0.15, { rx: Math.PI / 2 });
    k.add(box(0.05, 1.8, 0.05), 0xd8d8d8, 0, 1.0, 0, { mat: 'metal' });
    k.add(box(0.5, 0.05, 0.05), 0xd8d8d8, 0, 1.88, 0, { mat: 'metal' });
    for (let i = 0; i < 4; i++) {
      k.add(box(0.11, 0.1, 0.06), 0x2a2a2c, -0.18 + i * 0.12, 1.96, 0.03);
      k.add(box(0.09, 0.08, 0.01), 0xfff3d6, -0.18 + i * 0.12, 1.96, 0.065, { mat: 'glow' });
    }
  }));
  // a parked excavator and a tipper truck (simple silhouettes; the real machines live in src/models)
  c.item(k => k.at(11.6, 7.4, 2.4, () => {
    for (const s of [-1, 1]) k.add(box(0.16, 0.18, 0.95), 0x2b2b2e, s * 0.24, 0.09, 0, { ao: 0.1 });
    k.add(box(0.5, 0.06, 0.5), 0x2b2b2e, 0, 0.2, 0);
    k.add(box(0.52, 0.26, 0.62), 0xd9a21b, 0, 0.36, -0.08, { mat: 'gloss' });
    k.add(box(0.2, 0.24, 0.22), 0xd9a21b, 0.15, 0.6, 0.12, { mat: 'gloss' });
    k.add(box(0.17, 0.16, 0.02), 0x31475e, 0.15, 0.62, 0.235, { mat: 'glass' });
    k.add(box(0.1, 0.1, 0.9), 0xd9a21b, -0.08, 0.68, 0.55, { rx: -0.55, mat: 'gloss' });
    k.add(box(0.08, 0.08, 0.6), 0xd9a21b, -0.08, 0.55, 1.05, { rx: 0.9, mat: 'gloss' });
    k.add(box(0.22, 0.16, 0.18), 0x3a3836, -0.08, 0.12, 1.25, { rx: 0.3 });
  }));
  c.item(k => k.at(-11.4, 4.3, -0.4, () => {
    for (const [wx, wz] of [[-0.24, 0.6], [0.24, 0.6], [-0.24, -0.25], [0.24, -0.25], [-0.24, -0.55], [0.24, -0.55]]) k.add(cyl(0.12, 0.12, 0.1, 12), 0x1d1d1f, wx, 0.12, wz, { rz: Math.PI / 2 });
    k.add(box(0.42, 0.08, 1.5), 0x2b2b2e, 0, 0.2, 0);
    k.add(box(0.5, 0.36, 0.36), 0xe9e4d6, 0, 0.42, 0.55, { mat: 'gloss' });
    k.add(box(0.44, 0.16, 0.02), 0x31475e, 0, 0.5, 0.735, { mat: 'glass' });
    k.add(box(0.52, 0.32, 0.95), 0xd8342c, 0, 0.42, -0.25, { mat: 'gloss' });
    k.add(box(0.44, 0.06, 0.85), 0xb98a52, 0, 0.6, -0.25, { jitter: 0.06 });
  }));
  // tower crane, jib weathervaned away from the site
  far.at(18.5, 10, Math.PI + 0.25, () => {   // north-east of the gate: in view from the seat on two of the three jobs
    const H = 8, w = 0.32;
    k4(far, w, H);
    far.add(box(0.5, 0.36, 0.4), 0xf2c418, 0.2, H + 0.18, 0.3, { mat: 'gloss' });
    far.add(box(0.3, 0.2, 0.02), 0x31475e, 0.2, H + 0.22, 0.51, { mat: 'glass' });
    for (let i = 0; i < 22; i++) {
      const x = -0.4 - i * 0.42;
      far.add(box(0.42, 0.03, 0.03), 0xf2b417, x, H + 0.4, 0.13, { mat: 'gloss' });
      far.add(box(0.42, 0.03, 0.03), 0xf2b417, x, H + 0.4, -0.13, { mat: 'gloss' });
      far.add(box(0.42, 0.03, 0.03), 0xf2b417, x, H + 0.72, 0, { mat: 'gloss' });
      far.add(box(0.03, 0.42, 0.03), 0xf2b417, x + 0.21, H + 0.56, 0.07, { rz: 0.6, mat: 'gloss' });
      far.add(box(0.03, 0.42, 0.03), 0xf2b417, x + 0.21, H + 0.56, -0.07, { rz: -0.6, mat: 'gloss' });
    }
    far.add(box(2.6, 0.12, 0.3), 0xf2b417, 1.4, H + 0.42, 0, { mat: 'gloss' });
    far.add(box(0.5, 0.5, 0.36), 0x9a9792, 2.4, H + 0.2, 0);
    far.add(box(0.06, 1.0, 0.06), 0xf2b417, 0, H + 0.9, 0, { mat: 'gloss' });
    far.add(box(0.03, 5.2, 0.03), 0x333333, -6.4, H - 2.2, 0, { mat: 'metal' });
    far.add(box(0.14, 0.16, 0.12), 0xf2b417, -6.4, H - 4.8, 0, { mat: 'gloss' });
  });
  // half-built neighbour: concrete frame, five floors
  far.at(-28, 22, 0.25, () => {
    for (let f = 0; f <= 5; f++) far.add(box(6, 0.06, 4), 0xa8a59e, 0, f * 0.7 + 0.03, 0, { vary: 0.03 });
    for (let f = 0; f < 5; f++) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++)
      far.add(box(0.08, 0.66, 0.08), 0xb5b2aa, -2.8 + i * 1.87, f * 0.7 + 0.39, -1.8 + j * 1.8);
    far.add(box(0.5, 4.2, 0.5), 0x9d9a93, 2.4, 2.1, 1.5);
  });
  // town and hills on the horizon
  for (let i = 0; i < 26; i++) {
    const a = -0.6 + rnd() * 2.4, d = 42 + rnd() * 30, w = 2 + rnd() * 4, h = 2 + rnd() * (rnd() < 0.2 ? 14 : 6);
    const dd = w * (0.6 + rnd() * 0.8), bx = Math.cos(a) * d, bz = Math.sin(a) * d;
    far.at(bx, bz, rnd() * 0.4, () => {
      far.add(box(w, h, dd), shade([0xc9c4b8, 0xb0aea8, 0xd8d0c0, 0x9ea4aa][i % 4], 0.9 + rnd() * 0.2), 0, h / 2, 0, { vary: 0.05 });
      for (let y = 0.45; y < h - 0.3; y += 0.7) far.add(box(w + 0.04, 0.22, dd + 0.04), 0x4a5866, 0, y, 0, { vary: 0.03 });
    });
  }
  hills(far, 70, 160, 22, 0x7d8a5c, 9, { n: 260, h: 4, color: 0x45603a });
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2, d = 20 + rnd() * 25, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (Math.abs(z - 4) < 3 && x > 0) continue;
    treeRound(far, x, z, (10 + rnd() * 10) * u, rnd() < 0.5 ? 0x5b7d3a : 0x4c6e36);
  }
  // weeds along the hoarding
  const g = grass(rnd, 1400, 0x7a8a4a, () => {
    const side = Math.floor(rnd() * 4), t = rnd() * 2 - 1, o = F + (rnd() - 0.3) * 0.4;
    const [x, z] = side === 0 ? [t * F, -o] : side === 1 ? [t * F, o] : side === 2 ? [-o, t * F] : [o, t * F];
    if (side === 3 && z > 1 && z < 7) return null;
    return [x, z, 0.05 + rnd() * 0.08];
  });
  c.group.add(g);
  wind.uGrass.value = 0.02;
}

/** square lattice mast */
function k4(k: Kit, w: number, H: number) {
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.add(box(0.04, H, 0.04), 0xf2b417, x * w / 2, H / 2, z * w / 2, { mat: 'gloss' });
  for (let y = 0; y < H; y += w) for (let s = 0; s < 4; s++) {
    const a = s * Math.PI / 2;
    k.at(Math.cos(a) * w / 2, Math.sin(a) * w / 2, -a + Math.PI / 2, () => {
      k.add(box(w, 0.025, 0.025), 0xf2b417, 0, y, 0, { mat: 'gloss' });
      k.add(box(w * 1.41, 0.02, 0.02), 0xf2b417, 0, y + w / 2, 0, { rz: (s % 2 ? 1 : -1) * Math.PI / 4, mat: 'gloss' });
    });
  }
}
