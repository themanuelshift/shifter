import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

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

/** A toy action figure for the build-then-test scenes: a Sidekick civilian frozen in a stiff toy pose that
 *  the kid hops around (callers move `root`), with clips for the big moments (cheer, facepalm). Falls back
 *  to a little peg figure if the licensed models aren't there. */
export class Figure {
  readonly root = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private acts = new Map<string, THREE.AnimationAction>();
  private cur: THREE.AnimationAction | null = null;
  constructor(civ: number, heightUnits: number, tint = 0x3b7dd8) {
    // stand-in peg person until (or unless) the model loads
    const peg = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(heightUnits * 0.16, heightUnits * 0.45, 4, 8), mat); body.position.y = heightUnits * 0.42; peg.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(heightUnits * 0.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf0c8a0 })); head.position.y = heightUnits * 0.88; peg.add(head);
    peg.traverse(o => { o.castShadow = true; });
    this.root.add(peg);
    Promise.all([character(civ), clips()]).then(([src, cl]) => {
      if (!src) return;
      const m = cloneSkinned(src);
      m.scale.setScalar(heightUnits / 1.85);
      m.traverse(o => { const k = o as THREE.SkinnedMesh; if (k.isMesh) { k.castShadow = true; k.frustumCulled = false; } });
      this.root.remove(peg); this.root.add(m);
      if (!cl) return;
      this.mixer = new THREE.AnimationMixer(m);
      for (const c of cl) {
        const a = this.mixer.clipAction(c);
        if (!LOOPING.includes(c.name as Clip)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
        this.acts.set(c.name, a);
      }
      this.pose();
    });
  }
  /** stiff toy pose: the idle clip's first frame, held */
  pose() {
    const a = this.acts.get('idle'); if (!a || !this.mixer) return;
    this.mixer.stopAllAction();
    a.reset().setEffectiveWeight(1).play(); this.cur = a;
    this.mixer.timeScale = 1; this.mixer.update(0.01); this.mixer.timeScale = 0;
  }
  /** a real move (cheer, facepalm, wave…) */
  play(name: string) {
    const a = this.acts.get(name); if (!a || !this.mixer) return;
    this.mixer.timeScale = 1;
    a.reset().setEffectiveWeight(1).fadeIn(0.15).play();
    if (this.cur && this.cur !== a) this.cur.fadeOut(0.15);
    this.cur = a;
  }
  update(dt: number) { this.mixer?.update(dt); }
}
