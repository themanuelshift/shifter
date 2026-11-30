import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Living bystanders: Synty Sidekick civilians (gitignored GLBs from the developer's licence, see README) driven by
// a shared clip library. Each person has a little routine — stroll between spots, stop and watch the machine,
// fidget — and reacts to what the player does (cheer, facepalm, wave when you come close).
// If the GLBs aren't there, the blocky stand-ins they were created with simply stay put.

export type Clip = 'idle' | 'walk' | 'run' | 'wave' | 'point' | 'thumbsup' | 'clap' | 'armsfolded' | 'hips' | 'phone'
  | 'watch' | 'headshake' | 'lookl' | 'lookr' | 'cheer' | 'facepalm' | 'sip' | 'think' | 'fistpump';
const LOOPING: Clip[] = ['idle', 'walk', 'run', 'armsfolded', 'hips', 'phone'];

export interface Role {
  civ: number;              // which civilian_NN
  heightM: number;          // real height in metres
  spots: [number, number][];// places they hang out (decor-local x,z), all outside the work area
  fidgets: Clip[];          // things they do while standing around
  runs?: boolean;           // the kid runs instead of walks
  site?: boolean;           // hi-vis vest and hard hat
  wander?: number;          // 0..1 how restless
}

export type PeopleEvent = 'win' | 'stall' | 'wreck' | 'bump' | 'progress';

const loader = new GLTFLoader();
let lib: Promise<THREE.AnimationClip[] | null> | null = null;
const chars = new Map<number, Promise<THREE.Object3D | null>>();
function clips() {
  return lib ??= loader.loadAsync('models/people/sidekick_anims.glb').then(g => g.animations).catch(() => null);
}
function character(n: number) {
  if (!chars.has(n)) chars.set(n, loader.loadAsync(`models/people/civilian_${String(n).padStart(2, '0')}.glb`).then(g => g.scene).catch(() => null));
  return chars.get(n)!;
}

const live: Person[] = [];
const target = new THREE.Vector3();

/** hi-vis vest on the chest bone and a hard hat on the head bone, so they move with the body */
function dressForSite(model: THREE.Object3D, s: number) {
  const head = model.getObjectByName('head'), chest = model.getObjectByName('spine_03');
  if (!head || !chest || !model.parent) return;
  // everything below is worked out in world space, so bring the whole chain up to date first
  model.updateWorldMatrix(true, true);
  const ws = model.getWorldScale(new THREE.Vector3()).x;   // the model's scale as seen in the world (s, times any parent scale)
  void s;
  const vestMat = new THREE.MeshStandardMaterial({ color: 0xe2f53a, roughness: 0.6, emissive: 0x222a00, side: THREE.DoubleSide });
  const stripMat = new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.25, metalness: 0.6, side: THREE.DoubleSide });
  const vest = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.19, 0.4, 12, 1, true), vestMat); body.scale.z = 0.72; vest.add(body);
  for (const y of [-0.12, 0.0]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.035, 12, 1, true), stripMat); b.position.y = y; b.scale.z = 0.73; vest.add(b); }
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.35 });
  const hat = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), hatMat); dome.scale.set(1, 0.8, 1.12); hat.add(dome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.012, 14), hatMat); brim.scale.z = 1.2; brim.position.z = 0.02; hat.add(brim);
  // place each at the bone's world position (facing the way the model faces), then hand it to the bone:
  // attach() keeps the world pose, so it rides along with the body from here on
  const facing = model.getWorldQuaternion(new THREE.Quaternion());
  const wear = (o: THREE.Object3D, bone: THREE.Object3D, up: number, fwd: number) => {
    const at = bone.getWorldPosition(new THREE.Vector3());
    at.y += up * ws;
    at.add(new THREE.Vector3(0, 0, fwd * ws).applyQuaternion(facing));
    model.parent!.add(o);
    const inv = model.parent!.matrixWorld.clone().invert();
    o.matrix.compose(at, facing, new THREE.Vector3(ws, ws, ws));
    o.matrix.premultiply(inv);
    o.matrix.decompose(o.position, o.quaternion, o.scale);
    bone.attach(o);
    o.traverse(m => { m.castShadow = true; });
  };
  wear(vest, chest, -0.05, 0);
  wear(hat, head, 0.16, 0.01);
}

export class Person {
  readonly root = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private acts = new Map<Clip, THREE.AnimationAction>();
  private cur: THREE.AnimationAction | null = null;
  private curName: Clip | null = null;
  private state: 'stand' | 'walk' | 'react' = 'stand';
  private timer = 1 + Math.random() * 3;
  private goal = new THREE.Vector2();
  private yaw = 0;
  private spot = 0;
  private speed: number;           // units/s
  private reactCool = 0;

  constructor(private role: Role, private unitsPerM: number, standIn: THREE.Object3D) {
    this.root.add(standIn);
    const [x, z] = role.spots[0];
    this.root.position.set(x, 0, z);
    this.speed = (role.runs ? 2.6 : 1.3) * unitsPerM;
    Promise.all([character(role.civ), clips()]).then(([src, cl]) => {
      if (!src || !cl) return;
      const m = cloneSkinned(src);
      const s = unitsPerM * role.heightM / 1.85;
      m.scale.setScalar(s);
      m.traverse(o => { const k = o as THREE.SkinnedMesh; if (k.isMesh) { k.castShadow = true; k.frustumCulled = false; } });
      this.root.remove(standIn);
      this.root.add(m);
      this.model = m;
      if (role.site) dressForSite(m, s);
      this.mixer = new THREE.AnimationMixer(m);
      for (const c of cl) {
        const a = this.mixer.clipAction(c);
        if (!LOOPING.includes(c.name as Clip)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
        this.acts.set(c.name as Clip, a);
      }
      this.play('idle');
      this.mixer.update(Math.random() * 2);
      live.push(this);
    });
  }

  private play(name: Clip, fade = 0.3) {
    const a = this.acts.get(name);
    if (!a || this.curName === name && name !== 'wave') return a?.getClip().duration ?? 0;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.cur && this.cur !== a) this.cur.fadeOut(fade);
    this.cur = a; this.curName = name;
    return a.getClip().duration;
  }

  /** do something for a while (one-shot clips play once, then back to idle) */
  react(name: Clip, hold = 0) {
    if (!this.mixer || this.reactCool > 0) return;
    const d = this.play(name, 0.25);
    this.state = 'react';
    this.timer = Math.max(hold, d * 0.95);
    this.reactCool = this.timer + 1.5;
  }

  update(dt: number, machine: THREE.Vector3) {
    if (!this.mixer) return;
    this.reactCool = Math.max(0, this.reactCool - dt);
    const p = this.root.position;
    // where the machine is, relative to us (decor and world share x/z)
    const dx = machine.x - p.x, dz = machine.z - p.z, dist = Math.hypot(dx, dz);
    this.timer -= dt;
    if (this.state === 'walk') {
      const gx = this.goal.x - p.x, gz = this.goal.y - p.z, gd = Math.hypot(gx, gz);
      if (gd < this.speed * dt * 1.5) { this.state = 'stand'; this.timer = 2 + Math.random() * 4; this.play('idle'); }
      else {
        this.yaw = turnToward(this.yaw, Math.atan2(gx, gz), dt * 5);
        p.x += Math.sin(this.yaw) * this.speed * dt; p.z += Math.cos(this.yaw) * this.speed * dt;
      }
    } else if (this.timer <= 0) {
      if (this.state === 'react') this.play('idle');
      this.state = 'stand';
      // next thing to do: wander to another spot, or fidget where we are
      const restless = this.role.wander ?? 0.4;
      if (this.role.spots.length > 1 && Math.random() < restless) {
        this.spot = (this.spot + 1 + Math.floor(Math.random() * (this.role.spots.length - 1))) % this.role.spots.length;
        const [x, z] = this.role.spots[this.spot];
        this.goal.set(x + (Math.random() - 0.5) * 0.6, z + (Math.random() - 0.5) * 0.6);
        this.state = 'walk';
        this.play(this.role.runs ? 'run' : 'walk', 0.25);
        const a = this.acts.get(this.role.runs ? 'run' : 'walk');
        if (a) a.timeScale = 1;   // clips are in place; speed is matched by our own movement
      } else {
        const f = this.role.fidgets[Math.floor(Math.random() * this.role.fidgets.length)];
        const d = this.play(f);
        this.timer = LOOPING.includes(f) ? 3 + Math.random() * 4 : d + 0.5;
      }
    }
    if (this.state !== 'walk') {
      // stand facing the action
      this.yaw = turnToward(this.yaw, Math.atan2(dx, dz), dt * 2);
      // the machine comes right up close: wave, or point it out
      if (dist < 2.2 && this.reactCool <= 0 && Math.random() < dt * 0.6) this.react(Math.random() < 0.6 ? 'wave' : 'point');
    }
    this.root.rotation.y = this.yaw;
    this.mixer.update(dt);
  }
}

function turnToward(a: number, b: number, k: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + Math.max(-k, Math.min(k, d));
}

/** everyone currently in the scene */
export function peopleUpdate(dt: number, machineWorld: THREE.Vector3) {
  for (let i = live.length - 1; i >= 0; i--) if (!inScene(live[i].root)) live.splice(i, 1);   // their tier's decor was replaced
  for (const p of live) {
    if (!isShown(p.root)) continue;
    target.copy(machineWorld);
    p.update(dt, target);
  }
}

/** something happened in the game: bystanders react (with a little stagger, so it isn't synchronised) */
export function peopleEvent(e: PeopleEvent) {
  const pick: Record<PeopleEvent, Clip[]> = {
    win: ['cheer', 'clap', 'fistpump', 'thumbsup'],
    stall: ['facepalm', 'headshake', 'think'],
    wreck: ['facepalm', 'headshake'],
    bump: ['headshake', 'lookl', 'lookr'],
    progress: ['thumbsup', 'point', 'clap'],
  };
  for (const p of live) {
    if (!isShown(p.root)) continue;
    const c = pick[e][Math.floor(Math.random() * pick[e].length)];
    setTimeout(() => p.react(c, e === 'win' ? 3 : 0), Math.random() * 500);
  }
}

function inScene(o: THREE.Object3D) {
  let q: THREE.Object3D = o;
  while (q.parent) q = q.parent;
  return (q as THREE.Scene).isScene === true;
}
function isShown(o: THREE.Object3D) {
  for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false;
  return true;
}


// ---------------------------------------------------------------------------------------------------------------
// TOY ACTION FIGURES
// Everyone in the toy box (Captain Sandy, the dolls, Pirate Pete, the toy soldiers...) is a chunky plastic action
// figure made of simple shapes, like the toys in toys/props.ts: a big friendly head with dot eyes and a smile, peg
// hands, and hinges at the neck, shoulders, elbows, hips and knees. All the bits on one hinge are baked into one
// coloured mesh, shared by every figure dressed the same. Moves are joint poses worked out from the clock.

/** who a figure is dressed as. Left out, it comes from civ and tint: olive is a toy soldier, near-black a pirate,
 *  civ 2 is Captain Sandy the explorer, civ 1 a kid in jeans, and everyone else a doll in a dress */
export type Look = 'explorer' | 'doll' | 'kid' | 'pirate' | 'soldier' | 'pilot' | 'mover' | 'firefighter';
type Hair = 'short' | 'long' | 'pigtails' | 'puffs' | 'ponytail';

// civ 1..6 (and round again): skin, hair, how a doll wears her hair, her shoes
const CIVS: [number, number, Hair, number][] = [
  [0xf2c09a, 0x5a3a22, 'short', 0x2a2a30], [0xffd3b0, 0xc8642c, 'short', 0x6b3f1f], [0xffdcc4, 0xf7cf55, 'long', 0xe0413a],
  [0xd29a6a, 0x3d2416, 'pigtails', 0xffffff], [0x8d5a3b, 0x1f1814, 'puffs', 0xffd23a], [0xf8cfae, 0xd8602a, 'ponytail', 0x2f6fd8]];
const WHITE = 0xfbfaf5, INK = 0x1b1b22;

const HSL = { h: 0, s: 0, l: 0 };
function lookOf(civ: number, tint: number): Look {
  const c = new THREE.Color(tint).getHSL(HSL, THREE.SRGBColorSpace);
  if (c.l < 0.22) return 'pirate';
  if (c.h > 0.2 && c.h < 0.31 && c.s < 0.45 && c.l < 0.42) return 'soldier';
  return civ === 2 ? 'explorer' : civ === 1 ? 'kid' : 'doll';
}

// the hinges, each [parent, x, y, z] at unit height (feet at 0, facing +z, his right hand at -x)
const BODY = 0, LEG_R = 1, SHIN_R = 2, LEG_L = 3, SHIN_L = 4, SPINE = 5, ARM_R = 6, FORE_R = 7, ARM_L = 8, FORE_L = 9, NECK = 10;
const RIG: [number, number, number, number][] = [[-1, 0, 0, 0],
  [BODY, -0.068, 0.4, 0], [LEG_R, 0, -0.19, 0], [BODY, 0.068, 0.4, 0], [LEG_L, 0, -0.19, 0], [BODY, 0, 0.43, 0],
  [SPINE, -0.165, 0.225, 0], [ARM_R, 0, -0.145, 0], [SPINE, 0.165, 0.225, 0], [ARM_L, 0, -0.145, 0], [SPINE, 0, 0.27, 0]];
const HC = 0.155, HR = 0.145;   // the middle of the head above the neck hinge, and its radius
/** hats a scene hangs on the 'head' were made for the old life-size heads: they're scaled up this much to fit */
const HAT_K = 1.35;
const grown = new WeakSet<THREE.Object3D>();   // (once: a hat that comes back to the head is already big)

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const kits = new Map<string, THREE.BufferGeometry[]>();
let toyMat: THREE.MeshStandardMaterial | null = null;
const ball = (r: number, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
const dome = (r: number, cut = 0.5) => new THREE.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI * cut);
const pill = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 12);
const tube = (r0: number, r1: number, h: number, open = false, a0 = 0, a = Math.PI * 2) => new THREE.CylinderGeometry(r0, r1, h, 20, 1, open, a0, a);
const ring = (r: number, t: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 6, 24, arc);
const lathe = (pts: number[]) => new THREE.LatheGeometry(pts.flatMap((_, i) => i % 2 ? [] : [new THREE.Vector2(pts[i], pts[i + 1])]), 20);
const rbox = (x: number, y: number, z: number, r = 0.02) => new RoundedBoxGeometry(x, y, z, 2, r);
const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();

/** every bit of a figure dressed this way, baked into one coloured mesh per hinge */
function kit(look: Look, civ: number, tint: number) {
  const key = `${look}/${civ}/${tint}`;
  const got = kits.get(key); if (got) return got;
  const parts: THREE.BufferGeometry[][] = RIG.map(() => []);
  let tip = 0;   // hats sit tipped back this much, so you can see the face from up above
  const put = (j: number, g: THREE.BufferGeometry, col: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
    if (g.index) g = g.toNonIndexed();
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
    g.applyMatrix4(_m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)));
    if (tip && j === NECK) g.translate(0, -HC, 0).rotateX(-tip).translate(0, HC, 0);
    const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    parts[j].push(g);
  };
  const [skin, hairC, doHair, dollShoe] = CIVS[((civ - 1) % 6 + 6) % 6];
  // the outfit: top, sleeves, what's below, shoes, belt, hat, hair
  let top = tint, sleeve: 'short' | 'long' | 'puff' = 'long', legs: 'trousers' | 'shorts' | 'skirt' = 'trousers';
  let bottom = tint, shoe = INK, boots = true, belt = -1, hair: Hair | null = 'short';
  switch (look) {
    case 'doll': sleeve = 'puff'; legs = 'skirt'; shoe = dollShoe; boots = false; hair = doHair; break;
    case 'kid': sleeve = 'short'; bottom = 0x3c64a8; shoe = WHITE; boots = false; hair = doHair; break;
    case 'explorer': sleeve = 'short'; legs = 'shorts'; bottom = 0xdcc189; shoe = 0x6b3f1f; belt = 0x6b3f1f; break;
    case 'pirate': bottom = 0xeee3c6; break;
    case 'soldier': top = bottom = shade(tint, 1.7); belt = 0x3b3020; hair = null; break;   // brighter: olive is dark on the sand
    case 'pilot': belt = INK; hair = 'ponytail'; break;
    case 'mover': top = 0xf4efe2; sleeve = 'short'; shoe = 0x4a3020; hair = null; break;
    case 'firefighter': hair = null; break;
  }
  // legs (hip and knee hinges) and the hips, or a skirt
  for (const [hip, knee] of [[LEG_R, SHIN_R], [LEG_L, SHIN_L]]) {
    put(hip, pill(0.057, 0.09), legs === 'skirt' ? skin : bottom, 0, -0.09, 0);
    put(knee, pill(0.052, 0.06), legs === 'trousers' ? bottom : skin, 0, -0.07, 0);
    if (boots) put(knee, tube(0.061, 0.059, 0.09), shoe, 0, -0.12, 0);
    if (legs === 'skirt') put(knee, tube(0.056, 0.056, 0.03), WHITE, 0, -0.13, 0);
    put(knee, rbox(0.105, 0.07, 0.165, 0.03), shoe, 0, -0.175, 0.025);
  }
  put(BODY, lathe([0, 0.335, 0.08, 0.338, 0.106, 0.355, 0.113, 0.39, 0.112, 0.46, 0, 0.46]), legs === 'skirt' ? tint : bottom, 0, 0, 0, 0, 0, 0, 1, 1, 0.72);
  if (legs === 'skirt') {
    put(BODY, lathe([0.16, 0.255, 0.185, 0.25, 0.2, 0.265, 0.192, 0.29, 0.155, 0.37, 0.12, 0.44, 0.1, 0.47]), tint, 0, 0, 0, 0, 0, 0, 1, 1, 0.82);
    put(BODY, ring(0.197, 0.012), WHITE, 0, 0.262, 0, Math.PI / 2, 0, 0, 1, 1, 0.82);
  }
  if (belt >= 0) put(BODY, tube(0.117, 0.117, 0.035), belt, 0, 0.445, 0, 0, 0, 0, 1, 1, 0.73);
  // the body, arms (shoulder and elbow hinges) and peg hands
  put(SPINE, lathe([0, -0.01, 0.108, -0.01, 0.113, 0.06, 0.122, 0.16, 0.126, 0.21, 0.112, 0.25, 0.075, 0.275, 0, 0.283]), top, 0, 0, 0, 0, 0, 0, 1, 1, 0.7);
  for (const [arm, fore] of [[ARM_R, FORE_R], [ARM_L, FORE_L]]) {
    put(arm, pill(0.047, 0.085), sleeve === 'puff' ? skin : top, 0, -0.068, 0);
    if (sleeve === 'puff') put(arm, ball(0.066), top, 0, -0.025, 0, 0, 0, 0, 1, 0.9, 1);
    put(fore, pill(0.043, 0.055), sleeve === 'long' ? top : skin, 0, -0.052, 0);
    put(fore, ball(0.05), skin, 0, -0.14, 0, 0, 0, 0, 0.85, 1, 1.05);
  }
  put(FORE_R, pill(0.016, 0.022), skin, 0.012, -0.15, 0.045, 1.875);   // a thumb (for thumbs-up), on the right hand only
  // neck, head and face
  put(NECK, tube(0.045, 0.05, 0.05), skin, 0, 0.015, 0);
  put(NECK, ball(HR, 26, 20), skin, 0, HC, 0, 0, 0, 0, 1, 0.97, 0.95);
  for (const s of [-1, 1]) {
    put(NECK, ball(0.021, 12, 10), INK, s * 0.05, HC + 0.012, 0.124, 0, s * 0.37, 0, 0.85, 1.25, 0.5);
    put(NECK, ball(0.009, 6, 4), WHITE, s * 0.05 - 0.006, HC + 0.024, 0.133);
    put(NECK, ball(0.02, 10, 8), 0xff9d9d, s * 0.085, HC - 0.025, 0.105, 0, s * 0.6, 0, 1, 0.65, 0.35);
  }
  put(NECK, ring(0.03, 0.0075, Math.PI), 0x8a2f2a, 0, HC - 0.042, 0.128, 0.28, 0, Math.PI);
  // hair, and the odd thing tied in it (in the outfit's colour)
  if (hair) {
    if (look !== 'pilot') put(NECK, dome(HR + 0.008), hairC, 0, HC + 0.008, -0.006, -0.42, 0, 0, 1, 0.97, 0.97);
    if (hair === 'long') {
      put(NECK, tube(0.152, 0.168, 0.21, false, Math.PI / 2, Math.PI), hairC, 0, HC - 0.09, -0.012, 0, 0, 0, 1, 1, 0.92);
      for (const s of [-1, 1]) put(NECK, pill(0.034, 0.09), hairC, s * 0.13, HC - 0.07, 0.045);
      put(NECK, ring(HR + 0.012, 0.012, Math.PI), tint, 0, HC + 0.005, 0.03, -0.3);
    } else if (hair === 'pigtails' || hair === 'puffs') {
      const up = hair === 'puffs';
      for (const s of [-1, 1]) {
        put(NECK, ball(up ? 0.072 : 0.058), hairC, s * (up ? 0.112 : 0.158), HC + (up ? 0.112 : -0.03), -0.035, 0, 0, 0, up ? 1 : 0.8, up ? 1 : 1.15, up ? 1 : 0.85);
        put(NECK, ball(0.024), tint, s * (up ? 0.085 : 0.135), HC + (up ? 0.07 : 0.01), -0.03);
      }
    } else if (hair === 'ponytail') {
      put(NECK, pill(0.045, 0.11), hairC, 0, HC - 0.04, -0.17, 0.3);
      put(NECK, ball(0.028), look === 'pilot' ? 0xe0352b : tint, 0, HC + 0.045, -0.155);
    }
  }
  // what goes with the outfit
  if (look === 'doll') {
    put(SPINE, ring(0.058, 0.014), WHITE, 0, 0.272, 0.01, Math.PI / 2);
    for (const y of [0.16, 0.1]) put(SPINE, ball(0.014), WHITE, 0, y, 0.088);
  } else if (look === 'explorer') {
    // a pith helmet, and a satchel on a strap
    const hat = 0xeadba8;
    tip = 0.3;
    put(NECK, dome(0.163), hat, 0, HC + 0.035, -0.004, 0, 0, 0, 1, 0.85, 1.07);
    put(NECK, tube(0.19, 0.2, 0.014), hat, 0, HC + 0.04, 0, 0, 0, 0, 1, 1, 1.06);
    put(NECK, tube(0.165, 0.167, 0.03, true), 0x7a4a26, 0, HC + 0.06, -0.004, 0, 0, 0, 1, 1, 1.07);
    put(NECK, ball(0.02), hat, 0, HC + 0.172, -0.004);
    tip = 0;
    put(SPINE, new THREE.BoxGeometry(0.03, 0.34, 0.012), 0x7a4a26, 0.0, 0.14, 0.088, -0.08, 0, 0.6);
    put(BODY, rbox(0.075, 0.085, 0.04, 0.012), 0x8a5a2b, 0.12, 0.43, 0.035, 0, 0.5, 0);
  } else if (look === 'pirate') {
    // a long coat over a white shirt, a red sash, an eyepatch and a big beard (the scene brings his hat)
    put(SPINE, new THREE.BoxGeometry(0.07, 0.17, 0.02), WHITE, 0, 0.17, 0.08, -0.08);
    for (const s of [-1, 1]) for (const y of [0.18, 0.12]) put(SPINE, ball(0.013), 0xf2c14e, s * 0.058, y, 0.084);
    put(SPINE, tube(0.118, 0.116, 0.05), 0xd8342c, 0, 0.025, 0, 0, 0, 0, 1, 1, 0.72);
    put(SPINE, ball(0.03), 0xd8342c, 0.085, 0.02, 0.05);
    for (const f of [FORE_R, FORE_L]) put(f, tube(0.05, 0.05, 0.025), WHITE, 0, -0.085, 0);
    // (a black beard is lost against the black coat: a dark-haired pirate's has gone grey)
    put(NECK, ball(0.105, 16, 12), new THREE.Color(hairC).getHSL(HSL, THREE.SRGBColorSpace).l < 0.15 ? 0xc4beb4 : hairC, 0, HC - 0.075, 0.045, 0, 0, 0, 1.15, 0.85, 0.75);
    put(NECK, ball(0.034, 12, 10), INK, -0.05, HC + 0.012, 0.128, 0, -0.37, 0, 1, 0.85, 0.4);
    const p = new THREE.Vector3(-0.36, 0.085, 0.93).normalize(), q = new THREE.Vector3(0.5, 0.85, 0.15).normalize();
    put(NECK, ring(HR + 0.004, 0.006).applyQuaternion(_q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.cross(q).normalize())), INK, 0, HC, 0, 0, 0, 0, 1, 0.97, 0.95);
  } else if (look === 'soldier') {
    const lid = shade(tint, 1.9);
    tip = 0.25;
    put(NECK, dome(0.158), lid, 0, HC + 0.03, -0.01, 0, 0, 0, 1, 0.88, 1.06);
    put(NECK, tube(0.17, 0.17, 0.014), lid, 0, HC + 0.032, -0.01, 0, 0, 0, 1, 1, 1.08);
    tip = 0;
    put(SPINE, rbox(0.16, 0.15, 0.07, 0.025), shade(tint, 1.3), 0, 0.15, -0.105);
  } else if (look === 'pilot') {
    // a white flight helmet with a red stripe and the visor pushed up
    put(NECK, dome(0.163, 0.62), WHITE, 0, HC + 0.005, -0.012, -0.55);
    put(NECK, ring(0.166, 0.012, Math.PI), 0xe0352b, 0, HC + 0.005, -0.012, -0.55, Math.PI / 2, 0);
    put(NECK, tube(0.172, 0.172, 0.04, true, -0.9, 1.8), 0x5d7f9e, 0, HC + 0.075, -0.012, -0.3);
    put(SPINE, new THREE.BoxGeometry(0.012, 0.2, 0.01), shade(tint, 0.7), 0, 0.15, 0.086);
  } else if (look === 'mover') {
    // dungarees in the outfit colour and a blue cap
    put(SPINE, rbox(0.15, 0.14, 0.02, 0.008), tint, 0, 0.09, 0.08);
    for (const s of [-1, 1]) put(SPINE, new THREE.BoxGeometry(0.028, 0.14, 0.012), tint, s * 0.055, 0.2, 0.078, -0.25);
    tip = 0.12;
    put(NECK, dome(0.16), 0x2f6fd8, 0, HC + 0.035, -0.006, 0, 0, 0, 1, 0.8, 1.03);
    put(NECK, tube(0.12, 0.12, 0.014, false, -Math.PI / 2, Math.PI), 0x2f6fd8, 0, HC + 0.038, 0.075, 0.12, 0, 0, 1, 1, 1.25);   // the peak
    put(NECK, ball(0.018), 0x2f6fd8, 0, HC + 0.163, -0.006);
    tip = 0;
  } else if (look === 'firefighter') {
    // stripes, and a helmet with a long back brim and a badge: yellow on red, or silver stripes and a red helmet on yellow
    const yel = 0xffc928, gold = new THREE.Color(tint).getHSL(HSL, THREE.SRGBColorSpace).h > 0.09 && HSL.h < 0.2;
    const stripe = gold ? 0xe6ecef : yel, lid = gold ? 0xd8342c : yel;
    for (const y of [0.07, 0.15]) put(SPINE, tube(0.124, 0.124, 0.025), stripe, 0, y, 0, 0, 0, 0, 1, 1, 0.72);
    for (const f of [FORE_R, FORE_L]) put(f, tube(0.046, 0.046, 0.022), stripe, 0, -0.06, 0);
    for (const k of [SHIN_R, SHIN_L]) put(k, tube(0.063, 0.063, 0.02), stripe, 0, -0.055, 0);
    tip = 0.3;
    put(NECK, dome(0.16), lid, 0, HC + 0.03, -0.01, 0, 0, 0, 1, 0.9, 1.06);
    put(NECK, tube(0.175, 0.185, 0.014), lid, 0, HC + 0.035, -0.035, 0, 0, 0, 1, 1, 1.15);
    put(NECK, ring(0.162, 0.016, Math.PI), lid, 0, HC + 0.03, -0.01, 0, Math.PI / 2, 0, 1, 0.9, 1.06);
    put(NECK, rbox(0.06, 0.06, 0.015, 0.006), gold ? yel : 0xd8342c, 0, HC + 0.1, 0.14, -0.5);
    tip = 0;
  }
  const k = parts.map(p => mergeGeometries(p)!);
  kits.set(key, k);
  return k;
}

// A pose is every hinge's angle (radians), worked out fresh each frame from the move's clock:
// the whole figure (a hop up, a lean forward, a sway to his left), his middle (bend forward, twist left, tilt),
// his head (nod down, turn left, cock), each arm (forward, out, twist the elbow in, bend the elbow) and each leg
// (forward, bend the knee). Left is +x, the figure's own left.
const CH = ['hop', 'lean', 'sway', 'bend', 'twist', 'tilt', 'nod', 'turn', 'cock', 'rf', 'ro', 'rt', 'rb', 'lf', 'lo', 'lt', 'lb', 'rh', 'rk', 'lh', 'lk'] as const;
type Ch = typeof CH[number];
const [HOP, LEAN, SWAY, BEND, TWIST, TILT, NOD, TURN, COCK, RF, RO, RT, RB, LF, LO, LT, LB, RH, RK, LH, LK] = CH.map((_, i) => i);
const NCH = CH.length;
function P(o: Partial<Record<Ch, number>>, base?: Float32Array) {
  const p = base ? base.slice() : new Float32Array(NCH);
  for (const k in o) p[CH.indexOf(k as Ch)] = o[k as Ch]!;
  return p;
}
/** the stiff toy stance: arms a little out from the sides, elbows barely bent, straight legs */
const NEUTRAL = P({ ro: 0.12, lo: 0.12, rb: 0.1, lb: 0.1 });
// the poses (the arm angles in the reaching ones were solved so the peg hand lands on the face, the hip, the ear...)
const HIP_L = { lf: 0, lo: 0.74, lt: 1.51, lb: 1.55 };   // left hand on the hip
const CHEER = P({ ro: 2.55, lo: 2.55, rf: 0.2, lf: 0.2, rb: 0.25, lb: 0.25, nod: -0.28 }, NEUTRAL);
const FACEPALM = P({ rf: 1.9, ro: 0, rt: 0.5, rb: 0.99, lo: 0.05, lf: -0.05, nod: 0.15, cock: 0.3, bend: 0.1 }, NEUTRAL);   // head up, so you see it under a hat
const POINT = P({ rf: 1.6, ro: 0.3, rb: 0.04, twist: 0.25, lean: 0.04, nod: -0.08, ...HIP_L }, NEUTRAL);
const SHRUG = P({ ro: 0.35, lo: 0.35, rb: 0.5, lb: 0.5, rt: -0.6, lt: -0.6, bend: 0.04 }, NEUTRAL);
const CLAP_OPEN = P({ rf: 0.93, lf: 0.93, ro: 0.57, lo: 0.57, rt: 0.99, lt: 0.99, rb: 1.51, lb: 1.51, nod: -0.1 }, NEUTRAL);
const CLAP_SHUT = P({ rf: 1.0, lf: 1.0, ro: -0.11, lo: -0.11, rt: 1.03, lt: 1.03, rb: 0.97, lb: 0.97, nod: -0.1 }, NEUTRAL);
const FIST_MID = P({ ro: 1.45, rf: 0.2, rt: -1.57, rb: 1.9, nod: -0.15 }, NEUTRAL);
const FIST_UP = P({ ro: 2.75, rf: 0.15, rt: -1.57, rb: 0.25, nod: -0.25 }, NEUTRAL);
const WAVE = P({ ro: 2.2, rf: 0.25, rt: -1.57, rb: 0.5, cock: -0.12 }, NEUTRAL);   // up and out, the elbow swinging the hand
const THUMB = P({ rf: 0.89, ro: 0.21, rt: -0.1, rb: 1.41, cock: -0.15 }, NEUTRAL);   // fist out at shoulder height, thumb up
const FOLD = P({ rf: 0.45, ro: -0.32, rt: 0.92, rb: 1.52, lf: 0.59, lo: -0.07, lt: 1.15, lb: 1.46 }, NEUTRAL);
const HIPS = P({ rf: 0, ro: 0.74, rt: 1.51, rb: 1.55, ...HIP_L }, NEUTRAL);
const PHONE = P({ rf: 2.09, ro: 0.54, rt: 0.26, rb: 1.84, cock: 0.15, ...HIP_L }, NEUTRAL);
const SIP = P({ rf: 1.59, ro: -0.28, rt: 0.48, rb: 1.43, nod: -0.1 }, NEUTRAL);
const THINK = P({ rf: 1.47, ro: -0.26, rt: 0.8, rb: 1.59, lf: 0.43, lo: -0.16, lt: 1.21, lb: 1.27, cock: -0.12, nod: -0.12 }, NEUTRAL);
const WATCH = P({ lf: 1.13, lo: -0.01, lt: 1.33, lb: 1.26, nod: 0.35, turn: 0.15 }, NEUTRAL);

interface Move { dur: number; loop?: boolean; f(t: number, p: Float32Array): void }
const ss = (x: number) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const ramp = (t: number, a: number, b: number) => ss((t - a) / (b - a));
function mix(p: Float32Array, a: Float32Array, b: Float32Array, u: number) { for (let i = 0; i < NCH; i++) p[i] = a[i] + (b[i] - a[i]) * u; }
const TAU = Math.PI * 2;
/** stride: legs and arms swinging, knees lifting, a bob */
function stride(p: Float32Array, t: number, period: number, leg: number, knee: number, arm: number, elbow: number, lean: number, bob: number) {
  const ph = t / period * TAU, s = Math.sin(ph), c = Math.cos(ph);
  p.set(NEUTRAL);
  p[RH] = leg * s; p[LH] = -leg * s; p[RK] = knee * Math.max(0, c) + knee * 0.2; p[LK] = knee * Math.max(0, -c) + knee * 0.2;
  p[RF] = -arm * s; p[LF] = arm * s; p[RB] = p[LB] = elbow; p[RO] = p[LO] = 0.16;
  p[LEAN] = lean; p[NOD] = -lean * 0.7; p[TWIST] = 0.1 * s; p[HOP] = bob * Math.abs(c);
}
const MOVES: Record<Clip, Move> = {
  idle: { dur: 6.4, loop: true, f: (t, p) => { const b = Math.sin(t / 3.2 * TAU); p.set(NEUTRAL); p[TURN] = 0.18 * Math.sin(t / 6.4 * TAU); p[RO] += 0.03 * b; p[LO] += 0.03 * b; p[HOP] = 0.003 * b; } },
  walk: { dur: 0.7, loop: true, f: (t, p) => stride(p, t, 0.7, 0.5, 0.5, 0.45, 0.35, 0.05, 0.012) },
  run: { dur: 0.46, loop: true, f: (t, p) => stride(p, t, 0.46, 0.85, 1.0, 0.8, 1.4, 0.16, 0.035) },
  // arms up in a V, and two little hops
  cheer: { dur: 1.6, f: (t, p) => {
    const b = t > 0.1 && t < 1.2 ? Math.abs(Math.sin((t - 0.1) / 0.55 * Math.PI)) : 0;
    p.set(CHEER); p[HOP] = 0.07 * b; p[RK] = p[LK] = 0.5 * b; p[RH] = p[LH] = 0.25 * b; p[RO] += 0.12 * b; p[LO] += 0.12 * b;
  } },
  // hand to face, head down, and he sags
  facepalm: { dur: 1.2, f: (t, p) => { const u = ramp(t, 0.15, 0.9); p.set(FACEPALM); p[HOP] = -0.008 * u; p[RK] = p[LK] = 0.14 * u; p[RH] = p[LH] = 0.07 * u; } },
  point: { dur: 0.9, f: (t, p) => { p.set(POINT); p[RF] += 0.15 * Math.sin(ramp(t, 0.1, 0.45) * Math.PI); } },
  headshake: { dur: 1.5, f: (t, p) => { p.set(SHRUG); p[TURN] = 0.5 * Math.sin(t * TAU * 2.2) * ramp(t, 0, 0.1) * (1 - ramp(t, 1.1, 1.45)); } },
  clap: { dur: 1.7, f: (t, p) => { mix(p, CLAP_OPEN, CLAP_SHUT, t < 0.15 ? 0 : t > 1.2 ? 1 : 0.5 - 0.5 * Math.cos((t - 0.15) / 0.3 * TAU)); } },
  // punch the air: twice, and hold it up there
  fistpump: { dur: 1.3, f: (t, p) => {
    const u = t < 0.1 ? 0 : t > 0.7 ? 1 : 0.5 - 0.5 * Math.cos((t - 0.1) / 0.4 * TAU);
    mix(p, FIST_MID, FIST_UP, u); p[HOP] = 0.02 * u;
  } },
  wave: { dur: 2.2, f: (t, p) => { p.set(WAVE); p[RB] += 0.4 * Math.sin(t * TAU * 1.8) * ramp(t, 0, 0.15) * (1 - ramp(t, 1.8, 2.15)); } },
  thumbsup: { dur: 1.0, f: (t, p) => { p.set(THUMB); p[RF] += 0.12 * Math.sin(ramp(t, 0.05, 0.4) * Math.PI); } },
  armsfolded: { dur: 4, loop: true, f: (t, p) => { p.set(FOLD); p[HOP] = 0.003 * Math.sin(t / 2 * TAU); p[SWAY] = 0.02; p[COCK] = 0.05; } },
  hips: { dur: 4, loop: true, f: (t, p) => { p.set(HIPS); p[COCK] = 0.06 * Math.sin(t / 4 * TAU); p[SWAY] = 0.03; } },
  phone: { dur: 3, loop: true, f: (t, p) => { p.set(PHONE); p[NOD] += 0.06 * Math.sin(t / 1.5 * TAU); } },
  watch: { dur: 1.6, f: (_, p) => { p.set(WATCH); } },
  lookl: { dur: 0.9, f: (_, p) => { p.set(NEUTRAL); p[TURN] = 0.75; p[TWIST] = 0.2; } },
  lookr: { dur: 0.9, f: (_, p) => { p.set(NEUTRAL); p[TURN] = -0.75; p[TWIST] = -0.2; } },
  sip: { dur: 1.6, f: (t, p) => { p.set(SIP); p[NOD] -= 0.15 * ramp(t, 0.3, 0.6) * (1 - ramp(t, 1.0, 1.3)); } },
  think: { dur: 1.5, f: (t, p) => { p.set(THINK); p[COCK] -= 0.1 * ramp(t, 0.2, 0.8); } },
};
const FADE = 0.15;   // seconds to blend into a new move

/** A toy action figure for the build-then-test scenes, heightUnits tall with its feet at y = 0 and facing +z: stood
 *  in a stiff toy pose that the kid hops around (callers move `root`), with moves for the big moments (cheer,
 *  facepalm, wave...). civ picks the face, skin and hair; tint is the outfit; look (optional) says who they are.
 *  A hat a scene hangs on the 'head' object, or on root up at head height, goes where the head goes. */
export class Figure {
  readonly root = new THREE.Group();
  private j: THREE.Object3D[] = [];
  private cur = NEUTRAL.slice();
  private from = NEUTRAL.slice();
  private tgt = NEUTRAL.slice();
  private move: Move | null = null;
  private t = 0;
  /** things the scene hung on root at head height, and where they sit on the head (null: not up there) */
  private riders = new WeakMap<THREE.Object3D, THREE.Matrix4 | null>();
  private neckM = new THREE.Matrix4();
  private skirt: boolean;
  private fedAt = -1e9;   // when the scene last called update(), and when the figure was last drawn (ms)
  private seenAt = 0;

  constructor(civ: number, private heightUnits: number, tint = 0x3b7dd8, look?: Look) {
    look ??= lookOf(civ, tint);
    const geo = kit(look, civ, tint);
    this.skirt = look === 'doll';
    toyMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48 });
    RIG.forEach(([parent, x, y, z], i) => {
      const o = new THREE.Group(); o.name = `fig${i}`;
      o.position.set(x, y, z);
      const m = new THREE.Mesh(geo[i], toyMat!); m.castShadow = m.receiveShadow = true; o.add(m);
      if (i === NECK) m.onBeforeRender = () => this.drawn();
      (parent < 0 ? this.root : this.j[parent]).add(o);
      this.j.push(o);
    });
    this.j[BODY].scale.setScalar(heightUnits);
    for (const a of [ARM_R, ARM_L]) this.j[a].rotation.order = 'XZY';
    // where scenes hang things: 'head' (a hat) and 'hand_r' (a cutlass)
    const head = new THREE.Object3D(); head.name = 'head'; head.position.y = HC; this.j[NECK].add(head);
    head.addEventListener('childadded', e => { const h = e.child; if (grown.has(h)) return; grown.add(h); h.position.multiplyScalar(HAT_K); h.scale.multiplyScalar(HAT_K); });
    const hand = new THREE.Object3D(); hand.name = 'hand_r'; hand.position.y = -0.14; this.j[FORE_R].add(hand);
    this.apply();
  }

  /** the stiff toy pose, straight away */
  pose() { this.move = null; this.cur.set(NEUTRAL); this.apply(); }

  /** a move (cheer, facepalm, wave...): blends in, and a one-off holds its last frame till the next one */
  play(name: string) {
    const m = MOVES[name as Clip]; if (!m) return;
    if (m === this.move && m.loop) return;
    this.from.set(this.cur); this.move = m; this.t = 0;
  }

  update(dt: number) { this.fedAt = performance.now(); this.step(dt); }

  /** drawn on screen. A scene often plays its last move on the frame it ends (a cheer as it wins), then stops calling
   *  update(): a one-off move nobody's updating plays out by itself, on the clock (a looping one stays put) */
  private drawn() {
    const now = performance.now(), dt = Math.min(0.05, (now - this.seenAt) / 1000);
    this.seenAt = now;
    if (now - this.fedAt > 100 && this.move && !this.move.loop) this.step(dt);
  }

  private step(dt: number) {
    const m = this.move; if (!m) return;
    if (!m.loop && this.t > m.dur + FADE) return;   // done: holding still
    this.t += dt;
    m.f(m.loop ? this.t % m.dur : Math.min(this.t, m.dur), this.tgt);
    const w = ss(this.t / FADE);
    for (let i = 0; i < NCH; i++) this.cur[i] = this.from[i] + (this.tgt[i] - this.from[i]) * w;
    this.apply();
  }

  private apply() {
    const p = this.cur, j = this.j;
    j[BODY].position.y = p[HOP] * this.heightUnits; j[BODY].rotation.set(p[LEAN], 0, p[SWAY]);
    j[SPINE].rotation.set(p[BEND], p[TWIST], p[TILT]);
    j[NECK].rotation.set(p[NOD], p[TURN], p[COCK]);
    j[ARM_R].rotation.set(-p[RF], p[RT], -p[RO]); j[FORE_R].rotation.x = -p[RB];
    j[ARM_L].rotation.set(-p[LF], -p[LT], p[LO]); j[FORE_L].rotation.x = -p[LB];
    const lift = this.skirt ? 0.45 : 9;   // (a doll's knee would come out through her skirt)
    j[LEG_R].rotation.x = -Math.min(p[RH], lift); j[SHIN_R].rotation.x = p[RK];
    j[LEG_L].rotation.x = -Math.min(p[LH], lift); j[SHIN_L].rotation.x = p[LK];
    if (this.root.children.length > 1) this.ride();
  }

  /** a party hat the scene put on root (not on the head) still rides the head when it nods, turns or hops */
  private ride() {
    const j = this.j, n = this.neckM;
    j[BODY].updateMatrix(); j[SPINE].updateMatrix(); j[NECK].updateMatrix();
    n.multiplyMatrices(j[BODY].matrix, j[SPINE].matrix).multiply(j[NECK].matrix);
    const kids = this.root.children;
    for (let i = 0; i < kids.length; i++) {
      const o = kids[i]; if (o === j[BODY]) continue;
      let at = this.riders.get(o);
      if (at === undefined) {
        // the first time we see it: if it's up at head height it rides, held where it is now relative to the head
        o.updateMatrix();
        at = o.position.y > this.heightUnits * 0.8 ? n.clone().invert().multiply(o.matrix) : null;
        this.riders.set(o, at);
      }
      if (at) o.matrix.multiplyMatrices(n, at).decompose(o.position, o.quaternion, o.scale);
    }
  }
}
