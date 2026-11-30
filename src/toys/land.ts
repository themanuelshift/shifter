import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Figure } from '../people';
import { floorAt, type Toy, type ToyCtx, type ToyStatus } from './index';
import { chalkLine, plastic } from './props';

// Mech Drop: MEGA MECH drops in from space, and both his feet have to land on flat, level sand or he topples
// like a tree. While you build, each footprint glows green when it's flat enough (and level with the other)
// and red when it isn't, so you know before you press G. A machine left in the ring gets landed on.

export interface LandDef {
  kind: 'land';
  /** the chalk landing ring */
  ring: [number, number]; ringR: number;
  /** his two footprints' centres, and a footprint's size (x across, z along) */
  feet: [number, number][]; foot: [number, number];
  /** flat enough: each foot's highest minus lowest sample, and how far apart the two feet's heights can be */
  maxRange: number; maxDiff: number;
}

const COUNT = 0.6;              // the countdown starts after "LET'S SEE!"
const DROP_AT = COUNT + 1.5;    // 3, 2, 1… then he drops
const DROP_T = 1.2, DROP_H = 5;
const WIN_AFTER = 2.5, FAIL_AFTER = 2.7;
const MACHINE_R = 1.0;          // a machine this close to the ring's middle gets landed on

interface Foot { lo: number; hi: number; mean: number; range: number; ok: boolean }
type Why = 'ok' | 'lump' | 'hole' | 'machine';

interface Mech {
  root: THREE.Group;      // the pivot he topples about (at his feet when standing)
  body: THREE.Group;      // the whole mech, its feet at y = 0
  upper: THREE.Group;     // hips up: dips for the superhero crouch
  legs: THREE.Group[];    // pistons that squash
  arms: THREE.Group[];    // shoulder joints
  pods: THREE.Object3D[]; // the rocket pods' tops (confetti comes out of them)
  boots: THREE.Object3D[];// jet nozzles under each foot
  flames: THREE.Mesh[];
  visor: THREE.MeshStandardMaterial;
}

/** MEGA MECH: a chunky toy battle robot, about 1.3 tall, feet 0.5 apart (centres at x = ±0.25), facing +z */
function megaMech(): Mech {
  const blue = plastic(0x2f6fd6, 0.4), white = plastic(0xeef0f2, 0.45), grey = plastic(0x8a929c, 0.4, 0.3), yel = plastic(0xf2b417, 0.4), red = plastic(0xe0413a, 0.4), dark = plastic(0x2a2e36, 0.5);
  const visor = new THREE.MeshStandardMaterial({ color: 0x1b6f86, emissive: 0x33e0ff, emissiveIntensity: 1.2, roughness: 0.2 });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa31a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const add = (p: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o;
  };
  const rbox = (x: number, y: number, z: number, r = 0.03) => new RoundedBoxGeometry(x, y, z, 2, r);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const legs: THREE.Group[] = [], boots: THREE.Object3D[] = [], flames: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    // a big square foot with a yellow toe cap and a jet nozzle, then a piston leg up to the hip
    add(body, rbox(0.22, 0.08, 0.34, 0.025), grey, s * 0.25, 0.04, 0);
    add(body, rbox(0.2, 0.05, 0.08, 0.02), yel, s * 0.25, 0.07, 0.14);
    const boot = new THREE.Group(); boot.position.set(s * 0.25, 0, -0.06); body.add(boot); boots.push(boot);
    add(boot, new THREE.CylinderGeometry(0.05, 0.065, 0.06, 10), dark, 0, 0.0, 0);
    const fl = add(boot, new THREE.ConeGeometry(0.06, 0.4, 10).rotateX(Math.PI).translate(0, -0.2, 0), flameMat, 0, -0.03, 0);
    fl.castShadow = false; fl.visible = false; flames.push(fl);
    const leg = new THREE.Group(); leg.position.set(s * 0.25, 0.08, 0); body.add(leg); legs.push(leg);
    add(leg, new THREE.CylinderGeometry(0.045, 0.045, 0.26, 10), white, 0, 0.13, 0);
    add(leg, new THREE.CylinderGeometry(0.07, 0.075, 0.12, 10), blue, 0, 0.06, 0);
    add(leg, new THREE.SphereGeometry(0.075, 10, 8), grey, 0, 0.27, 0.0);
    add(leg, rbox(0.13, 0.2, 0.15), blue, 0, 0.4, 0);
  }
  const upper = new THREE.Group(); upper.position.y = 0.52; body.add(upper);
  add(upper, rbox(0.5, 0.1, 0.2), grey, 0, 0.03, 0);
  add(upper, rbox(0.62, 0.42, 0.38, 0.06), blue, 0, 0.3, 0);
  add(upper, rbox(0.4, 0.22, 0.04, 0.02), white, 0, 0.32, 0.19);
  // a yellow star on his chest
  const star = new THREE.Shape();
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, r = k % 2 ? 0.035 : 0.08; star[k ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
  add(upper, new THREE.ExtrudeGeometry(star, { depth: 0.015, bevelEnabled: false }), yel, 0, 0.32, 0.205);
  // the head: a white helmet with a glowing visor and a little red antenna
  add(upper, rbox(0.26, 0.2, 0.24, 0.05), white, 0, 0.62, 0);
  add(upper, rbox(0.22, 0.06, 0.04, 0.015), visor, 0, 0.63, 0.12);
  add(upper, new THREE.CylinderGeometry(0.008, 0.008, 0.12, 5), grey, 0.08, 0.77, -0.02);
  add(upper, new THREE.SphereGeometry(0.02, 8, 6), red, 0.08, 0.84, -0.02);
  // rocket pods on his shoulders, red nose cones poking up
  const pods: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const pod = new THREE.Group(); pod.position.set(s * 0.4, 0.5, -0.04); upper.add(pod);
    add(pod, rbox(0.18, 0.18, 0.26, 0.04), white, 0, 0.09, 0);
    for (const [dx, dz] of [[-0.04, -0.06], [0.04, -0.06], [-0.04, 0.06], [0.04, 0.06]]) add(pod, new THREE.ConeGeometry(0.03, 0.07, 8), red, dx, 0.21, dz);
    const top = new THREE.Object3D(); top.position.y = 0.25; pod.add(top); pods.push(top);
  }
  // arms: a shoulder ball, a white upper arm, a blue forearm and a big grey fist
  const arms = [-1, 1].map(s => {
    const j = new THREE.Group(); j.position.set(s * 0.37, 0.42, 0); upper.add(j);
    add(j, new THREE.SphereGeometry(0.07, 10, 8), grey);
    add(j, new THREE.CylinderGeometry(0.04, 0.04, 0.18, 8), white, s * 0.03, -0.12, 0);
    add(j, rbox(0.11, 0.18, 0.12), blue, s * 0.03, -0.27, 0.0);
    add(j, rbox(0.12, 0.11, 0.12, 0.035), grey, s * 0.03, -0.41, 0.0);
    j.rotation.z = s * 0.12;
    return j;
  });
  return { root, body, upper, legs, arms, pods, boots, flames, visor };
}

/** a chunky boot print (white on clear, the material tints it green or red): a sole outline, tread bars, a toe
 *  cap at the front (+z). No canvas headless, so null there */
function bootPrint(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 96;
  const x = cv.getContext('2d')!, rr = (a: number, b: number, w: number, h: number, r: number) => { x.beginPath(); x.roundRect(a, b, w, h, r); };
  x.fillStyle = 'rgba(255,255,255,0.35)'; rr(4, 4, 56, 88, 14); x.fill();
  x.strokeStyle = '#fff'; x.lineWidth = 6; rr(5, 5, 54, 86, 13); x.stroke();
  x.fillStyle = '#fff';
  for (let k = 0; k < 4; k++) x.fillRect(15, 14 + k * 14, 34, 6);
  rr(12, 72, 40, 14, 6); x.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Mech Drop: flatten the landing circle so MEGA MECH's two feet land flat and level. */
export class LandToy implements Toy {
  readonly goal = '🤖 Flatten the landing circle till both footprints glow green';
  readonly brief = ['🤖 MEGA MECH is dropping in from space! Both his feet have to land on flat, level sand',
    'Cut the lump down and push the sand into the hole. When both footprints glow green he can land. Then drive out of the circle!'];
  failMsg = ''; winMsg = '';
  note: [string, number] | null = null;
  readonly focus = new THREE.Vector3();
  private T = 0;
  private why: Why = 'ok';
  private landY = 0;
  private tipAxis = new THREE.Vector3(0, 0, 1);
  private pivot = new THREE.Vector3();
  private beeps = 0;
  private landed = false;
  private clanked = false;
  private popped = 0;
  private glowT = 0;
  private bump = 0;            // the machine he lands on: how high its roof is
  private heard = new Set<string>(); private downAt = 0;   // the sound beats already heard this run, when he hit the sand
  private green: boolean[] = []; private redT = [0, 0];   // the footprints while you build (for their "ding!")
  // visuals (none headless)
  private mech: Mech | null = null;
  private prints: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private relay: (() => void) | null = null;
  private glint: THREE.Mesh | null = null;
  private shadow: THREE.Mesh | null = null;
  private sandy = new Figure(2, 0.45, 0x2e7d32);
  private doll = new Figure(3, 0.4, 0xff7ac6);
  private fans: [Figure, [number, number]][];

  constructor(private d: LandDef, private c: ToyCtx) {
    const [rx, rz] = d.ring;
    this.fans = [[this.sandy, [rx + 1.55, rz - 1.45]], [this.doll, [rx + 1.95, rz - 1.1]]];
  }

  /** each foot: a 3 x 3 grid of samples over its footprint */
  private feet(): Foot[] {
    const { terrain: t, wallTop: w } = this.c, [fw, fl] = this.d.foot, ax = fw / 2 - 0.02, az = fl / 2 - 0.03;
    return this.d.feet.map(([x, z]) => {
      const s: number[] = [];
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) s.push(floorAt(t, w, x + a * ax, z + b * az));
      const lo = Math.min(...s), hi = Math.max(...s), mean = s.reduce((p, q) => p + q, 0) / s.length;
      return { lo, hi, mean, range: hi - lo, ok: hi - lo <= this.d.maxRange };
    });
  }

  /** the rule the footprints glow by: each one flat, and the two level with each other (if they're not, the
   *  one further from the rest of the circle is the odd one out) */
  private glows(f = this.feet()) {
    const ok = f.map(q => q.ok);
    if (Math.abs(f[0].mean - f[1].mean) > this.d.maxDiff) {
      const pad = this.padLevel(), odd = Math.abs(f[0].mean - pad) > Math.abs(f[1].mean - pad) ? 0 : 1;
      ok[odd] = false;
    }
    return ok;
  }

  /** the average floor over the whole ring */
  private padLevel() {
    const [rx, rz] = this.d.ring, R = this.d.ringR; let s = 0, n = 0;
    for (let x = -R; x <= R; x += 0.15) for (let z = -R; z <= R; z += 0.15) {
      if (x * x + z * z > R * R) continue;
      s += floorAt(this.c.terrain, this.c.wallTop, rx + x, rz + z); n++;
    }
    return s / n;
  }

  private parked() {
    const [rx, rz] = this.d.ring;
    return (this.c.machines?.() ?? []).find(m => Math.hypot(m.x - rx, m.z - rz) < MACHINE_R) ?? null;
  }

  setup() {}

  visuals(g: THREE.Group) {
    const [rx, rz] = this.d.ring, R = this.d.ringR, pts: [number, number][] = [];
    for (let k = 0; k < 32; k++) { const a = k / 32 * Math.PI * 2; pts.push([rx + Math.cos(a) * R, rz + Math.sin(a) * R]); }
    this.relay = chalkLine(g, this.c.terrain, pts, true);
    // the two footprints: a see-through boot print draped over the sand, green or red
    const [fw, fl] = this.d.foot, tex = bootPrint();
    this.prints = this.d.feet.map(() => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xff4040, map: tex, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(fw, fl, 6, 8).rotateX(-Math.PI / 2), mat);
      m.renderOrder = 2; g.add(m);
      return { m, mat };
    });
    this.mech = megaMech(); g.add(this.mech.root);
    this.glint = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.glint.visible = false; g.add(this.glint);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
    this.shadow.visible = false; this.shadow.renderOrder = 3; g.add(this.shadow);
    for (const [f] of this.fans) g.add(f.root);
    this.drape();
    this.home();
  }

  /** lay the footprints on the sand and colour them (4 times a second); which ones are green */
  private drape() {
    if (!this.mech) return null;
    const t = this.c.terrain, ok = this.glows();
    this.prints.forEach(({ m, mat }, i) => {
      const [x, z] = this.d.feet[i], pos = m.geometry.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < pos.count; k++) pos.setY(k, floorAt(t, this.c.wallTop, x + pos.getX(k), z + pos.getZ(k)) + 0.012);
      pos.needsUpdate = true; m.geometry.computeBoundingSphere();
      m.position.set(x, 0, z);
      mat.color.set(ok[i] ? 0x3bff6a : 0xff3b3b);
    });
    this.relay?.();
    return ok;
  }
  /** a footprint you've just got flat goes green: "ding!" (higher when they're both green). It has to have been red
   *  a moment first, so one flickering on the edge doesn't ding away */
  private chime(ok: boolean[]) {
    ok.forEach((g, i) => {
      if (g && !this.green[i] && this.redT[i] >= 0.75) this.c.sound.fx('ding', { take: ok.every(Boolean) ? 2 : 1, gain: 0.7 });
      this.redT[i] = g ? 0 : this.redT[i] + 0.25;
    });
    this.green = ok;
  }
  /** true the first time this run: a sound beat that only goes off once */
  private once(k: string) { if (this.heard.has(k)) return false; this.heard.add(k); return true; }

  /** the mech parked out of sight up in space, the fans standing by the ring */
  private home() {
    if (!this.mech) return;
    const me = this.mech;
    me.root.visible = false; me.root.quaternion.identity(); me.body.position.set(0, 0, 0);
    me.upper.position.y = 0.52; me.legs.forEach(l => { l.scale.y = 1; });
    me.arms.forEach((a, i) => a.rotation.set(0, 0, (i ? 1 : -1) * 0.12));
    me.flames.forEach(f => { f.visible = false; });
    me.visor.emissiveIntensity = 1.2;
    this.glint!.visible = false; this.shadow!.visible = false;
    const [rx, rz] = this.d.ring;
    for (const [f, [x, z]] of this.fans) { f.root.position.set(x, this.c.terrain.heightAt(x, z), z); f.root.rotation.y = Math.atan2(rx - x, rz - z); }
  }

  idle(dt: number) {
    this.glowT -= dt;
    if (this.glowT <= 0) { this.glowT = 0.25; const ok = this.drape(); if (ok) this.chime(ok); }
    if (this.mech && this.T !== 0) { this.T = 0; this.home(); this.sandy.pose(); this.doll.pose(); }
    if (this.mech) { const pulse = 0.8 + Math.sin(performance.now() * 0.006) * 0.15; for (const p of this.prints) p.mat.opacity = pulse; }
    for (const [f] of this.fans) f.update(dt);
    this.focus.set(this.d.ring[0], 0.5, this.d.ring[1]);
  }

  start() {
    this.T = 1e-6; this.beeps = 0; this.landed = false; this.clanked = false; this.popped = 0;
    // the verdict is set the moment he starts down: what's under his feet, and whether something's parked there
    const f = this.feet(), ok = this.glows(f), m = this.parked(), [rx, rz] = this.d.ring;
    const mean = (f[0].mean + f[1].mean) / 2;
    if (m) this.why = 'machine';
    else if (ok[0] && ok[1]) this.why = 'ok';
    else if (f.some(q => !q.ok && q.hi > mean + 0.04)) this.why = 'lump';
    else this.why = 'hole';
    // which way he'd go over: downhill across his feet (or off the machine), snapped to along or across them
    const [a, b] = this.d.feet, sx = (f[1].mean - f[0].mean) / (b[0] - a[0] || 1);
    let ux = -sx, uz = 0;
    if (m) { ux = rx - m.x; uz = rz - m.z; if (Math.hypot(ux, uz) < 0.1) { ux = 1; uz = 0; } }
    else if (Math.abs(sx) < 0.05) {
      // the feet are level, but one is lumpy: go over on that foot's side
      const bad = f[0].range > f[1].range ? 0 : 1; ux = bad ? 1 : -1;
    }
    const along = Math.abs(ux) >= Math.abs(uz);
    ux = along ? Math.sign(ux) || 1 : 0; uz = along ? 0 : Math.sign(uz);
    this.tipAxis.set(0, 1, 0).cross(new THREE.Vector3(ux, 0, uz)).normalize();
    // he lands on the highest bits under his feet, and goes over the outside edge of a foot on the low side
    this.landY = Math.max(f[0].hi, f[1].hi) - (this.why === 'ok' ? Math.max(f[0].range, f[1].range) * 0.5 : 0);
    this.bump = m ? 0.42 : 0;
    const [fw, fl] = this.d.foot, cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
    this.pivot.set(cx + ux * (Math.abs(b[0] - a[0]) / 2 + fw / 2), this.landY + this.bump, cz + uz * fl / 2);
    this.focus.set(rx, this.landY + 0.7, rz);
    this.drape();
    this.heard.clear();
  }

  update(dt: number): ToyStatus {
    this.T += dt;
    if (this.landed) this.focus.set(this.d.ring[0], this.landY + 0.6, this.d.ring[1]);
    const T = this.T, [rx, rz] = this.d.ring;
    // 3, 2, 1… and a glint up in the sky
    if (this.beeps < 3 && T >= COUNT + this.beeps * 0.5) {
      this.note = [['3…', '2…', '1…'][this.beeps], 0.5];
      // "Beep boop!" (it waits for "Let's see!" to finish, so it comes on the 2)
      if (!this.beeps) this.c.sound.say('beepboop', { prio: 4.5, wait: 1 }); else this.c.sound.hit(0.006);
      this.beeps++;
    }
    if (T >= COUNT + 0.4 && this.once('glint')) this.c.sound.fx('ding', { take: 2, gain: 0.6 });   // the glint up in the sky
    const sinceLand = T - DROP_AT - DROP_T;
    // a falling-bomb whistle on the way down (the first second of it, its pitch dropping as he falls)
    if (T >= DROP_AT - 0.05 && sinceLand < 0) this.c.sound.loop('whistle', 0.8, 1.25 - 0.4 * Math.max(0, (T - DROP_AT) / DROP_T));
    if (!this.landed && sinceLand >= 0) this.touchdown();
    this.animate(dt, T, sinceLand);
    // the camera looks up for the glint, then follows him down
    const base = this.landY + this.bump, u = Math.min(1, Math.max(0, (T - DROP_AT) / DROP_T));
    if (sinceLand < 0) this.focus.set(rx, base + 0.6 + DROP_H * (1 - u * u) * 0.45, rz);
    if (this.why === 'ok' && sinceLand >= WIN_AFTER) {
      this.winMsg = 'SUPERHERO LANDING! MEGA MECH stuck it.';
      return 'win';
    }
    if (this.why !== 'ok' && sinceLand >= FAIL_AFTER) {
      this.failMsg = this.why === 'machine' ? 'BONK!<small>He landed on your dozer! Drive out of the circle first</small>'
        : this.why === 'lump' ? 'TIMBERRR!<small>His foot landed on a lump. Cut it down flat till both footprints glow green</small>'
        : 'TIMBERRR!<small>His foot landed in a hole. Fill it in till both footprints glow green</small>';
      return 'fail';
    }
    return 'running';
  }

  private touchdown() {
    this.landed = true;
    const [rx, rz] = this.d.ring, y = this.landY;
    this.c.shake(0.25); this.c.sound.hit(0.05);
    for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; this.c.fx.dust(rx + Math.cos(a) * 0.45, y, rz + Math.sin(a) * 0.45, 1, 1.4, undefined, 0.09); }
    for (const [x, z] of this.d.feet) this.c.fx.clods(x, y, z, 6, x < rx ? -1 : 1, 0, 1.2);
    if (this.why === 'machine') this.c.sound.say('boing');   // (on your dozer)
    else this.c.sound.fx('boom');
    if (this.why === 'ok') { this.sandy.play('cheer'); this.doll.play('clap'); }
  }

  /** the drop, the landing, and the superhero pose or the TIMBERRR (only with visuals) */
  private animate(dt: number, T: number, sinceLand: number) {
    const me = this.mech;
    for (const [f] of this.fans) f.update(dt);
    if (!me) return;
    const [a, b] = this.d.feet, cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, base = this.landY + this.bump;
    // the glint, then the shadow growing as he comes down
    this.glint!.visible = T > COUNT && T < DROP_AT + 0.2;
    this.glint!.position.set(cx, base + DROP_H - 0.2, cz);
    this.glint!.scale.setScalar(0.6 + Math.abs(Math.sin(T * 14)) * 0.9); this.glint!.rotation.y = T * 4;
    this.shadow!.visible = T > COUNT + 0.5;
    const u = Math.min(1, Math.max(0, (T - DROP_AT) / DROP_T));
    this.shadow!.position.set(cx, this.c.terrain.heightAt(cx, cz) + 0.02, cz);
    this.shadow!.scale.setScalar(0.3 + 0.9 * u);
    (this.shadow!.material as THREE.MeshBasicMaterial).opacity = 0.1 + 0.25 * u;
    me.root.visible = T >= DROP_AT - 0.05;
    if (sinceLand < 0) {
      // falling out of the sky, faster and faster, jet boots blazing
      const y = base + DROP_H * (1 - u * u);
      me.root.quaternion.identity(); me.root.position.set(cx, y, cz); me.body.position.set(0, 0, 0);
      me.flames.forEach(f => { f.visible = true; f.scale.set(1, 0.7 + Math.random() * 0.6, 1); });
      me.arms.forEach((q, i) => q.rotation.set(-0.3, 0, (i ? 1 : -1) * 0.5));
      if (T >= DROP_AT && Math.random() < dt * 30) for (const bt of me.boots) {
        const p = bt.getWorldPosition(new THREE.Vector3());
        this.c.fx.smoke(p.x, p.y - 0.15, p.z, 0, 1);
        this.c.fx.spawn({ x: p.x, y: p.y - 0.1, z: p.z, vx: (Math.random() - 0.5) * 0.6, vy: -2.5, vz: (Math.random() - 0.5) * 0.6, size: 0.04, life: 0.35, gravity: 2, drag: 1, grow: 0, color: Math.random() < 0.5 ? 0xff8a1a : 0xffd34d });
      }
      return;
    }
    me.flames.forEach(f => { f.visible = false; });
    if (this.why === 'ok') {
      // the superhero crouch: dip down, then rise; visor flares, pods pop confetti twice
      const c = sinceLand < 0.6 ? Math.sin(Math.PI * sinceLand / 0.6) : 0;
      me.upper.position.y = 0.52 - 0.15 * c;
      me.legs.forEach(l => { l.scale.y = 1 - 0.32 * c; });
      const up = Math.min(1, Math.max(0, (sinceLand - 0.6) / 0.3));
      me.arms.forEach((q, i) => q.rotation.set(-0.6 * c, 0, (i ? 1 : -1) * (0.5 + 2.1 * up)));
      me.visor.emissiveIntensity = sinceLand > 0.6 ? 1.2 + 3 * Math.max(0, 1 - (sinceLand - 0.6) * 1.2) : 1.2;
      // the sounds: the fans cheer, "Ta-daaa!" for the pose, and "Woo-HOO!" with the second pod (it takes over the
      // ta-da's tail; the first pod pops under the ta-da)
      if (sinceLand >= 0.2 && this.once('yay')) this.c.sound.fx('yay', { gain: 0.55 });
      if (sinceLand >= 0.6 && this.once('tada')) this.c.sound.say('tada');
      for (const at of [0.9, 1.4]) if (this.popped < 2 && sinceLand >= at && this.popped === (at < 1 ? 0 : 1)) {
        this.popped++;
        for (const p of me.pods) { const w = p.getWorldPosition(new THREE.Vector3()); this.c.fx.confetti(w.x, w.y, w.z, 70); }
        if (this.popped === 2) this.c.sound.say('woohoo', { prio: 5.5 });
      }
      me.body.rotation.y = sinceLand > 1.2 ? Math.sin((sinceLand - 1.2) * 6) * 0.12 : 0;
      return;
    }
    // TIMBERRR: he rocks toward the low side twice, then goes over stiff as a plank
    const s = sinceLand;
    let ang: number;
    if (s < 0.5) ang = 0.25 * Math.sin(Math.PI * s / 0.5);
    else if (s < 1.15) ang = 0.45 * Math.sin(Math.PI * (s - 0.5) / 0.65);
    else ang = Math.min(Math.PI / 2 - 0.08, 0.05 + 1.5 * ((s - 1.15) / 0.6) ** 2);
    if (this.why === 'machine') ang = s < 0.25 ? 0 : Math.min(Math.PI / 2 - 0.08, 1.5 * ((s - 0.25) / 0.6) ** 2);
    // turn about the pivot: the root sits on it and the body hangs back to where he stands
    me.root.position.copy(this.pivot);
    me.body.position.set(cx - this.pivot.x, base - this.pivot.y, cz - this.pivot.z);
    me.root.quaternion.setFromAxisAngle(this.tipAxis, ang);
    if (this.bump) me.root.position.y -= this.bump * Math.min(1, Math.max(0, ang - 0.5) / 1.0);   // off the roof onto the sand
    // arms windmill as he wobbles; once down, one arm twitches
    const down = ang >= Math.PI / 2 - 0.09;
    if (!down) me.arms.forEach((q, i) => q.rotation.set(Math.sin(s * 14 + i * 2) * 0.9, 0, (i ? 1 : -1) * (0.6 + Math.sin(s * 11 + i) * 0.4)));
    else { me.arms[0].rotation.set(-0.4 + Math.sin(s * 20) * 0.3 * Math.max(0, 1 - (s - 1.8)), 0, -0.6); me.arms[1].rotation.set(0, 0, 0.3); }
    me.visor.emissiveIntensity = down ? 0.3 + (Math.sin(s * 25) > 0 ? 0.6 : 0) : 1.2;
    // "whoa-whoa..." as he rocks, cut off by "Tim-... BERRRR!" (its BERRR comes a second in: as he hits the sand),
    // the crunch, then his visor fizzling out. (The "Awww" is the game's, at the verdict)
    if (this.why !== 'machine' && s >= 0.05 && this.once('tipping')) this.c.sound.say('tipping', { prio: 4.9 });
    if (this.why !== 'machine' && s >= 0.75 && this.once('timber')) this.c.sound.say('timber');
    if (down && this.clanked && s >= this.downAt + 0.45 && this.once('bzzt')) this.c.sound.fx('bzzt');
    if (down && !this.clanked) {
      this.clanked = true; this.downAt = s;
      this.c.sound.hit(0.05); this.c.shake(0.2); this.c.sound.fx('crash', { take: 0, gain: 0.7 });
      const head = me.upper.localToWorld(new THREE.Vector3(0, 0.6, 0));
      for (let k = 0; k <= 6; k++) { const p = new THREE.Vector3().lerpVectors(this.pivot, head, k / 6); this.c.fx.dust(p.x, this.c.terrain.heightAt(p.x, p.z), p.z, 5, 0.9, undefined, 0.07); }
      this.sandy.play('facepalm'); this.doll.play('headshake');
    }
  }

  trace() { const f = this.feet(); return f.map(q => `mean ${q.mean.toFixed(3)} range ${q.range.toFixed(3)}`).join(' | ') + ` ${this.why}`; }
  report() { return this.trace(); }

  stop() { this.T = 1e-6; this.home(); this.sandy.pose(); this.doll.pose(); }
}
