import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Figure } from '../people';
import { floorAt, solidRect, toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';
import { alien, plastic, ufo, type Ufo } from './props';
import { STICK_H } from '../sticks';
import { HALF } from '../shape';

export interface TruckDef {
  kind: 'truck';
  /** where the pull-back truck sits, which way it faces, and how fast it lets go */
  start: [number, number]; heading: number; speed: number;
  /** the toy river it has to jump (a strip it can't drive through), and the finish flag zone beyond it.
   *  No river: it's just a toy car driving across whatever you've built (the first scene's road). */
  river?: { x0: number; z0: number; x1: number; z1: number };
  finish: { x0: number; z0: number; x1: number; z1: number };
  /** draw a dotted chalk line from the start to the flag, so you can see where it's going to drive */
  path?: boolean;
  /** a battery car: it keeps driving straight at `speed` over bumps and lumps, rather than coasting to a stop */
  motor?: boolean;
  /** a ditch across its way: anywhere in here lower than `floor` and the car drops in and is stuck */
  pit?: { x0: number; z0: number; x1: number; z1: number; floor: number };
  /** a soapbox racer (a wooden box car with an action figure at the wheel) instead of the monster truck; or a red
   *  bowling ball, and then the garage is the end of a bowling alley with ten alien skittles and their flying saucer */
  look?: 'soapbox' | 'ball';
  /** a long green dragon fast asleep in the river, and a knight at the flag: land in the river and he wakes up */
  dragon?: boolean;
  /** the finish is a little toy garage: walls round the finish zone (solid to sand and machines), open on the
   *  west side for the car to roll in, instead of the flag and the tape */
  garage?: boolean;
  /** reword it for another scene (splash: it fell in the river; out: it left the sandbox) */
  text?: { goal?: string; brief?: string[]; win?: string; stuck?: string; slow?: string; splash?: string; out?: string };
}

const G = 10, ROLL = 0.06, GRIP = 10;
/** a solid edge taller than this above the wheels is a wall it bounces off (a stick, the castle, the sandbox's
 *  frame), not a step it climbs; and how much of its speed it keeps when it bounces */
const STEP = 0.05, BOUNCE = 0.4;
const BONK = 'BONK!<small>It hit a popsicle stick. Bury the stick in sand so it can drive up over it</small>';
const PARKED = "BONK!<small>Your dozer's in the way. Drive it out of the truck's path first</small>";
/** how long the win's little show runs before the result (the dragon rolls over; the strike and the aliens' getaway) */
const SHOW = { dragon: 2.4, ball: 3.4 };

/** the red pull-back monster truck, facing +z on its big black wheels (they're listed in `wheels`, to spin about x) */
export function monsterTruck(body = new THREE.Group(), wheels: THREE.Object3D[] = []) {
  const red = toyMat(0xd8342c, 0.35), black = toyMat(0x1d1d1f, 0.8), chrome = toyMat(0xd9dde0, 0.2);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.5), red); cab.position.y = 0.3; body.add(cab);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.24), red); top.position.set(0, 0.43, -0.04); body.add(top);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.02), toyMat(0x2b3f55, 0.1)); glass.position.set(0, 0.43, 0.085); body.add(glass);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.04), chrome); bar.position.set(0, 0.24, 0.27); body.add(bar);
  for (const [x, z] of [[-0.21, 0.17], [0.21, 0.17], [-0.21, -0.17], [0.21, -0.17]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 14), black);
    w.rotation.z = Math.PI / 2; w.position.set(x, 0.12, z); body.add(w); wheels.push(w);
  }
  body.traverse(o => { o.castShadow = true; });
  return { body, wheels };
}

/** Monster truck jump: wind it up, let go, it drives straight off whatever ramp you've built. */
export class TruckToy implements Toy {
  readonly goal: string;
  readonly brief: string[];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private body = new THREE.Group();
  private wheels: THREE.Object3D[] = [];
  private spinR = 0.12;
  private p = new THREE.Vector3();
  private v = new THREE.Vector3();
  private yaw = 0;
  private air = false;
  private t = 0;
  private slow = 0;
  private flip = 0;      // crash tumble
  private crashed = false;
  private pitT = 0;      // bogged down in an unfilled ditch
  private bonk: '' | 'stick' | 'machine' = '';   // what it bumped into and stopped against
  private riverAt = NaN; // the river's water level (worked out once, so the look and the rules agree)
  private driver: Figure | null = null;
  // the little shows round the verdict (the timings run headless too, so the bot gets the same answer)
  private beat = -1;     // seconds into the win's show (-1: not won yet)
  private show = 0;
  private wake = -1;     // seconds since it splashed down on the dragon (-1: he's asleep)
  private failT = -1;    // seconds into a gutter ball's show
  private toss = new THREE.Vector3();
  private clock = 0;
  private relayT = 0;
  // sounds: how long it's been in the air (and whether it's said "wheee" yet), the bowling aliens' chatter
  private airT = 0; private whee = false; private chatT = 4; private chatN = 0;
  // the props (only in the browser: visuals() makes them)
  private dragonProp: SleepyDragon | null = null;
  private knight: ToyKnight | null = null;
  private alley: Alley | null = null;
  private ball: THREE.Group | null = null;

  constructor(private d: TruckDef, private c: ToyCtx) {
    this.goal = d.text?.goal ?? '🚙 Jump the monster truck over the river';
    this.brief = d.text?.brief ?? ['🚙 The pull-back monster truck has to jump the river and reach the flag', 'Build it a launch ramp, and somewhere soft to land'];
    this.build();
  }

  private build() {
    if (this.d.look === 'soapbox') { this.buildSoapbox(); return; }
    if (this.d.look === 'ball') { this.buildBall(); return; }
    monsterTruck(this.body, this.wheels);
  }

  /** a soapbox racer: a wooden crate on pram wheels, a red nose, a number, and Captain Sandy standing in it */
  private buildSoapbox() {
    const wood = toyMat(0xc08a52, 0.85), dark = toyMat(0x5a3b22, 0.9), red = toyMat(0xd8342c, 0.4), black = toyMat(0x1d1d1f, 0.8);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.5), wood); crate.position.set(0, 0.17, -0.02); this.body.add(crate);
    for (const z of [-0.14, 0.02, 0.18]) { const slat = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.012, 0.03), dark); slat.position.set(0, 0.17, z); this.body.add(slat); }
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.15, 0.2, 4), red); nose.rotation.set(Math.PI / 2, Math.PI / 4, 0); nose.position.set(0, 0.17, 0.33); this.body.add(nose);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), toyMat(0xfff6e3, 0.6));
    for (const sx of [-1, 1]) { const d = disc.clone(); d.position.set(sx * 0.152, 0.17, -0.02); d.rotation.y = sx * Math.PI / 2; this.body.add(d); }
    for (const [x, z] of [[-0.19, 0.17], [0.19, 0.17], [-0.19, -0.19], [0.19, -0.19]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.035, 14), black);
      w.rotation.z = Math.PI / 2; w.position.set(x, 0.09, z); this.body.add(w); this.wheels.push(w);
    }
    for (const z of [0.17, -0.19]) { const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 6), dark); axle.rotation.z = Math.PI / 2; axle.position.set(0, 0.09, z); this.body.add(axle); }
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 6, 14), black); wheel.position.set(0, 0.28, 0.12); wheel.rotation.x = -0.6; this.body.add(wheel);
    this.driver = new Figure(2, 0.4, 0x2e7d32);   // Captain Sandy, from The Big Climb
    this.driver.root.position.set(0, 0.12, -0.06); this.body.add(this.driver.root);
    this.body.traverse(o => { o.castShadow = true; });
  }

  /** a shiny red bowling ball with three finger holes and a white swirl, spinning on its axle as it rolls */
  private buildBall() {
    const R = 0.16, ball = new THREE.Group(); ball.position.y = R;
    ball.add(new THREE.Mesh(new THREE.SphereGeometry(R, 28, 20), new THREE.MeshStandardMaterial({ color: 0xd81f3a, roughness: 0.12, metalness: 0.15 })));
    const swirl = new THREE.Mesh(new THREE.TorusGeometry(R * 0.995, 0.008, 6, 40), toyMat(0xfff3f6, 0.3));
    swirl.rotation.set(0.5, 0.9, 0); ball.add(swirl);
    const hole = new THREE.CylinderGeometry(0.022, 0.022, 0.03, 12), ink = toyMat(0x1a0c10, 0.9);
    for (const [a, b] of [[-0.32, 0.12], [-0.32, -0.12], [0.02, 0]]) {
      // finger holes round the top of the ball (a and b tip them away from straight up)
      const h = new THREE.Mesh(hole, ink), n = new THREE.Vector3(b, 1, a).normalize();
      h.position.copy(n).multiplyScalar(R - 0.008); h.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); ball.add(h);
    }
    ball.traverse(o => { o.castShadow = true; });
    this.body.add(ball); this.wheels.push(ball); this.spinR = R; this.ball = ball;
  }

  /** the garage's three walls (north, south, back) and their top, from the finish zone */
  private garageWalls() {
    const f = this.d.finish, t = this.c.terrain, W = 0.08, x0 = f.x0 + 0.1;
    let g = 0; for (const [x, z] of [[f.x0, f.z0], [f.x1, f.z0], [f.x0, f.z1], [f.x1, f.z1]]) g = Math.max(g, t.heightAt(x, z));
    const top = g + 0.45;
    return { top, walls: [[x0, f.z0 - W, f.x1 + W, f.z0], [x0, f.z1, f.x1 + W, f.z1 + W], [f.x1, f.z0 - W, f.x1 + W, f.z1 + W]] as [number, number, number, number][] };
  }

  setup() {
    if (this.d.garage) { const { top, walls } = this.garageWalls(); for (const [a, b, c, d] of walls) solidRect(this.c.terrain, this.c.wallTop, a, b, c, d, top); }
    // the river: a blue ribbon the sand can't fill and the machines can't drive into
    const r = this.d.river, t = this.c.terrain;
    if (!r) return;
    solidRect(t, this.c.wallTop, r.x0, r.z0, r.x1, r.z1, this.riverY() - 0.02);
  }

  /** the toy river's water level, a little under the lower bank (fixed the first time it's asked for) */
  private riverY() {
    const r = this.d.river, t = this.c.terrain;
    if (r && isNaN(this.riverAt)) this.riverAt = Math.min(t.heightAt(r.x0, (r.z0 + r.z1) / 2), t.heightAt(r.x1, (r.z0 + r.z1) / 2)) - 0.13;
    return this.riverAt;
  }

  /** how high the sleeping dragon reaches at (x, z), spikes and all (-9 off him): touch that and he wakes up */
  private dragonTop(x: number, z: number) {
    const r = this.d.river!, top = SleepyDragon.top(x - (r.x0 + r.x1) / 2, z - (r.z0 + r.z1) / 2, 0.15);
    return top < -1 ? -9 : this.riverY() + 0.02 + top;
  }

  visuals(g: THREE.Group) {
    const r = this.d.river, t = this.c.terrain;
    if (r) {
      const y = this.riverY();
      const water = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0, 0.04, r.z1 - r.z0), new THREE.MeshStandardMaterial({ color: 0x3f8fe0, roughness: 0.1, metalness: 0.1 }));
      water.position.set((r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2); water.receiveShadow = true; g.add(water);
      // wavy white lines on the toy river
      for (let k = 0; k < 6; k++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry((r.x1 - r.x0) * 0.25, 0.005, 0.03), new THREE.MeshBasicMaterial({ color: 0xe8f4ff }));
        s.position.set(r.x0 + (r.x1 - r.x0) * (0.2 + (k % 3) * 0.3), y + 0.025, r.z0 + (r.z1 - r.z0) * ((k + 0.5) / 6)); g.add(s);
      }
      if (this.d.dragon) { this.dragonProp = new SleepyDragon(); this.dragonProp.g.position.set((r.x0 + r.x1) / 2, y + 0.02, (r.z0 + r.z1) / 2); g.add(this.dragonProp.g); }
    }
    if (this.d.path) {
      // chalk dashes along the car's way to the flag, laid on the sand as it starts (the ditch's dip shows in it)
      const [sx, sz] = this.d.start, f = this.d.finish, ex = (f.x0 + f.x1) / 2, ez = (f.z0 + f.z1) / 2;
      const L = Math.hypot(ex - sx, ez - sz), chalk = new THREE.MeshBasicMaterial({ color: 0xfffbf0, transparent: true, opacity: 0.8 });
      for (let s = 0.6; s < L - 0.3; s += 0.32) {
        const x = sx + (ex - sx) * s / L, z = sz + (ez - sz) * s / L;
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.006, 0.16), chalk);
        dash.position.set(x, t.heightAt(x, z) + 0.006, z); dash.rotation.y = Math.atan2(ex - sx, ez - sz); g.add(dash);
      }
    }
    if (this.d.garage && this.d.look === 'ball') { this.alley = new Alley(this.c, this.d.finish, this.garageWalls()); g.add(this.alley.g); g.add(this.body); return; }
    if (this.d.garage) { this.garageVisuals(g); g.add(this.body); return; }
    // the finish: a chequered flag on a post at the far side of the zone
    const f = this.d.finish, fx = (f.x0 + f.x1) / 2, fz = (f.z0 + f.z1) / 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8, 6), toyMat(0xf4f4f0)); post.position.set(f.x1, t.heightAt(f.x1, fz) + 0.4, fz); g.add(post);
    const cv = document.createElement('canvas'); cv.width = cv.height = 8;
    const cx = cv.getContext('2d')!; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { cx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; cx.fillRect(i * 2, j * 2, 2, 2); }
    const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.22), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    flag.position.set(f.x1, t.heightAt(f.x1, fz) + 0.68, fz + 0.16); flag.rotation.y = Math.PI / 2; g.add(flag);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, f.z1 - f.z0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    tape.position.set(f.x0, t.heightAt(f.x0, fz) + 0.02, fz); g.add(tape);
    void fx;
    if (this.d.dragon) {
      // the knight who's been waiting for the monster truck, by the flag, watching the jump
      this.knight = new ToyKnight();
      const kx = f.x1 - 0.3, kz = fz + 0.7;
      this.knight.g.position.set(kx, t.heightAt(kx, kz), kz); this.knight.g.rotation.y = -Math.PI / 2 + 0.5; this.knight.g.scale.setScalar(1.35); g.add(this.knight.g);
    }
    g.add(this.body);
  }

  /** a toy garage: cream walls, a red canopy over the back, and a chequered banner across the open door */
  private garageVisuals(g: THREE.Group) {
    const f = this.d.finish, t = this.c.terrain, { top, walls } = this.garageWalls();
    const cream = toyMat(0xf4e4c1, 0.7), red = toyMat(0xd8342c, 0.45), post = toyMat(0xf4f4f0, 0.5);
    for (const [a, b, c, d] of walls) {
      const base = Math.min(t.heightAt(a, b), t.heightAt(c, d)) - 0.05;
      const w = new THREE.Mesh(new THREE.BoxGeometry(c - a, top - base, d - b), cream);
      w.position.set((a + c) / 2, (top + base) / 2, (b + d) / 2); w.castShadow = w.receiveShadow = true; g.add(w);
    }
    // no roof (you'd never see him roll in): a tall back wall with a red gable, like the front of a toy garage,
    // and red trim along the side walls
    const cz = (f.z0 + f.z1) / 2, back = f.x1 + 0.04, len = f.z1 - f.z0 + 0.16;
    const gableBase = t.heightAt(back, cz) - 0.05, gableTop = top + 0.3;
    const facade = new THREE.Mesh(new THREE.BoxGeometry(0.08, gableTop - gableBase, len), cream);
    facade.position.set(back, (gableTop + gableBase) / 2, cz); facade.castShadow = true; g.add(facade);
    const tri = new THREE.Shape([new THREE.Vector2(-len / 2, 0), new THREE.Vector2(len / 2, 0), new THREE.Vector2(0, len * 0.32)]);
    const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.08, bevelEnabled: false }), red);
    gable.rotation.y = Math.PI / 2; gable.position.set(back - 0.04, gableTop, cz); gable.castShadow = true; g.add(gable);
    for (const [a, b, c, d] of walls.slice(0, 2)) { const trim = new THREE.Mesh(new THREE.BoxGeometry(c - a + 0.02, 0.04, d - b + 0.02), red); trim.position.set((a + c) / 2, top + 0.02, (b + d) / 2); g.add(trim); }
    // the door: two posts and a chequered banner, which is the finish line
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 4;
    const cx = cv.getContext('2d')!; for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { cx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; cx.fillRect(i * 2, j * 2, 2, 2); }
    const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter;
    const dx = f.x0 + 0.1;
    for (const z of [f.z0 - 0.04, f.z1 + 0.04]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, top - t.heightAt(dx, z) + 0.25, 6), post); p.position.set(dx, (top + t.heightAt(dx, z) + 0.25) / 2, z); p.castShadow = true; g.add(p); }
    const chequer = new THREE.MeshBasicMaterial({ map: tex });   // on the banner's two broad faces (+x and -x)
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, f.z1 - f.z0 + 0.1), [chequer, chequer, post, post, post, post]);
    banner.position.set(dx, top + 0.18, cz); g.add(banner);
  }

  private floor(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }

  /** the props' own life (breathing, blinking, wobbling antennae), every frame, building or running */
  private animate(dt: number) {
    this.clock += dt;
    this.dragonProp?.update(dt, this.wake >= 0 ? 'wake' : this.beat >= 0 ? 'snore' : 'sleep', this.wake >= 0 ? this.wake : this.beat, this.c);
    this.knight?.update(this.clock, this.wake >= 0 ? 'hide' : this.beat >= 0 ? 'cheer' : 'idle');
    // the beds: the dragon snoring away (louder once he's rolled over; not at all once he's awake), the saucer's hum
    if (this.d.dragon && this.wake < 0) this.c.sound.loop('snore', this.beat >= 0 ? 0.9 : 0.35);
    if (this.d.look === 'ball' && this.d.garage) this.c.sound.loop('ufohum', 0.3, 1 + (this.beat > 3 ? (this.beat - 3) * 0.5 : 0));
  }

  idle(dt = 0) {
    this.driver?.update(dt);
    this.animate(dt);
    if (this.alley) {
      this.alley.idle(this.clock, dt);
      // the pin deck sits back down on the sand as you dig about
      if ((this.relayT -= dt) <= 0) { this.relayT = 0.25; this.alley.relay(); }
      // "Meep meep! Can't knock us over!" every 9 s or so, then less often the longer the build goes on
      if ((this.chatT -= dt) <= 0) { this.chatT = 9 + 4 * Math.min(4, this.chatN++); this.c.sound.say('bleep', { prio: 1 }); }
    }
    const [x, z] = this.d.start;
    this.body.visible = true;
    this.body.position.set(x, this.floor(x, z), z);
    this.body.rotation.set(0, this.d.heading, 0);
    // wound up and trembling (a bowling ball just rocks a little, waiting to go)
    if (this.ball) this.ball.rotation.set(Math.sin(this.clock * 2.2) * 0.12, 0, 0);
    else this.body.position.y += Math.abs(Math.sin(performance.now() * 0.03)) * 0.01;
  }

  private reset() {
    this.beat = -1; this.wake = -1; this.failT = -1; this.show = 0;
    this.dragonProp?.reset(); this.alley?.reset(); this.alley?.relay();
  }

  start() {
    const [x, z] = this.d.start;
    this.yaw = this.d.heading; this.p.set(x, this.floor(x, z), z);
    this.v.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(this.d.speed);
    this.air = false; this.t = 0; this.slow = 0; this.flip = 0; this.crashed = false; this.pitT = 0; this.bonk = ''; this.airT = 0; this.whee = false;
    this.reset();
    this.driver?.pose();
  }

  update(dt: number): ToyStatus {
    this.t += dt;
    this.driver?.update(dt);
    this.animate(dt);
    // the battery car toots as it sets off (once "let's see" is said)
    if (!this.d.river && !this.ball && this.t >= 1.3 && this.t - dt < 1.3 && !this.crashed && !this.bonk && !this.pitT) this.c.sound.go();
    if (this.failT >= 0) {
      // gutter ball: the aliens bounce about laughing, then it's a fail
      this.failT += dt; this.alley?.laugh(this.failT);
      return this.failT > 1.1 ? 'fail' : 'running';
    }
    if (this.crashed) {
      this.flip += dt;
      if (this.wake >= 0) {
        // he flicks it right back over the bank with his tail, end over end (THWACK! wheee-ooo)
        this.wake += dt;
        if (this.wake >= 0.12 && this.wake - dt < 0.12) this.c.sound.fx('thwack', { gain: 0.8 });
        const u = Math.min(1, this.flip / 1.0), x = this.toss.x - 1.5 * u, land = this.floor(x, this.toss.z);
        // (it turns about its middle, so it lands on its roof rather than in the sand)
        const turn = -3 * Math.PI * (1 - (1 - u) * (1 - u));
        this.body.position.set(x, this.toss.y + (land - this.toss.y) * u + 1.1 * Math.sin(Math.PI * u) + 0.245 * (1 - Math.cos(turn)), this.toss.z);
        this.body.rotation.set(turn, this.yaw, 0, 'YXZ');
        if (u >= 1 && this.flip - dt < 1.0) { this.c.sound.hit(0.05); this.c.sound.fx('crash', { gain: 0.6 }); this.c.fx.dust(x, land, this.toss.z, 12, 0.8); this.c.shake(0.08); }
        // the knight, hiding behind his shield, teeth chattering (once the roar's over)
        if (this.wake >= 1.65 && this.wake - dt < 1.65) this.c.sound.say('chatter');
        this.focus.set(this.toss.x - 0.4, this.toss.y, this.toss.z);
        return this.flip > 1.8 ? 'fail' : 'running';
      }
      // tumble a moment so you see it go over, then call it
      this.body.rotation.z += dt * 9; this.body.position.y += (0.25 - this.flip) * dt * 2;
      if (this.alley) this.alley.laugh(this.flip);
      return this.flip > 1.1 ? 'fail' : 'running';
    }
    const won = this.beat >= 0;
    // (made it, or bonked into something: the monster truck brakes to a stop; the ball rolls on into the pins)
    if ((won || this.bonk) && !this.ball) { const k = Math.exp(-dt * 4); this.v.x *= k; this.v.z *= k; }
    else if (won) {
      // (and a ball that only just got in keeps rolling on into the pins: it's a strike, so it has to look like one)
      const f = this.d.finish, ax = f.x0 + 0.9 - this.p.x, az = (f.z0 + f.z1) / 2 - this.p.z, L = Math.hypot(ax, az);
      if (this.beat < 0.8 && L > 0.2) {
        // (it curves in toward the middle of the pins, at a good roll, so it ploughs right through them)
        const s0 = Math.hypot(this.v.x, this.v.z), sp = Math.min(2.5, Math.max(1.2, s0)), u = Math.min(1, dt * 6);
        const dx = (s0 > 0.01 ? this.v.x / s0 : 0) * (1 - u) + ax / L * u, dz = (s0 > 0.01 ? this.v.z / s0 : 0) * (1 - u) + az / L * u, dl = Math.hypot(dx, dz) || 1;
        this.v.x = dx / dl * sp; this.v.z = dz / dl * sp; this.yaw = Math.atan2(this.v.x, this.v.z);
      }
      // (then it slows to a stop in among them, rather than rolling back out of the alley under the STRIKE!)
      if (this.beat >= 0.8) { const k = Math.exp(-dt * (this.v.x * ax + this.v.z * az < 0 ? 8 : 3)); this.v.x *= k; this.v.z *= k; }
    }
    const SUB = 6, h = dt / SUB, n = new THREE.Vector3();
    for (let s = 0; s < SUB; s++) {
      this.v.y -= G * h;
      const ox = this.p.x, oz = this.p.z, oy = this.p.y;
      this.p.addScaledVector(this.v, h);
      // walls and sticks: anything solid much taller than the wheels it bounces off, one way at a time (so it
      // slides along a wall it meets at a slant), instead of climbing up onto it
      const hit = this.wallAt(this.p.x, this.p.z, oy);
      if (hit >= 0) {
        const hx = this.wallAt(this.p.x, oz, oy) >= 0, hz = this.wallAt(ox, this.p.z, oy) >= 0;
        if (hx || !hz) this.v.x *= -BOUNCE;
        if (hz || !hx) this.v.z *= -BOUNCE;
        this.p.x = ox; this.p.z = oz;
        if (Math.hypot(this.v.x, this.v.z) > 0.2) this.c.sound.hit(0.03);
        // (a monster truck or a toy car that drives into a popsicle stick has had it: it hops back off it and
        // stops, rather than rolling all the way home. A bowling ball just bounces off: sticks make good bumpers)
        if (!won && !this.ball && !this.bonk && Math.abs(this.c.wallTop[hit] - STICK_H) < 1e-3) {
          this.bonk = 'stick'; this.v.x *= 0.3; this.v.z *= 0.3; this.v.y = Math.max(this.v.y, 1.2);
          // (the sheet moves BONK to "bump", which wasn't recorded: it keeps its boing)
          this.c.sound.say('boing'); this.c.fx.dust(this.p.x, this.p.y + 0.1, this.p.z, 8, 0.7); this.c.shake(0.06);
        }
      }
      const g = this.floor(this.p.x, this.p.z);
      if (this.p.y <= g) {
        this.normal(this.p.x, this.p.z, n);
        const vn = this.v.dot(n);
        // landing: hit the ground too hard (or nose-first into a slope) and it goes over
        if (this.air && vn < -4.0 && !won) { this.crash(this.inRiver() ? this.d.text?.splash ?? 'SPLASH!<small>Straight into the river</small>' : 'CRASH!<small>Too hard a landing. Give it a slope to land on</small>'); return 'running'; }
        if (this.air && -vn > 0.8) { this.c.sound.hit(Math.min(0.04, vn * vn * 0.003)); this.c.fx.dust(this.p.x, g, this.p.z, 5, 0.6); }
        this.p.y = g;
        if (vn < 0) this.v.addScaledVector(n, -vn);
        this.air = false;
        // tyres: it goes where it's pointing (sideways slip dies fast), and turns to follow where it's going
        const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        fwd.addScaledVector(n, -fwd.dot(n)).normalize();
        const along = this.v.dot(fwd);
        const lat = this.v.clone().addScaledVector(fwd, -along);
        lat.multiplyScalar(Math.exp(-GRIP * h));
        let sp = Math.max(0, Math.abs(along) - ROLL * G * h) * Math.sign(along);
        // a battery car keeps driving at its speed, lumps and all (till it bonks into something); a pull-back one just coasts
        if (this.d.motor && !this.bonk) sp += (this.d.speed - sp) * Math.min(1, h * 4);
        this.v.copy(fwd.multiplyScalar(sp)).add(lat);
        const hv = Math.hypot(this.v.x, this.v.z);
        // (a battery car's wheels are set straight: it keeps to its line however the lumps nudge it)
        if (hv > 0.3 && along > 0 && !this.d.motor) {
          let want = Math.atan2(this.v.x, this.v.z) - this.yaw;
          while (want > Math.PI) want -= 2 * Math.PI; while (want < -Math.PI) want += 2 * Math.PI;
          this.yaw += want * Math.min(1, h * 8);
        }
      } else if (this.p.y > g + 0.04) this.air = true;
      // over the top of the frame and out
      const i = Math.round(this.c.terrain.gi(this.p.x)), j = Math.round(this.c.terrain.gi(this.p.z));
      if (!this.c.terrain.inBounds(i, j)) {
        if (won) { this.p.addScaledVector(this.v, -h); this.v.set(0, 0, 0); continue; }
        this.crash(this.d.text?.out ?? 'OUT OF THE SANDBOX!'); return 'running';
      }
      // the dragon: so much as a wheel on his back spikes and he wakes up
      if (!won && this.d.dragon && this.inRiver() && this.p.y < this.dragonTop(this.p.x, this.p.z)) { this.crash(this.d.text?.splash ?? 'SPLASH!'); return 'running'; }
    }
    // the jump truck drives into a machine you left parked in its way: bonk, and it stops dead
    if (!won && this.d.river && !this.bonk && this.parkedIn()) {
      this.bonk = 'machine'; this.v.x *= -0.1; this.v.z *= -0.1;
      this.c.sound.hit(0.05); this.c.sound.say('boing'); this.c.fx.dust(this.p.x, this.p.y + 0.15, this.p.z, 10, 0.8); this.c.shake(0.06);
    }
    if (!won && this.inRiver() && !this.air && this.p.y < this.floor(this.p.x, this.p.z) + 0.02) { this.crash(this.d.text?.splash ?? 'SPLASH!<small>It fell in the river. Higher ramp, or more run-up?</small>'); return 'running'; }
    const pit = this.d.pit;
    if (pit && !won && (this.pitT > 0 || (!this.air && this.p.x >= pit.x0 && this.p.x <= pit.x1 && this.p.z >= pit.z0 && this.p.z <= pit.z1 && this.p.y < pit.floor))) {
      // down in the ditch: the wheels bog in (spinning, "nnnngghh"), a moment to see it, then it's stuck
      if (this.pitT === 0) { this.c.sound.hit(0.03); this.c.fx.dust(this.p.x, this.p.y, this.p.z, 8, 0.8); }
      this.pitT += dt; this.v.multiplyScalar(Math.exp(-dt * 12));
      this.c.sound.loop('struggle', 0.65, 1.15);
      this.body.position.copy(this.p); this.focus.copy(this.p);
      if (this.pitT > 0.7) { this.failMsg = this.d.text?.stuck ?? 'STUCK!'; return 'fail'; }
      return 'running';
    }
    // pose: sit on the ground's slope, or nose along the jump in the air
    this.body.position.copy(this.p);
    const pitch = this.air ? -Math.atan2(this.v.y, Math.hypot(this.v.x, this.v.z)) : -this.slope();
    this.body.rotation.set(pitch, this.yaw, 0, 'YXZ');
    // (just for the look: coming down short, it bumps over his back rather than through him)
    if (this.dragonProp && this.inRiver()) this.body.position.y = Math.max(this.p.y, this.dragonProp.backTop(this.p.x, this.p.z));
    const sp = Math.hypot(this.v.x, this.v.z);
    for (const w of this.wheels) w.rotation.x += sp * dt / this.spinR;
    this.c.sound.roll(this.air ? 0 : Math.min(300, sp * 80));
    this.rollSound(sp, dt, won);
    this.focus.copy(this.p);
    if (won) {
      // the show after it gets there: the dragon rolls over in his sleep; the ball scatters the alien skittles
      this.beat += dt;
      if (this.alley) this.alley.strike(dt, this.beat, this.p, this.v, this.focus);
      // the knight hops about whispering "(huzzah!)", over the tail of the "shhh"
      if (this.d.dragon && this.beat >= 1.2 && this.beat - dt < 1.2) this.c.sound.say('huzzah', { prio: 6.5 });
      // (the camera drifts back to take in the dragon rolling over, the knight and the truck together)
      if (this.dragonProp) { const dp = this.dragonProp.g.position; this.focus.lerp(new THREE.Vector3((this.p.x + dp.x) / 2, this.p.y, dp.z + 1.0), ease(this.beat / 0.9) * 0.8); }
      return this.beat > this.show ? 'win' : 'running';
    }
    const f = this.d.finish;
    if (!this.air && this.p.x >= f.x0 && this.p.x <= f.x1 && this.p.z >= f.z0 && this.p.z <= f.z1) {
      this.winMsg = this.d.text?.win ?? 'Monster truck JUMP!';
      this.show = this.d.dragon ? SHOW.dragon : this.d.look === 'ball' ? SHOW.ball : 0;
      if (this.d.look !== 'ball') this.c.fx.confetti(this.p.x, this.p.y + 0.4, this.p.z, 120);
      this.driver?.play('cheer');
      if (this.d.dragon) this.c.sound.say('shh', { prio: 6 });   // (cutting off the "wheee")
      if (!this.show) return 'win';
      this.beat = 0; return 'running';
    }
    this.slow = sp < 0.15 && !this.air ? this.slow + dt : 0;
    // (stopped against the sandbox's frame: it went the wrong way, rather than running out of downhill)
    const edge = Math.max(Math.abs(this.p.x), Math.abs(this.p.z)) > HALF - 0.6;
    if (this.slow > 0.8) return this.lose(this.bonk === 'stick' ? BONK : this.bonk === 'machine' ? PARKED : edge && this.d.text?.out ? this.d.text.out : this.d.text?.slow ?? 'UH OH!<small>It ran out of go. Less uphill, or a smoother run</small>');
    if (this.t > 20) return this.lose('UH OH!');
    return 'running';
  }

  /** it stopped short: a bowling ball gets laughed at for a moment first ("Hee-hee-hee! Nyah nyah!") */
  private lose(msg: string): ToyStatus {
    this.failMsg = msg;
    if (this.d.look !== 'ball') return 'fail';
    this.failT = 0; this.c.sound.say('heehee'); return 'running';
  }

  /** its rolling sound, every frame it's going: the toy car's whine, the monster truck's brrrm (and "wheee!" when it
   *  flies), the bowling ball's rumble; each louder and higher the faster it goes */
  private rollSound(sp: number, dt: number, won: boolean) {
    this.airT = this.air ? this.airT + dt : 0;
    if (this.ball) { this.c.sound.loop('ballroll', this.air ? 0 : Math.min(1, sp / 2) * 0.7, 0.8 + 0.3 * Math.min(1, sp / 2.5)); return; }
    if (!this.d.river) { this.c.sound.loop('carloop', Math.min(1, sp / 1.2) * 0.55, 0.85 + 0.3 * Math.min(1, sp / 1.6)); return; }
    // (in the air its wheels spin free, a little higher)
    this.c.sound.loop('truckloop', (0.25 + 0.45 * Math.min(1, sp / 4)) * Math.min(1, sp / 0.3), 0.8 + 0.35 * Math.min(1, sp / 5) + (this.air ? 0.1 : 0));
    if (!won && !this.whee && this.airT > 0.2) { this.whee = true; this.c.sound.say('wheee'); }
  }

  private crash(msg: string) {
    this.crashed = true; this.flip = 0; this.failMsg = msg;
    this.driver?.play('facepalm');
    this.c.sound.hit(0.05); this.c.fx.dust(this.p.x, this.p.y, this.p.z, 10, 1);
    if (this.inRiver()) {
      this.c.fx.splash(this.p.x, this.p.y, this.p.z, 20, 0, 0, 1.4); this.c.sound.splash(0.8);
      if (this.d.dragon) {
        // right on top of the dragon: he wakes up with a ROAR and flicks it back where it came from
        this.wake = 0; this.toss.set(this.p.x, Math.max(this.p.y + 0.2, this.dragonProp?.backTop(this.p.x, this.p.z) ?? 0), this.p.z);
        this.c.sound.say('roar', { prio: 6 }); this.c.shake(0.25);   // (over a "wheee")
      }
    } else {
      // KRRR-RUNCH (and a ball off the wrong way gets laughed at by the skittles)
      this.c.sound.fx('crash');
      if (this.ball) this.c.sound.say('heehee');
    }
  }
  /** the solid cell at (x, z) if it's a wall that stands more than a step above y (-1 if not) */
  private wallAt(x: number, z: number, y: number) {
    const t = this.c.terrain, i = Math.round(t.gi(x)), j = Math.round(t.gi(z));
    if (!t.inBounds(i, j)) return -1;
    const k = t.idx(i, j); return t.solid[k] && this.c.wallTop[k] > y + STEP ? k : -1;
  }
  /** is it running into one of your machines (low enough to hit it, not flying over the top)? */
  private parkedIn() {
    // (the toy dozer's footprint: from 0.5 behind its middle to the blade 0.7 ahead, 0.42 either side; plus the truck's own size)
    for (const m of this.c.machines?.() ?? []) {
      const dx = this.p.x - m.x, dz = this.p.z - m.z, s = Math.sin(m.heading ?? 0), c = Math.cos(m.heading ?? 0);
      const f = dx * s + dz * c, l = dx * c - dz * s;
      if (f > -0.78 && f < 0.98 && Math.abs(l) < 0.68 && this.p.y < this.floor(m.x, m.z) + 0.35) return true;
    }
    return false;
  }
  private inRiver() { const r = this.d.river; return !!r && this.p.x >= r.x0 && this.p.x <= r.x1 && this.p.z >= r.z0 && this.p.z <= r.z1; }
  private normal(x: number, z: number, out: THREE.Vector3) {
    // ground slope under the wheels; a sample that falls off an edge (the riverbank, a drop) is ignored, so
    // the lip of a ramp still reads as the ramp and not as a cliff
    // (the jump truck feels the ground over its wheelbase, so a lip one cell high isn't a launch ramp)
    const e = this.d.river ? 0.25 : 0.1, c = this.floor(x, z);
    const pair = (a: number, b: number) => { if (a < c - 0.12) a = 2 * c - b; if (b < c - 0.12) b = 2 * c - a; return (a - b) / (2 * e); };
    const hx = pair(this.floor(x + e, z), this.floor(x - e, z)), hz = pair(this.floor(x, z + e), this.floor(x, z - e));
    return out.set(-hx, 1, -hz).normalize();
  }
  private slope() {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), e = 0.2;
    return Math.atan2(this.floor(this.p.x + fx * e, this.p.z + fz * e) - this.floor(this.p.x - fx * e, this.p.z - fz * e), 2 * e);
  }

  stop() { this.crashed = false; this.driver?.pose(); this.reset(); this.chatN = 0; this.chatT = 9; }
  trace() { return `v=(${this.v.x.toFixed(2)},${this.v.y.toFixed(2)}) air=${this.air} yaw=${this.yaw.toFixed(2)}`; }
}

// ---------------------------------------------------------------------------------------------------------------
// DON'T WAKE THE DRAGON: the dragon asleep in the river, and the knight at the flag

const ease = (u: number) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
/** how high he reaches, as a share of his body's radius: 0.8 is the top of his back, 1.4 the tips of his spikes */
const DRAGON_K = 1.4;
const mesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
};

/** a canvas drawing as a texture, in the right colours */
const canvasTex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };

/** a "Z" for the snoring (a sprite, so it always faces you) */
function zSprite() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const x = cv.getContext('2d')!; x.font = 'bold 52px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineJoin = 'round'; x.lineWidth = 9; x.strokeStyle = '#3a6fd8'; x.strokeText('Z', 32, 34); x.fillStyle = '#ffffff'; x.fillText('Z', 32, 34);
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(cv), transparent: true, depthWrite: false }));
}

/** a long green toy dragon asleep along the river (his length runs along z), with orange back spikes, folded purple
 *  wings and a curly tail; his big head rests at the +z end, the end nearest you, breathing in and out */
class SleepyDragon {
  readonly g = new THREE.Group();
  private torso = new THREE.Group();
  private neck: THREE.Mesh[] = [];
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private tail = new THREE.Group();
  private foot = new THREE.Group();
  private lids: THREE.Object3D[] = [];
  private pupils: THREE.Mesh[] = [];
  private brows: THREE.Mesh[] = [];
  private zzz: THREE.Sprite[] = [];
  private bubble: THREE.Mesh;
  private restHead = new THREE.Vector3(-0.14, 0.0, 2.42);
  private neckEnd = new THREE.Vector3();
  private clock = 0;
  private puffed = 0;
  /** the middle of his body at s (0 the neck, 1 the tail), in his own space */
  static path(s: number) { return new THREE.Vector3(0.12 * Math.sin(s * Math.PI * 1.6 + 0.4), 0, 2.0 - s * 4.2); }
  /** which way his head faces as he sleeps: toward you (he turns to glare at the truck when he wakes) */
  static YAW = 0.35;
  static rad(s: number) { return 0.07 + 0.18 * Math.sin(Math.PI * (0.18 + 0.82 * s)); }

  constructor() {
    const green = plastic(0x46b84a, 0.42), spike = plastic(0xff9a1f, 0.4), wing = new THREE.MeshStandardMaterial({ color: 0x9a63e8, roughness: 0.5, side: THREE.DoubleSide });
    const cream = plastic(0xfff0c8, 0.4), ink = plastic(0x141418, 0.2), white = plastic(0xffffff, 0.3), pink = plastic(0xe86a8a, 0.5);
    const path = SleepyDragon.path, rad = SleepyDragon.rad;
    this.g.add(this.torso);
    // the body: one smooth tube, fattest at the chest, tapering to the tail, a bit squashed (he's lying down)
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => path(i / 8)));
    const SEG = 56, RS = 14, geo = new THREE.TubeGeometry(curve, SEG, 1, RS, false);
    const pos = geo.attributes.position as THREE.BufferAttribute, P = new THREE.Vector3(), C = new THREE.Vector3();
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG, r = rad(s); curve.getPointAt(s, C);
      for (let j = 0; j <= RS; j++) { const k = i * (RS + 1) + j; P.fromBufferAttribute(pos, k).sub(C); pos.setXYZ(k, C.x + P.x * r, C.y + P.y * r * 0.8, C.z + P.z * r); }
    }
    geo.computeVertexNormals();
    mesh(this.torso, geo, green);
    // a row of spikes down his back, leaning toward the tail
    for (let s = 0.08; s < 0.95; s += 0.065) {
      const r = rad(s), p = curve.getPointAt(s);
      mesh(this.torso, new THREE.ConeGeometry(r * 0.42, r * 0.85, 8), spike, p.x, r * 1.0, p.z).rotation.x = -0.35;
    }
    // the tail, curling round at the -z end, with a spade on the tip (it lashes about when he wakes up)
    const end = path(1); this.tail.position.set(end.x, 0, end.z); this.g.add(this.tail);
    let a = 0; const tp = new THREE.Vector3();
    mesh(this.tail, new THREE.SphereGeometry(rad(1), 12, 8), green).scale.y = 0.8;
    for (let k = 0; k < 7; k++) {
      a += 0.42; tp.x += Math.sin(a) * 0.085; tp.z -= Math.cos(a) * 0.085;
      mesh(this.tail, new THREE.SphereGeometry(0.064 - k * 0.004, 12, 8), green, tp.x, 0.005, tp.z).scale.y = 0.85;
    }
    const spade = mesh(this.tail, new THREE.OctahedronGeometry(0.08, 0), spike, tp.x + Math.sin(a + 0.4) * 0.07, 0.03, tp.z - Math.cos(a + 0.4) * 0.07);
    spade.scale.set(1, 0.35, 1.3); spade.rotation.y = -a;
    // folded wings on his shoulders, and stubby legs at his sides
    for (const sx of [-1, 1]) {
      const p = path(0.27), j = new THREE.Group(); j.position.set(p.x + sx * 0.08, 0.17, p.z); j.rotation.z = sx * 0.5; this.torso.add(j);
      const sh = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.42, 0.1), new THREE.Vector2(0.33, 0.24), new THREE.Vector2(0.38, 0.38), new THREE.Vector2(0.18, 0.36), new THREE.Vector2(0.08, 0.6)]);
      const w = mesh(j, new THREE.ShapeGeometry(sh), wing); w.rotation.x = -Math.PI / 2; w.scale.x = sx;
    }
    for (const [s, sx] of [[0.22, -1], [0.22, 1], [0.7, -1], [0.7, 1]] as const) {
      const p = path(s), leg = s > 0.5 && sx < 0 ? this.foot : new THREE.Group();
      leg.position.set(p.x + sx * 0.2, 0.0, p.z); this.torso.add(leg);
      mesh(leg, new THREE.SphereGeometry(0.08, 12, 8), green, sx * 0.04, 0, 0).scale.set(1, 0.75, 1.3);
      for (const cz of [-0.04, 0, 0.04]) mesh(leg, new THREE.ConeGeometry(0.013, 0.035, 5), cream, sx * 0.11, -0.005, cz).rotation.z = -sx * Math.PI / 2;
    }
    this.neckEnd.copy(path(0));
    // the neck: two lumps from his body to his head, worked out each frame so they follow it up when he rears
    for (let k = 0; k < 2; k++) this.neck.push(mesh(this.g, new THREE.SphereGeometry(0.17 - k * 0.015, 16, 12), green));
    // the head, big like a toy's, turned toward you: snout, horns, closed eyes, two fangs over his lip
    this.head.scale.setScalar(1.6); this.g.add(this.head);
    const H = this.head;
    mesh(H, new THREE.SphereGeometry(0.15, 20, 16), green, 0, 0.11, -0.02).scale.set(1.05, 0.85, 1);
    mesh(H, new RoundedBoxGeometry(0.2, 0.1, 0.22, 2, 0.04), green, 0, 0.08, 0.14);
    for (const sx of [-1, 1]) {
      mesh(H, new THREE.SphereGeometry(0.014, 8, 6), ink, sx * 0.045, 0.125, 0.25);
      const fang = mesh(H, new THREE.ConeGeometry(0.014, 0.04, 6), white, sx * 0.07, 0.025, 0.22); fang.rotation.x = Math.PI;
      const horn = mesh(H, new THREE.ConeGeometry(0.028, 0.13, 8), cream, sx * 0.075, 0.23, -0.08); horn.rotation.set(-0.7, 0, -sx * 0.2);
      const frill = mesh(H, new THREE.ConeGeometry(0.03, 0.1, 4), spike, sx * 0.14, 0.12, -0.08); frill.rotation.set(-1.2, 0, -sx * 0.9);
      const e = new THREE.Group(); e.position.set(sx * 0.075, 0.16, 0.09); H.add(e);
      mesh(e, new THREE.SphereGeometry(0.042, 14, 10), white);
      this.pupils.push(mesh(e, new THREE.SphereGeometry(0.022, 10, 8), ink, sx * 0.004, 0.004, 0.032));
      // the sleepy lid: a green dome over the eye with a dark crease
      const lid = new THREE.Group(); e.add(lid);
      mesh(lid, new THREE.SphereGeometry(0.047, 14, 10), green);
      const crease = mesh(lid, new THREE.TorusGeometry(0.034, 0.009, 6, 14, Math.PI), ink, 0, -0.002, 0.041); crease.rotation.z = Math.PI;
      this.lids.push(lid);
      const brow = mesh(H, new THREE.BoxGeometry(0.07, 0.018, 0.03), green, sx * 0.075, 0.215, 0.085); brow.rotation.z = sx * 0.15; this.brows.push(brow);
    }
    this.jaw.position.set(0, 0.04, 0.03); H.add(this.jaw);
    mesh(this.jaw, new RoundedBoxGeometry(0.17, 0.05, 0.2, 2, 0.02), green, 0, -0.01, 0.11);
    mesh(this.jaw, new THREE.SphereGeometry(0.06, 10, 6), pink, 0, 0.012, 0.1).scale.set(1, 0.25, 1.4);
    // a snot bubble blowing in and out of one nostril (it pops when he wakes)
    this.bubble = mesh(H, new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color: 0xbfe8ff, roughness: 0.05, transparent: true, opacity: 0.55 }), 0.05, 0.13, 0.27);
    this.bubble.castShadow = false;
    // snoring Zzz drifting up off his snout
    for (let k = 0; k < 3; k++) { const z = zSprite(); this.zzz.push(z); this.g.add(z); }
    this.reset();
  }

  /** the top of his back under (x, z) in the world, or -9 off him */
  backTop(x: number, z: number) {
    const top = SleepyDragon.top(x - this.g.position.x, z - this.g.position.z, 0.08, 0.8);
    return top < -1 ? -9 : this.g.position.y + top;
  }
  /** how high he is at (lx, lz) in his own space, to the top of his back (k 0.8) or partway up his spikes (more);
   *  `margin` widens him a little either side; -9 off him (headless: the rules use it too) */
  static top(lx: number, lz: number, margin: number, k = DRAGON_K) {
    const s = (2.0 - lz) / 4.2;
    if (s < 0 || s > 1 || Math.abs(lx - SleepyDragon.path(s).x) > SleepyDragon.rad(s) + margin) return -9;
    return SleepyDragon.rad(s) * k;
  }

  reset() {
    this.clock = 0; this.puffed = 0;
    this.g.rotation.set(0, 0, 0); this.foot.rotation.set(0, 0, 0);
    this.head.position.copy(this.restHead); this.head.rotation.set(0, SleepyDragon.YAW, 0); this.jaw.rotation.x = 0;
    this.tail.rotation.set(0, 0, 0);
    for (const p of this.pupils) p.scale.setScalar(1);
    this.update(0, 'sleep', 0);
  }

  /** sleep: breathe and snore. snore: the win, he rolls over and snores louder. wake: the splash, u seconds ago */
  update(dt: number, mode: 'sleep' | 'snore' | 'wake', u: number, c?: ToyCtx) {
    this.clock += dt;
    const t = this.clock, breathe = Math.sin(t * 1.7);
    this.torso.scale.set(1 + 0.025 * breathe, 1 + 0.06 * breathe, 1);
    if (mode === 'wake') {
      // eyes snap open, he rears up roaring at the truck, his tail lashes about
      for (const l of this.lids) l.visible = false;
      this.bubble.visible = false;
      for (const p of this.pupils) p.scale.setScalar(u < 0.3 ? 1.6 : 1.1);
      this.brows.forEach((b, i) => { b.rotation.z = (i ? -1 : 1) * 0.45; b.position.y = 0.205; });
      const up = ease(u / 0.3), shake = Math.sin(u * 40) * 0.02 * up * (u < 1.2 ? 1 : 0);
      this.head.position.set(this.restHead.x - 0.05 * up + shake, this.restHead.y + 0.65 * up, this.restHead.z - 0.05 * up);
      this.head.rotation.set(-0.4 * up, SleepyDragon.YAW - 1.3 * up, 0); this.head.scale.setScalar(1.6 + 0.3 * up);
      this.jaw.rotation.x = u < 0.12 ? 0 : Math.min(0.8, (u - 0.12) * 5) * (u > 1.3 ? Math.max(0.15, 1 - (u - 1.3) * 3) : 1);
      this.tail.rotation.y = Math.sin(u * 16) * 0.7 * Math.max(0, 1 - u / 1.8);
      if (c && this.puffed < 3 && u > 0.2 + this.puffed * 0.35) {
        // puffs of smoke out of his nose
        this.puffed++;
        const w = this.head.localToWorld(new THREE.Vector3(0, 0.15, 0.27));
        c.fx.smoke(w.x, w.y, w.z, 0, 2); c.sound.fx('snort', { gain: 0.6 });
      }
    } else {
      for (const l of this.lids) l.visible = true;
      this.bubble.visible = true;
      this.brows.forEach((b, i) => { b.rotation.z = (i ? 1 : -1) * 0.15; b.position.y = 0.215; });
      const roll = mode === 'snore' ? ease(u / 0.8) : 0;
      // the win: he rolls over in his sleep, sticks a foot in the air, and his head flops the other way
      this.g.rotation.z = -0.65 * roll; this.foot.rotation.z = -1.6 * roll; this.foot.position.y = 0.12 * roll;
      this.head.position.set(this.restHead.x - 0.06 * roll, this.restHead.y + breathe * 0.01 + roll * 0.06, this.restHead.z);
      this.head.rotation.set(0.06 * breathe, SleepyDragon.YAW + 0.3 * roll, 0.45 * roll); this.head.scale.setScalar(1.6);
      this.jaw.rotation.x = roll * (0.12 + 0.08 * breathe);
      const b = 0.008 + Math.max(0, breathe) * (0.04 + 0.03 * roll);
      this.bubble.scale.setScalar(b); this.bubble.position.z = 0.27 + b * 0.8;
    }
    // the neck follows the head
    const hp = this.head.position;
    this.neck.forEach((m, k) => { const f = (k + 1) / 3; m.position.set(this.neckEnd.x + (hp.x - this.neckEnd.x) * f, (hp.y + 0.14) * f, this.neckEnd.z + (hp.z - 0.1 - this.neckEnd.z) * f); });
    // Zzz: each rises off his snout, grows and fades, one after another (bigger and quicker when he snores)
    const loud = mode === 'snore' ? 1 : 0;
    this.zzz.forEach((z, k) => {
      z.visible = mode !== 'wake';
      const ph = ((t * (0.4 + 0.35 * loud) + k / 3) % 1);
      z.position.set(hp.x - 0.1 - ph * 0.35, hp.y + 0.5 + ph * (0.7 + 0.4 * loud), hp.z + 0.1 + ph * 0.1);
      const sc = (0.16 + ph * 0.26) * (1 + loud * 0.7); z.scale.set(sc, sc, sc);
      (z.material as THREE.SpriteMaterial).opacity = Math.min(1, ph * 5) * Math.min(1, (1 - ph) * 3);
    });
  }
}

/** a chunky toy knight: silver armour, a blue tunic with a gold cross, a red plume, sword and shield */
class ToyKnight {
  readonly g = new THREE.Group();
  private fig = new THREE.Group();
  private armR = new THREE.Group();
  private armL = new THREE.Group();
  private grip = new THREE.Group();
  private shield = new THREE.Group();
  constructor() {
    const steel = plastic(0xd2d8e0, 0.25, 0.6), blue = plastic(0x2f6fdd, 0.5), gold = plastic(0xffc928, 0.35), red = plastic(0xe0302a, 0.5), ink = plastic(0x22252b, 0.6);
    const F = this.fig; this.g.add(F);
    mesh(F, new THREE.CylinderGeometry(0.075, 0.085, 0.025, 16), plastic(0x3d8b3d, 0.6), 0, 0.012, 0);
    for (const sx of [-1, 1]) mesh(F, new RoundedBoxGeometry(0.05, 0.12, 0.06, 2, 0.015), steel, sx * 0.032, 0.085, 0);
    mesh(F, new RoundedBoxGeometry(0.13, 0.13, 0.085, 2, 0.025), steel, 0, 0.205, 0);
    mesh(F, new THREE.BoxGeometry(0.115, 0.15, 0.09), blue, 0, 0.19, 0.003);
    mesh(F, new THREE.BoxGeometry(0.018, 0.08, 0.004), gold, 0, 0.205, 0.05);
    mesh(F, new THREE.BoxGeometry(0.06, 0.018, 0.004), gold, 0, 0.22, 0.05);
    mesh(F, new THREE.BoxGeometry(0.135, 0.02, 0.095), ink, 0, 0.13, 0);
    // the helmet: a bucket with a dark slit for eyes, and a big red plume
    mesh(F, new THREE.CylinderGeometry(0.05, 0.052, 0.085, 16), steel, 0, 0.315, 0);
    mesh(F, new THREE.SphereGeometry(0.05, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), steel, 0, 0.357, 0);
    mesh(F, new THREE.BoxGeometry(0.07, 0.012, 0.02), ink, 0, 0.325, 0.044);
    const plume = mesh(F, new THREE.CapsuleGeometry(0.018, 0.09, 4, 8), red, 0, 0.42, -0.02); plume.rotation.x = -0.6;
    // arms: the sword arm (right, at -x) and the shield arm
    for (const [arm, sx] of [[this.armR, -1], [this.armL, 1]] as const) {
      arm.position.set(sx * 0.08, 0.255, 0); F.add(arm);
      mesh(arm, new THREE.CapsuleGeometry(0.02, 0.08, 4, 8), steel, 0, -0.05, 0);
    }
    this.grip.position.set(0, -0.1, 0); this.armR.add(this.grip);
    mesh(this.grip, new THREE.BoxGeometry(0.012, 0.2, 0.004), steel, 0, 0.12, 0);
    mesh(this.grip, new THREE.BoxGeometry(0.06, 0.012, 0.014), gold, 0, 0.02, 0);
    mesh(this.grip, new THREE.CylinderGeometry(0.008, 0.008, 0.04, 6), ink, 0, 0, 0);
    this.shield.position.set(0.02, -0.08, 0.03); this.armL.add(this.shield);
    mesh(this.shield, new THREE.CylinderGeometry(0.07, 0.07, 0.012, 20), red).rotation.x = Math.PI / 2;
    mesh(this.shield, new THREE.BoxGeometry(0.02, 0.1, 0.014), gold, 0, 0, 0.004);
    mesh(this.shield, new THREE.BoxGeometry(0.1, 0.02, 0.014), gold, 0, 0.01, 0.004);
    this.update(0, 'idle');
  }
  /** idle: on guard, sword up. cheer: hopping, waving the sword. hide: shaking behind his shield */
  update(t: number, mode: 'idle' | 'cheer' | 'hide') {
    const F = this.fig;
    if (mode === 'cheer') {
      F.position.y = Math.abs(Math.sin(t * 9)) * 0.07; F.rotation.z = 0;
      this.armR.rotation.x = -2.8 + Math.sin(t * 14) * 0.35; this.armL.rotation.x = -0.4;
    } else if (mode === 'hide') {
      F.position.y = 0; F.rotation.z = Math.sin(t * 45) * 0.04;
      this.armR.rotation.x = -0.2; this.armL.rotation.x = -1.35;
    } else {
      F.position.y = 0; F.rotation.z = 0;
      this.armR.rotation.x = -0.9 + Math.sin(t * 1.3) * 0.05; this.armL.rotation.x = -0.35;
    }
    // the sword stays upright in his hand (it droops when he's hiding); the shield faces front
    this.grip.rotation.x = -this.armR.rotation.x + (mode === 'hide' ? 2.2 : 0);
    this.shield.rotation.x = -this.armL.rotation.x;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// STRIKE! ALIEN BOWLING: the end of the alley (the garage's walls), ten alien skittles and their flying saucer

interface Pin {
  g: THREE.Group; head: THREE.Object3D; ant: THREE.Object3D[];
  home: THREE.Vector3; p: THREE.Vector3; v: THREE.Vector3; spin: number; yaw: number;
  state: 'up' | 'fly' | 'down' | 'hop' | 'gone'; from: THREE.Vector3; hop: number; duck: number;
}

class Alley {
  readonly g = new THREE.Group();
  private pins: Pin[] = [];
  private saucer: Ufo;
  private ufoAt = new THREE.Vector3();
  private banner: THREE.Sprite;
  private deck: THREE.Mesh;
  private deckAt: THREE.Vector3;
  private knocked = 0;
  private struck = -1;
  private eep = 0;
  private cz: number;

  constructor(private c: ToyCtx, private f: { x0: number; z0: number; x1: number; z1: number }, gw: { top: number; walls: [number, number, number, number][] }) {
    const t = c.terrain, { top, walls } = gw;
    this.cz = (f.z0 + f.z1) / 2;
    const purple = plastic(0x6b3fd0, 0.3), navy = plastic(0x1c1846, 0.7), neon = new THREE.MeshStandardMaterial({ color: 0x2a5a14, emissive: 0x7dff4a, emissiveIntensity: 1.1 });
    // the kickbacks either side of the pins, and the dark back wall of the pit (the garage's solid walls, restyled)
    walls.forEach(([a, b, c2, d], i) => {
      const base = Math.min(t.heightAt(a, b), t.heightAt(c2, d)) - 0.05;
      const w = mesh(this.g, new THREE.BoxGeometry(c2 - a, top - base, d - b), i < 2 ? purple : navy, (a + c2) / 2, (top + base) / 2, (b + d) / 2);
      const stripe = mesh(this.g, new THREE.BoxGeometry(c2 - a + 0.01, 0.025, d - b + 0.01), neon, (a + c2) / 2, top - 0.03, (b + d) / 2);
      stripe.castShadow = false; void w;
    });
    // the sign on the back wall, inside facing down the lane and outside facing you
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const x = cv.getContext('2d')!; x.fillStyle = '#1c1846'; x.fillRect(0, 0, 256, 64);
    x.fillStyle = '#fff59a'; for (let k = 0; k < 26; k++) x.fillRect((k * 97) % 256, (k * 53) % 64, 2, 2);
    x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 6; x.strokeStyle = '#2b6e10'; x.lineJoin = 'round';
    x.strokeText('ALIEN LANES', 128, 34); x.fillStyle = '#8dff5a'; x.fillText('ALIEN LANES', 128, 34);
    const back = walls[2], bh = 0.22, sign = new THREE.Mesh(new THREE.PlaneGeometry(f.z1 - f.z0, bh), new THREE.MeshBasicMaterial({ map: canvasTex(cv) }));
    sign.position.set(back[0] - 0.005, top - 0.06 - bh / 2, this.cz); sign.rotation.y = -Math.PI / 2; this.g.add(sign);
    const out = sign.clone(); out.position.x = back[2] + 0.005; out.rotation.y = Math.PI / 2; this.g.add(out);
    // the pin deck: a polished maple lane laid on the sand
    const dc = document.createElement('canvas'); dc.width = 64; dc.height = 128;
    const dx = dc.getContext('2d')!;
    for (let k = 0; k < 16; k++) { dx.fillStyle = k % 2 ? '#e9c88f' : '#dfb87a'; dx.fillRect(k * 4, 0, 4, 128); }
    const tex = canvasTex(dc);
    const L = f.x1 - f.x0 - 0.1, Wd = f.z1 - f.z0;
    const geo = new THREE.PlaneGeometry(Wd, L, 12, 10); geo.rotateX(-Math.PI / 2); geo.rotateY(Math.PI / 2);
    this.deck = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.25, metalness: 0.05 }));
    this.deckAt = new THREE.Vector3(f.x0 + 0.1 + L / 2, 0, this.cz); this.deck.position.copy(this.deckAt); this.deck.receiveShadow = true; this.g.add(this.deck);
    // ten skittles in a triangle, the head pin toward the open end
    const white = plastic(0xfbfbf6, 0.3), stripe = plastic(0xe02a3a, 0.4);
    const pinGeo = new THREE.LatheGeometry([[0, 0], [0.034, 0], [0.05, 0.035], [0.058, 0.085], [0.052, 0.13], [0.034, 0.17], [0.026, 0.2], [0.03, 0.225], [0.026, 0.24], [0, 0.245]].map(([a, b]) => new THREE.Vector2(a, b)), 16);
    const ring = new THREE.TorusGeometry(0.028, 0.006, 6, 16); ring.rotateX(Math.PI / 2);
    const hx = f.x0 + 0.35;
    for (let row = 0; row < 4; row++) for (let k = 0; k <= row; k++) {
      const g = new THREE.Group(); this.g.add(g);
      mesh(g, pinGeo, white);
      mesh(g, ring, stripe, 0, 0.185, 0); mesh(g, ring, stripe, 0, 0.2, 0);
      // a little green alien popping out of the top: just his head and antennae
      const al = alien(); al.g.children.filter(o => o !== al.head).forEach(o => al.g.remove(o));
      al.g.position.y = 0.245 - 0.12; al.g.rotation.y = -0.35; g.add(al.g);
      const home = new THREE.Vector3(hx + row * 0.2, 0, this.cz + (k - row / 2) * 0.22);
      this.pins.push({ g, head: al.head, ant: al.antennae, home, p: home.clone(), v: new THREE.Vector3(), spin: 0, yaw: 0, state: 'up', from: new THREE.Vector3(), hop: 0, duck: 0 });
    }
    // their flying saucer, hovering beside the alley (on the far side, so it never hides the pins) with its lights blinking
    this.saucer = ufo(); this.g.add(this.saucer.g);
    this.ufoAt.set((f.x0 + f.x1) / 2 + 0.1, top + 0.75, f.z0 - 0.75);
    // the STRIKE! banner
    const bc = document.createElement('canvas'); bc.width = 320; bc.height = 96;
    const bx = bc.getContext('2d')!; bx.font = 'bold 64px sans-serif'; bx.textAlign = 'center'; bx.textBaseline = 'middle'; bx.lineJoin = 'round';
    bx.lineWidth = 14; bx.strokeStyle = '#c0182c'; bx.strokeText('STRIKE!', 160, 50); bx.fillStyle = '#ffe23a'; bx.fillText('STRIKE!', 160, 50);
    this.banner = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(bc), transparent: true, depthWrite: false, depthTest: false }));
    this.banner.renderOrder = 10; this.g.add(this.banner);
    this.reset();
  }

  private ground(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }

  /** the deck and the standing pins sit back down on the sand */
  relay() {
    const pos = this.deck.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) pos.setY(k, this.c.terrain.heightAt(this.deckAt.x + pos.getX(k), this.deckAt.z + pos.getZ(k)) + 0.012);
    pos.needsUpdate = true; this.deck.geometry.computeVertexNormals(); this.deck.geometry.computeBoundingSphere();
    for (const p of this.pins) if (p.state === 'up') { p.p.y = this.ground(p.p.x, p.p.z) + 0.012; p.g.position.copy(p.p); }
  }

  reset() {
    this.knocked = 0; this.struck = -1; this.banner.visible = false;
    for (const p of this.pins) {
      p.state = 'up'; p.p.copy(p.home); p.p.y = this.ground(p.home.x, p.home.z) + 0.012; p.v.set(0, 0, 0); p.spin = 0; p.yaw = 0;
      p.g.position.copy(p.p); p.g.rotation.set(0, 0, 0); p.g.scale.setScalar(1); p.duck = 0; p.g.visible = true; p.head.position.y = 0.19; p.head.rotation.set(0, 0, 0);
    }
    this.saucer.beam.visible = false; this.saucer.hatch.rotation.x = -0.29;
    this.saucer.g.position.copy(this.ufoAt);
  }

  /** while you build: antennae wobble, heads look about, the saucer bobs and blinks. A machine coming through the
   *  alley: the skittles near it duck down into themselves with a squeak, and pop back up once it's gone */
  idle(t: number, dt = 0) {
    const ms = this.c.machines?.() ?? [];
    let ducked = 0;
    this.pins.forEach((p, i) => {
      if (p.state !== 'up') return;
      // (near its middle, or the blade out in front of it)
      const near = ms.some(m => { const fx = Math.sin(m.heading ?? 0) * 0.4, fz = Math.cos(m.heading ?? 0) * 0.4;
        return Math.hypot(m.x - p.p.x, m.z - p.p.z) < 0.5 || Math.hypot(m.x + fx - p.p.x, m.z + fz - p.p.z) < 0.45; });
      if (near && p.duck < 0.05 && this.eep <= 0) { this.c.sound.say('eep'); this.eep = 2; }
      const was = p.duck;
      p.duck += ((near ? 1 : 0) - p.duck) * Math.min(1, dt * 12);
      // popping back up once it's gone: "fwoop!"
      if (was > 0.5 && p.duck <= 0.5) this.c.sound.fx('fwip', { gain: 0.5, gap: 0.3 });   // (a few at once: not a burst)
      if (p.duck > 0.5) ducked++;
      p.g.scale.set(1 + 0.3 * p.duck, 1 - 0.7 * p.duck, 1 + 0.3 * p.duck);
      p.head.rotation.y = Math.sin(t * 0.9 + i * 1.7) * 0.5;
      p.ant.forEach((a, k) => { a.rotation.x = Math.sin(t * 5 + i + k) * 0.25; });
    });
    // (one squeak per visit, not one per frame)
    if (!ducked) this.eep -= dt;
    this.saucer.g.position.y = this.ufoAt.y + Math.sin(t * 1.6) * 0.03;
    this.saucer.g.rotation.y = Math.sin(t * 0.5) * 0.15;
    this.saucer.lights.forEach((l, k) => { (l.material as THREE.MeshStandardMaterial).emissiveIntensity = (Math.floor(t * 4) + k) % 4 === 0 ? 2 : 0.5; });
  }

  /** the gutter ball: the skittles bounce on the spot, laughing */
  laugh(u: number) {
    this.pins.forEach((p, i) => {
      if (p.state !== 'up') return;
      p.g.position.y = p.p.y + Math.abs(Math.sin(u * 11 + i * 0.7)) * 0.08;
      p.ant.forEach((a, k) => { a.rotation.z = (k ? 1 : -1) * (0.35 + Math.sin(u * 30 + i) * 0.4); });
    });
    this.idle(u * 2);
  }

  private knock(p: Pin, dx: number, dz: number, speed: number, i: number) {
    const L = Math.hypot(dx, dz) || 1, s = 0.9 + Math.min(2.5, speed) * 0.7, side = Math.sin(i * 12.9898) * 0.6;
    p.state = 'fly'; p.v.set(dx / L * s - dz / L * side, 1.4 + (i % 3) * 0.35, dz / L * s + dx / L * side);
    p.spin = (i % 2 ? 1 : -1) * (8 + (i % 4) * 2); p.yaw = Math.atan2(p.v.x, p.v.z);
    this.knocked++; this.c.sound.hit(0.025);
    // the first one: KRSSSH-clackety-clack! (and a squeak from the alien in it)
    if (this.knocked === 1) { this.c.sound.fx('pins'); this.c.sound.fx('eep'); this.c.shake(0.05); }
  }

  /** the win's show: the ball ploughs through the pins, STRIKE!, and the aliens hop back into their saucer */
  strike(dt: number, b: number, ball: THREE.Vector3, bv: THREE.Vector3, focus: THREE.Vector3) {
    const sp = Math.hypot(bv.x, bv.z), f = this.f;
    this.pins.forEach((p, i) => {
      if (p.state === 'up') {
        const dx = p.p.x - ball.x, dz = p.p.z - ball.z;
        if (Math.hypot(dx, dz) < 0.22) { this.knock(p, dx + bv.x * 0.15, dz + bv.z * 0.15, sp, i); bv.multiplyScalar(0.95); }
        else if (b > 1.1) this.knock(p, p.p.x - (f.x0 + 0.4), p.p.z - this.cz, 0.3, i);   // the last ones topple over from the shock
        else for (const q of this.pins) if (q.state === 'fly' && Math.hypot(q.p.x - p.p.x, q.p.z - p.p.z) < 0.17) { this.knock(p, p.p.x - q.p.x, p.p.z - q.p.z, Math.hypot(q.v.x, q.v.z) * 0.7, i); break; }
        p.ant.forEach((a, k) => { a.rotation.z = (k ? 1 : -1) * 0.35; });
      } else if (p.state === 'fly') {
        p.v.y -= 9.8 * dt; p.p.addScaledVector(p.v, dt);
        // the walls round the pit keep them in
        if (p.p.z < f.z0 + 0.06 || p.p.z > f.z1 - 0.06) { p.v.z *= -0.4; p.p.z = Math.min(f.z1 - 0.06, Math.max(f.z0 + 0.06, p.p.z)); }
        if (p.p.x > f.x1 - 0.06) { p.v.x *= -0.4; p.p.x = f.x1 - 0.06; }
        const gy = this.ground(p.p.x, p.p.z) + 0.03;
        p.g.rotation.set(p.g.rotation.x + p.spin * dt, p.yaw, 0, 'YXZ');
        if (p.p.y < gy) {
          p.p.y = gy;
          if (p.v.y < -1.2) { p.v.set(p.v.x * 0.5, -p.v.y * 0.3, p.v.z * 0.5); p.spin *= 0.5; this.c.sound.hit(0.01); }
          else { p.state = 'down'; p.v.set(0, 0, 0); this.c.sound.fx('boing', { gain: 0.45, gap: 0.45 }); }   // (its antennae boinging)
        }
        p.g.position.copy(p.p);
        // boing!
        p.ant.forEach((a, k) => { a.rotation.z = (k ? 1 : -1) * 0.35 + Math.sin(b * 40 + i + k) * 0.6; });
      } else if (p.state === 'down') {
        // lie flat on its side (to the nearest side), antennae still boinging
        const rx = p.g.rotation.x, flat = Math.round((rx - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
        p.g.rotation.set(rx + (flat - rx) * Math.min(1, dt * 12), p.yaw, 0, 'YXZ'); p.g.position.copy(p.p);
        p.ant.forEach((a, k) => { a.rotation.z = (k ? 1 : -1) * 0.35 + Math.sin(b * 30 + i + k) * 0.5 * Math.max(0, 1.8 - b); });
        if (b > 1.7 + i * 0.08) { p.state = 'hop'; p.hop = 0; p.from.copy(p.p); this.c.sound.hit(0.006); }
      } else if (p.state === 'hop') {
        // back on his feet and up, up into the saucer's beam
        p.hop += dt / 0.6; const u = Math.min(1, p.hop), to = this.saucer.g.position;
        p.g.position.set(p.from.x + (to.x - p.from.x) * u, p.from.y + (to.y + 0.1 - p.from.y) * u + Math.sin(Math.PI * u) * 0.5, p.from.z + (to.z - p.from.z) * u);
        p.g.rotation.set(p.g.rotation.x * Math.max(0, 1 - dt * 10), p.yaw + u * 6, 0, 'YXZ');
        p.g.scale.setScalar(u > 0.75 ? Math.max(0.05, 1 - (u - 0.75) * 4) : 1);
        if (u >= 1) { p.state = 'gone'; p.g.visible = false; this.c.sound.fx('fwip', { gain: 0.6, gap: 0.2 }); }   // zip, into the saucer
      }
    });
    // STRIKE! a moment after the first pin goes (or once they're all over)
    if (this.struck < 0 && (this.knocked >= 10 || (this.knocked > 0 && b > 0.5) || b > 1.25)) {
      this.struck = b; this.banner.visible = true;
      this.c.sound.say('strike', { prio: 6 }); this.c.shake(0.12);   // (nothing gets in its way)
      const mx = (f.x0 + f.x1) / 2 + 0.2;
      this.c.fx.confetti(mx, this.ground(mx, this.cz) + 0.6, this.cz, 160);
    }
    if (this.struck >= 0) {
      const u = b - this.struck, s = u < 0.25 ? u / 0.25 * 1.25 : 1.25 - Math.min(0.25, u - 0.25);
      this.banner.scale.set(2.0 * s, 0.6 * s, 1);
      this.banner.position.set((f.x0 + f.x1) / 2 + 0.1, this.ground(f.x0 + 0.7, this.cz) + 1.1 + Math.sin(u * 6) * 0.04, this.cz);
    }
    // the saucer: beam on while they come aboard (bzzzwoooo), then the hatch shuts and it lifts off a little (woooOOOooo,
    // left to ring on under the result's cheer)
    const sc = this.saucer;
    if (b >= 1.6 && b - dt < 1.6) this.c.sound.fx('beam', { gain: 0.6 });
    if (b >= 2.8 && b - dt < 2.8) this.c.sound.fx('wooo', { gain: 0.55 });
    sc.beam.visible = b > 1.6 && b < 3.1;
    sc.beam.scale.y = Math.max(0.15, sc.g.position.y - this.ground(sc.g.position.x, sc.g.position.z));
    sc.g.position.y = this.ufoAt.y + (b > 3.0 ? (b - 3.0) * 0.8 : 0) + Math.sin(b * 1.6) * 0.03;
    sc.g.rotation.y = b > 2.8 ? (b - 2.8) * 4 : 0;
    sc.lights.forEach((l, k) => { (l.material as THREE.MeshStandardMaterial).emissiveIntensity = (Math.floor(b * 10) + k) % 2 === 0 ? 2.2 : 0.4; });
    // look at the pins, then over toward the saucer
    const hop = ease((b - 1.6) / 0.8), mx = (f.x0 + f.x1) / 2 + 0.1;
    focus.lerp(new THREE.Vector3(mx, this.ground(mx, this.cz) + 0.2, this.cz + (this.ufoAt.z - this.cz) * 0.5 * hop), Math.min(1, b * 2));
  }
}
