import * as THREE from 'three';
import type { Rect } from '../levels';
import { Figure } from '../people';
import { floorAt, solidRect, toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';

// Jet Runway: Ace's toy jet rolls along the runway on the sand's real profile and it has to be smooth all the way
// to lift-off (train.ts's grade and kink rules, looser, and only the ground roll is judged). Smooth: it takes off,
// loops the loop with a smoke trail and does an air show over the sandbox. A bump: BOING, it noses into the sand
// tail-up, Ace pops out, and a little red flag marks the spot until the next try.

export interface JetDef {
  kind: 'jet';
  /** the runway's centreline */
  from: [number, number]; to: [number, number];
  /** the solid apron it starts from */
  apron: Rect & { top: number };
  /** how far along the line the ground roll is judged (lift-off) */
  judged: number;
  /** limits: grade over the wheelbase, and the change of grade (a kink) */
  maxGrade: number; maxKink: number;
  /** how quickly it speeds up (units/s²) */
  accel: number;
  /** the loop-the-loop: its centre (on the runway's line) and radius */
  loop?: { x: number; y: number; r: number };
  text?: { goal?: string; brief?: string[]; win?: string; bump?: string; steep?: string; parked?: string };
}

const STEP = 0.1, SIDE = 0.15, SPOOL = 1.1, K = 1.5, EDGE = 0.45, CRUISE = 5, TRAIL = 460;
// how hard it brakes for a machine in the way, how far its nose sticks out ahead of the wheels, a wing's reach
// sideways, and how high off the sand the wheels have to be to clear a dozer's roof (plus the jet's belly)
const BRAKE = 10, NOSE = 0.8, WING = 0.6, TOP = 0.72;
// a toy dozer from above, blade and all, around its middle: [ahead, sideways] (it faces (sin h, cos h))
const DOZER = [[0.72, 0.47], [0.72, -0.47], [-0.56, -0.47], [-0.56, 0.47]];
// the air show circuit after the loop: an oval over the sandbox
const ORB = { x: 0, y: 2.7, z: -0.5, rx: 5.2, rz: 2.4 };
type Phase = 'wait' | 'spool' | 'roll' | 'fly' | 'crash' | 'honk' | 'show';
const smooth = (u: number) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** the jet, facing +z with its main wheels at the origin: grey with red stripes, swept wings, twin fins, a bubble
 *  canopy with Ace inside */
export function buildJet() {
  const g = new THREE.Group(), body = new THREE.Group(); body.scale.setScalar(K); g.add(body);
  const grey = toyMat(0xb3bec9, 0.35), red = toyMat(0xe0352b, 0.35), dark = toyMat(0x2b2f36, 0.6), white = toyMat(0xf6f6f2, 0.4);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; };
  // fuselage: a lathe from the nose back to the jet pipe
  const prof = [[0, 0.52], [0.03, 0.47], [0.055, 0.4], [0.072, 0.3], [0.078, 0.12], [0.076, -0.1], [0.068, -0.3], [0.058, -0.37], [0, -0.37]].map(([r, z]) => new THREE.Vector2(r, z));
  const fus = new THREE.LatheGeometry(prof, 18); fus.rotateX(Math.PI / 2);
  add(fus, grey, 0, 0.16, 0);
  const nose = new THREE.ConeGeometry(0.031, 0.06, 14); nose.rotateX(Math.PI / 2); add(nose, red, 0, 0.16, 0.495);
  for (const z of [0.3, 0.255]) add(new THREE.CylinderGeometry(0.0745, 0.0745, 0.022, 18).rotateX(Math.PI / 2), red, 0, 0.16, z);
  add(new THREE.BoxGeometry(0.022, 0.01, 0.42), red, 0, 0.236, -0.13);   // the racing stripe down its back
  // swept wings and the tailplane, both one flat shape each
  const flat = (pts: number[][], th: number) => { const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z))); const geo = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false }); geo.rotateX(Math.PI / 2); return geo; };
  add(flat([[-0.35, -0.22], [-0.35, -0.13], [-0.06, 0.16], [0.06, 0.16], [0.35, -0.13], [0.35, -0.22], [0.06, -0.24], [-0.06, -0.24]], 0.016), grey, 0, 0.152, 0);
  add(flat([[-0.17, -0.37], [-0.17, -0.32], [-0.04, -0.21], [0.04, -0.21], [0.17, -0.32], [0.17, -0.37]], 0.012), grey, 0, 0.15, 0);
  const tips: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.024, 0.026, 0.11), red, sx * 0.35, 0.145, -0.175);
    const tip = new THREE.Object3D(); tip.position.set(sx * 0.35, 0.145, -0.24); body.add(tip); tips.push(tip);
    // a star roundel on each wing
    const disc = new THREE.CircleGeometry(0.048, 18).rotateX(-Math.PI / 2); add(disc, white, sx * 0.21, 0.1525, -0.11);
    add(new THREE.CircleGeometry(0.028, 5).rotateX(-Math.PI / 2).rotateY(Math.PI / 2 + Math.PI / 10), red, sx * 0.21, 0.1535, -0.11);
    // twin tail fins, canted out, red tops
    const fin = new THREE.Group(); fin.position.set(sx * 0.045, 0.2, 0); fin.rotation.z = -sx * 0.32; body.add(fin);
    const fs = new THREE.Shape([[-0.37, 0], [-0.19, 0], [-0.31, 0.15], [-0.38, 0.15]].map(([z, y]) => new THREE.Vector2(z, y)));
    const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.012, bevelEnabled: false }); fg.rotateY(-Math.PI / 2); fg.translate(0.006, 0, 0);
    add(fg, grey, 0, 0, 0, fin);
    add(new THREE.BoxGeometry(0.014, 0.03, 0.075), red, 0, 0.14, -0.345, fin);
    // air intakes by the cockpit
    add(new THREE.BoxGeometry(0.03, 0.05, 0.08), dark, sx * 0.07, 0.15, 0.12);
  }
  // the jet pipe, its glow and an afterburner flame
  add(new THREE.CylinderGeometry(0.052, 0.058, 0.05, 16).rotateX(Math.PI / 2), dark, 0, 0.16, -0.385);
  const glow = add(new THREE.CircleGeometry(0.044, 16).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: 0x552a10 }), 0, 0.16, -0.411);
  const flame = add(new THREE.ConeGeometry(0.042, 0.2, 14, 1, true).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffa23a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.16, -0.51);
  flame.castShadow = false; flame.visible = false;
  const pipe = new THREE.Object3D(); pipe.position.set(0, 0.16, -0.46); body.add(pipe);
  // the bubble canopy, hinged at the back so it can pop open, and Ace in the cockpit
  const hinge = new THREE.Group(); hinge.position.set(0, 0.215, 0.04); body.add(hinge);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8fdcff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.5 }));
  glass.scale.set(0.05, 0.06, 0.13); glass.position.z = 0.13; hinge.add(glass);
  add(new THREE.TorusGeometry(1, 0.08, 6, 18, Math.PI).rotateY(Math.PI / 2), red, 0, 0, 0.055, hinge).scale.set(0.05, 0.055, 0.05);
  const seat = new THREE.Group(); seat.position.set(0, 0.11, 0.16); body.add(seat);
  // landing gear: nose wheel and two mains (folds away after take-off)
  const gear = new THREE.Group(); body.add(gear);
  for (const [x, z] of [[0, 0.3], [-0.11, -0.06], [0.11, -0.06]]) {
    add(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 6), white, x, 0.07, z, gear);
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.026, 14).rotateZ(Math.PI / 2), dark, x, 0.035, z, gear);
  }
  g.traverse(o => { o.castShadow = true; });
  flame.castShadow = false;
  return { g, body, gear, hinge, seat, glow: glow.material as THREE.MeshBasicMaterial, flame, pipe, tips };
}

/** Ace, the pilot (she's on the Toy Shelf too): an orange flight suit and a white helmet with a dark visor (about 0.15 tall) */
export function buildPilot() {
  const g = new THREE.Group(), orange = toyMat(0xff8a1f, 0.5), white = toyMat(0xf6f6f2, 0.3);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; };
  add(new THREE.CapsuleGeometry(0.028, 0.045, 4, 10), orange, 0, 0.055, 0);
  add(new THREE.SphereGeometry(0.03, 12, 10), toyMat(0xf0c8a0, 0.6), 0, 0.118, 0);
  add(new THREE.SphereGeometry(0.035, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), white, 0, 0.12, -0.002);
  add(new THREE.BoxGeometry(0.006, 0.012, 0.06), toyMat(0xe0352b, 0.4), 0, 0.153, 0);
  add(new THREE.BoxGeometry(0.048, 0.018, 0.012), toyMat(0x1d2a3a, 0.1), 0, 0.12, 0.03);
  const arms: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const a = new THREE.Group(); a.position.set(sx * 0.034, 0.085, 0); g.add(a); arms.push(a);
    add(new THREE.CapsuleGeometry(0.011, 0.04, 3, 6), orange, 0, -0.025, 0, a);
  }
  // dizzy stars that go round her head after a crash
  const stars = new THREE.Group(); stars.position.y = 0.19; stars.visible = false; g.add(stars);
  const star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.009 : 0.022, a = i * Math.PI / 5; return new THREE.Vector2(Math.sin(a) * r, Math.cos(a) * r); }));
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; add(new THREE.ExtrudeGeometry(star, { depth: 0.008, bevelEnabled: false }), toyMat(0xffd21f, 0.3), Math.sin(a) * 0.05, 0, Math.cos(a) * 0.05, stars); }
  return { g, arms, stars };
}

/** Ace's toy jet: smooth the runway, then watch it take off and loop the loop. */
export class JetToy implements Toy {
  readonly goal: string;
  readonly brief: string[];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private len: number;
  private dir: THREE.Vector2;
  private yaw: number;
  private loop: { x: number; y: number; r: number };
  private prof: number[] = [];
  private jet = buildJet();
  private pilot = buildPilot();
  private root: THREE.Group | null = null;
  private dashes: THREE.InstancedMesh | null = null;
  private lights: THREE.InstancedMesh | null = null;
  private marks: THREE.Group[] = [];
  private sock: THREE.Group | null = null;
  private showBanner: THREE.Group | null = null;
  private flag: THREE.Group | null = null;
  private flagAt: { s: number; t: number } | null = null;
  private watchers: Figure[] = [];
  private trail: THREE.InstancedMesh | null = null;
  private puffs: { p: THREE.Vector3; age: number; c: THREE.Color }[] = [];
  private puffI = 0;
  private phase: Phase = 'wait';
  private t = 0; private s = 0; private v = 0; private ci = 0;
  private blockAt = Infinity;
  private path: THREE.CatmullRomCurve3 | null = null;
  private ups: THREE.CatmullRomCurve3 | null = null;
  private arc = 0; private arcLen = 0; private th = 0;
  private marksArc = { loopEnd: 0, top: 0, rollA: 0, rollB: 0, win: 0 };
  private crashFrom = { s: 0, y: 0 }; private thud = false; private ejected = false;
  private eject: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
  private popped = false; private looped = false; private emit = 0; private tipEmit = 0; private redrawT = 0; private ticking = false;
  // sounds: the beats already heard this run, a run that'll make it off the ground (its "neeow" starts early, to peak
  // at lift-off), and the air show's laps (a zoom past the crowd on a few of them)
  private heard = new Set<string>(); private clean = false; private lap = -1; private zooms = 0;
  note: [string, number] | null = null;

  constructor(private d: JetDef, private c: ToyCtx) {
    const dx = d.to[0] - d.from[0], dz = d.to[1] - d.from[1];
    this.len = Math.hypot(dx, dz); this.dir = new THREE.Vector2(dx / this.len, dz / this.len);
    this.yaw = Math.atan2(this.dir.x, this.dir.y);
    this.loop = d.loop ?? { x: 3.0, y: 2.4, r: 1.4 };
    this.goal = d.text?.goal ?? '✈️ Make the runway smooth for the jet';
    this.brief = d.text?.brief ?? [this.goal];
    this.jet.seat.add(this.pilot.g);
  }

  private at(s: number) { return { x: this.d.from[0] + this.dir.x * s, z: this.d.from[1] + this.dir.y * s }; }
  private floor(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }

  /** the runway under the wheels: the floor averaged across the wheel track, every STEP along the line */
  private profile() {
    const n = Math.ceil(this.len / STEP) + 1, px = -this.dir.y, pz = this.dir.x;
    this.prof = [];
    for (let i = 0; i < n; i++) {
      const { x, z } = this.at(Math.min(this.len, i * STEP));
      let sum = 0;
      for (const o of [-SIDE, 0, SIDE]) sum += this.floor(x + px * o, z + pz * o);
      this.prof.push(sum / 3);
    }
  }
  private h(s: number) {
    const f = Math.max(0, Math.min(this.prof.length - 1.001, s / STEP)), i = Math.floor(f);
    return this.prof[i] + (this.prof[i + 1] - this.prof[i]) * (f - i);
  }
  /** grade over the wheelbase, and how sharply it changes (a hump or a dip) */
  private grade(s: number, w = 0.3) { return (this.h(s + w / 2) - this.h(s - w / 2)) / w; }
  private kink(s: number) { return Math.abs(this.grade(s + 0.25) - this.grade(s - 0.25)); }
  private bad(s: number): 'kink' | 'grade' | null {
    if (this.kink(s) > this.d.maxKink) return 'kink';
    if (Math.abs(this.grade(s)) > this.d.maxGrade) return 'grade';
    return null;
  }
  /** the checkpoints, every STEP from 0.5 to lift-off */
  private cp(i: number) { return 0.5 + i * STEP; }

  setup() {
    const a = this.d.apron;
    solidRect(this.c.terrain, this.c.wallTop, a.x0, a.z0, a.x1, a.z1, a.top);
  }

  visuals(g: THREE.Group) {
    this.root = g;
    const a = this.d.apron, [fx, fz] = this.d.from;
    // the apron: a grey pad with a yellow line and white stripes at the runway end
    const pad = new THREE.Mesh(new THREE.BoxGeometry(a.x1 - a.x0 + 0.04, 0.08, a.z1 - a.z0 + 0.04), toyMat(0x8e959c, 0.85));
    pad.position.set((a.x0 + a.x1) / 2, a.top - 0.035, (a.z0 + a.z1) / 2); pad.receiveShadow = pad.castShadow = true; g.add(pad);
    const paint = (w: number, d: number, x: number, z: number, c: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.004, d), toyMat(c, 0.7)); m.position.set(x, a.top + 0.007, z); m.receiveShadow = true; g.add(m); };
    paint(a.x1 - a.x0 - 0.2, 0.025, (a.x0 + a.x1) / 2 - 0.05, fz, 0xf2c417);
    for (let k = 0; k < 4; k++) paint(0.14, 0.05, a.x1 - 0.1, a.z0 + 0.09 + k * ((a.z1 - a.z0 - 0.18) / 3), 0xffffff);
    // the hangar behind the jet: a round-roofed toy shed, open at the front
    const hg = new THREE.Group(), R = 0.74, Lh = 0.9;
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(R, R, Lh, 22, 1, true, 0, Math.PI).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3b7dd8, roughness: 0.5, side: THREE.DoubleSide }));
    hg.add(roof);
    for (let k = 0; k < 5; k++) { const rib = new THREE.Mesh(new THREE.TorusGeometry(R + 0.005, 0.014, 5, 22, Math.PI).rotateY(Math.PI / 2), toyMat(k === 4 ? 0xf2c417 : 0xf6f6f2, 0.4)); rib.position.x = -Lh / 2 + 0.02 + k * (Lh - 0.04) / 4; hg.add(rib); }
    const back = new THREE.Mesh(new THREE.CircleGeometry(R, 22, 0, Math.PI).rotateY(Math.PI / 2), toyMat(0x2a3440, 0.9)); back.position.x = -Lh / 2 + 0.01; hg.add(back);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.34), toyMat(0xe0352b, 0.4)); sign.position.set(Lh / 2 + 0.02, R - 0.02, 0); hg.add(sign);
    const star = new THREE.Mesh(new THREE.CircleGeometry(0.045, 5).rotateY(Math.PI / 2), toyMat(0xffffff, 0.4)); star.position.set(Lh / 2 + 0.036, R - 0.02, 0); star.rotation.x = Math.PI / 10; hg.add(star);
    hg.position.set(fx - 0.12 - Lh / 2, a.top - 0.06, fz); hg.rotation.y = this.yaw - Math.PI / 2;
    hg.traverse(o => { o.castShadow = true; o.receiveShadow = true; });
    g.add(hg);
    // the runway: white centre dashes and edge lights, laid on the sand (they ride every bump)
    this.dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.012, 0.22), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), 40);
    this.lights = new THREE.InstancedMesh(new THREE.ConeGeometry(0.04, 0.11, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.3 }), 60);
    this.dashes.receiveShadow = true; this.lights.castShadow = true;
    g.add(this.dashes, this.lights);
    // lift-off: a striped post with a yellow flag each side, where the judging stops
    for (const side of [-1, 1]) {
      const m = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.6, 6), toyMat(0xf6f6f2, 0.5)); post.position.y = 0.3; m.add(post);
      for (const y of [0.08, 0.26]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.08, 6), toyMat(0xe0352b, 0.5)); b.position.y = y; m.add(b); }
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.22), new THREE.MeshStandardMaterial({ color: 0xffd21f, side: THREE.DoubleSide, roughness: 0.5, emissive: 0xffc400, emissiveIntensity: 0.35 })); fl.position.set(0, 0.48, 0.18); fl.rotation.y = Math.PI / 2; m.add(fl);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), toyMat(0xffd21f, 0.4)); knob.position.y = 0.61; m.add(knob);
      m.userData.side = side; m.traverse(o => { o.castShadow = true; }); g.add(m); this.marks.push(m);
    }
    // a windsock
    const sock = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.62, 6), toyMat(0xf6f6f2, 0.5)); pole.position.y = 0.31; sock.add(pole);
    const bag = new THREE.Group(); bag.position.y = 0.6; sock.add(bag);
    for (let k = 0; k < 4; k++) { const r0 = 0.05 - k * 0.009, seg = new THREE.Mesh(new THREE.CylinderGeometry(r0 - 0.009, r0, 0.07, 10, 1, true).rotateZ(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: k % 2 ? 0xffffff : 0xff6a1a, side: THREE.DoubleSide, roughness: 0.6 })); seg.position.x = 0.035 + k * 0.07; bag.add(seg); }
    sock.traverse(o => { o.castShadow = true; });
    sock.position.set(fx + 1.2, 0, fz - 1.25); g.add(sock); this.sock = sock;
    // the crowd: Captain Sandy and the dolls, by a banner on the far side of the runway
    const crowd: [number, number, number, number][] = [[2, 0.4, 0x2e7d32, -0.5], [3, 0.45, 0xff7ac6, 0.05], [4, 0.45, 0xf2b417, 0.6]];
    for (const [civ, hgt, tint, dx] of crowd) { const f = new Figure(civ, hgt, tint); f.root.userData.at = [this.loop.x - 2.6 + dx, fz - 1.5 - Math.abs(dx) * 0.2]; g.add(f.root); this.watchers.push(f); }
    this.showBanner = this.banner(this.loop.x - 2.6, fz - 2.05); g.add(this.showBanner);
    // the red flag that marks a bad spot
    const flag = new THREE.Group(), fp = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6), toyMat(0xf6f6f2, 0.5)); fp.position.y = 0.31; flag.add(fp);
    const tri = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.3, -0.09), new THREE.Vector2(0, -0.18)]);
    const pen = new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshStandardMaterial({ color: 0xff2a1a, side: THREE.DoubleSide, roughness: 0.5, emissive: 0x400800 })); pen.position.set(0, 0.61, 0); pen.name = 'pennant'; flag.add(pen);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), toyMat(0xf2c417, 0.4)); ball.position.y = 0.63; flag.add(ball);
    flag.traverse(o => { o.castShadow = true; }); flag.visible = false; g.add(flag); this.flag = flag;
    // the smoke trail: little puffs that swell and fade
    this.trail = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), TRAIL);
    this.trail.count = 0; this.trail.frustumCulled = false; g.add(this.trail);
    g.add(this.jet.g);
    this.profile(); this.relay(); this.park();
  }

  /** an AIR SHOW banner on two posts */
  private banner(x: number, z: number) {
    const b = new THREE.Group(), W = 1.3;
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6), toyMat(0xf6f6f2, 0.5)); p.position.set(sx * W / 2, 0.31, 0); b.add(p); }
    let mat: THREE.Material = toyMat(0xe0352b, 0.5);
    if (typeof document !== 'undefined') {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 48;
      const cx = cv.getContext('2d')!;
      cx.fillStyle = '#e0352b'; cx.fillRect(0, 0, 256, 48);
      cx.fillStyle = '#ffffff'; cx.font = 'bold 34px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('✈ AIR SHOW ✈', 128, 26);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, side: THREE.DoubleSide });
    }
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(W, W * 48 / 256), mat); cloth.position.y = 0.5; b.add(cloth);
    b.traverse(o => { o.castShadow = true; });
    b.position.set(x, 0, z);
    return b;
  }

  /** re-lay the runway markings on the sand: dashes over a bad stretch go orange */
  private relay() {
    this.profile();
    if (!this.dashes || !this.lights) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = V(1, 1, 1), col = new THREE.Color();
    const px = -this.dir.y, pz = this.dir.x;
    let n = 0;
    for (let s = 0.7; s < this.d.judged - 0.05 && n < 40; s += 0.42) {
      const { x, z } = this.at(s), h0 = this.floor(x - this.dir.x * 0.1, z - this.dir.y * 0.1), h1 = this.floor(x + this.dir.x * 0.1, z + this.dir.y * 0.1);
      e.set(-Math.atan2(h1 - h0, 0.2), this.yaw, 0, 'YXZ');
      this.dashes.setMatrixAt(n, m.compose(V(x, Math.max(this.floor(x, z), (h0 + h1) / 2) + 0.005, z), q.setFromEuler(e), one));
      let ok = true; for (let u = -0.2; u <= 0.21; u += 0.1) if (s + u >= 0.5 && s + u <= this.d.judged && this.bad(s + u)) ok = false;
      this.dashes.setColorAt(n++, col.set(ok ? 0xffffff : 0xff8a1f));
    }
    this.dashes.count = n; this.dashes.instanceMatrix.needsUpdate = true; if (this.dashes.instanceColor) this.dashes.instanceColor.needsUpdate = true;
    n = 0;
    for (let s = 0.45; s < this.len + 0.01 && n < 58; s += 0.55) for (const side of [-1, 1]) {
      const { x, z } = this.at(s), lx = x + px * EDGE * side, lz = z + pz * EDGE * side;
      this.lights.setMatrixAt(n, m.compose(V(lx, this.floor(lx, lz) + 0.035, lz), q.identity(), one));
      this.lights.setColorAt(n++, col.set(s < 0.5 ? 0x3cff6a : s > this.d.judged ? 0xff4a3a : 0xfff4b0));
    }
    this.lights.count = n; this.lights.instanceMatrix.needsUpdate = true; if (this.lights.instanceColor) this.lights.instanceColor.needsUpdate = true;
    for (const mk of this.marks) { const { x, z } = this.at(this.d.judged), lx = x + px * (EDGE + 0.12) * mk.userData.side, lz = z + pz * (EDGE + 0.12) * mk.userData.side; mk.position.set(lx, this.floor(lx, lz) - 0.02, lz); }
    if (this.flag?.visible && this.flagAt) { const p = this.flagPos(this.flagAt.s); this.flag.position.copy(p); }
    for (const f of this.watchers) { const [x, z] = f.root.userData.at; f.root.position.set(x, this.floor(x, z), z); }
    for (const o of [this.showBanner, this.sock]) if (o) o.position.y = this.floor(o.position.x, o.position.z) - 0.02;
  }
  private flagPos(s: number) {
    // just off the runway's edge on your side, so the jet doesn't hide it
    const { x, z } = this.at(s), lx = x - this.dir.y * 0.55, lz = z + this.dir.x * 0.55;
    return V(lx, this.floor(lx, lz) - 0.01, lz);
  }

  /** sitting on the runway at s, nose pitched with the grade */
  private ground(s: number, dy = 0) {
    const { x, z } = this.at(s);
    this.jet.g.position.set(x, this.h(s) + dy, z);
    this.jet.g.rotation.set(-Math.atan(this.grade(Math.max(0.2, s), 0.45)), this.yaw, 0, 'YXZ');
  }
  /** waiting on the apron, nose out of the hangar, Ace in the cockpit */
  private park() {
    this.ground(0);
    const j = this.jet;
    j.gear.scale.set(1, 1, 1); j.hinge.rotation.x = 0; j.flame.visible = false; j.glow.color.set(0x552a10);
    if (this.pilot.g.parent !== j.seat) { j.seat.add(this.pilot.g); this.pilot.g.scale.setScalar(1); }
    this.pilot.g.position.set(0, 0, 0); this.pilot.g.rotation.set(0, 0, 0); this.pilot.arms.forEach(a => a.rotation.set(0, 0, 0)); this.pilot.stars.visible = false;
  }

  idle(dt: number) {
    if (this.phase === 'show') { if (!this.ticking) this.airShow(dt); return; }
    this.redrawT -= dt;
    if (this.redrawT <= 0) { this.redrawT = 0.25; this.relay(); }
    this.park();
    this.focus.set(this.d.from[0], this.d.apron.top, this.d.from[1]);
    for (const f of this.watchers) f.update(dt);
    this.wind();
    this.flagPop(dt);
    this.puffTick(dt);
  }

  start() {
    this.relay();
    this.phase = 'spool'; this.t = 0; this.s = 0; this.v = 0; this.ci = 0;
    this.path = this.ups = null; this.arc = 0; this.popped = false; this.thud = this.ejected = false; this.eject = null;
    this.failMsg = ''; this.winMsg = '';
    this.park();
    if (this.flag) this.flag.visible = false;
    this.flagAt = null;
    this.watchers.forEach(f => f.pose());
    // a machine on the runway (or under the climb-out) is in the way
    this.blockAt = this.blocked();
    if ((globalThis as { DBG?: boolean }).DBG) {
      let wg = 0, wk = 0, sg = 0, sk = 0;
      for (let i = 0; this.cp(i) <= this.d.judged + 1e-6; i++) { const s = this.cp(i), g = Math.abs(this.grade(s)), k = this.kink(s); if (g > wg) { wg = g; sg = s; } if (k > wk) { wk = k; sk = s; } }
      console.log(`  jet: worst grade ${wg.toFixed(3)} at s=${sg.toFixed(1)}, worst kink ${wk.toFixed(3)} at s=${sk.toFixed(1)}, blocked at ${this.blockAt.toFixed(2)}`);
    }
    // (for the sounds: nothing bad on the ground roll and nothing in the way, so it'll take off)
    this.heard.clear(); this.lap = -1; this.zooms = 0;
    this.clean = this.blockAt === Infinity;
    for (let i = 0; this.clean && this.cp(i) <= this.d.judged + 1e-6; i++) if (this.bad(this.cp(i))) this.clean = false;
    this.c.sound.say('spoolup');
  }
  /** true the first time this run: a sound beat that only goes off once */
  private once(k: string) { if (this.heard.has(k)) return false; this.heard.add(k); return true; }

  /** where the jet has to start braking to stop short of a machine in its way (Infinity: the way is clear) */
  private blocked() {
    let at = Infinity;
    const W = 0.6, ms = this.c.machines?.() ?? [];
    if (!ms.length) return at;
    // brakes on at k, where k + the braking distance + the nose = g
    const brakeAt = (g: number) => { let k = g; for (let i = 0; i < 5; i++) k = g - Math.sqrt(2 * this.d.accel * Math.max(0, k)) / BRAKE; return Math.max(0, k); };
    // the flight it would fly from lift-off, a dot every ~0.09 along it
    const lo = this.at(this.d.judged), air = new THREE.CatmullRomCurve3(this.flight(V(lo.x, this.h(this.d.judged), lo.z)).pts, false, 'centripetal').getSpacedPoints(300);
    for (const m of ms) {
      // its footprint in runway terms (s along, lat across); if we can't tell which way it faces, a square round it
      const h = m.heading, R = 0.82;
      const pts = (h === undefined ? [[R, R], [R, -R], [-R, -R], [-R, R]] : DOZER).map(([f, l]) => {
        const x = h === undefined ? m.x + f : m.x + Math.sin(h) * f + Math.cos(h) * l;
        const z = h === undefined ? m.z + l : m.z + Math.cos(h) * f - Math.sin(h) * l;
        const rx = x - this.d.from[0], rz = z - this.d.from[1];
        return { s: rx * this.dir.x + rz * this.dir.y, lat: -rx * this.dir.y + rz * this.dir.x };
      });
      // the ground roll: the wheels and wingtips, from the apron to just past the flags. The stretch of it the
      // footprint covers: corners inside it, and where its edges cross in
      let a = Infinity, b = -Infinity;
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length], hit = (s: number) => { a = Math.min(a, s); b = Math.max(b, s); };
        if (Math.abs(p.lat) <= W) hit(p.s);
        for (const e of [-W, W]) if ((p.lat - e) * (q.lat - e) < 0) hit(p.s + (q.s - p.s) * (e - p.lat) / (q.lat - p.lat));
      });
      // stop with the nose short of it (anything past the flags: it never gets off the ground)
      const stop = brakeAt(Math.min(Math.max(a, 0.2) - NOSE - 0.15, this.d.judged - 0.1));
      if (a <= this.d.judged + 0.5 && b >= 0.2) at = Math.min(at, stop);
      // the flight: low enough over it (its roof, and the jet's belly) and within a wing of its footprint
      const top = this.floor(m.x, m.z) + TOP;
      const near = (p: THREE.Vector3) => {
        if (h === undefined) return Math.hypot(p.x - m.x, p.z - m.z) < R + WING;
        const rx = p.x - m.x, rz = p.z - m.z, f = rx * Math.sin(h) + rz * Math.cos(h), l = rx * Math.cos(h) - rz * Math.sin(h);
        return Math.hypot(Math.max(0, Math.abs(f - 0.08) - 0.64), Math.max(0, Math.abs(l) - 0.47)) < WING;
      };
      if (air.some(p => p.y < top && near(p))) at = Math.min(at, stop);
    }
    return at;
  }

  update(dt: number): ToyStatus {
    this.t += dt;
    for (const f of this.watchers) f.update(dt);
    this.wind(); this.flagPop(dt); this.puffTick(dt); this.look(dt);
    const j = this.jet;
    if (this.phase === 'spool') {
      // the engine whines up: it trembles on its wheels and the jet pipe glows
      this.ground(0, Math.abs(Math.sin(this.t * 70)) * 0.004);
      j.glow.color.setRGB(0.33 + 0.67 * Math.min(1, this.t / SPOOL), 0.17 + 0.4 * Math.min(1, this.t / SPOOL), 0.06);
      this.emit -= dt; if (this.emit <= 0) { this.emit = 0.12; const p = this.pipeAt(); this.c.fx.smoke(p.x, p.y, p.z, 0, 1); }
      this.follow(dt, j.g.position);
      if (this.t >= SPOOL) { this.phase = 'roll'; this.t = 0; j.flame.visible = true; }
      return 'running';
    }
    if (this.phase === 'roll') {
      this.v += this.d.accel * dt; this.s += this.v * dt;
      // judged as it goes: every checkpoint the wheels have reached
      for (; this.cp(this.ci) <= Math.min(this.s, this.d.judged) + 1e-6; this.ci++) {
        const why = this.bad(this.cp(this.ci));
        if (why) { this.crash(this.cp(this.ci), why); return 'running'; }
      }
      if (this.s >= this.blockAt) {
        this.phase = 'honk'; this.t = 0; this.c.sound.fx('skid');
        this.failMsg = this.d.text?.parked ?? 'BEEP BEEP!<small>Something is parked on the runway. Move it off to the side</small>';
        return 'running';
      }
      if (this.s >= this.d.judged) { this.takeOff(); return 'running'; }
      this.ground(this.s);
      j.flame.scale.set(1, 1, 0.6 + this.v * 0.25);
      // the jet roar climbing with speed, and "Nnnneeeeooow!" timed to peak as the wheels leave the runway
      this.engine();
      const toGo = (Math.sqrt(this.v * this.v + 2 * this.d.accel * Math.max(0, this.d.judged - this.s)) - this.v) / this.d.accel;
      if (this.clean && toGo < 1.5 && this.once('neeow')) this.c.sound.say('neeow');
      this.emit -= dt; if (this.emit <= 0) { this.emit = 0.08; const p = this.pipeAt(); this.c.fx.smoke(p.x, p.y, p.z, 0, 1); }
      this.follow(dt, j.g.position);
      return 'running';
    }
    if (this.phase === 'honk') {
      // brakes on: it skids to a stop and toots at your machine
      this.v *= Math.exp(-dt * BRAKE); this.s += this.v * dt;
      this.ground(this.s); j.g.rotation.x += 0.08 * Math.exp(-this.t * 4);
      // tyres squeal (the skid), the engine winds down, and a cross "BEEP BEEP!" at your machine
      this.engine();
      if (this.t > 0.3 && this.once('horn')) this.c.sound.say('horn', { prio: 5.5 });
      this.follow(dt, j.g.position);
      return this.t > 1.3 ? 'fail' : 'running';
    }
    if (this.phase === 'crash') return this.crashing(dt);
    if (this.phase === 'fly') {
      this.fly(dt);
      if (!this.popped && this.arc >= this.marksArc.top) {
        // over the top of the loop, upside down: confetti and the crowd cheering (Ace's "Woo-HOO!" waits for the
        // loop-the-loop whoosh to finish, so it comes as she pulls out of it)
        this.popped = true; const p = j.g.position;
        this.c.fx.confetti(p.x, p.y, p.z, 140); this.c.sound.fx('yay', { gain: 0.6 }); this.c.sound.say('woohoo', { wait: 1.5 });
        this.watchers.forEach(f => f.play('cheer'));
      }
      // (the words wait till it's down at the bottom again, so they don't cover the jet at the top)
      if (!this.looped && this.arc >= this.marksArc.loopEnd - 0.6) { this.looped = true; this.note = ['🎉 LOOP THE LOOP!', 1.4]; }
      if (this.arc >= this.marksArc.win) {
        this.phase = 'show';
        this.winMsg = this.d.text?.win ?? 'WHOOSH! Loop the loop!';
        this.watchers.forEach(f => f.play('clap'));
        this.keepFlying();
        return 'win';
      }
      return 'running';
    }
    return 'running';
  }

  stop() {
    this.ticking = false; this.phase = 'wait'; this.t = 0; this.path = this.ups = null; this.eject = null;
    this.park(); this.watchers.forEach(f => f.pose());
    // (the red flag stays where it went in, till the next try)
  }

  // ------------------------------------------------------------------------------------------------ the crash

  private crash(s: number, why: 'kink' | 'grade') {
    this.phase = 'crash'; this.t = 0;
    this.crashFrom = { s: this.s, y: this.h(this.s) };
    this.failMsg = why === 'kink'
      ? this.d.text?.bump ?? 'BOING!<small>It hit a bump and nosed in. Make the runway smoother</small>'
      : this.d.text?.steep ?? 'TOO STEEP!<small>The runway goes up and down too much there. Make it flat</small>';
    this.c.sound.say('boing'); this.c.sound.hit(0.04); this.note = [why === 'kink' ? 'BOING!' : 'TOO STEEP!', 1.0];   // (it rings on through the tail-up wobble)
    this.flagAt = { s, t: 0 };
    if (this.flag) { this.flag.position.copy(this.flagPos(s)); this.flag.scale.set(1, 0.01, 1); this.flag.visible = true; }
    const { x, z } = this.at(this.s); this.c.fx.dust(x, this.h(this.s), z, 8, 0.5);
  }

  private crashing(dt: number): ToyStatus {
    const t = this.t, j = this.jet, A = 0.26, B = 0.62, PITCH = 1.0;
    // nose tip, in the jet's own frame (scaled)
    const ny = 0.16 * K, nz = 0.52 * K;
    j.flame.visible = false; j.glow.color.set(0x552a10);
    if (t < A) {
      // BOING: up it bounces, nose high
      const u = t / A, s = this.crashFrom.s + this.v * 0.6 * t;
      const { x, z } = this.at(s);
      j.g.position.set(x, this.h(s) + 0.34 * Math.sin(u * Math.PI / 2), z);
      j.g.rotation.set(0.6 * -Math.sin(u * Math.PI / 2), this.yaw, Math.sin(u * 9) * 0.05, 'YXZ');
      this.s = s;
    } else if (t < B) {
      // over it goes: nose first into the sand
      const u = (t - A) / (B - A), p = -0.6 + (PITCH + 0.6) * u * u, sB = this.crashFrom.s + this.v * 0.6 * A;
      const sN = sB + 0.6, endS = sN - (ny * Math.sin(PITCH) + nz * Math.cos(PITCH));
      const endY = this.h(sN) - 0.05 - (ny * Math.cos(PITCH) - nz * Math.sin(PITCH));
      const s = sB + (endS - sB) * u, y0 = this.h(sB) + 0.34;
      const { x, z } = this.at(s);
      this.s = s;
      j.g.position.set(x, y0 + (endY - y0) * u * u + 0.06 * Math.sin(u * Math.PI), z);
      j.g.rotation.set(p, this.yaw, 0, 'YXZ');
    } else {
      if (!this.thud) {
        this.thud = true; const n = this.noseAt();
        this.c.sound.hit(0.06); this.c.shake(0.14);
        this.c.fx.dust(n.x, n.y, n.z, 22, 0.9); this.c.fx.clods(n.x, n.y, n.z, 10, this.dir.x, this.dir.y, 1.0);
        this.watchers.forEach((f, i) => f.play(i === 1 ? 'facepalm' : 'headshake'));
      }
      // stuck tail-up, wobbling
      j.g.rotation.x = PITCH + 0.07 * Math.sin((t - B) * 22) * Math.exp(-(t - B) * 4);
    }
    // Ace's "Wheee... OOF!": the OOF comes 1.1 s in, just as she lands (she pops out at 0.8 and flies for 0.7)
    if (t >= 0.4 && this.once('oof')) this.c.sound.fx('oof');
    if (t > 0.8 && !this.ejected) this.popOut();
    this.ejectTick(dt);
    this.follow(dt, j.g.position);
    return t > 2.1 ? 'fail' : 'running';
  }

  /** the canopy pops and Ace jumps out in a puff, onto the sand beside the runway */
  private popOut() {
    this.ejected = true;
    this.jet.hinge.rotation.x = -1.3;
    const from = this.pilot.g.getWorldPosition(V());
    this.c.fx.smoke(from.x, from.y + 0.1, from.z, 0, 5); this.c.sound.fx('eep');
    if (!this.root) return;
    this.root.attach(this.pilot.g); this.pilot.g.scale.setScalar(K * 1.3);
    const n = this.noseAt(), lx = n.x - this.dir.y * 0.5 + this.dir.x * 0.35, lz = n.z + this.dir.x * 0.5 + this.dir.y * 0.35;
    this.eject = { from, to: V(lx, this.floor(lx, lz), lz), t: 0 };
  }
  private ejectTick(dt: number) {
    const e = this.eject; if (!e) return;
    e.t += dt;
    const u = Math.min(1, e.t / 0.7), p = this.pilot.g;
    p.position.lerpVectors(e.from, e.to, u); p.position.y += Math.sin(u * Math.PI) * 0.55;
    if (u < 1) p.rotation.set(u * Math.PI * 4, this.yaw, 0, 'YXZ');
    else {
      if (e.t - dt < 0.7) { this.c.fx.dust(e.to.x, e.to.y, e.to.z, 6, 0.4); this.c.sound.say('dizzy'); }
      // dizzy: wobbling about, waving her arms
      const w = e.t - 0.7, st = this.pilot.stars;
      st.visible = true; st.rotation.y = w * 6; st.rotation.x = -p.rotation.x;
      p.rotation.set(0.15 * Math.sin(w * 7), this.yaw + Math.PI / 2 + Math.sin(w * 3) * 0.4, 0.15 * Math.cos(w * 7), 'YXZ');
      this.pilot.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (2.4 + 0.4 * Math.sin(w * 12 + i)); });
    }
  }
  private noseAt() { this.jet.g.updateMatrixWorld(true); return this.jet.g.localToWorld(V(0, 0.16 * K, 0.52 * K)); }
  private pipeAt() { this.jet.g.updateMatrixWorld(true); return this.jet.pipe.getWorldPosition(V()); }

  // ------------------------------------------------------------------------------------------------ the flight

  /** lift-off: the flight from here is a smooth curve, climb, loop-the-loop, a turn, then the air show circuit */
  private takeOff() {
    const p0 = this.jet.g.position.clone(), { pts, ups, loopEnd, firstOrb } = this.flight(p0);
    this.th = -0.7 + 0.35 * (pts.length - firstOrb - 1);
    this.path = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); this.path.arcLengthDivisions = 1000;
    this.ups = new THREE.CatmullRomCurve3(ups, false, 'catmullrom', 0.5);
    this.arcLen = this.path.getLength();
    const lens = this.path.getLengths(1000), arcAt = (i: number) => lens[Math.round(i / (pts.length - 1) * 1000)];
    this.marksArc = { loopEnd: arcAt(loopEnd), top: (arcAt(2) + arcAt(loopEnd)) / 2 - 0.2, rollA: arcAt(firstOrb + 1), rollB: arcAt(firstOrb + 3), win: arcAt(firstOrb + 4) };
    this.arc = 0; this.phase = 'fly'; this.t = 0; this.looped = false;
    if (this.once('neeow')) this.c.sound.say('neeow');   // (it's usually going already: it started on the runway)
    this.c.sound.fx('shift', { gain: 0.6 });   // the wheels fold up: its "k-chunk" lands as they're away
    this.note = ['✈️ TAKE OFF!', 1.2];
    this.c.fx.dust(p0.x, p0.y, p0.z, 6, 0.5);
  }
  /** the flight's control points from lift-off at p0 (and which way is up at each) */
  private flight(p0: THREE.Vector3) {
    const L = this.loop, z0 = p0.z, sx = this.dir.x, sz = this.dir.y;
    const pts: THREE.Vector3[] = [], ups: THREE.Vector3[] = [];
    const add = (p: THREE.Vector3, up = V(0, 1, 0)) => { pts.push(p); ups.push(up); };
    add(p0);
    // climb out over whatever sand is beyond lift-off (a heap the dozer left)
    const c1 = this.at(this.d.judged + 0.9); add(V(c1.x, Math.max(p0.y + 0.14, this.floor(c1.x, c1.z) + 0.3), c1.z));
    // the loop-the-loop: up is always toward the middle, so it's upside down at the top
    // (it drifts a little toward you as it goes round, a corkscrew, so the way out misses the way in)
    const lc = this.at(L.x - this.d.from[0]), N = 10, px = -sz, pz = sx;
    for (let i = 0; i < N; i++) {
      const f = 0.5 + i * 0.7, off = 0.5 * i / (N - 1), a = L.r * Math.sin(f);
      add(V(lc.x + sx * a + px * off, L.y - L.r * Math.cos(f), lc.z + sz * a + pz * off), V(-sx * Math.sin(f), Math.cos(f), -sz * Math.sin(f)));
    }
    const loopEnd = pts.length - 1;
    // round to the fly-past, banked into the turn
    const bank = (p: THREE.Vector3, cx: number, cz: number, k: number) => V(cx - p.x, 0, cz - p.z).normalize().multiplyScalar(k).add(V(0, 1, 0));
    const tc = { x: lc.x + 1.2, z: z0 + 1.6 };
    for (const [x, y, z] of [[lc.x + 1.9, L.y - 0.65, z0 + 0.65], [lc.x + 2.55, L.y - 0.15, z0 + 1.5], [lc.x + 1.95, ORB.y - 0.1, z0 + 2.45]]) { const p = V(x, y, z); add(p, bank(p, tc.x, tc.z, 0.9)); }
    // the circuit: fly past the crowd with a barrel roll, then round and round
    const firstOrb = pts.length;
    for (let th = -0.7; th < 1.45; th += 0.35) { const p = this.orbit(th); add(p, bank(p, ORB.x, ORB.z, 0.55)); }
    return { pts, ups, loopEnd, firstOrb };
  }
  private orbit(th: number) { return V(ORB.x - ORB.rx * Math.sin(th), ORB.y, ORB.z + ORB.rz * Math.cos(th)); }

  private fly(dt: number) {
    const j = this.jet;
    // speeds up to cruising, a little slower over the top of the loop
    this.v += (CRUISE - this.v) * Math.min(1, dt * 0.9);
    const L = this.loop, inLoop = this.arc < this.marksArc.loopEnd, high = Math.min(1, Math.max(0, (j.g.position.y - (L.y - L.r)) / (2 * L.r)));
    const ds = this.v * (inLoop ? 1.1 - 0.3 * high : 1) * dt;
    this.arc += ds;
    let pos: THREE.Vector3, fwd: THREE.Vector3, up: THREE.Vector3, roll = 0;
    if (this.arc < this.arcLen && this.path && this.ups) {
      const u = this.path.getUtoTmapping(0, this.arc);
      pos = this.path.getPoint(u); fwd = this.path.getTangent(u); up = this.ups.getPoint(u);
      const { rollA, rollB } = this.marksArc;
      if (this.arc > rollA && this.arc < rollB) roll = -Math.PI * 2 * smooth((this.arc - rollA) / (rollB - rollA));
      // up and over ("neeeooww-WHEEEE", 2.4 s, the loop's length: it cuts in on the lift-off whoosh's tail), then
      // the barrel roll over the crowd
      if (this.phase === 'fly' && this.t >= 0.2 && this.once('loop')) this.c.sound.say('loopdeloop', { prio: 5.5 });
      if (this.arc > rollA && this.once('roll')) this.c.sound.say('barrelroll');
    } else {
      // round and round the circuit
      const sp = Math.hypot(ORB.rx * Math.cos(this.th), ORB.rz * Math.sin(this.th));
      this.th += ds / sp;
      // a zoom past the crowd as it comes round (a few laps of the 45 s show, once the result screen's had its say)
      const lap = Math.floor((this.th - Math.PI) / (Math.PI * 2));
      if (lap > this.lap) { this.lap = lap; if (lap >= 1 && this.zooms < 3) { this.zooms++; this.c.sound.fx('zoom', { gain: 0.6 }); } }
      pos = this.orbit(this.th); pos.y += 0.25 * Math.sin(this.th * 2);
      fwd = V(-ORB.rx * Math.cos(this.th), 0.5 * Math.cos(this.th * 2), -ORB.rz * Math.sin(this.th)).normalize();
      up = V(ORB.x - pos.x, 0, ORB.z - pos.z).normalize().multiplyScalar(0.55).add(V(0, 1, 0));
    }
    // face along the curve, up toward `up`, then the barrel roll about the nose
    fwd.normalize(); up.addScaledVector(fwd, -up.dot(fwd)).normalize();
    const right = V().crossVectors(up, fwd);
    j.g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, fwd));
    if (roll) j.g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(fwd, roll));
    j.g.position.copy(pos);
    // gear up, afterburner on
    if (j.gear.scale.y > 0.02) { const k = Math.max(0.01, j.gear.scale.y - dt * 2.2); j.gear.scale.set(1, k, 1); }
    j.flame.scale.set(1, 1, 1.6 + 0.3 * Math.sin(this.arc * 9));
    // the smoke trail, and coloured smoke off the wingtips for the loop and the fly-past
    this.emit -= dt;
    if (this.emit <= 0) { this.emit = 0.022; const p = this.pipeAt(); this.c.fx.smoke(p.x, p.y, p.z, 0, 1); this.puff(p, 0xffffff); }
    const showy = this.arc > this.marksArc.loopEnd * 0.15 && this.arc < this.marksArc.loopEnd || (this.arc > this.marksArc.rollA - 1.5 && this.arc < this.marksArc.win + 1);
    this.tipEmit -= dt;
    if (showy && this.tipEmit <= 0) { this.tipEmit = 0.03; j.tips.forEach((tp, i) => this.puff(tp.getWorldPosition(V()), i ? 0x3a7bff : 0xff3a2a)); }
    if (showy && this.once('smoke')) this.c.sound.fx('sizzle', { gain: 0.5 });   // the coloured smoke goes on: "TSSSS!"
    // the camera: hold the whole loop in view, then follow along a little lower than the jet
    if (this.phase === 'show') this.focus.lerp(V(this.d.from[0] + this.len * 0.45, 0.6, this.d.from[1]), Math.min(1, dt * 2));
    else if (inLoop && this.arc > this.marksArc.loopEnd * 0.1) this.follow(dt, pos.clone().lerp(V(this.at(L.x - this.d.from[0]).x, L.y - 0.3, this.d.from[1]), 0.6));
    else this.follow(dt, V(pos.x, 0.6 + (pos.y - 0.6) * 0.55, pos.z));
  }

  /** the game stops ticking the toy once the result is up, so the air show runs on its own frames till the level
   *  goes away (or it's run again) */
  private keepFlying() {
    if (typeof requestAnimationFrame === 'undefined' || !this.root) return;
    this.ticking = true;
    let last = performance.now();
    const end = last + 45000, step = (now: number) => {
      if (!this.ticking || this.phase !== 'show' || !this.jet.g.parent?.parent || now > end) { this.ticking = false; return; }
      this.airShow(Math.min(0.05, (now - last) / 1000)); last = now;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** after the win: the air show keeps going round while the result is up */
  private airShow(dt: number) {
    for (const f of this.watchers) f.update(dt);
    this.wind(); this.puffTick(dt); this.look(dt);
    this.fly(dt);
  }

  private follow(dt: number, p: THREE.Vector3) {
    this.focus.lerp(p, Math.min(1, dt * 3));
  }
  /** the jet roar on the ground ("nnnnNNNN"), louder and higher the faster it rolls (it's ~3.6 at lift-off) */
  private engine() { const u = Math.min(1, this.v / 3.6); this.c.sound.loop('jetengine', 0.2 + 0.7 * u, 0.8 + 0.4 * u); }

  // ------------------------------------------------------------------------------------------------ little bits

  /** a smoke puff for the trail (a ring of them, reused) */
  private puff(p: THREE.Vector3, color: number) {
    if (!this.trail) return;
    const q = { p: p.clone(), age: 0, c: new THREE.Color(color) };
    if (this.puffs.length < TRAIL) this.puffs.push(q); else this.puffs[this.puffI] = q;
    this.puffI = (this.puffI + 1) % TRAIL;
  }
  private puffTick(dt: number) {
    const tr = this.trail; if (!tr) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = V();
    let n = 0;
    for (const p of this.puffs) {
      p.age += dt; if (p.age > 3.4) continue;
      p.p.y += dt * 0.04;
      const r = (0.03 + 0.04 * Math.min(1, p.age / 0.8)) * (p.age > 2.4 ? Math.max(0, 1 - (p.age - 2.4)) : 1);
      tr.setMatrixAt(n, m.compose(p.p, q, sc.set(r, r, r))); tr.setColorAt(n++, p.c);
    }
    tr.count = n; tr.instanceMatrix.needsUpdate = true; if (tr.instanceColor) tr.instanceColor.needsUpdate = true;
  }
  /** the red flag springs up out of the sand ("fwoop!") */
  private flagPop(dt: number) {
    if (!this.flag || !this.flagAt || !this.flag.visible) return;
    const f = this.flagAt; f.t += dt;
    if (f.t >= 0.15 && f.t - dt < 0.15) this.c.sound.fx('fwip');
    const u = Math.max(0, f.t - 0.15) / 0.35;
    this.flag.scale.set(1, u >= 1 ? 1 : Math.max(0.01, smooth(u) * (1 + 0.25 * Math.sin(u * Math.PI))), 1);
    const pen = this.flag.getObjectByName('pennant'); if (pen) pen.rotation.y = 0.25 * Math.sin(f.t * 5);
  }
  private wind() {
    const b = this.sock?.children[1]; if (!b) return;
    const now = performance.now() / 1000;
    b.rotation.set(0, 0.6 + 0.25 * Math.sin(now * 0.7), -0.25 + 0.08 * Math.sin(now * 3.1));
  }
  /** the crowd watches the jet */
  private look(dt: number) {
    const p = this.jet.g.position;
    for (const f of this.watchers) {
      const r = f.root, want = Math.atan2(p.x - r.position.x, p.z - r.position.z);
      let d = want - r.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      r.rotation.y += d * Math.min(1, dt * 4);
    }
  }

  trace() { return `${this.phase} s=${this.s.toFixed(2)} v=${this.v.toFixed(2)} arc=${this.arc.toFixed(1)}/${this.arcLen.toFixed(1)} jet=(${this.jet.g.position.x.toFixed(2)},${this.jet.g.position.y.toFixed(2)},${this.jet.g.position.z.toFixed(2)})`; }
}
