import * as THREE from 'three';
import type { Terrain } from './terrain';
import { Particles } from './fx';
import { Figure } from './people';
import { buildModel } from './models';
import { buildJet, buildPilot } from './toys/jet';
import { monsterTruck } from './toys/truck';
import { trex, dollhouse, plastic } from './toys/props';
import { fx as kid, loop, say } from './audio';
import { frame, mound, kicker, noise } from './shape';

// The credits: a little film shot in the sandbox (about 69 s, cut to the Afterburner record) with the credits rolling
// up the right-hand side. Six shots, each a scripted bit of toy play: Ace's jet roaring over and looping the loop, a
// ride on the monster truck's windscreen off a sand ramp, the truck landing in the duck pond, Rexy chasing the dolls
// home, the knights cheering till the bulldozer comes through, and everyone together at the end. main.ts hides the
// scene's own toys, lends us the sand and the camera, and puts it all back after. Everything is a function of the
// clock, so a shot plays the same every time (and seek() can jump into one, for checks).

export interface CreditsCtx { scene: THREE.Scene; camera: THREE.PerspectiveCamera; terrain: Terrain; wallTop: Float32Array }

const BASE = 0.45;            // the sand's level
const G = 6.5;                // toy gravity (a bit floaty: the kid's holding them up a moment)
const TRAIL = 640;            // smoke puffs behind the jet
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ss = (u: number) => { u = clamp(u); return u * u * (3 - 2 * u); };
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** slow motion: the shot's clock t runs at speed k between action times w0 and w1; returns the action time */
const warp = (t: number, w0: number, w1: number, k: number) => t < w0 ? t : t < w0 + (w1 - w0) / k ? w0 + (t - w0) * k : t - (w1 - w0) / k + (w1 - w0);
/** a band across a track, b off its middle: full inside 60% of w, soft out to w */
const band = (b: number, w: number) => { const u = Math.abs(b) / w; return u >= 1 ? 0 : u < 0.6 ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * (u - 0.6) / 0.4); };
/** camera keys: [time, camera x y z, looking at x y z], eased from one to the next */
type Key = [number, number, number, number, number, number, number];
function keyed(t: number, keys: Key[], pos: THREE.Vector3, look: THREE.Vector3) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)], u = b[0] > a[0] ? ss((t - a[0]) / (b[0] - a[0])) : 1;
  pos.set(mix(a[1], b[1], u), mix(a[2], b[2], u), mix(a[3], b[3], u)); look.set(mix(a[4], b[4], u), mix(a[5], b[5], u), mix(a[6], b[6], u));
}
const mesh = (p: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m;
};
const T1 = V(), T2 = V(), T3 = V(), LEFT = V(0, 0, -1), ZAX = V(0, 0, 1);
/** a character's line: they all share the kid's one mouth (audio.ts), so they take turns (waiting a moment for it);
 *  kid() is for the noises, which can overlap */
const line = (name: string, gain = 1, wait = 0.6) => say(name, { prio: 5, gain, wait });

// the roll: who made it (README.md), then thanks
const ROLL = `
  <h1 class="logo">SHIFTER</h1><p class="tag">a sandbox full of toy adventures</p>
  <h4>Made by</h4><p>theManuelShift</p><small>for GitHub Game Off 2026 · theme: SHIFT</small>
  <h4>Idea, direction &amp; playtesting</h4><p>theManuelShift</p>
  <h4>Kid voice &amp; every mouth sound effect</h4><p>theManuelShift</p><small>every brrrm, beep beep, KER-SPLOOSH and RAWR</small>
  <h4>Code, toys, figures, music &amp; words</h4><p>written with Claude (Anthropic)<br>in Claude Code</p><small>the music is composed in code and played live</small>
  <h4>Sand, pebble &amp; grown-up machine sound effects</h4><p>ElevenLabs</p>
  <h4>3D engine</h4><p>three.js</p>
  <h4>Fonts</h4><p>Bungee</p><small>David Jonathan Ross</small><p style="margin-top:8px">Nunito</p><small>Vernon Adams et al.</small>
  <h4>Knights</h4><p>No knights were hurt in the making of this game</p><small>(they're toys, they're fine)</small>
  <h4>And starring</h4><p>You</p><small>the best sand shifter in the toy box</small>`;
const CARD = `<h1 class="logo">SHIFTER</h1><div class="cr-thanks">Thanks for playing!</div><div class="cr-sub">GitHub Game Off 2026 · by theManuelShift</div>`;

interface Shot { dur: number; cap?: [string, string, number, number]; enter(): void; tick(t: number, dt: number): void }
interface Knight { f: Figure; helm: THREE.Group; home: THREE.Vector3; p: THREE.Vector3; v: THREE.Vector3; w: THREE.Vector3; st: 'stand' | 'fly' | 'down' | 'up'; hops: number; t: number; rest: number }

/** a toy knight: an action figure in a coloured tunic with an open steel helmet and a plume, a sword and a round shield */
function knight(civ: number, tint: number, plume: number, H = 0.44) {
  const f = new Figure(civ, H, tint, 'kid');
  const steel = plastic(0xd2d8e0, 0.25, 0.6), gold = plastic(0xffc928, 0.35), ink = plastic(0x22252b, 0.6);
  // the helmet sits on root at head height, so it rides the head (people.ts)
  const helm = new THREE.Group(); helm.position.y = 0.855 * H; f.root.add(helm);
  const r = 0.163 * H;
  mesh(helm, new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), steel, 0, 0.012 * H, -0.006 * H);
  mesh(helm, new THREE.CylinderGeometry(r * 1.03, r * 1.03, 0.035 * H, 18, 1, true), steel, 0, 0.01 * H, -0.006 * H);
  mesh(helm, new THREE.BoxGeometry(0.024 * H, 0.1 * H, 0.02 * H), steel, 0, -0.03 * H, r * 0.95);
  mesh(helm, new THREE.CapsuleGeometry(0.03 * H, 0.15 * H, 4, 8), plastic(plume, 0.5), 0, r + 0.05 * H, -0.04 * H).rotation.x = -0.7;
  // a gold cross on the tunic
  const chest = f.root.getObjectByName('fig5')!;
  for (const [w, h] of [[0.03, 0.12], [0.09, 0.03]]) mesh(chest, new THREE.BoxGeometry(w, h, 0.012), gold, 0, 0.165, 0.09);
  // the sword in his right hand, pointing on down his arm (up in the air when he cheers)
  const sw = new THREE.Group(); sw.scale.setScalar(1 / H); f.root.getObjectByName('hand_r')!.add(sw);
  mesh(sw, new THREE.BoxGeometry(0.014, 0.2, 0.005), steel, 0, -0.13, 0);
  mesh(sw, new THREE.BoxGeometry(0.06, 0.012, 0.016), gold, 0, -0.028, 0);
  mesh(sw, new THREE.SphereGeometry(0.012, 8, 6), gold, 0, 0.022, 0);
  mesh(sw, new THREE.CylinderGeometry(0.007, 0.007, 0.04, 6), ink, 0, 0, 0);
  // the shield on his left forearm
  const sh = new THREE.Group(); sh.scale.setScalar(1 / H); sh.position.set(0.075, -0.07, 0.01); f.root.getObjectByName('fig9')!.add(sh);
  mesh(sh, new THREE.CylinderGeometry(0.068, 0.068, 0.012, 20).rotateZ(Math.PI / 2), plastic(plume, 0.5));
  mesh(sh, new THREE.BoxGeometry(0.014, 0.1, 0.02), gold, 0.002, 0, 0); mesh(sh, new THREE.BoxGeometry(0.014, 0.02, 0.1), gold, 0.002, 0.01, 0);
  return { f, helm };
}

/** a yellow rubber duck, facing +z */
function duck() {
  const g = new THREE.Group(), yel = plastic(0xffd23a, 0.3), org = plastic(0xff8a1f, 0.4), ink = plastic(0x15151a, 0.2);
  mesh(g, new THREE.SphereGeometry(0.1, 16, 12).scale(1, 0.72, 1.25), yel, 0, 0.065, 0);
  mesh(g, new THREE.ConeGeometry(0.05, 0.08, 10).rotateX(-2.2), yel, 0, 0.1, -0.11);
  mesh(g, new THREE.SphereGeometry(0.066, 14, 10), yel, 0, 0.165, 0.065);
  mesh(g, new THREE.SphereGeometry(0.032, 10, 6).scale(1, 0.45, 1.3), org, 0, 0.152, 0.13);
  for (const s of [-1, 1]) mesh(g, new THREE.SphereGeometry(0.012, 8, 6), ink, s * 0.034, 0.19, 0.11);
  return g;
}

/** the knights' toy castle: a grey wall with battlements, two towers with red roofs and blue flags, a gate */
function castle() {
  const g = new THREE.Group(), stone = plastic(0xbdb6aa, 0.75), red = plastic(0xd8342c, 0.45), dark = plastic(0x3a332c, 0.8);
  mesh(g, new THREE.BoxGeometry(1.3, 0.34, 0.45), stone, 0, 0.17, 0);
  for (let k = 0; k < 6; k++) mesh(g, new THREE.BoxGeometry(0.1, 0.08, 0.47), stone, -0.5 + k * 0.2, 0.38, 0);
  mesh(g, new THREE.BoxGeometry(0.26, 0.24, 0.02), dark, 0, 0.12, 0.23);
  for (const s of [-1, 1]) {
    mesh(g, new THREE.CylinderGeometry(0.16, 0.18, 0.62, 12), stone, s * 0.7, 0.31, 0);
    mesh(g, new THREE.ConeGeometry(0.21, 0.28, 12), red, s * 0.7, 0.76, 0);
    mesh(g, new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), dark, s * 0.7, 1.0, 0);
    const flag = mesh(g, new THREE.PlaneGeometry(0.16, 0.1), new THREE.MeshStandardMaterial({ color: 0x2f6fdd, side: THREE.DoubleSide, roughness: 0.6 }), s * 0.7 + 0.08, 1.09, 0);
    flag.name = 'flag';
  }
  return g;
}

export class Credits {
  /** what the camera's on (main.ts aims the sun's shadows and the tilt-shift focus there), and the lens */
  readonly focus = V();
  fov = 40;
  /** seconds since the credits started */
  t = 0;
  private near = 0.1;
  private T: Terrain;
  private root = new THREE.Group();
  private fx: Particles;
  private props: THREE.Object3D[] = [];
  private shots: Shot[];
  private starts: number[] = [];
  private i = -1; private st = 0; private prev = -1; private tau = -1; private ptau = -1;
  private pos = V(); private look = V(); private lookSm = V(); private shake = 0; private subject: THREE.Vector3 | null = null; private roll = 0;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion();
  // the DOM: the overlay main.ts shows, and its parts
  private el = document.getElementById('credits')!;
  private rollIn!: HTMLElement; private box!: HTMLElement; private cap!: HTMLElement; private card!: HTMLElement; private fade!: HTMLElement;
  private leaving = 0;
  // the toys
  private jet = buildJet();
  private trail: THREE.InstancedMesh;
  private puffs: { p: THREE.Vector3; age: number; c: THREE.Color }[] = []; private puffI = 0; private emit = 0;
  private jetPath: THREE.CatmullRomCurve3; private jetLen = 0;
  private jm = { pass: 0, loop0: 0, loop1: 0, roll0: 0, roll1: 0 };
  private flyby = new THREE.CatmullRomCurve3([V(-14, 1.9, -1.6), V(-4, 1.0, -1.8), V(4, 1.02, -1.8), V(14, 1.9, -2.2)]); private flyLen = this.flyby.getLength();
  private crowd: Figure[] = [];
  private truck = new THREE.Group(); private wheels: THREE.Object3D[] = []; private flags = new THREE.Group();
  private duckG = duck();
  private water: THREE.Mesh; private foam: THREE.Mesh; private reeds = new THREE.Group();
  private rex = trex(1);
  private house = dollhouse();
  private dolls: Figure[] = [];
  private knights: Knight[] = [];
  private castleG = castle();
  private dozer = new THREE.Group(); private blade = new THREE.Group(); private dozerWheels: THREE.Object3D[] = []; private stack: THREE.Object3D | null = null;
  private ace = new Figure(6, 0.42, 0xff8a1f, 'pilot');
  private endFocus = V(0, 0.65, 0.6); private endAim = V();
  // per-shot bits
  private lastD = 99; private puffT = 0;
  private ride = { tl: 0, yl: 0, vx: 0, vy: 0, tland: 0, aland: 0, yaw: 0, pitch: 0, cut: 0 }; private rideW = [0, 0];
  private dash = { go: 0, tl: 0, ts: 0, yl: 0, vx: 0, vy: 0, duckT: -1 };
  private chase = { path: null as THREE.CatmullRomCurve3 | null, len: 0, door: 0, stop: 0, tStop: 0, tRoar: 0, steps: 0, yaw: 0 };
  private bowl = { x0: -5.4, z: 0.05, v: 1.45, go: 5.6, hits: 0 };

  constructor(private c: CreditsCtx) {
    this.T = c.terrain;
    this.fx = new Particles((x, z) => this.floor(x, z));
    this.root.add(this.fx.mesh, this.fx.puffs.mesh);
    // the sandbox's wooden frame (the scene's own is put away with the rest of its toys)
    const wood = new THREE.MeshStandardMaterial({ color: 0xb07a45, flatShading: true, roughness: 0.9 });
    for (const w of frame()) mesh(this.root, new THREE.BoxGeometry(w.x1 - w.x0, w.h, w.z1 - w.z0), wood, (w.x0 + w.x1) / 2, w.h / 2, (w.z0 + w.z1) / 2);
    // Ace's jet, wheels up and afterburner lit, and its smoke
    const j = this.jet; j.seat.add(buildPilot().g); j.gear.visible = false; j.flame.visible = true; j.glow.color.set(0xffa040);
    // (unlit: under the garden's green light, lit white smoke went mint)
    this.trail = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), TRAIL);
    this.trail.count = 0; this.trail.frustumCulled = false;
    // the jet's way in: low over the sandbox past the camera, round the loop, out with a barrel roll
    const pts = [V(-17, 3.1, -1.0), V(-9, 1.65, -0.5), V(-3, 1.05, 0.1), V(1.6, 0.92, 0.35), V(4.5, 1.25, 0.35)];
    for (let k = 0; k <= 8; k++) { const a = -Math.PI / 2 + k * Math.PI / 4; pts.push(V(6.1 + Math.cos(a) * 1.5, 3.1 + Math.sin(a) * 1.5, 0.35 - k * 0.04)); }
    pts.push(V(8.1, 2.2, -0.4), V(9.2, 3.9, -2.3), V(7.8, 6.1, -5.0), V(3.5, 8.9, -9.0));
    this.jetPath = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); this.jetLen = this.jetPath.getLength();
    let top = 0, topY = -1;
    for (let k = 0; k <= 800; k++) { const u = k / 800, p = this.jetPath.getPointAt(u), m = this.jm;
      if (!m.pass && p.x > 3.2) m.pass = u;
      if (!m.loop0 && p.x > 5.4) m.loop0 = u;
      if (p.y > topY) { topY = p.y; top = u; }
      if (top && u > top && !m.loop1 && p.y < 1.75) m.loop1 = u;
      if (m.loop1 && !m.roll0 && p.y > 2.6) m.roll0 = u;
      if (m.roll0 && !m.roll1 && p.y > 6.0) m.roll1 = u; }
    // the crowd at the air show (and the jump): Captain Sandy and two dolls
    this.crowd = ([[2, 0.4, 0x2e7d32], [3, 0.42, 0xff7ac6], [4, 0.42, 0xf2b417]] as const).map(([civ, h, tint]) => new Figure(civ, h, tint));
    // the monster truck, the duck pond (its water, a ring of foam, reeds round it)
    monsterTruck(this.truck, this.wheels);
    this.water = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3aa0e0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.86 }));
    this.water.receiveShadow = true;
    this.foam = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    const reed = plastic(0x4f9a3c, 0.6), cat = plastic(0x7a4a26, 0.7);
    for (let k = 0; k < 7; k++) {
      const a = -0.6 + k * 0.42, cl = new THREE.Group(); cl.position.set(-Math.cos(a) * 1.38, 0, -Math.sin(a) * 1.38 - 0.2);
      for (let n = 0; n < 3; n++) { const h = 0.22 + n * 0.06, m = mesh(cl, new THREE.CylinderGeometry(0.006, 0.01, h, 5), reed, n * 0.03 - 0.03, h / 2, (n % 2) * 0.03); m.rotation.z = (n - 1) * 0.15; if (n === 1) mesh(cl, new THREE.CapsuleGeometry(0.014, 0.04, 3, 6), cat, 0, h, 0.03); }
      this.reeds.add(cl);
    }
    // two chequered flags to mark the ramp's lip
    const chk = document.createElement('canvas'); chk.width = chk.height = 32; const cx = chk.getContext('2d')!;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { cx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; cx.fillRect(i * 8, j * 8, 8, 8); }
    const cloth = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(chk), side: THREE.DoubleSide, roughness: 0.6 });
    for (const s of [-1, 1]) {
      const f = new THREE.Group(); f.position.x = s * 0.95; this.flags.add(f);
      mesh(f, new THREE.CylinderGeometry(0.012, 0.014, 0.6, 6), plastic(0xf6f6f2, 0.5), 0, 0.3, 0);
      mesh(f, new THREE.PlaneGeometry(0.22, 0.14), cloth, 0.11 * -s, 0.52, 0).name = 'cloth';
    }
    // the dolls and their house; the knights (blue, red, green, purple, gold tunics)
    this.dolls = ([[3, 0xff7ac6], [5, 0x47c4ff], [6, 0xb07cff]] as const).map(([civ, tint]) => new Figure(civ, 0.42, tint));
    const kits: [number, number, number][] = [[1, 0x2f6fdd, 0xe0302a], [3, 0xd8342c, 0xf2b417], [2, 0x3d9b4a, 0xe0302a], [6, 0x8a4fd8, 0x47c4ff], [1, 0xf2b417, 0x2f6fdd]];
    this.knights = kits.map(([civ, tint, pl]) => { const { f, helm } = knight(civ, tint, pl); f.root.rotation.order = 'YXZ';
      return { f, helm, home: V(), p: V(), v: V(), w: V(), st: 'stand' as const, hops: 0, t: 0, rest: 0 }; });
    // the toy dozer (the game's own model), blade on its pivot
    const parts = buildModel('dozer', 'Sandbox', { width: 0.7, length: 1.0, bladeW: 0.86 });
    const body = new THREE.Group(); this.dozer.add(body); body.add(parts.body!);
    this.blade.position.set(0, 0, 0.55); body.add(this.blade); this.blade.add(parts.blade!);
    parts.body!.traverse(o => { if (/^wheel/i.test(o.name)) this.dozerWheels.push(o); });
    this.stack = parts.body!.getObjectByName('stack') ?? null;
    this.props = [this.jet.g, this.trail, this.truck, this.flags, this.duckG, this.water, this.foam, this.reeds, this.rex.g, this.house.g, this.castleG, this.dozer, this.ace.root,
      ...this.crowd.map(f => f.root), ...this.dolls.map(f => f.root), ...this.knights.map(k => k.f.root)];
    for (const p of this.props) this.root.add(p);

    this.shots = [
      { dur: 9.6, cap: ['Stunt pilot', 'Ace', 4.6, 8.6], enter: () => this.jetIn(), tick: (t, dt) => this.jetShot(t, dt) },
      { dur: 8.8, cap: ['Stunt driver', 'Monster Truck', 6.2, 8.6], enter: () => this.rideIn(), tick: (t, dt) => this.rideShot(t, dt) },
      { dur: 8.8, cap: ['Splash zone', 'Duck', 7.6, 8.7], enter: () => this.pondIn(), tick: (t, dt) => this.pondShot(t, dt) },
      { dur: 11.2, cap: ['As himself', 'Rexy', 8.0, 10.9], enter: () => this.chaseIn(), tick: (t, dt) => this.chaseShot(t, dt) },
      { dur: 16.0, cap: ['Bulldozer driver', 'You', 9.6, 15.6], enter: () => this.bowlIn(), tick: (t, dt) => this.bowlShot(t, dt) },
      { dur: 14.4, enter: () => this.endIn(), tick: (t, dt) => this.endShot(t, dt) },
    ];
    let s = 0; for (const sh of this.shots) { this.starts.push(s); s += sh.dur; }
  }

  /** lights, camera...: the sandbox is ours (main.ts has saved the scene's sand and hidden its toys) */
  start() {
    const T = this.T, wt = this.c.wallTop;
    T.solid.fill(0); T.block.fill(0); wt.fill(0);
    for (const w of frame()) {
      T.markSolidRect(w.x0, w.z0, w.x1, w.z1);
      for (let j = 0; j < T.n; j++) for (let i = 0; i < T.n; i++) { const x = T.wx(i), z = T.wz(j); if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) wt[T.idx(i, j)] = w.h; }
    }
    this.c.scene.add(this.root);
    this.el.innerHTML = `<div class="cr-roll"><div class="cr-in">${ROLL}</div></div><div class="cr-cap"></div><div class="cr-card">${CARD}</div>
      <div class="cr-bar top"></div><div class="cr-bar bot"><span>Esc, click or any key to skip</span></div><div class="cr-fade" style="opacity:1"></div>`;
    this.box = this.el.querySelector('.cr-roll')!; this.rollIn = this.el.querySelector('.cr-in')!;
    this.cap = this.el.querySelector('.cr-cap')!; this.card = this.el.querySelector('.cr-card')!; this.fade = this.el.querySelector('.cr-fade')!;
    this.el.classList.remove('leaving'); this.el.classList.add('show');
    this.leaving++;
    this.t = 0; this.shake = 0; this.fx.clear();
    this.enter(0);
  }

  /** put it all away: the screen's black, and fades back in on whatever main.ts has put back */
  stop() {
    this.c.scene.remove(this.root);
    this.fx.clear(); this.puffs.length = 0; this.trail.count = 0;
    const cam = this.c.camera;
    if (cam.view?.enabled) cam.clearViewOffset();
    if (cam.near !== 0.1) { cam.near = 0.1; cam.updateProjectionMatrix(); }
    const f = this.fade, n = ++this.leaving;
    if (!f) return;
    f.style.transition = 'none'; f.style.opacity = '1';
    this.el.classList.add('leaving');
    requestAnimationFrame(() => requestAnimationFrame(() => { if (n !== this.leaving) return; f.style.transition = 'opacity .5s'; f.style.opacity = '0'; }));
    setTimeout(() => { if (n === this.leaving) this.el.classList.remove('show', 'leaving'); }, 600);
  }

  /** jump to a moment (for checks: the shot is set up fresh, the moments before it are skipped) */
  seek(t: number) {
    let i = 0; while (i < this.shots.length - 1 && t >= this.starts[i + 1]) i++;
    this.enter(i); this.t = t; this.st = this.prev = t - this.starts[i] - 1e-3;
  }

  /** a frame of the film (dt: the real time since the last one); false once it's over */
  update(dt: number) {
    // (a slow frame is played out in steps of a 30 fps frame or less, so the film keeps time with the music, which runs
    // on the sound card's clock, and nothing flies through the sand)
    for (let n = Math.ceil(dt / 0.034), k = 0; k < n; k++) if (!this.step(dt / n)) return false;
    this.aim();
    this.overlay();
    return true;
  }
  private step(dt: number) {
    this.t += dt;
    while (this.t >= this.starts[this.i] + this.shots[this.i].dur) { if (this.i === this.shots.length - 1) return false; this.enter(this.i + 1); }
    this.prev = this.st; this.st = this.t - this.starts[this.i];
    this.shake *= Math.exp(-dt * 7);
    this.subject = null; this.roll = 0;
    this.shots[this.i].tick(this.st, dt);
    this.fx.update(dt); this.puffTick(dt);
    return true;
  }

  private enter(i: number) {
    this.i = i; this.st = this.prev = -1e-3; this.tau = this.ptau = -1; this.near = 0.1;
    this.fx.clear();
    const cap = this.shots[i].cap;
    this.cap.innerHTML = cap ? `<small>${cap[0]}</small><b>${cap[1]}</b>` : '';
    this.cap.classList.remove('on');
    this.shots[i].enter();
  }

  // ------------------------------------------------------------------------------------------------- helpers

  /** a moment in the shot just passed (shot clock); atA: the same on the action clock of a slow-motion shot */
  private at(T: number) { return this.prev < T && this.st >= T; }
  private atA(T: number) { return this.ptau < T && this.tau >= T; }
  private setTau(tau: number) { this.ptau = this.tau; this.tau = tau; }
  /** the sand, and the duck pond's water on it where there's water */
  private floor(x: number, z: number) {
    const h = this.T.heightAt(x, z);
    return this.water.visible && Math.hypot(x - this.water.position.x, z - this.water.position.z) < 1.45 ? Math.max(h, this.water.position.y) : h;
  }
  private sand(fn: (x: number, z: number) => number) { this.T.shape(fn); }
  /** show just these toys */
  private only(...shown: THREE.Object3D[]) { for (const p of this.props) p.visible = shown.includes(p); }
  /** a figure standing on the sand at x, z facing yaw, in its stiff toy pose */
  private stand(f: Figure, x: number, z: number, yaw: number) {
    f.root.visible = true; f.root.position.set(x, this.T.heightAt(x, z), z); f.root.rotation.set(0, yaw, 0); f.pose();
  }
  /** turn a figure toward a spot */
  private face(f: Figure, x: number, z: number, dt: number, k = 4) {
    const r = f.root; let d = Math.atan2(x - r.position.x, z - r.position.z) - r.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d)); r.rotation.y += d * Math.min(1, dt * k);
  }
  /** the camera: where it is, what it looks at (with a shake), the lens */
  private aim() {
    const cam = this.c.camera;
    cam.position.copy(this.pos);
    if (this.shake > 0.002) cam.position.add(T1.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(this.shake));
    cam.up.set(0, 1, 0); cam.lookAt(this.look); if (this.roll) cam.rotateZ(this.roll);
    if (cam.fov !== this.fov || cam.near !== this.near) { cam.fov = this.fov; cam.near = this.near; cam.updateProjectionMatrix(); }
    // while the roll's going up the right-hand side, what we're looking at sits left of the middle, out from under it
    if (this.i < 5) { const w = cam.aspect * 1000; cam.setViewOffset(w, 1000, w * 0.12, 0, w, 1000); }
    else if (cam.view?.enabled) cam.clearViewOffset();
    this.focus.copy(this.subject ?? this.look);
  }
  /** the roll, the caption, the fades between shots */
  private overlay() {
    const box = this.box.clientHeight, h = this.rollIn.offsetHeight, end = this.starts[5] - 0.9;
    this.rollIn.style.transform = `translateY(${(box - (box + h) * clamp((this.t - 0.8) / (end - 0.8))).toFixed(1)}px)`;
    const sh = this.shots[this.i], cap = sh.cap, last = this.i === this.shots.length - 1;
    this.cap.classList.toggle('on', !!cap && this.st >= cap[2] && this.st < cap[3]);
    const fin = this.i === 0 ? 1.0 : 0.3, fout = last ? 0.8 : 0.22;
    this.fade.style.opacity = clamp(Math.max(1 - this.st / fin, 1 - (sh.dur - this.st) / fout)).toFixed(3);
  }

  // jet smoke: little puffs that swell and fade (a ring of them, reused)
  private puff(p: THREE.Vector3, color: number) {
    const q = { p: p.clone(), age: 0, c: new THREE.Color(color) };
    if (this.puffs.length < TRAIL) this.puffs.push(q); else this.puffs[this.puffI] = q;
    this.puffI = (this.puffI + 1) % TRAIL;
  }
  private puffTick(dt: number) {
    const tr = this.trail; let n = 0;
    for (const p of this.puffs) {
      p.age += dt; if (p.age > 3.4) continue;
      p.p.y += dt * 0.04;
      const r = (0.04 + 0.065 * Math.min(1, p.age / 0.7)) * (p.age > 2.4 ? Math.max(0, 1 - (p.age - 2.4)) : 1);
      tr.setMatrixAt(n, this.m4.compose(p.p, this.q.identity(), T1.set(r, r, r))); tr.setColorAt(n++, p.c);
    }
    tr.count = n; tr.instanceMatrix.needsUpdate = true; if (tr.instanceColor) tr.instanceColor.needsUpdate = true;
  }
  /** the jet at u along a path: nose along it, wings level across it (so it goes over on its back round a loop), and a roll */
  private flyJet(path: THREE.Curve<THREE.Vector3>, u: number, roll = 0) {
    const p = path.getPointAt(u), f = path.getTangentAt(u).normalize();
    const up = T2.crossVectors(f, LEFT).normalize(), left = T3.crossVectors(up, f);
    const j = this.jet.g; this.m4.makeBasis(left, up, f); j.quaternion.setFromRotationMatrix(this.m4);
    if (roll) j.quaternion.multiply(this.q.setFromAxisAngle(ZAX, roll));
    j.position.copy(p); j.updateMatrixWorld(true);
    this.jet.flame.scale.set(1, 1, 1.6 + 0.3 * Math.sin(this.t * 41));
    return p;
  }
  /** white smoke from the jet pipe, and red and blue off the wingtips */
  private smoke(dt: number, colour: boolean) {
    this.emit -= dt; if (this.emit > 0) return;
    this.emit = 0.017;
    this.puff(this.jet.pipe.getWorldPosition(T1), 0xffffff);
    if (colour) this.jet.tips.forEach((tp, i) => this.puff(tp.getWorldPosition(T1), i ? 0x3a7bff : 0xff3a2a));
  }
  private spin(wheels: THREE.Object3D[], v: number, dt: number, r = 0.12) { for (const w of wheels) w.rotation.x += v * dt / r; }

  // ------------------------------------------------------------------------------------ 1. the jet's fly-past
  private jetIn() {
    this.sand((x, z) => BASE + noise(x, z) + mound(x, z, -3.4, 3.1, 1.9, 0.3) + mound(x, z, 1.4, -3.7, 1.6, 0.24) + mound(x, z, -1.2, -1.5, 1.2, 0.1));
    this.only(this.jet.g, this.trail, ...this.crowd.map(f => f.root));
    this.puffs.length = 0; this.puffI = 0; this.emit = 0;
    // (down in front of the camera, so we see them get blown about as it goes over)
    ([[0.4, 1.0], [0.0, 1.35], [0.8, 1.45]] as const).forEach(([x, z], k) => { const f = this.crowd[k]; this.stand(f, x, z, -1.7); f.root.rotation.order = 'YXZ'; f.play(k === 1 ? 'point' : 'wave'); });
    this.lastD = 99; this.lookSm.set(-6, 1.0, -0.2);
  }
  private jetShot(st: number, dt: number) {
    const m = this.jm, u = clamp(Math.max(0, st - 0.2) * 5.2 / this.jetLen), when = (k: number) => 0.2 + k * this.jetLen / 5.2;
    const p = this.flyJet(this.jetPath, u, Math.PI * 2 * ss((u - m.roll0) / (m.roll1 - m.roll0)));
    this.smoke(dt, u > m.pass - 0.12 && u < m.loop1 + 0.02);
    // the camera's down on the sand: it looks off down the sandbox till the jet's close, then follows it (whipping
    // round as it goes over), and holds on the middle of the loop while it goes round
    this.pos.set(3.25 - st * 0.035, 0.6 + st * 0.012, 1.62);
    const d = p.distanceTo(this.pos), loopy = clamp((u - m.loop0) / 0.03) * (1 - clamp((u - m.loop1) / 0.05));
    const tgt = T1.set(-6, 1.0, -0.2).lerp(p, u > m.pass ? 1 : Math.max(0.3, clamp(1.4 - d / 11))).lerp(T2.set(6.1, 3.1, 0.2), 0.55 * loopy);
    this.lookSm.lerp(tgt, 1 - Math.exp(-dt * 5)); this.look.copy(this.lookSm);
    // (wide as it whips over, then in tight on it for the barrel roll)
    this.fov = mix(mix(38, 56, ss((st - 3.2) / 1.6)), 30, ss((u - m.loop1) / (m.roll0 - m.loop1)));
    this.subject = p;
    // the crowd watches it, waves and cheers, and gets blown back as it roars over
    for (const f of this.crowd) {
      this.face(f, p.x, p.z, dt); f.update(dt);
      const blast = clamp(1.4 - p.distanceTo(f.root.position) / 1.6);
      f.root.rotation.x = mix(f.root.rotation.x, -0.5 * blast + 0.08 * blast * Math.sin(st * 37), 1 - Math.exp(-dt * 14));
    }
    if (this.at(when(m.pass) + 0.2)) this.crowd.forEach((f, k) => f.play(k === 1 ? 'fistpump' : 'cheer'));
    if (this.at(when(m.loop1))) this.crowd.forEach(f => f.play('clap'));
    // its roar, louder as it comes and dropping in pitch once it's gone by
    const vr = (d - this.lastD) / Math.max(dt, 1e-3); this.lastD = d;
    loop('jetengine', clamp(1.3 - d / 9, 0.08, 1), clamp(1.02 - vr * 0.035, 0.75, 1.3));
    if (this.at(when(m.pass) - 0.55)) kid('neeow');
    if (this.at(when(m.loop0))) line('loopdeloop');
    if (this.at(when(m.roll0))) line('barrelroll');
  }

  // ------------------------------------------------------------------- 2. riding the monster truck off a ramp
  private rideIn() {
    const R = RIDE;
    this.sand((x, z) => {
      const a = (x - R.S.x) * R.D.x + (z - R.S.z) * R.D.z, b = (x - R.S.x) * R.N.x + (z - R.S.z) * R.N.z;
      return BASE + noise(x, z) + rideRamp(a) * band(b, 0.85) + mound(x, z, 2.7, -2.2, 1.5, 0.2) + mound(x, z, -2.6, 2.4, 1.6, 0.22) + mound(x, z, 4.3, -4.3, 1.2, 0.16);
    });
    this.only(this.truck, this.flags, ...this.crowd.map(f => f.root));
    ([[10.4, 1.45], [11.0, 1.8], [11.6, 1.45]] as const).forEach(([a, b], k) => { this.stand(this.crowd[k], R.S.x + R.D.x * a + R.N.x * b, R.S.z + R.D.z * a + R.N.z * b, Math.atan2(-R.N.x, -R.N.z)); this.crowd[k].play('clap'); });
    // the jump, worked out on this sand: off the lip at 34°, and where it comes down
    const r = this.ride, tv = R.VMAX / R.ACC;
    r.yaw = Math.atan2(R.D.x, R.D.z);
    r.tl = R.GO + tv + (R.LIP - 0.5 * R.ACC * tv * tv) / R.VMAX;
    r.yl = this.rideGround(R.LIP); r.vx = R.VMAX * Math.cos(0.6); r.vy = R.VMAX * Math.sin(0.6);
    let k = 0.05; while (k < 3 && r.yl + r.vy * k - 0.5 * G * k * k > this.rideGround(R.LIP + r.vx * k)) k += 0.002;
    r.tland = r.tl + k; r.aland = R.LIP + r.vx * k; r.pitch = 0;
    this.flags.position.set(R.S.x + R.D.x * (R.LIP - 0.1), 0, R.S.z + R.D.z * (R.LIP - 0.1)); this.flags.rotation.y = r.yaw;
    this.flags.children.forEach(f => { f.position.y = BASE - 0.02; });
    const apex = r.tl + r.vy / G; this.rideW = [apex - 0.2, apex + 0.22];
    r.cut = this.rideReal(r.tland + 0.3);
    this.truck.visible = true;
  }
  private rideReal(tau: number) { const [w0, w1] = this.rideW, k = 0.3; return tau < w0 ? tau : tau < w1 ? w0 + (tau - w0) / k : tau + (w1 - w0) / k - (w1 - w0); }
  private rideGround(a: number) { const R = RIDE; return this.T.heightAt(R.S.x + R.D.x * a, R.S.z + R.D.z * a); }
  private rideShot(st: number, dt: number) {
    const R = RIDE, r = this.ride, tau = warp(st, this.rideW[0], this.rideW[1], 0.3);
    this.setTau(tau);
    // where it is on the action clock: winding up, driving, flying, down and skidding to a stop
    let a: number, y: number, want: number, v: number, air = false;
    const slope = (a: number) => (this.rideGround(a + 0.22) - this.rideGround(a - 0.22)) / 0.44;
    if (tau < r.tl) {
      const d = tau - R.GO, tv = R.VMAX / R.ACC;
      a = d <= 0 ? 0 : d < tv ? 0.5 * R.ACC * d * d : 0.5 * R.ACC * tv * tv + R.VMAX * (d - tv); v = d <= 0 ? 0 : Math.min(R.VMAX, R.ACC * d);
      y = this.rideGround(a); want = -Math.atan(slope(a));
    } else if (tau < r.tland) {
      const k = tau - r.tl; a = R.LIP + r.vx * k; y = r.yl + r.vy * k - 0.5 * G * k * k; v = r.vx; air = true;
      want = -Math.atan2(r.vy - G * k, r.vx) * 0.8;
    } else {
      const k = Math.min(tau - r.tland, r.vx / 5.5), hop = tau - r.tland;
      a = r.aland + r.vx * k - 2.75 * k * k; v = Math.max(0, r.vx - 5.5 * k);
      y = this.rideGround(a) + Math.max(0, 1.2 * hop - 0.5 * 9 * hop * hop); want = -Math.atan(slope(a)) - 0.12 * Math.exp(-5 * hop) * Math.sin(16 * hop);
    }
    r.pitch = air ? want : mix(r.pitch, want, 1 - Math.exp(-dt * 16));
    const wind = tau < R.GO + 0.25;
    this.truck.position.set(R.S.x + R.D.x * a, y + (wind ? Math.abs(Math.sin(st * 37)) * 0.012 : 0), R.S.z + R.D.z * a);
    const lean = air ? 0.14 * Math.sin(Math.PI * clamp((tau - r.tl) / (r.tland - r.tl))) : 0;
    this.truck.rotation.set(r.pitch + (wind ? -0.05 : 0), r.yaw, wind ? Math.sin(st * 29) * 0.03 : lean, 'YXZ');
    this.truck.updateMatrixWorld(true);
    this.spin(this.wheels, wind ? 9 : air ? 7 : v, dt);
    // sand: a rooster tail off the back wheels as it winds up, dust as it drives, a burst off the lip and a big one when it lands
    const rear = (s: number) => this.truck.localToWorld(T1.set(s * 0.21, 0.04, -0.2));
    if (wind && tau > 0.3 && Math.random() < 0.6) for (const s of [-1, 1]) { const p = rear(s); this.fx.clods(p.x, p.y, p.z, 1, -R.D.x - s * R.N.x * 0.7, -R.D.z - s * R.N.z * 0.7, 1.7); if (Math.random() < 0.4) this.fx.dust(p.x, p.y, p.z, 1, 0.5); }
    if (!air && v > 0.5 && (this.puffT -= dt) < 0) { this.puffT = 0.05; for (const s of [-1, 1]) { const p = rear(s); this.fx.dust(p.x, p.y, p.z, 1, 0.35); } }
    if (this.atA(r.tl)) { const p = this.truck.position; this.fx.dust(p.x, p.y, p.z, 12, 0.6); this.fx.clods(p.x, p.y, p.z, 12, R.D.x, R.D.z, 1.2); line('wheee'); }
    if (this.atA(r.tland)) { const p = this.truck.position; this.fx.dust(p.x, p.y, p.z, 30, 1.1); this.fx.clods(p.x, p.y, p.z, 36, R.D.x, R.D.z, 1.6); this.shake = 0.22; kid('boing'); kid('oof', { gain: 0.7 }); }
    if (this.atA(r.tland + 0.25)) { kid('skid', { gain: 0.8 }); this.crowd.forEach(f => f.play('cheer')); }
    if (tau > r.tland && v > 0.3 && (this.puffT -= dt) < 0) { this.puffT = 0.04; const p = this.truck.position; this.fx.dust(p.x, p.y, p.z, 2, 0.6); }
    if (this.at(0.15)) line('readygo');
    if (this.atA(r.tland + 0.6)) line('yay', 0.8);
    loop('truckloop', wind ? 0.85 : v > 0.05 || air ? 0.45 + 0.45 * v / R.VMAX : 0, wind ? 1.35 : air ? 1.45 : 0.85 + 0.4 * v / R.VMAX);
    for (const f of this.crowd) { this.face(f, this.truck.position.x, this.truck.position.z, dt, 3); f.update(dt); }
    this.flags.children.forEach((f, i) => { const c = f.getObjectByName('cloth'); if (c) c.rotation.y = 0.3 * Math.sin(st * 6 + i); });
    // the camera: low behind it for the wind-up, then a toy action camera on its windscreen (the ramp and the flags coming at
    // us, up into the sky off the lip, the whole sandbox way down below at the top, the sand coming up fast, THUMP),
    // then off to the side to see it skid to a stop
    const tp = this.truck.position;
    if (st < 2.05) {
      this.pos.set(R.S.x - R.D.x * 1.15 + R.N.x * 1.15, this.rideGround(-1.0) + 0.42 - st * 0.02, R.S.z - R.D.z * 1.15 + R.N.z * 1.15);
      this.look.set(tp.x + R.D.x * 0.5, tp.y + 0.22, tp.z + R.D.z * 0.5); this.fov = 40; this.subject = tp;
    } else if (st < r.cut) {
      this.truck.localToWorld(this.pos.set(0, 0.47, 0.1));
      this.truck.localToWorld(this.look.set(0, 0.33, 2.0));
      this.fov = 82; this.near = 0.03; this.roll = -lean; this.subject = this.truck.localToWorld(T2.set(0, 0, 5));
      if (!air && v > 0.5) this.shake = Math.max(this.shake, 0.012);
    } else {
      const a0 = 11.0, g0 = this.rideGround(a0);
      this.pos.set(R.S.x + R.D.x * a0 - R.N.x * 2.0, g0 + 0.5, R.S.z + R.D.z * a0 - R.N.z * 2.0);
      this.look.set(R.S.x + R.D.x * 11.2 + R.N.x * 0.4, g0 + 0.32, R.S.z + R.D.z * 11.2 + R.N.z * 0.4).lerp(T2.set(tp.x, tp.y + 0.3, tp.z), 0.3);
      this.fov = 42; this.subject = tp;
    }
  }

  // -------------------------------------------------------------------------- 3. KER-SPLOOSH into the duck pond
  private pondIn() {
    const P = POND;
    this.sand((x, z) => { const d = Math.hypot(x - P.x, z - P.z) / P.r;
      return BASE + noise(x, z) * 0.7 + kicker(x, z, 2.75, 1.3, P.z, 0.75, 0.5) - (d < 1 ? 0.33 * (1 - d * d) : 0) + mound(x, z, 0.6, -2.6, 1.6, 0.25) + mound(x, z, -3.8, -1.8, 1.3, 0.18); });
    this.only(this.truck, this.duckG, this.water, this.foam, this.reeds);
    this.water.position.set(P.x, P.y, P.z); this.reeds.position.set(P.x, 0, P.z);
    this.reeds.children.forEach(cl => { cl.position.y = this.T.heightAt(P.x + cl.position.x, P.z + cl.position.z) - 0.02; });
    (this.foam.material as THREE.MeshBasicMaterial).opacity = 0;
    // the jump: off the lip at x = 1.3 and down in the middle of the pond right on the chorus (7.2 s in, after the slow-mo)
    const d = this.dash, extra = 0.26 / 0.35 - 0.26, vmax = 3.8, acc = 3.0, tv = vmax / acc;
    d.ts = 7.2 - extra; d.vx = 3.6; const tf = (1.3 - P.x) / d.vx;
    d.tl = d.ts - tf; d.yl = this.T.heightAt(1.3, P.z);
    d.vy = ((P.y - 0.16) - d.yl + 0.5 * G * tf * tf) / tf;
    d.go = d.tl - tv - (4.2 - 0.5 * acc * tv * tv) / vmax; d.duckT = -1;
  }
  private pondShot(st: number, dt: number) {
    const P = POND, d = this.dash, tau = warp(st, d.ts - 0.32, d.ts - 0.06, 0.35);
    this.setTau(tau);
    let x: number, y: number, pitch: number, v: number, air = false;
    if (tau < d.tl) {
      const k = tau - d.go, tv = 3.8 / 3.0;
      x = 5.5 - (k <= 0 ? 0 : k < tv ? 1.5 * k * k : 1.5 * tv * tv + 3.8 * (k - tv)); v = k <= 0 ? 0 : Math.min(3.8, 3 * k);
      y = this.T.heightAt(x, P.z); pitch = -Math.atan((this.T.heightAt(x - 0.2, P.z) - this.T.heightAt(x + 0.2, P.z)) / 0.4);
    } else if (tau < d.ts) {
      const k = tau - d.tl; x = 1.3 - d.vx * k; y = d.yl + d.vy * k - 0.5 * G * k * k; pitch = -Math.atan2(d.vy - G * k, d.vx) * 0.8; v = d.vx; air = true;
    } else {
      const k = tau - d.ts; x = P.x - 0.35 * (1 - Math.exp(-4 * k)); v = 0;
      y = P.y - 0.2 - 0.07 * Math.exp(-3 * k) * Math.cos(9 * k); pitch = 0.12 + 0.25 * Math.exp(-2.5 * k) * Math.cos(7 * k);
    }
    this.truck.position.set(x, y, P.z); this.truck.rotation.set(pitch, -Math.PI / 2, 0, 'YXZ'); this.truck.updateMatrixWorld(true);
    this.spin(this.wheels, air ? 8 : v, dt);
    if (!air && v > 0.5 && (this.puffT -= dt) < 0) { this.puffT = 0.05; this.fx.dust(x + 0.2, y, P.z, 2, 0.4); }
    if (this.atA(d.tl)) { this.fx.dust(x, y, P.z, 10, 0.5); line('whoa'); }
    loop('truckloop', tau > d.go - 0.6 && tau < d.ts ? 0.4 + 0.5 * v / 3.8 : 0, air ? 1.45 : 0.85 + 0.4 * v / 3.8);
    // the splash: a column and a ring of water, a wave across the pond, a ring of foam
    if (this.atA(d.ts)) {
      this.fx.splash(P.x, P.y, P.z, 220, 0, 0, 2.3, 0.026);
      this.fx.splash(P.x, P.y, P.z + 0.2, 70, 0, 1, 1.6, 0.022);
      for (let k = 0; k < 90; k++) this.fx.spawn({ x: P.x + rand(-0.15, 0.15), y: P.y, z: P.z + rand(-0.15, 0.15), vx: rand(-0.45, 0.45), vy: rand(3.2, 5.6), vz: rand(-0.45, 0.45),
        size: rand(0.018, 0.036), life: 1.6, gravity: 7, drag: 0.3, grow: 0, ground: true, color: Math.random() < 0.6 ? 0xe2f3ff : 0xa9d6f2 });
      this.shake = 0.24; kid('bigsplash'); d.duckT = 0;
    }
    const k = tau - d.ts;
    this.water.position.y = P.y + (k > 0 ? 0.03 * Math.exp(-2.5 * k) * Math.sin(11 * k) : 0);
    const foam = this.foam.material as THREE.MeshBasicMaterial;
    foam.opacity = k > 0 ? 0.85 * clamp(1 - k / 1.4) : 0; this.foam.scale.setScalar(0.3 + 1.2 * clamp(k / 1.4)); this.foam.position.set(P.x, P.y + 0.004, P.z);
    // the duck: bobbing on the pond, then thrown up by the splash and down on the truck's roof
    const dk = this.duckG, home = T1.set(-2.45, P.y, 0.95), roof = this.truck.localToWorld(T2.set(0, 0.49, -0.04));
    if (d.duckT < 0) { dk.position.set(home.x, home.y + 0.008 * Math.sin(st * 2.6), home.z); dk.rotation.set(0.05 * Math.sin(st * 2.1), 2.4 + 0.15 * Math.sin(st * 0.7), 0); }
    else {
      d.duckT += dt; const u = clamp(d.duckT / 0.95);
      dk.position.lerpVectors(home, roof, ss(u)); dk.position.y += 1.05 * Math.sin(Math.PI * u);
      dk.rotation.set(0, 2.4 - u * 0.8, -Math.PI * 2 * ss(u));
      if (d.duckT - dt < 0.95 && d.duckT >= 0.95) kid('quack');
    }
    if (this.at(0.9)) kid('quack');
    // the camera: close on the duck, back out wide to see the ramp, and in a touch for the splash
    keyed(st, [[0, -2.0, 0.6, 2.05, -2.45, 0.44, 0.95], [2.2, -1.95, 0.6, 2.0, -2.4, 0.44, 0.92], [4.6, 0.3, 0.95, 4.6, 0.2, 0.5, 0.2],
      [7.2, -0.45, 0.85, 4.0, -1.2, 0.56, 0.2], [8.8, -0.85, 0.8, 3.6, -1.6, 0.6, 0.2]], this.pos, this.look);
    this.fov = st < 2.2 ? 34 : mix(34, 44, ss((st - 2.2) / 2.4));
    this.subject = st < 3 ? dk.position : this.truck.position;
  }

  // ------------------------------------------------------------------------ 4. Rexy chases the dolls home
  private chaseIn() {
    this.sand((x, z) => BASE + noise(x, z) + mound(x, z, -4.2, -3.6, 1.8, 0.28) + mound(x, z, 3.6, -2.6, 1.5, 0.2) + mound(x, z, -0.6, 3.6, 1.4, 0.14));
    this.only(this.rex.g, this.house.g, ...this.dolls.map(f => f.root));
    const h = this.house; h.g.position.set(-2.35, this.T.heightAt(-2.35, -1.8) - 0.02, -1.8); h.door.rotation.y = 0; h.roof.position.set(0, 0.6, 0); h.roof.rotation.set(0, 0, 0);
    const c = this.chase;
    c.path ??= new THREE.CatmullRomCurve3([V(5.6, 0, 2.3), V(4.2, 0, 1.7), V(2.2, 0, 1.3), V(0.4, 0, 0.6), V(-1.2, 0, -0.25), V(-2.2, 0, -0.75), V(-2.35, 0, -1.15), V(-2.35, 0, -1.7)], false, 'centripetal');
    c.len = c.path.getLength(); c.door = c.len - 0.55; c.stop = c.door - 0.85; c.steps = 0;
    c.tStop = (c.stop - 0.2) / 1.2; c.tRoar = c.tStop + 1.85;
    this.dolls.forEach(f => { f.root.visible = true; f.play('run'); });
  }
  /** a point on the chase path, and which way it's heading */
  private along(s: number, out: THREE.Vector3) {
    const c = this.chase, u = clamp(s / c.len), p = c.path!.getPointAt(u), tg = c.path!.getTangentAt(u);
    out.set(p.x, this.T.heightAt(p.x, p.z), p.z); return Math.atan2(tg.x, tg.z);
  }
  /** Rexy's pose (stomp.ts's): where he stands, which way, how he's tipped, and his legs, arms, head, jaw and tail */
  private rexPose(p: THREE.Vector3, yaw: number, o: { pitch?: number; roll?: number; legs?: number; arms?: number; head?: number; turn?: number; jaw?: number; tail?: number } = {}) {
    const r = this.rex;
    r.g.position.copy(p); r.g.rotation.set(o.pitch ?? 0, yaw, o.roll ?? 0, 'YXZ');
    r.legs[0].rotation.x = o.legs ?? 0; r.legs[1].rotation.x = -(o.legs ?? 0);
    r.arms.forEach((a, i) => { a.rotation.x = -0.7 + (i ? -1 : 1) * (o.arms ?? 0) * 0.3 + Math.abs(o.arms ?? 0) * 0.2; });
    r.head.rotation.set(o.head ?? 0, o.turn ?? 0, 0); r.jaw.rotation.x = o.jaw ?? 0;
    r.tail.rotation.set(0.03, o.tail ?? 0, 0); const tip = r.tail.getObjectByName('tailTip'); if (tip) tip.rotation.y = (o.tail ?? 0) * 0.8;
  }
  private chaseShot(st: number, dt: number) {
    const c = this.chase, h = this.house;
    // the dolls run for the door, in they go, and it slams
    const s0 = [2.25, 1.8, 1.35];
    this.dolls.forEach((f, i) => {
      const s = s0[i] + 1.35 * st, yaw = this.along(Math.min(s, c.len - 0.05), T1);
      f.root.visible = s < c.door + 0.3; f.root.position.copy(T1); f.root.rotation.y = yaw; f.update(dt);
    });
    const tOpen = (c.door - 0.7 - s0[0]) / 1.35, tShut = (c.door + 0.35 - s0[2]) / 1.35;
    h.door.rotation.y = 1.4 * (st < tShut ? ss((st - tOpen) / 0.25) : 1 - ss((st - tShut) / 0.12));
    if (this.at(tOpen)) kid('creak', { gain: 0.7 });
    if (this.at(tShut + 0.12)) { kid('clunk'); this.fx.dust(-2.35, BASE + 0.02, -1.1, 8, 0.4); this.shake = 0.04; }
    // Rexy: stomping after them, stops at the door, sniffs, turns round to us and ROARS (and the roof jumps)
    const sR = Math.min(0.2 + 1.2 * st, c.stop), walking = sR < c.stop, P = T2;
    let yaw = this.along(sR, P);
    const camYaw = Math.atan2(-0.3 - P.x, 2.3 - P.z), turn = ss((st - c.tStop - 0.95) / 0.55);
    if (!walking) { let d = camYaw - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yaw += d * turn * 0.85; }
    c.yaw = yaw;
    const roar = st - c.tRoar;
    if (walking) {
      const ph = st * Math.PI / 0.42, sw = Math.sin(ph);
      P.y += Math.abs(Math.cos(ph)) * 0.035;
      this.rexPose(P, yaw, { pitch: 0.06, roll: sw * 0.07, legs: sw * 0.5, arms: Math.cos(ph * 2) * 0.5, head: Math.cos(ph * 2) * 0.06, turn: -sw * 0.08, tail: -sw * 0.3, jaw: 0.15 + 0.1 * Math.sin(st * 3) });
      const n = Math.floor(ph / Math.PI + 0.5);
      if (n > c.steps) { c.steps = n; const fx = P.x + Math.sin(yaw) * 0.15, fz = P.z + Math.cos(yaw) * 0.15; this.fx.dust(fx, this.T.heightAt(fx, fz) + 0.02, fz, 7, 0.5); this.shake = Math.max(this.shake, 0.035); if (n % 2) kid('stomp', { gain: 0.75 }); }
    } else if (roar < 0) {
      const sniff = st - c.tStop;
      this.rexPose(P, yaw, { head: sniff < 0.9 ? 0.35 + 0.06 * Math.sin(sniff * 26) : 0.1 * (1 - turn), jaw: 0.05, tail: Math.sin(st * 3) * 0.2 });
    } else {
      const w = clamp(roar / 0.25), off = ss((roar - 1.35) / 0.3);
      this.rexPose(P, yaw, { pitch: 0.15 * w * (1 - off), head: -0.35 * w * (1 - off), jaw: (0.62 + 0.05 * Math.sin(roar * 40)) * w * (1 - off), arms: Math.sin(roar * 34) * 1.6 * (1 - off),
        tail: Math.sin(roar * 18) * 0.35 * (1 - off), roll: Math.sin(roar * 30) * 0.03 * (1 - off) });
    }
    // the roof hops off its walls and lands crooked
    const hop = roar - 0.3;
    if (hop > 0) { const u = clamp(hop / 0.5); h.roof.position.y = 0.6 + Math.sin(Math.PI * u) * 0.18; h.roof.rotation.z = 0.07 * ss(u); h.roof.rotation.y = -0.05 * ss(u); }
    if (this.at(c.tStop)) { kid('stomp'); this.shake = 0.05; }
    if (this.at(c.tStop + 0.3)) kid('snort');
    if (this.at(c.tRoar)) { kid('roar', { gain: 1.1 }); this.shake = 0.16; }
    if (this.at(c.tRoar + 0.35)) kid('boing', { gain: 0.8 });
    if (this.at(c.tRoar + 1.9)) kid('eep', { gain: 0.6 });
    if (this.at(0.4)) kid('eep'); if (this.at(1.0)) kid('roar', { gain: 0.8 }); if (this.at(2.1)) line('help');
    // the camera: low, pushing in after them, and right up to Rexy for the roar
    keyed(st, [[0, 3.9, 0.95, 4.5, 4.4, 0.55, 1.3], [2.5, 2.6, 0.92, 4.0, 2.2, 0.58, 0.6], [4.6, 1.0, 0.9, 3.3, -0.1, 0.6, -0.15], [c.tStop, -0.3, 0.86, 2.3, -1.9, 0.72, -0.6]], this.pos, this.look);
    const head = this.rex.head.getWorldPosition(T3), close = ss((st - c.tStop - 0.5) / 1.3);
    if (close > 0) {
      const dx = Math.sin(c.yaw), dz = Math.cos(c.yaw);
      this.pos.lerp(T1.set(head.x + dx * 1.25 + dz * 0.25, head.y + 0.05, head.z + dz * 1.25 - dx * 0.25), close);
      this.look.lerp(T1.set(head.x, head.y - 0.05, head.z), close);
    }
    this.fov = mix(40, 46, close); this.subject = walking ? P : head;
  }

  // ------------------------------------------------------------- 5. the knights cheer, and the bulldozer comes through
  private bowlIn() {
    this.sand((x, z) => this.bowlBase(x, z));
    this.only(this.castleG, this.dozer, ...this.knights.map(k => k.f.root));
    this.castleG.position.set(-0.1, this.T.heightAt(-0.1, -1.75) - 0.03, -1.75); this.castleG.rotation.y = 0;
    const spots: [number, number][] = [[-1.5, 0.28], [-0.8, -0.12], [-0.08, 0.22], [0.62, -0.16], [1.32, 0.16]];
    this.knights.forEach((k, i) => {
      const [x, z] = spots[i]; this.stand(k.f, x, z, 0.12 * (i - 2) * -1);
      k.home.copy(k.f.root.position); k.p.copy(k.home); k.st = 'stand'; k.hops = 0; k.t = 0;
      if (k.helm.parent !== k.f.root) { k.helm.position.set(0, 0.855 * 0.44, 0); k.helm.rotation.set(0, 0, 0); k.f.root.add(k.helm); }
    });
    const b = this.bowl; b.hits = 0;
    this.blade.position.y = -0.03;
    this.dozer.position.set(b.x0, BASE, b.z); this.dozer.rotation.set(0, Math.PI / 2, 0);
  }
  private bowlBase(x: number, z: number) { return BASE + noise(x, z) + mound(x, z, -0.1, -1.9, 1.3, 0.16) + mound(x, z, 3.2, -3.4, 1.8, 0.25) + mound(x, z, -3.6, -3.0, 1.6, 0.2); }
  private bowlShot(st: number, dt: number) {
    const b = this.bowl, ks = this.knights;
    // the dozer: in from the left, blade down, at a steady crawl, shoving a heap of sand along in front of the blade
    const x = b.x0 + b.v * Math.max(0, st - b.go), front = x + 0.66, moving = st > b.go && x < 5.0, lane = st > b.go - 0.5 && st < b.go + 2.0;
    this.dozer.visible = x < 5.0;
    if (moving) {
      const T = this.T, i0 = Math.max(0, Math.floor(T.gi(b.x0 - 0.6))), i1 = Math.min(T.n - 1, Math.ceil(T.gi(front + 0.6))), j0 = Math.floor(T.gi(b.z - 0.8)), j1 = Math.ceil(T.gi(b.z + 0.8));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const wx = T.wx(i), wz = T.wz(j), side = band(wz - b.z, 0.62);
        let h = this.bowlBase(wx, wz);
        if (wx < front - 0.04) h = mix(h, BASE - 0.03 + noise(wx, wz) * 0.3, side) + 0.05 * band(Math.abs(wz - b.z) - 0.62, 0.14) * clamp((front - wx) / 0.4);
        else { const u = Math.max(0, (wx - front) / 0.42); if (u < 1) h += 0.15 * (1 - u) ** 1.5 * side; }
        T.h[T.idx(i, j)] = h;
      }
    }
    this.dozer.position.set(x, this.T.heightAt(x - 0.3, b.z) + 0.0, b.z); this.dozer.updateMatrixWorld(true);
    this.spin(this.dozerWheels, moving ? b.v : 0, dt, 0.075);
    if (moving && (this.puffT -= dt) < 0) {
      this.puffT = 0.06;
      // (not while the camera's riding on the blade: they'd fly up into the lens)
      if (!lane) { for (const s of [-1, 1]) this.fx.clods(front, BASE + 0.12, b.z + s * 0.46, 1, 0.3, s, 1.0); this.fx.dust(front + 0.15, BASE + 0.1, b.z + rand(-0.3, 0.3), 1, 0.4); }
      if (this.stack && Math.random() < 0.5) { const p = this.stack.getWorldPosition(T1); this.fx.smoke(p.x, p.y, p.z, 0, 1); }
    }
    loop('engine', moving ? 0.75 : st > b.go - 1 && x < 5 ? 0.4 : 0, 1.25);
    this.castleG.children.forEach((o, k) => { if (o.name === 'flag') o.rotation.y = 0.35 * Math.sin(st * 5 + k); });
    // the knights: cheering, till the blade gets to them (the end one looks round, looks back, looks round again...);
    // then up, over, and down in a heap
    const moves = ['cheer', 'fistpump', 'wave', 'cheer', 'clap'], look0 = b.go + 0.55;
    ks.forEach((k, i) => {
      const f = k.f, r = f.root;
      if (k.st === 'stand') {
        if ((st + i * 0.37) % 1.75 < dt && !(i === 0 && st > look0 - 0.3)) f.play(moves[(i + Math.floor(st / 1.75)) % moves.length]);
        if (i === 0) { if (this.at(look0)) f.play('lookr'); if (this.at(look0 + 0.5)) f.play('cheer'); if (this.at(look0 + 0.95)) { f.play('lookr'); kid('eep'); } }
        if (front > k.home.x - 0.12 && Math.abs(k.home.z - b.z) < 0.62 && st > b.go) this.bowlOver(k, i);
      } else if (k.st === 'fly') {
        k.v.y -= G * dt; k.p.addScaledVector(k.v, dt);
        r.rotation.x += k.w.x * dt; r.rotation.z += k.w.z * dt; r.rotation.y += k.w.y * dt;
        const g = this.T.heightAt(k.p.x, k.p.z);
        if (k.p.y < g && k.v.y < 0) {
          // (a bump for every other one as he first comes down: not all five at once)
          k.hops++; this.fx.dust(k.p.x, g + 0.02, k.p.z, 6, 0.5); if (k.hops === 1 && i % 4 === 0) kid('oof', { gain: 0.55, rate: rand(0.95, 1.15) });
          if (k.hops < 2) { k.p.y = g; k.v.y *= -0.38; k.v.x *= 0.45; k.v.z *= 0.45; k.w.multiplyScalar(0.4); }
          else { k.st = 'down'; k.t = 0; k.p.y = g; f.pose(); if (i === 4) f.play('run'); if (i === 0) f.play('wave');
            r.rotation.x = Math.atan2(Math.sin(r.rotation.x), Math.cos(r.rotation.x)); r.rotation.z = Math.atan2(Math.sin(r.rotation.z), Math.cos(r.rotation.z)); }
        }
        r.position.copy(k.p);
      } else if (k.st === 'down') {
        // settle: on his back (or, for one of them, head first in the sand with his legs kicking); one still lying in the
        // dozer's way gets shoved on, out of it
        if (moving && front > k.p.x - 0.2 && front < k.p.x + 0.4 && Math.abs(k.p.z - b.z) < 0.75) {
          k.st = 'fly'; k.hops = 1; k.v.set(b.v * 1.3, 1.8, (Math.sign(k.p.z - b.z) || 1) * 1.4); k.w.set(rand(-5, 5), 0, rand(-5, 5)); kid('boing', { gain: 0.7 });
        }
        k.t += dt; const u = ss(k.t / 0.25), g = this.T.heightAt(k.p.x, k.p.z);
        r.rotation.x = mix(r.rotation.x, k.rest, u); r.rotation.z = mix(r.rotation.z, 0, u);
        r.position.set(k.p.x, g + (i === 4 ? 0.26 : 0.045), k.p.z);
        if (i === 0 && (k.t % 2.2) < dt) f.play('wave');
      } else if (k.st === 'up') {
        // back on his feet: pops up, turns to us, and... facepalm
        k.t += dt; const u = ss(k.t / 0.4), g = this.T.heightAt(k.p.x, k.p.z);
        r.rotation.x = mix(k.rest, 0, u); r.rotation.z = 0; r.position.set(k.p.x, g + Math.sin(Math.PI * clamp(k.t / 0.4)) * 0.14, k.p.z);
        this.face(f, this.pos.x, this.pos.z, dt, 6);
        if (k.t - dt < 0.55 && k.t >= 0.55) { f.play('facepalm'); line('wahwah'); }
      }
      f.update(dt);
    });
    // the helmet that came off: a spinning arc, CLANG
    const hk = ks[1];
    if (hk.helm.parent === this.root) {
      const hv = hk.helm.userData as { v: THREE.Vector3; done?: boolean }, g = this.T.heightAt(hk.helm.position.x, hk.helm.position.z);
      if (!hv.done) { hv.v.y -= G * dt; hk.helm.position.addScaledVector(hv.v, dt); hk.helm.rotation.x += 9 * dt; hk.helm.rotation.z += 5 * dt;
        if (hk.helm.position.y < g + 0.02 && hv.v.y < 0) { hv.done = true; hk.helm.position.y = g + 0.035; hk.helm.rotation.set(Math.PI * 0.92, 0, 0.3); kid('clang', { gain: 0.8 }); this.fx.dust(hk.helm.position.x, g, hk.helm.position.z, 5, 0.3); } }
    }
    const up = ks[2];
    if (this.at(12.6) && up.st === 'down') { up.st = 'up'; up.t = 0; up.f.pose(); kid('hup'); }
    // the cheers; then "beep beep" from somewhere off to the left, with the stage to itself
    if (this.at(0.4)) line('hoorah'); if (this.at(2.3)) line('huzzah', 1, 0.3);
    if (this.at(b.go - 0.9)) say('horn', { prio: 6 });
    if (this.at(b.go + 5.6)) say('horn', { prio: 6 });
    // the camera: in front of them, low, while they cheer; then (after the beep beep) on the dozer's blade, the driver's
    // view down the lane at them like bowling pins, the near one looking round at us...; out front again for the strike;
    // and in on the one who gets up
    if (lane) {
      this.pos.set(x + 0.3, BASE + 0.36, b.z + 0.15); this.look.set(x + 3.6, BASE + 0.0, b.z - 0.05);
      this.fov = 50; this.near = 0.03; this.subject = T2.set(ks[0].f.root.position.x, BASE + 0.25, ks[0].f.root.position.z);
    } else {
      keyed(st, [[0, 0.7, 0.82, 3.45, 0.35, 0.56, -0.3], [b.go - 0.5, 0.45, 0.78, 3.3, 0.15, 0.54, -0.25], [b.go + 2.0, 0.25, 0.86, 3.6, 0.0, 0.5, 0.0],
        [b.go + 4.6, 1.2, 0.95, 3.55, 1.3, 0.48, 0.25]], this.pos, this.look);
      const pu = ss((st - 11.6) / 1.6), kp = up.f.root.position;
      if (pu > 0) { this.pos.lerp(T1.set(kp.x + 0.3, kp.y + 0.36, kp.z + 1.75), pu); this.look.lerp(T1.set(kp.x + 0.22, kp.y + 0.26, kp.z), pu); }
      this.fov = 46; this.subject = pu > 0.5 ? kp : null;
    }
  }
  /** the blade reaches a knight: off he goes */
  private bowlOver(k: Knight, i: number) {
    const b = this.bowl;
    k.st = 'fly'; k.hops = 0; k.p.copy(k.f.root.position); k.p.y += 0.02;
    // (off to his own side of the dozer's lane, well clear of it: it's coming on through)
    const toUs = i === 3;
    k.v.set(b.v * 1.6 + rand(0, 0.7), rand(2.5, 3.2) + (toUs ? 0.4 : 0), toUs ? 1.5 : (Math.sign(k.home.z - b.z) || 1) * rand(0.95, 1.3));
    k.w.set(rand(-7, 7), rand(-3, 3), rand(-7, 7));
    k.rest = i === 4 ? Math.PI : i % 2 ? Math.PI / 2 : -Math.PI / 2;
    k.f.play('run');
    b.hits++;
    if (b.hits === 1) { kid('crash'); this.shake = 0.1; }
    else if (b.hits === 2) line('whoa', 1, 0.3);
    else if (b.hits !== 4) kid('boing', { rate: rand(0.95, 1.12) });
    if (b.hits === 3) { const p = k.p; this.fx.confetti(p.x, p.y + 0.5, p.z, 90); }
    this.fx.dust(k.p.x, k.p.y, k.p.z, 8, 0.6); this.fx.clods(k.p.x, k.p.y, k.p.z, 8, 1, 0, 1.2);
    if (i === 1) {
      // his helmet comes off and goes its own way
      const hm = k.helm; hm.getWorldPosition(T1); this.root.attach(hm);
      hm.userData = { v: V(b.v * 1.2, 3.4, 0.9) };
    }
  }

  // --------------------------------------------------------------------------- 6. everyone, and thanks for playing
  private endIn() {
    this.sand((x, z) => BASE + noise(x, z) + mound(x, z, 0, -0.5, 1.7, 0.32) + mound(x, z, -3.4, -3.2, 1.8, 0.22) + mound(x, z, 3.6, -3.0, 1.6, 0.2));
    const ks = this.knights;
    this.only(this.dozer, this.rex.g, this.truck, this.duckG, this.ace.root, this.crowd[0].root, this.jet.g, this.trail, ...this.dolls.map(f => f.root), ks[0].f.root, ks[2].f.root, ks[3].f.root);
    // the dozer parked on top of the heap, blade up and turned three-quarters on, with a knight riding on the hood
    // (not the cab roof: up there his helmet poked into the end card's "GitHub Game Off 2026" line)
    this.blade.position.y = 0.16;
    this.dozer.position.set(0, this.T.heightAt(0, -0.5), -0.5); this.dozer.rotation.set(0, 0.9, 0); this.dozer.visible = true; this.dozer.updateMatrixWorld(true);
    const roof = this.dozer.localToWorld(T1.set(-0.06, 0.48, 0.17));
    const kr = ks[2]; kr.st = 'stand'; kr.f.root.visible = true; kr.f.root.position.copy(roof); kr.f.root.rotation.set(0, 0.2, 0); kr.f.pose();
    if (ks[1].helm.parent !== ks[1].f.root) { ks[1].helm.position.set(0, 0.855 * 0.44, 0); ks[1].helm.rotation.set(0, 0, 0); ks[1].f.root.add(ks[1].helm); }
    this.rexPose(V(-2.3, this.T.heightAt(-2.3, -0.6), -0.6), 0.5, { jaw: 0.1 });
    this.truck.position.set(2.0, this.T.heightAt(2.0, 0.05), 0.05); this.truck.rotation.set(0, -0.75, 0, 'YXZ'); this.truck.updateMatrixWorld(true);
    this.duckG.position.copy(this.truck.localToWorld(T1.set(0, 0.49, -0.04))); this.duckG.rotation.set(0, -0.3, 0);
    const spots: [Figure, number, number][] = [[this.dolls[0], -1.05, 0.95], [this.dolls[1], -0.6, 1.25], [this.dolls[2], -1.4, 1.3], [ks[0].f, 0.55, 1.15], [ks[3].f, 0.95, 0.9], [this.ace, 1.4, 1.2], [this.crowd[0], -0.2, 1.5]];
    for (const [f, x, z] of spots) { this.stand(f, x, z, 0); f.root.visible = true; }
    ks[0].st = ks[3].st = 'stand';
    this.puffs.length = 0; this.puffI = 0; this.emit = 0;
    this.jet.g.visible = false;
    for (const el of this.card.children) el.classList.remove('on');
  }
  private endShot(st: number, dt: number) {
    const ks = this.knights, cast = [...this.dolls, ks[0].f, ks[3].f, this.ace, ks[2].f, this.crowd[0]];
    // everyone waves and cheers, on and off
    cast.forEach((f, i) => { if (st < 11.9 && (st + i * 0.53) % 2.1 < dt) f.play(['wave', 'cheer', 'fistpump', 'clap'][(i + Math.floor(st / 2.1)) % 4]); f.update(dt); });
    const rx = this.rex.g.position;
    this.rexPose(rx, 0.5, { jaw: 0.1 + 0.08 * Math.sin(st * 2), tail: Math.sin(st * 2.4) * 0.3, arms: Math.sin(st * 5) * 0.4, head: -0.05 + 0.05 * Math.sin(st * 1.7) });
    // the jet comes across low behind the heap on the big beat (just out from behind the dozer), smoke and all, over
    // everyone's heads; the camera's eye goes to it as it goes by, and back to everyone
    const JF = 9.6, ju = 0.546 + (st - JF) * 5 / this.flyLen;
    this.jet.g.visible = ju > 0 && ju < 1;
    this.subject = this.endAim.copy(this.endFocus);
    if (this.jet.g.visible) { const p = this.flyJet(this.flyby, ju, -0.35); this.endAim.lerp(p, clamp(1.6 - Math.abs(p.x) / 2.5)); this.smoke(dt, true); loop('jetengine', 0.5, 1.1); }
    if (this.at(JF - 0.5)) kid('zoom');
    if (this.at(JF)) {
      for (const [x, z] of [[-1.2, 0.8], [0, 0.3], [1.2, 0.8], [0.4, 1.5]]) this.fx.confetti(x, 1.6, z, 70);
      line('yay'); cast.forEach(f => f.play('cheer'));
    }
    if (st > JF && Math.random() < 0.5) this.fx.confetti(rand(-2.5, 2.5), 2.8, rand(-1, 1.6), 1);
    if (this.at(0.6)) line('tada');
    // and bye bye
    if (this.at(12.0)) { line('byee'); cast.forEach(f => f.play('wave')); }
    // the end card's lines pop in one at a time
    const els = this.card.children;
    [0.6, 1.5, 2.3].forEach((t0, k) => els[k]?.classList.toggle('on', st >= t0));
    // the camera: a slow swing round the heap, low, with the logo above
    const u = ss(st / 14.4), a = mix(0.42, -0.12, u), R = 4.6;
    this.pos.set(Math.sin(a) * R, 1.15 + 0.1 * u, -0.2 + Math.cos(a) * R);
    this.look.set(0, 1.31, -0.4);   // (a touch high, so the knight on the dozer sits clear of the card's last line)
    this.fov = 44;
  }
}

// shot 2's run: from S along D (N is its left), the ramp from R0 up to its lip at LIP, RH tall; the wind-up, then go
const RIDE = { S: V(-4.4, 0, -3.7), D: V(0.766, 0, 0.643), N: V(-0.643, 0, 0.766), LIP: 6.4, R0: 4.9, RH: 0.62, GO: 1.5, ACC: 3.2, VMAX: 5.0 };
const rideRamp = (a: number) => a < RIDE.R0 ? 0 : a <= RIDE.LIP ? RIDE.RH * ((a - RIDE.R0) / (RIDE.LIP - RIDE.R0)) ** 1.25 : Math.max(0, RIDE.RH - (a - RIDE.LIP) * 1.1);
// shot 3's duck pond: its middle, size and water level
const POND = { x: -1.7, z: 0.2, r: 1.55, y: BASE - 0.08 };
