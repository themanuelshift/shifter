import * as THREE from 'three';

// Rain: thin streaks falling through a box that follows the camera's focus, and little rings where drops
// land on water. `intensity` (0..1) sets how many drops are drawn, so it can drizzle in and tail off.

const N = 1600, RINGS = 220;

export class Rain {
  readonly group = new THREE.Group();
  intensity = 0;
  private drops = new Float32Array(N * 3);
  private speed = new Float32Array(N);
  private geo = new THREE.BufferGeometry();
  private pos = new Float32Array(N * 6);
  private rings: THREE.InstancedMesh;
  private ringAge = new Float32Array(RINGS).fill(9);
  private ringPos = new Float32Array(RINGS * 3);
  private ringNext = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  /** box: half-width of the rain column; len: streak length; fall: units per second */
  constructor(private box = 7, private height = 6, private len = 0.24, private fall = 8) {
    for (let i = 0; i < N; i++) this.respawn(i, 0, 0, Math.random() * height);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setDrawRange(0, 0);
    const lines = new THREE.LineSegments(this.geo, new THREE.LineBasicMaterial({ color: 0xd6e6f2, transparent: true, opacity: 0.5, depthWrite: false }));
    lines.frustumCulled = false;
    this.group.add(lines);
    const ring = new THREE.RingGeometry(0.72, 1, 14).rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(ring, new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.4, depthWrite: false }), RINGS);
    this.rings.frustumCulled = false;
    this.rings.renderOrder = 3;
    this.group.add(this.rings);
    this.group.visible = false;
  }

  private respawn(i: number, cx: number, cz: number, y: number) {
    this.drops[i * 3] = cx + (Math.random() * 2 - 1) * this.box;
    this.drops[i * 3 + 1] = y;
    this.drops[i * 3 + 2] = cz + (Math.random() * 2 - 1) * this.box;
    this.speed[i] = this.fall * (0.85 + Math.random() * 0.3);
  }

  /** ground: where a drop stops (sand or water surface); wet: does it land in water (ring) */
  update(dt: number, cx: number, cy: number, cz: number, ground: (x: number, z: number) => number, wet: (x: number, z: number) => boolean) {
    const active = Math.round(N * Math.min(1, Math.max(0, this.intensity)));
    this.group.visible = active > 0 || this.ringAge.some(a => a < 0.5);
    if (!this.group.visible) return;
    const B = this.box, slant = 0.25;   // a little wind
    for (let i = 0; i < active; i++) {
      const i3 = i * 3;
      let x = this.drops[i3], y = this.drops[i3 + 1], z = this.drops[i3 + 2];
      // keep the column centred on the focus as the camera moves
      if (x < cx - B) x += 2 * B; else if (x > cx + B) x -= 2 * B;
      if (z < cz - B) z += 2 * B; else if (z > cz + B) z -= 2 * B;
      const sp = this.speed[i];
      y -= sp * dt; x += sp * slant * 0.3 * dt;
      const g = ground(x, z);
      if (y < g) {
        if (wet(x, z) && Math.random() < 0.35) this.ring(x, g + 0.004, z);
        this.respawn(i, cx, cz, cy + this.height * (0.7 + Math.random() * 0.3));
        x = this.drops[i3]; y = this.drops[i3 + 1]; z = this.drops[i3 + 2];
      } else if (y > cy + this.height * 1.2) y = cy + this.height * Math.random();
      this.drops[i3] = x; this.drops[i3 + 1] = y; this.drops[i3 + 2] = z;
      const p = i * 6;
      this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
      this.pos[p + 3] = x - slant * this.len * 0.3; this.pos[p + 4] = y + this.len; this.pos[p + 5] = z;
    }
    this.geo.setDrawRange(0, active * 2);
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    for (let r = 0; r < RINGS; r++) {
      const a = (this.ringAge[r] += dt), life = 0.45;
      const sc = a < life ? 0.015 + (a / life) * 0.07 : 0;
      this.v.set(this.ringPos[r * 3], this.ringPos[r * 3 + 1], this.ringPos[r * 3 + 2]);
      this.m.compose(this.v, this.q, this.s.set(sc, 1, sc));
      this.rings.setMatrixAt(r, this.m);
    }
    this.rings.instanceMatrix.needsUpdate = true;
  }

  private ring(x: number, y: number, z: number) {
    const r = this.ringNext; this.ringNext = (r + 1) % RINGS;
    this.ringAge[r] = 0;
    this.ringPos[r * 3] = x; this.ringPos[r * 3 + 1] = y; this.ringPos[r * 3 + 2] = z;
  }

  clear() { this.intensity = 0; this.ringAge.fill(9); this.group.visible = false; }
}
