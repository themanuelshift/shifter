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

  smoke(x: number, y: number, z: number, black = 0, count = 1) {
    for (let k = 0; k < count; k++) {
      const shade = black > 0 ? 0x2a2a2a : 0x8d8d8d;
      this.spawn({ x, y, z, vx: (Math.random() - 0.5) * 0.15, vy: 0.5 + Math.random() * 0.3 + black * 0.4, vz: (Math.random() - 0.5) * 0.15,
        size: 0.035 + black * 0.03 + Math.random() * 0.02, life: 0.7 + black * 0.5, gravity: -0.4, drag: 1.2, grow: 1, color: jitter(shade, 0.08) });
    }
  }

  confetti(x: number, y: number, z: number, count = 120) {
    const cols = [0xf2b417, 0xe0413a, 0x47c4ff, 0x5cb85c, 0xffffff, 0xff7ac6];
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, s = 0.6 + Math.random() * 1.6;
      this.spawn({ x, y, z, vx: Math.cos(a) * s, vy: 2.5 + Math.random() * 2.5, vz: Math.sin(a) * s,
        size: 0.03 + Math.random() * 0.025, life: 2.2 + Math.random(), gravity: 3.2, drag: 1.4, grow: 0, ground: true, color: cols[k % cols.length] });
    }
  }

  clear() { this.n = 0; this.mesh.count = 0; }

  update(dt: number) {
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
