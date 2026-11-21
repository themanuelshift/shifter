import * as THREE from 'three';

// Pooled low-poly particles: dust, sand chunks, exhaust, confetti. One InstancedMesh, one draw call.
// Particles don't fade (opaque, flat-shaded) — they grow then shrink to nothing, which suits the toy look.

export interface Spawn {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  size?: number; life?: number;
  gravity?: number; drag?: number;
  color?: number;
  grow?: number;     // 0 = pop in at full size, 1 = swell from nothing
  ground?: boolean;  // die when hitting the sand
}

const MAX = 900;

export class Particles {
  readonly mesh: THREE.InstancedMesh;
  dustColor = 0xf3e3bf;
  clodColor = 0xd9b57a;
  private n = 0;
  private p = new Float32Array(MAX * 3);
  private v = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private maxLife = new Float32Array(MAX);
  private size = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private grow = new Float32Array(MAX);
  private spin = new Float32Array(MAX);
  private ground = new Uint8Array(MAX);
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3();
  private t = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(private heightAt: (x: number, z: number) => number) {
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, emissive: 0x3a3020 });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  spawn(o: Spawn) {
    if (this.n >= MAX) return;
    const i = this.n++;
    this.p[i * 3] = o.x; this.p[i * 3 + 1] = o.y; this.p[i * 3 + 2] = o.z;
    this.v[i * 3] = o.vx ?? 0; this.v[i * 3 + 1] = o.vy ?? 0; this.v[i * 3 + 2] = o.vz ?? 0;
    this.maxLife[i] = this.life[i] = o.life ?? 0.8;
    this.size[i] = o.size ?? 0.04;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 1.5;
    this.grow[i] = o.grow ?? 0.5;
    this.spin[i] = Math.random() * 10;
    this.ground[i] = o.ground ? 1 : 0;
    this.mesh.setColorAt(i, this.c.set(o.color ?? 0xe6cf9c));
  }

  /** a soft burst of dust */
  dust(x: number, y: number, z: number, count: number, spread = 0.6, color = this.dustColor, size = 0.05) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, s = spread * (0.3 + Math.random() * 0.7);
      this.spawn({ x: x + (Math.random() - 0.5) * 0.1, y: y + Math.random() * 0.05, z: z + (Math.random() - 0.5) * 0.1,
        vx: Math.cos(a) * s, vy: 0.3 + Math.random() * 0.5, vz: Math.sin(a) * s,
        size: size * (0.6 + Math.random() * 0.8), life: 0.6 + Math.random() * 0.6, gravity: -0.15, drag: 2.5, grow: 1, color: jitter(color) });
    }
  }

  /** chunky sand clods that arc and land */
  clods(x: number, y: number, z: number, count: number, dirX: number, dirZ: number, speed = 1.2) {
    for (let k = 0; k < count; k++) {
      this.spawn({ x, y: y + 0.05, z,
        vx: dirX * speed * (0.5 + Math.random()) + (Math.random() - 0.5) * 0.8,
        vy: 0.8 + Math.random() * 1.0,
        vz: dirZ * speed * (0.5 + Math.random()) + (Math.random() - 0.5) * 0.8,
        size: 0.025 + Math.random() * 0.025, life: 1.2, gravity: 6, drag: 0.3, grow: 0, ground: true, color: jitter(this.clodColor) });
    }
  }

  /** water thrown up: pale blue droplets that arc and drop back in (dirX/dirZ: which way they're flung) */
  splash(x: number, y: number, z: number, count: number, dirX = 0, dirZ = 0, speed = 1, size = 0.022) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, r = 0.35 + Math.random() * 0.65;
      this.spawn({ x: x + (Math.random() - 0.5) * 0.06, y: y + 0.01, z: z + (Math.random() - 0.5) * 0.06,
        vx: (dirX * (0.5 + Math.random() * 0.8) + Math.cos(a) * r * 0.7) * speed,
        vy: (0.9 + Math.random() * 1.1) * speed,
        vz: (dirZ * (0.5 + Math.random() * 0.8) + Math.sin(a) * r * 0.7) * speed,
        size: size * (0.5 + Math.random() * 0.9), life: 0.9, gravity: 7, drag: 0.5, grow: 0, ground: true,
        color: jitter(Math.random() < 0.55 ? 0xe2f3ff : 0xa9d6f2, 0.03) });
    }
  }

  /** exhaust: soft see-through puffs that swell and fade (solid little blobs read as flying rocks) */
  readonly puffs = new Puffs();
  smoke(x: number, y: number, z: number, black = 0, count = 1) {
    for (let k = 0; k < count; k++) this.puffs.spawn(x, y, z, black);
  }

  confetti(x: number, y: number, z: number, count = 120) {
    const cols = [0xf2b417, 0xe0413a, 0x47c4ff, 0x5cb85c, 0xffffff, 0xff7ac6];
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, s = 0.6 + Math.random() * 1.6;
      this.spawn({ x, y, z, vx: Math.cos(a) * s, vy: 2.5 + Math.random() * 2.5, vz: Math.sin(a) * s,
        size: 0.03 + Math.random() * 0.025, life: 2.2 + Math.random(), gravity: 3.2, drag: 1.4, grow: 0, ground: true, color: cols[k % cols.length] });
    }
  }

  clear() { this.n = 0; this.mesh.count = 0; this.puffs.clear(); }

  update(dt: number) {
    this.puffs.update(dt);
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      const i3 = i * 3;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.v[i3] *= dr; this.v[i3 + 2] *= dr; this.v[i3 + 1] = this.v[i3 + 1] * dr - this.grav[i] * dt;
      this.p[i3] += this.v[i3] * dt; this.p[i3 + 1] += this.v[i3 + 1] * dt; this.p[i3 + 2] += this.v[i3 + 2] * dt;
      if (this.ground[i] && this.v[i3 + 1] < 0 && this.p[i3 + 1] < this.heightAt(this.p[i3], this.p[i3 + 2])) {
        // settle: stop and shrink out quickly
        this.v[i3] = this.v[i3 + 1] = this.v[i3 + 2] = 0; this.grav[i] = 0; this.ground[i] = 0;
        this.life[i] = Math.min(this.life[i], 0.35); this.maxLife[i] = Math.max(this.maxLife[i], 0.7);
      }
      if (this.life[i] <= 0) { this.kill(i); continue; }
      i++;
    }
    for (let k = 0; k < this.n; k++) {
      const u = 1 - this.life[k] / this.maxLife[k]; // 0 → 1 over lifetime
      const g = this.grow[k];
      const env = g > 0 ? Math.min(1, u / (0.25 * g + 1e-3)) * (1 - Math.max(0, (u - 0.5) / 0.5)) : 1 - Math.max(0, (u - 0.7) / 0.3);
      const sc = this.size[k] * Math.max(0, env);
      this.spin[k] += dt * 3;
      this.q.setFromEuler(this.e.set(this.spin[k], this.spin[k] * 0.7, 0));
      this.m.compose(this.t.set(this.p[k * 3], this.p[k * 3 + 1], this.p[k * 3 + 2]), this.q, this.s.set(sc, sc, sc));
      this.mesh.setMatrixAt(k, this.m);
    }
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private kill(i: number) {
    const last = --this.n;
    if (i === last) return;
    for (const arr of [this.p, this.v]) { arr[i * 3] = arr[last * 3]; arr[i * 3 + 1] = arr[last * 3 + 1]; arr[i * 3 + 2] = arr[last * 3 + 2]; }
    for (const arr of [this.life, this.maxLife, this.size, this.grav, this.drag, this.grow, this.spin]) arr[i] = arr[last];
    this.ground[i] = this.ground[last];
    this.mesh.getColorAt(last, this.c); this.mesh.setColorAt(i, this.c);
  }
}

function jitter(hex: number, amt = 0.05) {
  const c = new THREE.Color(hex);
  const d = (Math.random() - 0.5) * amt * 2;
  c.r = Math.min(1, Math.max(0, c.r + d)); c.g = Math.min(1, Math.max(0, c.g + d)); c.b = Math.min(1, Math.max(0, c.b + d));
  return c.getHex();
}

/** Camera-facing soft smoke puffs: one instanced quad per puff, billboarded and faded in the shader. */
const PMAX = 256;
class Puffs {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(PMAX * 4);   // xyz, size
  private col = new Float32Array(PMAX * 4);   // rgb, alpha
  private vel = new Float32Array(PMAX * 3);
  private age = new Float32Array(PMAX);
  private life = new Float32Array(PMAX);
  private s0 = new Float32Array(PMAX);
  private a0 = new Float32Array(PMAX);
  private n = 0;
  private aPos: THREE.InstancedBufferAttribute;
  private aCol: THREE.InstancedBufferAttribute;
  private geo: THREE.InstancedBufferGeometry;

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    this.aPos = new THREE.InstancedBufferAttribute(this.pos, 4); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(this.col, 4); this.aCol.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aPuff', this.aPos);
    this.geo.setAttribute('aCol', this.aCol);
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
      vertexShader: `
        attribute vec4 aPuff; attribute vec4 aCol;
        varying vec2 vUv; varying vec4 vCol;
        #include <fog_pars_vertex>
        void main() {
          vec4 mvPosition = viewMatrix * vec4(aPuff.xyz, 1.0);
          mvPosition.xy += position.xy * aPuff.w;
          gl_Position = projectionMatrix * mvPosition;
          vUv = uv; vCol = aCol;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        varying vec2 vUv; varying vec4 vCol;
        #include <fog_pars_fragment>
        void main() {
          vec2 d = vUv - 0.5;
          float r = length(d) * 2.0;
          // a lumpy soft disc: brighter top, wobbly edge
          float edge = 0.85 + 0.12 * sin(atan(d.y, d.x) * 5.0 + vCol.a * 9.0);
          float a = smoothstep(edge, 0.15, r) * vCol.a;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vCol.rgb * (0.85 + 0.3 * vUv.y), a);
          #include <fog_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  spawn(x: number, y: number, z: number, black: number) {
    if (this.n >= PMAX) return;
    const i = this.n++;
    this.pos.set([x, y, z, 0], i * 4);
    const g = black > 0 ? 0.16 + Math.random() * 0.06 : 0.62 + Math.random() * 0.12;
    this.col.set([g, g, g * 1.02, 0], i * 4);
    this.vel.set([(Math.random() - 0.5) * 0.12, 0.35 + Math.random() * 0.2 + black * 0.3, (Math.random() - 0.5) * 0.12], i * 3);
    this.age[i] = 0;
    this.life[i] = 1.1 + black * 0.6 + Math.random() * 0.4;
    this.s0[i] = 0.05 + black * 0.05;
    this.a0[i] = black > 0 ? 0.75 : 0.42;
  }

  clear() { this.n = 0; this.geo.instanceCount = 0; }

  update(dt: number) {
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      const u = this.age[i] / this.life[i];
      if (u >= 1) {
        const l = --this.n;
        if (i !== l) {
          this.pos.copyWithin(i * 4, l * 4, l * 4 + 4); this.col.copyWithin(i * 4, l * 4, l * 4 + 4); this.vel.copyWithin(i * 3, l * 3, l * 3 + 3);
          this.age[i] = this.age[l]; this.life[i] = this.life[l]; this.s0[i] = this.s0[l]; this.a0[i] = this.a0[l];
        }
        continue;
      }
      const v = this.vel, p = this.pos, k = Math.max(0, 1 - 1.4 * dt);
      v[i * 3] *= k; v[i * 3 + 2] *= k; v[i * 3 + 1] *= Math.max(0, 1 - 0.8 * dt);
      p[i * 4] += v[i * 3] * dt; p[i * 4 + 1] += v[i * 3 + 1] * dt; p[i * 4 + 2] += v[i * 3 + 2] * dt;
      p[i * 4 + 3] = this.s0[i] * (1 + u * 4.5);                       // swells as it rises
      this.col[i * 4 + 3] = this.a0[i] * Math.min(1, u * 10) * (1 - u) * (1 - u);   // quick in, long fade
      i++;
    }
    this.geo.instanceCount = this.n;
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true;
  }
}
