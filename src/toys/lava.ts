import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rect } from '../levels';
import { Figure } from '../people';
import { floorAt, solidRect, type Toy, type ToyCtx, type ToyStatus } from './index';
import { findWalk, Hopper, type WalkPath, type WalkRules } from './walk';
import { lavaMaterial, levelSheet, plastic, type Lava } from './props';

// The Floor Is Lava! Captain Sandy hops (and leaps) from the couch cushion to the toy box on whatever pokes up
// out of the lava: the pads, and any sand you've pushed up above the lava line. His two pals follow him.

export interface LavaDef {
  kind: 'lava';
  /** the couch cushion he starts on, and the toy box's step he has to get to (and how close counts) */
  start: [number, number]; goal: [number, number]; near: number;
  /** the lava line, and how far above it sand has to poke to be safe (0.48 and 0.02: a stone is sand over 0.50) */
  level: number; safe: number;
  /** solid pads (the cushion, a pillow, a stack of books, the toy box and its step) */
  pads: (Rect & { top: number; what: 'cushion' | 'pillow' | 'books' | 'step' | 'toybox' })[];
  /** how he walks and leaps (leap is in grid cells of 0.1) */
  rules: Pick<WalkRules, 'maxSlope' | 'maxStep' | 'maxDrop' | 'leap' | 'leapRise' | 'leapDrop'>;
  /** his pals who follow him */
  pals?: number;
}

const RISE_T = 2.5, LAVA_FROM = 0.3, PAL_LAG = 0.6, DIP_T = 2.2, FIG_H = 0.58;
const FAIL = "HOT HOT HOT!<small>That gap's too big to jump! Hold Space so the blade digs in, and shove more sand up where the red ring is</small>";
/** the toy dozer's chunks, in its own frame (forward from its middle f0..f1, sideways ±s, how tall): the kids
 *  clamber up over a parked one, tracks, hood, cab roof and blade (just for show: it's not a stepping stone) */
const MACH: [number, number, number, number][] = [
  [-0.52, 0.46, 0.38, 0.2], [-0.45, 0.35, 0.24, 0.39], [0.02, 0.32, 0.2, 0.48], [-0.41, 0.01, 0.23, 0.71], [0.47, 0.62, 0.45, 0.28]];

/** one of the kids' action figures: a holder that the Hopper moves and turns, a pivot round his middle for
 *  leaning (superhero leaps, the toe dip), and the figure itself */
interface Kid {
  fig: Figure; hold: THREE.Group; pivot: THREE.Group; hop: Hopper; home: [number, number];
  path: WalkPath | null; st: 'go' | 'jump' | 'in' | 'stuck'; t: number;
  from: THREE.Vector3; to: THREE.Vector3; leap: boolean; air: number; squash: number;
  /** how high he's clambered up over a parked machine (added on top of his hop), and whether he's up there */
  lift: number; over: boolean;
}

export class LavaToy implements Toy {
  readonly goal = '🔥 Get Captain Sandy to the toy box without touching the lava';
  readonly brief = [this.goal, 'He can jump a teeny gap, not a big one. Push sand up into stepping stones that poke out of the orange glow',
    'Hold <kbd>Space</kbd> while you push, so the blade digs in and shoves a BIG pile (a floaty blade just skims over the heaps)'];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  note: [string, number] | null = null;
  private kids: Kid[] = [];
  private T = 0;
  private lavaY = 0;
  private dipT = 0;
  private landedT = -1;
  private lidT = -1;
  private puffT = 0;
  private idleT = 0;
  private points = 0;   // how many times Captain Sandy's shouted "To the toy box!" while you build
  /** while you build: the next shout, the next point at the toy box, and when he puts his arm down again */
  private sayT = 7; private pointT = 7; private poseT = 0;
  // the sounds: when the next hup, bloop and hi-yah may come (they're sparse), and the pals' one cheer and one head-shake
  private hupT = 0;
  private bloopT = 0;
  private hiyahT = 0;
  private yayed = false;
  private noped = false;
  // visuals (none headless)
  private lava: Lava | null = null;
  private sheet: THREE.Mesh | null = null;
  private lid: THREE.Group | null = null;
  private squishy: { o: THREE.Object3D; p: Rect; s: number }[] = [];
  /** the machines parked in the sandbox when the run started (and the sand they sit on) */
  private parked: { x: number; z: number; y: number; h?: number }[] = [];
  private ring: THREE.Mesh | null = null;
  private bubbles: { m: THREE.Mesh; t: number; life: number; r: number }[] = [];

  constructor(private d: LavaDef, private c: ToyCtx) {
    const civs = [2, 4, 6], tints = [0x2e7d32, 0xe0413a, 0x3b7dd8];
    const homes: [number, number][] = [d.start, [d.start[0] - 0.42, d.start[1] + 0.36], [d.start[0] - 0.42, d.start[1] - 0.36]];
    for (let i = 0; i <= Math.min(2, d.pals ?? 2); i++) {
      const fig = new Figure(civs[i], i ? FIG_H * 0.86 : FIG_H, tints[i]);
      const hold = new THREE.Group(), pivot = new THREE.Group();
      pivot.position.y = FIG_H * 0.45; fig.root.position.y = -FIG_H * 0.45;
      pivot.add(fig.root); hold.add(pivot);
      this.kids.push({ fig, hold, pivot, hop: new Hopper(hold, 0.24, fig), home: homes[i], path: null, st: 'go', t: 0,
        from: new THREE.Vector3(), to: new THREE.Vector3(), leap: false, air: -1, squash: 0, lift: 0, over: false });
    }
  }

  /** the lava as drawn: at the safe line, so anything poking up through it is somewhere he can stand */
  private get top() { return this.d.level + this.d.safe; }
  private pad(what: string) { return this.d.pads.find(p => p.what === what); }
  private floor(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }

  setup() { for (const p of this.d.pads) solidRect(this.c.terrain, this.c.wallTop, p.x0, p.z0, p.x1, p.z1, p.top); }

  /** can he stand here? a pad, or sand poking up out of the lava */
  private rules(): WalkRules {
    const safe = this.top;
    return { ...this.d.rules, standable: (_x, _z, f, s) => s || f >= safe };
  }

  visuals(g: THREE.Group) {
    const H = 6.1;
    this.bubbles = []; this.squishy = [];
    this.lava = lavaMaterial(0.92);
    this.sheet = levelSheet(-H, -H, H, H, this.top, this.lava.mat);
    g.add(this.sheet);
    for (const p of this.d.pads) {
      const o = p.what === 'cushion' ? cushion(p) : p.what === 'pillow' ? pillow(p) : p.what === 'books' ? books(p) : p.what === 'step' ? blocks(p) : this.toyBox(p);
      if (p.what === 'cushion' || p.what === 'pillow') this.squishy.push({ o, p, s: 0 });
      g.add(o);
    }
    // the red ring that shows where he couldn't jump
    const rm = new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.24, 32).rotateX(-Math.PI / 2), rm);
    this.ring.renderOrder = 3; this.ring.visible = false; g.add(this.ring);
    // lava bubbles that swell and pop
    const bg = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const bm = new THREE.MeshStandardMaterial({ color: 0xffb030, emissive: 0xff6a00, emissiveIntensity: 1.1, roughness: 0.3 });
    for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(bg, bm); m.visible = false; g.add(m); this.bubbles.push({ m, t: 0, life: 0, r: 0 }); }
    for (const k of this.kids) g.add(k.hold);
  }

  /** the toy box: a painted chest with a lid hinged at the back, a few toys inside */
  private toyBox(p: Rect & { top: number }) {
    const g = new THREE.Group(), w = p.x1 - p.x0, dd = p.z1 - p.z0, base = 0.26, hh = p.top - base, th = 0.06;
    const red = plastic(0xe0413a, 0.5), gold = plastic(0xf2b417, 0.4), wood = plastic(0xffe3b0, 0.8);
    g.position.set((p.x0 + p.x1) / 2, base, (p.z0 + p.z1) / 2);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g) => {
      const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
    };
    add(new THREE.BoxGeometry(th, hh, dd), red, -w / 2 + th / 2, hh / 2, 0);
    add(new THREE.BoxGeometry(th, hh, dd), red, w / 2 - th / 2, hh / 2, 0);
    add(new THREE.BoxGeometry(w, hh, th), red, 0, hh / 2, -dd / 2 + th / 2);
    add(new THREE.BoxGeometry(w, hh, th), red, 0, hh / 2, dd / 2 - th / 2);
    add(new THREE.BoxGeometry(w - th, 0.04, dd - th), wood, 0, 0.3, 0);   // the floor inside (toys on it)
    // gold bands round the top and bottom
    for (const y of [0.04, hh - 0.04]) {
      add(new THREE.BoxGeometry(w + 0.02, 0.05, 0.02), gold, 0, y, dd / 2 + 0.005); add(new THREE.BoxGeometry(w + 0.02, 0.05, 0.02), gold, 0, y, -dd / 2 - 0.005);
      add(new THREE.BoxGeometry(0.02, 0.05, dd + 0.02), gold, -w / 2 - 0.005, y, 0); add(new THREE.BoxGeometry(0.02, 0.05, dd + 0.02), gold, w / 2 + 0.005, y, 0);
    }
    // stars painted on the front (the side he comes from)
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.045 : 0.11; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const sg = new THREE.ShapeGeometry(star);
    for (const [z, col] of [[-0.5, 0xffffff], [0, 0xf2b417], [0.5, 0xffffff]] as const) {
      const s = add(sg, plastic(col, 0.4), -w / 2 - 0.004, hh * 0.5, z); s.rotation.y = -Math.PI / 2;
    }
    // toys inside: a ball, a teddy's head, a block
    add(new THREE.SphereGeometry(0.13, 16, 12), plastic(0x47c4ff), 0.45, 0.45, 0.5);
    add(new THREE.BoxGeometry(0.2, 0.2, 0.2), plastic(0x5cb85c), 0.5, 0.42, -0.45).rotation.y = 0.5;
    const ted = add(new THREE.SphereGeometry(0.12, 14, 10), plastic(0xb07a45, 0.8), 0.55, 0.44, 0.0);
    add(new THREE.SphereGeometry(0.045, 10, 8), plastic(0xb07a45, 0.8), 0.06, 0.1, 0.07, ted); add(new THREE.SphereGeometry(0.045, 10, 8), plastic(0xb07a45, 0.8), 0.06, 0.1, -0.07, ted);
    // the lid, hinged along the back edge: rotation.z goes negative to flip it open
    const lid = new THREE.Group(); lid.position.set(w / 2, hh, 0); g.add(lid);
    add(new RoundedBoxGeometry(w + 0.04, 0.08, dd + 0.04, 2, 0.025), red, -w / 2, 0.04, 0, lid);
    // TOYS in big blocky letters, turned to face the camera
    const px = 0.075, cs = Math.SQRT1_2, bits: THREE.BufferGeometry[] = [];
    TOYS.forEach((rows, li) => rows.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch !== '#') return;
      const u = (li * 4 + c - 7) * px, v = (2 - r) * px;
      bits.push(new THREE.BoxGeometry(px * 0.94, 0.014, px * 0.94).rotateY(Math.PI / 4).translate(-w / 2 + (u - v) * cs, 0.086, (-u - v) * cs));
    })));
    add(mergeGeometries(bits)!, plastic(0xffd23a, 0.4), 0, 0, 0, lid);
    add(new THREE.BoxGeometry(0.05, 0.08, 0.3), gold, -w - 0.01, 0.0, 0, lid);   // the handle at the front
    this.lid = lid;
    return g;
  }

  idle(dt: number) {
    this.idleT += dt;
    this.lava?.tick(dt);
    if (this.sheet) { this.sheet.position.y = this.top; (this.sheet.material as THREE.MeshStandardMaterial).opacity = 0.35; }
    if (this.ring) this.ring.visible = false;
    for (const b of this.bubbles) b.m.visible = false;
    if (this.lid) this.lid.rotation.z = 0;
    const [gx, gz] = this.d.goal;
    for (const k of this.kids) this.home(k, gx, gz);
    // Captain Sandy points at the toy box every 7 s, and shouts "To the toy box!" less and less often as you build
    // (8 s after the first, then 16, 24…: chatter, so the machines' noises come first). He points as he shouts
    const s = this.kids[0];
    if ((this.sayT -= dt) <= 0) { this.sayT = 8 * Math.min(5, ++this.points); this.pointT = 0; this.c.sound.say('totoybox', { prio: 1 }); }
    if ((this.pointT -= dt) <= 0) { this.pointT = 7; this.poseT = 2.6; s.fig.play('point'); }
    else if (this.poseT > 0 && (this.poseT -= dt) <= 0) s.fig.pose();
    for (const k of this.kids) k.fig.update(dt);
    this.focus.set(this.d.start[0] + 1.5, 0.5, this.d.start[1]);
  }

  /** stand on the cushion looking at the toy box */
  private home(k: Kid, gx: number, gz: number) {
    const [x, z] = k.home;
    k.hold.visible = true;
    k.hold.position.set(x, this.floor(x, z), z); k.hold.rotation.y = Math.atan2(gx - x, gz - z);
    k.pivot.rotation.set(0, 0, 0); k.pivot.scale.set(1, 1, 1);
    k.lift = 0; k.over = false;
  }

  /** how high a kid at (x, z) has to be lifted to go over the top of a parked machine (0: none there). It
   *  ramps up from just outside its footprint, so he scrambles up and over rather than popping up */
  private overMachine(x: number, z: number) {
    let top = -1;
    // how high a chunk d outside it (negative: inside) lifts him: from nothing 0.06 outside to all of it 0.06 in
    const ramp = (d: number, h: number) => { const e = Math.min(1, Math.max(0, (0.06 - d) / 0.12)); return h * e * e * (3 - 2 * e); };
    for (const m of this.parked) {
      const rx = x - m.x, rz = z - m.z;
      let h = 0;
      if (m.h === undefined) h = ramp(Math.hypot(rx, rz) - 0.6, 0.4);
      else {
        const f = rx * Math.sin(m.h) + rz * Math.cos(m.h), l = Math.abs(rx * Math.cos(m.h) - rz * Math.sin(m.h));
        for (const [f0, f1, s, t] of MACH) h = Math.max(h, ramp(Math.max(f0 - f, f - f1, l - s), t));
      }
      if (h > 0) top = Math.max(top, m.y + h);
    }
    return top < 0 ? 0 : Math.max(0, top - this.floor(x, z));
  }

  start() {
    this.T = 0; this.dipT = 0; this.landedT = -1; this.lidT = -1; this.puffT = 0;
    this.hupT = this.bloopT = this.hiyahT = 0; this.yayed = this.noped = false;
    const [gx, gz] = this.d.goal, r = this.rules();
    this.kids.forEach((k, i) => {
      this.home(k, gx, gz); k.fig.pose();
      let p = findWalk(this.c, k.home, this.d.goal, this.d.near, r);
      // stuck: his pals stop a little way behind him, not on top of him
      if (!p.reached && i) p = trim(p, i * 4);
      k.path = p; k.st = 'go'; k.t = 0; k.leap = false; k.air = -1; k.squash = 0;
      k.hop.go(p, RISE_T + PAL_LAG * i + (i ? 0.25 : 0));
    });
    this.parked = (this.c.machines?.() ?? []).map(m => ({ x: m.x, z: m.z, y: this.floor(m.x, m.z), h: m.heading }));
    this.lavaY = LAVA_FROM;
  }

  update(dt: number): ToyStatus {
    this.T += dt;
    if (this.T >= 0.9 && this.T - dt < 0.9) this.note = ['THE FLOOR IS LAVA!', 1.6];
    if (this.T >= 1.3 && this.T - dt < 1.3) this.c.sound.say('lava');   // (once the kid's "Let's see!" is said)
    const L = this.top, s = this.kids[0];
    // the lava comes up, glowing and bubbling, with a grumble that swells as it rises and settles to a simmer
    const u = Math.min(1, this.T / RISE_T);
    this.lavaY = LAVA_FROM + (L - LAVA_FROM) * (1 - (1 - u) * (1 - u));
    this.c.sound.loop('rumble', this.T < RISE_T ? 0.3 + 0.5 * u : 0.25 + 0.55 * Math.max(0, 1 - (this.T - RISE_T) / 1.5), 0.92 + 0.1 * u);
    this.lava?.tick(dt);
    if (this.sheet) { this.sheet.position.y = this.lavaY; (this.sheet.material as THREE.MeshStandardMaterial).opacity = 0.35 + 0.57 * u; }
    this.bubble(dt);
    // the cushion and the pillow squish when somebody lands on them
    for (const c of this.squishy) { c.s = Math.max(0, c.s - dt * 5); c.o.scale.y = 1 - 0.1 * c.s; }
    for (const k of this.kids) this.kid(k, dt);
    this.focus.copy(s.hold.position); this.focus.y = Math.max(this.focus.y, L);
    // he got there: everybody in the toy box, then the cheer
    if (s.st === 'in' || s.st === 'jump') {
      if (this.landedT >= 0 && this.T - this.landedT > 1.0 && this.kids.every(k => k.st === 'in' || !k.path?.reached)) {
        this.winMsg = 'Made it! Not even a toe in the lava!'; return 'win';
      }
      if (this.T > 58) { this.winMsg = 'Made it! Not even a toe in the lava!'; return 'win'; }
      return 'running';
    }
    if (s.st === 'stuck') {
      this.dipT += dt;
      if (this.dipT >= DIP_T) { this.failMsg = FAIL; return 'fail'; }
    }
    return this.T > 59 ? (this.failMsg = FAIL, 'fail') : 'running';
  }

  /** one kid's frame: hopping along, jumping into the toy box, or stuck at the edge of the lava */
  private kid(k: Kid, dt: number) {
    const sandy = k === this.kids[0], L = this.top;
    k.hold.position.y -= k.lift;   // (last frame's clamber over a machine: put back on below)
    if (k.st === 'go') {
      const r = k.hop.update(dt, this.c);
      // a superhero leap: up high, leaning into it with his arms out, and land with a squash
      if (k.hop.leaping && !k.hop.landed) {
        if (k.air < 0) {
          k.air = 0; if (!k.leap) k.fig.play('cheer');
          // HI-YAH! on Sandy's leaps (back to back, they come about a second apart: one shout every other leap)
          if (sandy && this.T >= this.hiyahT) { this.hiyahT = this.T + 2; this.c.sound.say('hiyah'); }
        }
        else k.air += dt;
        k.leap = true;
        const e = Math.min(1, k.air / (k.hop.hopT * 1.8)), up = Math.sin(e * Math.PI);
        k.hold.position.y += up * 0.2;
        k.pivot.rotation.x = Math.sqrt(up) * 0.55;
      } else {
        if (k.leap && !k.hop.leaping) { k.leap = false; k.fig.pose(); }
        k.air = -1; k.pivot.rotation.x = 0;
      }
      if (k.hop.landed) {
        k.squash = 1;
        const q = k.hold.position;
        for (const c of this.squishy) if (q.x >= c.p.x0 && q.x <= c.p.x1 && q.z >= c.p.z0 && q.z <= c.p.z1) c.s = 1;
        if (k.hop.leaping || q.y < L + 0.1) this.c.fx.dust(q.x, q.y, q.z, 3, 0.25, 0xe2c48a, 0.025);
        // a little "hup!" now and then (whoever lands; the pals' voices a touch smaller)
        if (!k.hop.leaping && this.T >= this.hupT) { this.hupT = this.T + 1.2 + Math.random() * 0.9; this.c.sound.fx('hup', { gain: 0.8, rate: sandy ? 1 : 1.12 }); }
      }
      if (r === 'done') {
        k.t = 0; k.leap = false; k.air = -1;
        if (k.path?.reached) this.jump(k);
        else {
          k.st = 'stuck';
          // a pal shakes his head at the lava: "nuh-uh!" (below Sandy's lines, and it waits its turn)
          if (!sandy) { k.fig.play('headshake'); if (!this.noped) { this.noped = true; this.c.sound.say('nope', { prio: 4, wait: 1 }); } }
        }
      }
    } else if (k.st === 'jump') {
      k.hop.update(dt, this.c);
      k.t += dt;
      // the lid flips open the moment Captain Sandy gets to the step
      if (this.lid && this.lidT >= 0) { const v = Math.min(1, (this.T - this.lidT) / 0.35); this.lid.rotation.z = -2.05 * v + Math.sin(v * Math.PI) * -0.25; }
      const w = Math.min(1, Math.max(0, (k.t - (sandy ? 0.3 : 0)) / 0.55)), up = Math.sin(w * Math.PI);
      k.hold.position.lerpVectors(k.from, k.to, w); k.hold.position.y += up * 0.45;
      k.hold.rotation.y = Math.atan2(k.to.x - k.from.x, k.to.z - k.from.z) * (1 - w) + (-Math.PI / 2) * w;
      k.pivot.rotation.x = up * 0.5;
      if (w >= 1) {
        k.st = 'in'; k.t = 0; k.squash = 1; k.fig.play(sandy ? 'fistpump' : 'cheer');
        const b = this.pad('toybox');
        if (b) this.c.fx.confetti((b.x0 + b.x1) / 2, b.top + 0.5, (b.z0 + b.z1) / 2, sandy ? 140 : 50);
        this.c.sound.hit(0.02);
        // Sandy's WOO-HOO! (above a leap's hi-yah still going); the first pal in, a little yay under it
        if (sandy) { this.landedT = this.T; this.c.shake(0.05); this.c.sound.say('woohoo', { prio: 5.5 }); }
        else if (!this.yayed) { this.yayed = true; this.c.sound.fx('yay', { gain: 0.75 }); }
      }
    } else if (k.st === 'in') {
      k.hop.update(dt, this.c);
      k.t += dt;
      k.hold.position.y = k.to.y + Math.abs(Math.sin(k.t * 7)) * 0.05 * Math.max(0, 1 - k.t / 2);
    } else if (sandy) this.dip(k, dt);
    else k.hop.update(dt, this.c);
    // squashing on landings
    k.squash = Math.max(0, k.squash - dt * 6);
    k.pivot.scale.set(1 + k.squash * 0.1, 1 - k.squash * 0.16, 1 + k.squash * 0.1);
    // a machine parked on his way: up and over it he goes, arms in the air (it doesn't count as a stone)
    const q = k.hold.position;
    k.lift = k.st === 'jump' || k.st === 'in' ? 0 : this.overMachine(q.x, q.z);
    q.y += k.lift;
    if (k.lift > 0.06 && !k.over) { k.over = true; if (k.st === 'go' && !k.leap) k.fig.play('cheer'); }
    else if (k.lift < 0.02 && k.over) { k.over = false; if (k.st === 'go' && !k.leap) k.fig.pose(); }
  }

  /** off the step, over the side and into the toy box */
  private jump(k: Kid) {
    const b = this.pad('toybox')!, i = this.kids.indexOf(k);
    k.st = 'jump'; k.t = 0;
    k.from.copy(k.hold.position);
    k.to.set(b.x0 + 0.45 + (i ? 0.25 : 0), b.top - 0.22, (b.z0 + b.z1) / 2 + [0, 0.45, -0.45][i]);
    if (i === 0) { this.lidT = this.T; this.c.sound.hit(0.03); this.c.sound.fx('creak', { gain: 0.6, rate: 1.2 }); }   // the lid flips open
    k.fig.play('cheer');
  }

  /** stuck at the edge: dip a toe in (tsss!), then hop about on one foot */
  private dip(k: Kid, dt: number) {
    k.hop.update(dt, this.c);
    const p = k.path!, b = p.best, nx = p.next ?? new THREE.Vector3(this.d.goal[0], 0, this.d.goal[1]);
    const dx = nx.x - b.x, dz = nx.z - b.z, dl = Math.hypot(dx, dz) || 1, t = this.dipT, L = this.top;
    k.hold.rotation.y = Math.atan2(dx, dz);
    if (t < 0.4) {
      // reach out over the lava...
      const e = t / 0.4;
      k.hold.position.set(b.x + dx / dl * 0.08 * e, b.y, b.z + dz / dl * 0.08 * e);
      k.pivot.rotation.x = 0.45 * e;
    } else {
      // ...TSSS! back he jumps, hopping on one foot
      if (t - dt < 0.4) {
        const tx = b.x + dx / dl * 0.2, tz = b.z + dz / dl * 0.2;
        this.c.fx.smoke(tx, L + 0.03, tz, 0.6, 5); this.c.fx.smoke(tx, L + 0.05, tz, 0, 4);
        this.c.fx.dust(tx, L + 0.02, tz, 14, 0.5, 0xff8a1a, 0.04);
        this.c.sound.say('hothot', { prio: 5.5 }); this.c.sound.fx('sizzle'); this.c.shake(0.06); k.fig.play('facepalm');
        if (this.ring) { this.ring.visible = true; this.ring.position.set(nx.x, L + 0.006, nx.z); }
      }
      const e = Math.min(1, (t - 0.4) / 0.15), hopY = Math.abs(Math.sin((t - 0.4) * 9)) * 0.13;
      k.hold.position.set(b.x + dx / dl * 0.08 * (1 - e), b.y + hopY, b.z + dz / dl * 0.08 * (1 - e));
      k.pivot.rotation.x = 0.45 * (1 - e) - 0.12 * e;
      k.pivot.rotation.z = Math.sin((t - 0.4) * 5.5) * 0.18;
      if (this.ring) { const q = 1.1 + 0.25 * Math.sin(t * 9); this.ring.scale.set(q, 1, q); (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.75 + 0.2 * Math.sin(t * 9); }
      if (Math.random() < dt * 6) this.c.fx.smoke(b.x + dx / dl * 0.2, L + 0.03, b.z + dz / dl * 0.2, 0.25, 1);
    }
  }

  /** bubbles swell and pop on the lava near him, with a puff of smoke */
  private bubble(dt: number) {
    this.puffT -= dt;
    const f = this.focus, L = this.lavaY;
    if (this.puffT <= 0) {
      this.puffT = 0.18;
      const x = f.x + (Math.random() - 0.5) * 3, z = f.z + (Math.random() - 0.5) * 2.4;
      if (this.floor(x, z) < L - 0.02 && !this.c.terrain.isSolidAt(x, z)) this.c.fx.smoke(x, L + 0.02, z, 0.3, 1);
    }
    for (const b of this.bubbles) {
      if (b.life <= 0) {
        if (Math.random() > dt * 3) continue;
        const x = f.x + (Math.random() - 0.5) * 3.2, z = f.z + (Math.random() - 0.5) * 2.6;
        if (this.floor(x, z) > L - 0.03 || this.c.terrain.isSolidAt(x, z)) continue;
        b.m.position.set(x, L, z); b.t = 0; b.life = 0.6 + Math.random() * 0.8; b.r = 0.03 + Math.random() * 0.05; b.m.visible = true;
      }
      b.t += dt;
      const e = b.t / b.life;
      b.m.position.y = this.lavaY;
      b.m.scale.set(b.r * e, b.r * e * 0.8, b.r * e);
      if (e >= 1) {
        b.life = 0; b.m.visible = false; this.c.fx.smoke(b.m.position.x, L + 0.03, b.m.position.z, 0.15, 1);
        // bloop! (only now and then: several bubbles pop every second)
        if (this.T >= this.bloopT) { this.bloopT = this.T + 1.6 + Math.random() * 1.6; this.c.sound.fx('bloop', { gain: 0.5 + Math.random() * 0.2, rate: 0.85 + Math.random() * 0.3 }); }
      }
    }
  }

  stop() {
    for (const k of this.kids) { k.fig.pose(); k.st = 'go'; k.hop.go({ reached: false, pts: [], leap: [], best: new THREE.Vector3() }); k.pivot.rotation.set(0, 0, 0); }
    if (this.ring) this.ring.visible = false;
    if (this.lid) this.lid.rotation.z = 0;
    for (const b of this.bubbles) { b.life = 0; b.m.visible = false; }
    for (const c of this.squishy) { c.s = 0; c.o.scale.y = 1; }
    this.idleT = 0; this.points = 0; this.sayT = 7; this.pointT = 7; this.poseT = 0;
  }

  /** (for tools/bal.ts: it prints report() and trace() after the run) */
  report() { return 'lava'; }
  trace() {
    const p = this.kids[0].path; if (!p) return '';
    const b = p.best, n = p.next;
    return `reached=${p.reached} pts=${p.pts.length} leaps=${p.leap.filter(Boolean).length} best=(${b.x.toFixed(2)},${b.y.toFixed(2)},${b.z.toFixed(2)})${n ? ` next=(${n.x.toFixed(2)},${n.z.toFixed(2)})` : ''} st=${this.kids.map(k => k.st).join('/')}`
      + ((globalThis as { DBG?: boolean }).DBG ? '\n' + this.map(p) : '');
  }

  /** (debug) the stepping stones round his way: # pad, o safe sand, . lava, * his path, ^ a leap landing */
  private map(p: WalkPath) {
    const t = this.c.terrain, safe = this.top, on = new Map<string, string>();
    p.pts.forEach((q, i) => on.set(`${Math.round(t.gi(q.x))},${Math.round(t.gi(q.z))}`, p.leap[i] ? '^' : '*'));
    const rows: string[] = [];
    for (let z = 1.6; z >= -1.6; z -= 0.1) {
      let r = (z >= 0 ? ' ' : '') + z.toFixed(1) + ' ';
      for (let x = -4.5; x <= 3.5; x += 0.1) {
        const i = Math.round(t.gi(x)), j = Math.round(t.gi(z)), k = t.idx(i, j);
        r += on.get(`${i},${j}`) ?? (t.solid[k] ? '#' : t.h[k] >= safe ? 'o' : '.');
      }
      rows.push(r);
    }
    return rows.join('\n');
  }
}

/** a teeny blocky font for the toy box lid */
const TOYS = [['###', '.#.', '.#.', '.#.', '.#.'], ['###', '#.#', '#.#', '#.#', '###'], ['#.#', '#.#', '.#.', '.#.', '.#.'], ['###', '#..', '###', '..#', '###']];

/** a path cut short by a few points (a pal stopping behind Captain Sandy) */
function trim(p: WalkPath, n: number): WalkPath {
  const k = Math.max(1, p.pts.length - n);
  return { ...p, pts: p.pts.slice(0, k), leap: p.leap.slice(0, k), best: p.pts[k - 1].clone() };
}

const shadows = (o: THREE.Object3D) => { o.traverse(m => { m.castShadow = m.receiveShadow = true; }); return o; };
/** squish the top corners of a rounded box down, so it looks stuffed (a cushion, a pillow) */
function plump(geo: THREE.BufferGeometry, hx: number, hz: number, amt: number) {
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.min(1, Math.abs(p.getX(i)) / hx), az = Math.min(1, Math.abs(p.getZ(i)) / hz);
    p.setY(i, p.getY(i) * (1 - amt * Math.pow(Math.max(ax, az), 3)));
  }
  geo.computeVertexNormals(); return geo;
}

/** the squishy couch cushion: plump, with piping and four buttons */
function cushion(p: Rect & { top: number }) {
  const g = new THREE.Group(), w = p.x1 - p.x0, d = p.z1 - p.z0, h = 0.42;
  g.position.set((p.x0 + p.x1) / 2, p.top - h / 2, (p.z0 + p.z1) / 2);
  g.add(new THREE.Mesh(plump(new RoundedBoxGeometry(w, h, d, 5, 0.13), w / 2, d / 2, 0.3), plastic(0x2fa7a0, 0.85)));
  const pipe = plastic(0xffe08a, 0.6);
  for (const y of [h * 0.3, -h * 0.3]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 6, 4, Math.PI * 2), pipe);
    t.rotation.set(Math.PI / 2, 0, Math.PI / 4); t.scale.set(w * 0.69, d * 0.69, 1); t.position.y = y; g.add(t);
  }
  for (const [x, z] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 6), pipe); b.scale.y = 0.5; b.position.set(x, h / 2 - 0.01, z); g.add(b);
  }
  return shadows(g);
}

/** a fat pink pillow */
function pillow(p: Rect & { top: number }) {
  const g = new THREE.Group(), w = p.x1 - p.x0, d = p.z1 - p.z0, h = 0.3;
  g.position.set((p.x0 + p.x1) / 2, p.top - h, (p.z0 + p.z1) / 2);
  // a box, stuffed: the top domed down to pointy corners (just at the lava line), the sides bulging out
  const geo = new THREE.BoxGeometry(w, h, d, 16, 6, 16).translate(0, h / 2, 0), q = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), y = q.getY(i), z = q.getZ(i), ax = Math.abs(x) / (w / 2), az = Math.abs(z) / (d / 2), ay = y / h;
    const pinch = 1 - 0.18 * Math.pow(Math.max(ax, az), 2.2), bulge = 1 + 0.08 * Math.sin(ay * Math.PI);
    q.setXYZ(i, x * bulge, y * pinch, z * bulge);
  }
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, plastic(0xff9ec7, 0.9)));
  // white piping round the top
  const seam = new THREE.Mesh(new THREE.TorusGeometry(1, 0.016, 6, 4), plastic(0xffffff, 0.8));
  seam.rotation.set(Math.PI / 2, 0, Math.PI / 4); seam.scale.set(w * 0.72, d * 0.72, 1); seam.position.y = h * 0.81; g.add(seam);
  return shadows(g);
}

/** a stack of picture books, each a different colour, a bit skew-whiff */
function books(p: Rect & { top: number }) {
  const g = new THREE.Group(), w = p.x1 - p.x0, d = p.z1 - p.z0, th = 0.07, n = 4;
  g.position.set((p.x0 + p.x1) / 2, p.top - n * th, (p.z0 + p.z1) / 2);
  const cols = [0x3b7dd8, 0x5cb85c, 0xf2b417, 0xe0413a], pages = plastic(0xfaf6ea, 0.9);
  for (let i = 0; i < n; i++) {
    const b = new THREE.Group(); b.position.y = th * i + th / 2; b.rotation.y = [0.06, -0.1, 0.12, -0.04][i];
    const s = i === n - 1 ? 1 : 1.04 - i * 0.02;
    b.add(new THREE.Mesh(new THREE.BoxGeometry(w * s, th, d * s), plastic(cols[i], 0.5)));
    const pg = new THREE.Mesh(new THREE.BoxGeometry(w * s - 0.02, th * 0.7, d * s - 0.03), pages); pg.position.x = 0.02; b.add(pg);
    g.add(b);
  }
  return shadows(g);
}

/** the step up to the toy box: two chunky wooden ABC blocks */
function blocks(p: Rect & { top: number }) {
  const g = new THREE.Group(), w = p.x1 - p.x0, d = (p.z1 - p.z0) / 2, h = 0.32;
  g.position.set((p.x0 + p.x1) / 2, p.top - h, (p.z0 + p.z1) / 2);
  for (const [z, a, b] of [[-d / 2, 0xe0413a, 0xf2b417], [d / 2, 0x3b7dd8, 0x5cb85c]] as const) {
    const blk = new THREE.Mesh(new RoundedBoxGeometry(w, h, d - 0.01, 2, 0.025), plastic(a, 0.6)); blk.position.set(0, h / 2, z); g.add(blk);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.01, d * 0.7), plastic(b, 0.5)); top.position.set(0, h + 0.003, z); g.add(top);
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.01, h * 0.7, d * 0.7), plastic(b, 0.5)); front.position.set(-w / 2 - 0.003, h / 2, z); g.add(front);
  }
  return shadows(g);
}
