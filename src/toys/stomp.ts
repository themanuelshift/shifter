import * as THREE from 'three';
import { Figure } from '../people';
import { plastic, trex, chalkLine, type Trex } from './props';
import { floorAt, type Toy, type ToyCtx, type ToyStatus } from './index';

// T-Rex Trap: Rexy stomps dead straight along his chalk line toward the birthday cake, right over any heaps.
// Dig a pit on the line, deeper than his knees, and in he goes. The pit is found once as he sets off (so a
// run always ends the same way): any stretch `len` long where the line's floor is `depth` below his start, and
// `side` below it just either side of the line, so a skinny slot or a heap of spoil can't fake it.

export interface StompDef {
  kind: 'stomp';
  /** where Rexy starts, and the cake at the end of his chalk line */
  from: [number, number]; to: [number, number];
  /** how fast he stomps (units a second) */
  speed: number;
  /** a pit: at least `len` long, the line's floor `depth` below his start, and `side` below it either side of the line */
  depth: number; side: number; len: number;
  /** the party dolls round the cake */
  dolls?: [number, number][];
}

const STEP = 0.45, ROAR = 1.2, TEETER = 0.7, FALL = 0.6, STUCK = 2.6, CHOMP = 2.6;
const SAMPLE = 0.05, OFF = 0.12, EDGE = 0.2, BITE = 0.62, SCALE = 1;
const CHALK = 0.35;   // the chalk starts just past his toes, and a pit anywhere on it counts
type Phase = 'wait' | 'roar' | 'walk' | 'teeter' | 'fall' | 'stuck' | 'chomp' | 'bonk';

export class StompToy implements Toy {
  readonly goal = "🦖 Dig a pit on Rexy's chalk line before he gets the cake";
  readonly brief = [this.goal,
    'Dinos only walk straight ahead, and they stomp right over sand piles. Dig a big hole right on the chalk, deeper than his knees',
    "One scoop won't do it: dig a few side by side along the chalk, and dump the sand off his line"];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private ph: Phase = 'wait';
  private t = 0;          // time in this phase
  private clock = 0;      // for the idle wiggles
  private s = 0;          // how far along the line he is
  private y = 0;
  private steps = 0;
  private h0 = 0;
  private base = NaN;     // the sand at his start before anyone dug: a heap on his toes (or a hole under them) can't fool the pit finder
  private pit: { s0: number; s1: number; floor: number } | null = null;
  private dip = 0;        // the deepest the line's floor got below his start
  private why = '';
  private end = 0;        // where he stops walking
  private blockS = -1;    // a machine parked on his line, this far along
  private fallFrom = { s: 0, y: 0 };
  private readonly dir: [number, number];
  private readonly len: number;
  private readonly yaw: number;
  // the props (none of these exist headless)
  private rex?: Trex;
  private cake?: THREE.Group;
  private flames: THREE.Mesh[] = [];
  private balloons: THREE.Group[] = [];
  private figs: Figure[] = [];
  private hops: number[] = [];
  private relay?: () => void;
  private relayT = 0;
  /** sound: the next bit of chatter while you build, and whose turn */
  private chatT = 5; private chatN = 0;

  constructor(private d: StompDef, private c: ToyCtx) {
    const dx = d.to[0] - d.from[0], dz = d.to[1] - d.from[1];
    this.len = Math.hypot(dx, dz); this.dir = [dx / this.len, dz / this.len];
    this.yaw = Math.atan2(dx, dz);
  }

  private floor(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }
  private at(s: number, off = 0): [number, number] {
    const [dx, dz] = this.dir;
    return [this.d.from[0] + dx * s - dz * off, this.d.from[1] + dz * s + dx * off];
  }
  private floorOn(s: number, off = 0) { const [x, z] = this.at(s, off); return this.floor(x, z); }
  /** where he stops to eat the cake */
  private get stopS() { return this.len - BITE; }

  /** walk the line: the first stretch that's a proper pit, and how deep the line ever got */
  private scan() {
    this.h0 = Number.isNaN(this.base) ? this.floorOn(0) : this.base;
    this.pit = null; this.dip = 0;
    const need = Math.round(this.d.len / SAMPLE), deep = this.h0 - this.d.depth, side = this.h0 - this.d.side;
    let run = 0, runDeep = 0, longest = 0, s0 = 0, lo = 9;
    for (let n = 0, s = CHALK; s <= this.stopS + EDGE; n++, s = CHALK + n * SAMPLE) {
      const mid = this.floorOn(s);
      this.dip = Math.max(this.dip, this.h0 - mid);
      runDeep = mid <= deep ? runDeep + 1 : 0; longest = Math.max(longest, runDeep);
      const ok = mid <= deep && this.floorOn(s, OFF) <= side && this.floorOn(s, -OFF) <= side;
      if (ok) { if (!run) { s0 = s; lo = 9; } run++; lo = Math.min(lo, mid); }
      if (this.pit) { if (!ok) break; this.pit.s1 = s; this.pit.floor = lo; continue; }
      if (!ok) run = 0;
      else if (run >= need) this.pit = { s0, s1: s, floor: lo };
    }
    // a hole under his toes, before the chalk starts: he just steps out of it
    let toes = 0; for (let s = -0.3; s < CHALK; s += SAMPLE) toes = Math.max(toes, this.h0 - this.floorOn(s));
    const pct = Math.min(99, Math.floor(100 * Math.max(0, this.dip) / this.d.depth));
    this.why = toes >= this.d.depth && longest < need ? "That hole was under his toes, so he just stepped out! Dig it further along the chalk, where he walks"
      : this.dip <= 0.05 ? "There was no hole on his line! Dig one right on the chalk"
      : this.dip < this.d.depth ? `He stepped right out of it. Your hole was only ${pct}% deep enough. Dig it deeper, right on his chalk line`
      : longest >= need ? "It was deep, but too skinny! His big feet went right across. Dig it wider, both sides of the chalk"
      : "It was deep, but too short! He stepped right over it. Dig it longer along his chalk line";
    // a machine parked across his line, before the pit: he won't stomp through that
    this.blockS = -1;
    const [fx, fz] = this.d.from, [dx, dz] = this.dir;
    for (const m of this.c.machines?.() ?? []) {
      const rx = m.x - fx, rz = m.z - fz, s = rx * dx + rz * dz, off = rz * dx - rx * dz;
      if (Math.abs(off) < 0.55 && s > 0.9 && s < (this.pit ? this.pit.s0 : this.stopS) + 0.3 && (this.blockS < 0 || s < this.blockS)) this.blockS = s;
    }
    this.end = this.blockS >= 0 ? Math.max(0, this.blockS - 1.05) : this.pit ? this.pit.s0 - EDGE : this.stopS;
  }

  /** his start height, once, on the fresh sand: pit depths are measured from this */
  setup() { this.base = this.floorOn(0); }

  visuals(g: THREE.Group) {
    const t = this.c.terrain;
    this.rex = trex(SCALE);
    g.add(this.rex.g);
    // his way: chalk dashes from his toes to the cake
    const a = this.at(CHALK), b = this.at(this.len - 0.32);
    this.relay = chalkLine(g, t, [a, b]);
    // the birthday cake: two pink and white tiers on a plate, with candles
    const cake = this.cake = new THREE.Group(); cake.name = 'cake';
    const pink = plastic(0xff8fbf, 0.4), cream = plastic(0xfff4f8, 0.35), cherry = plastic(0xe0213a, 0.25);
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; cake.add(m); return m;
    };
    mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 24), plastic(0xffffff, 0.3), 0, 0.01, 0);
    mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.12, 24), pink, 0, 0.08, 0);
    mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.025, 24), cream, 0, 0.14, 0);
    mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 20), cream, 0, 0.195, 0);
    mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.02, 20), pink, 0, 0.245, 0);
    for (let k = 0; k < 12; k++) {   // frosting drips round the bottom tier
      const an = k / 12 * Math.PI * 2;
      mesh(new THREE.SphereGeometry(0.03, 8, 6).scale(1, 1.5, 1), cream, Math.cos(an) * 0.188, 0.125, Math.sin(an) * 0.188);
    }
    for (let k = 0; k < 6; k++) { const an = (k + 0.5) / 6 * Math.PI * 2; mesh(new THREE.SphereGeometry(0.02, 8, 6), cherry, Math.cos(an) * 0.155, 0.16, Math.sin(an) * 0.155); }
    const cols = [0x47c4ff, 0xf2b417, 0x5cb85c, 0xff7ac6, 0xb07cff];
    const flame = new THREE.MeshStandardMaterial({ color: 0xffd23a, emissive: 0xff8a00, emissiveIntensity: 1.2, roughness: 0.4 });
    for (let k = 0; k < 5; k++) {
      const an = k / 5 * Math.PI * 2 + 0.3, x = Math.cos(an) * 0.07, z = Math.sin(an) * 0.07;
      mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.07, 6), plastic(cols[k], 0.4), x, 0.29, z);
      const f = mesh(new THREE.ConeGeometry(0.012, 0.035, 8), flame, x, 0.345, z); f.castShadow = false; this.flames.push(f);
    }
    g.add(cake);
    // party balloons, tied to the sand behind the cake (not off to the side, so the briefing view keeps them)
    const [cx, cz] = this.d.to;
    [[0.1, -0.6, 0xe0413a], [0.4, -0.4, 0x47c4ff], [-0.25, -0.8, 0xf2b417]].forEach(([ox, oz, col], i) => {
      const bl = new THREE.Group(), x = cx + ox, z = cz + oz, hgt = 0.85 + i * 0.12;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10).scale(1, 1.2, 1), plastic(col, 0.25)); ball.position.y = hgt; ball.castShadow = true; bl.add(ball);
      const knot = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.03, 6), plastic(col, 0.25)); knot.position.y = hgt - 0.125; knot.rotation.x = Math.PI; bl.add(knot);
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, hgt - 0.13, 4), plastic(0xffffff, 0.6)); str.position.y = (hgt - 0.13) / 2; bl.add(str);
      bl.position.set(x, t.heightAt(x, z), z); bl.userData.at = [x, z]; g.add(bl); this.balloons.push(bl);
    });
    // the party: three dolls in party hats round the cake
    const tints = [0xff7ac6, 0xf2b417, 0x47c4ff], hats = [0x47c4ff, 0xff7ac6, 0x5cb85c];
    this.dolls.forEach((_, i) => {
      const f = new Figure(3 + i, 0.42, tints[i]);
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.11, 10), plastic(hats[i], 0.4)); hat.position.y = 0.46; hat.castShadow = true; f.root.add(hat);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), plastic(0xffffff, 0.5)); pom.position.y = 0.52; f.root.add(pom);
      g.add(f.root); this.figs.push(f); this.hops.push(1 + i * 1.3);
    });
    this.place();
  }

  private get dolls(): [number, number][] {
    const [cx, cz] = this.d.to;
    // (on the camera side and the near end, so the default view shows them)
    return this.d.dolls ?? [[cx - 0.3, cz + 0.55], [cx + 0.25, cz + 0.6], [cx - 0.2, cz - 0.55]];
  }

  /** the cake, the dolls and the balloons sit on the sand (and Rexy at the start, while he waits) */
  private place() {
    const t = this.c.terrain, [cx, cz] = this.d.to;
    this.cake?.position.set(cx, this.floor(cx, cz), cz);
    for (const b of this.balloons) { const [x, z] = b.userData.at as [number, number]; b.position.set(x, t.heightAt(x, z), z); }
    this.dolls.forEach(([x, z], i) => {
      const r = this.figs[i]?.root; if (!r) return;
      r.position.set(x, t.heightAt(x, z), z);
      r.rotation.set(0, Math.atan2(cx - 0.6 - x, cz - z), 0);
    });
  }

  /** Rexy's pose: where he stands, how he's tipped, and his legs, arms, head, jaw and tail */
  private pose(x: number, y: number, z: number, o: { pitch?: number; roll?: number; legs?: number; arms?: number; head?: number; turn?: number; jaw?: number; tail?: number; tailUp?: number } = {}) {
    const r = this.rex; if (!r) return;
    r.g.position.set(x, y, z);
    r.g.rotation.set(o.pitch ?? 0, this.yaw, o.roll ?? 0, 'YXZ');
    r.legs[0].rotation.x = o.legs ?? 0; r.legs[1].rotation.x = -(o.legs ?? 0);
    r.arms.forEach((a, i) => { a.rotation.x = -0.7 + (i ? -1 : 1) * (o.arms ?? 0) * 0.3 + Math.abs(o.arms ?? 0) * 0.2; });
    r.head.rotation.set(o.head ?? 0, o.turn ?? 0, 0);
    r.jaw.rotation.x = o.jaw ?? 0;
    r.tail.rotation.set(0.03 + (o.tailUp ?? 0), o.tail ?? 0, 0);
    const tip = r.tail.getObjectByName('tailTip'); if (tip) tip.rotation.y = (o.tail ?? 0) * 0.8;
  }

  private party(dt: number) {
    this.clock += dt;
    for (const f of this.flames) { f.scale.set(1, 0.8 + Math.random() * 0.4, 1); }
    this.balloons.forEach((b, i) => { b.rotation.set(Math.sin(this.clock * 1.3 + i) * 0.06, 0, Math.cos(this.clock * 1.1 + i * 2) * 0.06); });
    for (const f of this.figs) f.update(dt);
  }

  idle(dt: number) {
    this.party(dt);
    this.focus.set(this.d.from[0], 0.5, this.d.from[1]);
    if (!this.rex) return;
    this.relayT -= dt; if (this.relayT <= 0) { this.relayT = 0.25; this.relay?.(); this.place(); }
    // the dolls bounce about, excited for the party
    this.figs.forEach((f, i) => {
      this.hops[i] -= dt;
      const u = -this.hops[i] / 0.35;
      if (u >= 1) this.hops[i] = 1.5 + ((i * 7 + Math.floor(this.clock)) % 5) * 0.5;
      const [x, z] = this.dolls[i];
      f.root.position.y = this.c.terrain.heightAt(x, z) + (u > 0 && u < 1 ? Math.sin(u * Math.PI) * 0.08 : 0);
    });
    // Rexy waits at the start, breathing, looking about, swishing his tail
    const k = this.clock, [x, z] = this.d.from;
    this.pose(x, this.floor(x, z), z, { pitch: Math.sin(k * 2) * 0.015, head: Math.sin(k * 0.9) * 0.08, turn: Math.sin(k * 0.6) * 0.35,
      jaw: Math.max(0, Math.sin(k * 0.8) - 0.85) * 2, tail: Math.sin(k * 1.4) * 0.25, arms: Math.sin(k * 3) * 0.3 });
    // now and then Rexy snorts, or the party dolls squeal for cake (chatter: the machines cut it)
    if ((this.chatT -= dt) <= 0) {
      this.chatT = 7 + (this.chatN % 3);
      const dolls = this.chatN++ % 2 === 1;
      this.c.sound.say(dolls ? 'yay' : 'snort', { prio: 1, wait: 1.5, gain: dolls ? 0.7 : 1 });
    }
  }

  start() {
    this.scan();
    this.ph = 'roar'; this.t = 0; this.s = 0; this.steps = 0;
    this.y = this.floorOn(0);
    if (this.cake) this.cake.visible = true;
    this.place();
    this.c.sound.say('roar'); this.c.shake(0.1);
    this.figs.forEach(f => f.play('point'));
  }

  update(dt: number): ToyStatus {
    this.t += dt;
    this.party(dt);
    const [hx, hz] = this.at(this.s);
    this.focus.set(hx, this.y + 0.4, hz);
    if (this.ph === 'roar') {
      // a big RAWR: head up, jaw wide, tiny arms up
      const u = Math.min(1, this.t / 0.25) * (this.t > ROAR - 0.3 ? (ROAR - this.t) / 0.3 : 1);
      this.pose(hx, this.y, hz, { pitch: -0.12 * u, head: -0.45 * u, jaw: 0.65 * u + Math.sin(this.t * 40) * 0.04 * u, arms: Math.sin(this.t * 30) * u, tail: Math.sin(this.t * 6) * 0.2 });
      if (this.t >= ROAR) { this.ph = 'walk'; this.t = 0; }
      return 'running';
    }
    if (this.ph === 'walk') return this.walk(dt);
    if (this.ph === 'teeter') {
      // toes over the edge: rock, flap the tiny arms, eep
      const w = Math.sin(this.t * 22);
      this.pose(hx, this.y, hz, { pitch: 0.12 + w * 0.12, roll: Math.sin(this.t * 13) * 0.08, arms: Math.sin(this.t * 38) * 1.6, jaw: 0.35, head: -0.25, tail: -w * 0.4, legs: w * 0.15 });
      if (this.t >= TEETER) { this.ph = 'fall'; this.t = 0; this.fallFrom = { s: this.s, y: this.y }; this.c.sound.say('whoa', { wait: 0.3 }); this.c.shake(0.06); }
      return 'running';
    }
    if (this.ph === 'fall') {
      // nose first into the pit
      const p = this.pit!, u = Math.min(1, this.t / FALL), e = u * u;
      const mid = Math.min((p.s0 + p.s1) / 2, p.s0 + 0.3);
      this.s = this.fallFrom.s + (mid - this.fallFrom.s) * Math.sin(u * Math.PI / 2);
      this.y = this.fallFrom.y + (p.floor - 0.04 - this.fallFrom.y) * e;
      const [x, z] = this.at(this.s);
      this.pose(x, this.y, z, { pitch: 0.2 + 0.9 * e, arms: Math.sin(this.t * 40) * 1.6, jaw: 0.5, head: -0.3, legs: -0.6 * e, tail: Math.sin(this.t * 20) * 0.3 });
      if (u >= 1) {
        this.ph = 'stuck'; this.t = 0;
        this.c.fx.clods(x + this.dir[0] * 0.3, p.floor + 0.05, z + this.dir[1] * 0.3, 40, this.dir[0], this.dir[1], 1.1);
        this.c.fx.clods(x, p.floor + 0.05, z, 25, -this.dir[0], -this.dir[1], 0.9);
        this.c.fx.dust(x, p.floor + 0.1, z, 30, 1.2);
        this.c.shake(0.22); this.c.sound.hit(1); this.c.sound.fx('boom');   // KA-THOOOM (then boing, as he flops up)
      }
      return 'running';
    }
    if (this.ph === 'stuck') {
      // wedged in up to his tummy: he flops back upright, so just his head, his tiny waving arms and his tail
      // poke out of the hole (his legs kick away down in the sand)
      const p = this.pit!, u = Math.min(1, this.t / 0.5), e = 1 - (1 - u) * (1 - u) * (1 - u), w = this.t * (1 - e * 0.4);
      const [x, z] = this.at(this.s);
      this.y = p.floor - 0.04 + (this.h0 - 0.4 - p.floor + 0.04) * e;
      this.pose(x, this.y, z, { pitch: 1.1 - 1.22 * e + Math.sin(w * 7) * 0.05, roll: Math.sin(w * 5) * 0.07, arms: Math.sin(this.t * 34) * 1.8, legs: Math.sin(this.t * 16) * 0.5,
        head: -0.45 * e + Math.sin(this.t * 9) * 0.1, turn: Math.sin(this.t * 3.5) * 0.5, jaw: 0.3 + Math.sin(this.t * 11) * 0.25, tail: Math.sin(this.t * 12) * 0.5, tailUp: 0.6 * e });
      // then the camera eases over to take in the party cheering too
      // (at most 1.7 along, so a pit far from the cake keeps Rexy on screen)
      const [cx, cz] = this.d.to, k = Math.min(0.45, 1.7 / Math.max(0.1, Math.hypot(cx - x, cz - z))) * Math.min(1, Math.max(0, (this.t - 0.4) / 1.2));
      this.focus.set(x + (cx - x) * k, this.h0, z + (cz - z) * k);
      if (this.t - dt < 0.12 && this.t >= 0.12) this.c.sound.fx('boing');
      if (this.t - dt < 0.35 && this.t >= 0.35) {
        this.figs.forEach(f => f.play('cheer'));
        const cy = this.floor(cx, cz);
        this.c.fx.confetti(cx, cy + 0.36, cz, 110);
        this.c.sound.fx('yay', { gain: 0.55 });   // (over at the cake, under Rexy's grumbling)
      }
      // wedged in, arms waving: grumpy Rexy (once the whoa's done)
      if (this.t - dt < 0.5 && this.t >= 0.5) this.c.sound.say('rexystuck', { wait: 1 });
      if (this.t >= STUCK) { this.winMsg = 'Gotcha! Rexy fell in the pit, and the cake is safe.'; return 'win'; }
      return 'running';
    }
    if (this.ph === 'chomp') return this.chomp(dt);
    if (this.ph === 'bonk') {
      // a digger in his way: he stamps and roars at it, and won't go on
      const w = Math.sin(this.t * 9);
      this.pose(hx, this.y + Math.max(0, w) * 0.03, hz, { pitch: -0.1, head: -0.4, jaw: 0.6 + Math.sin(this.t * 40) * 0.05, arms: Math.sin(this.t * 30) * 1.2, legs: w * 0.3, tail: Math.sin(this.t * 7) * 0.4 });
      // stamp! each time he comes down (about every 0.7 s)
      if (w < 0 && Math.sin((this.t - dt) * 9) >= 0) this.c.sound.fx('stomp');
      if (this.t >= 2) { this.failMsg = "RAWR!<small>Your digger was parked on his chalk line, so he stopped to roar at it! Park it off the line, then let's see</small>"; return 'fail'; }
      if (this.t - dt < 1 && this.t >= 1) { this.figs.forEach(f => f.play('headshake')); this.c.sound.say('nope', { wait: 0.8 }); }
    }
    return 'running';
  }

  /** stomp, stomp, stomp along the line, riding over whatever sand is under his big feet */
  private walk(dt: number): ToyStatus {
    this.s += this.d.speed * dt;
    const p = this.pit, end = this.end;
    if (this.s >= end) this.s = end;
    // his feet are big: he stands on the highest sand under them, so a skinny slot doesn't get him
    const want = Math.max(this.floorOn(this.s - 0.14), this.floorOn(this.s), this.floorOn(this.s + 0.14));
    this.y += (want - this.y) * Math.min(1, dt * 14);
    const ph = this.t * Math.PI / STEP, sw = Math.sin(ph);
    const [x, z] = this.at(this.s);
    this.pose(x, this.y + Math.abs(Math.cos(ph)) * 0.035, z, { pitch: 0.05, roll: sw * 0.07, legs: sw * 0.5, arms: Math.cos(ph * 2) * 0.4,
      head: Math.cos(ph * 2) * 0.06, turn: -sw * 0.08, tail: -sw * 0.3, jaw: 0.05 });
    // a footfall each time a leg reaches the end of its swing: thump, dust, shake
    const n = Math.floor(ph / Math.PI + 0.5);
    if (n > this.steps) {
      this.steps = n;
      const side = n % 2 ? 1 : -1, [fx, fz] = this.at(this.s + 0.15, side * 0.12);
      this.c.fx.dust(fx, this.floor(fx, fz) + 0.02, fz, 7, 0.5);
      this.c.shake(0.04); this.c.sound.fx('stomp', { gain: 0.8 });
    }
    if (this.s >= end) {
      this.t = 0;
      if (this.blockS >= 0) { this.ph = 'bonk'; this.c.sound.say('roar'); this.c.shake(0.08); }
      else if (p) { this.ph = 'teeter'; this.c.sound.say('eep'); this.figs.forEach(f => f.play('clap')); }
      else this.ph = 'chomp';
    }
    return 'running';
  }

  /** no pit: CHOMP, there goes the cake */
  private chomp(dt: number): ToyStatus {
    const tt = this.t, [x, z] = this.at(this.s), [cx, cz] = this.d.to;
    // wind up (head back, jaw wide), lunge, snap, then chew happily
    const wind = Math.min(1, tt / 0.45), lunge = tt < 0.45 ? 0 : tt < 0.65 ? (tt - 0.45) / 0.2 : Math.max(0, 1 - (tt - 0.65) / 0.6);
    const jaw = tt < 0.6 ? 0.75 * wind : tt < 0.65 ? 0.75 * (0.65 - tt) / 0.05 : 0.18 * Math.max(0, Math.sin((tt - 0.65) * 14));
    this.pose(x, this.y, z, { pitch: -0.12 * wind * (1 - lunge) + 0.42 * lunge, head: -0.35 * wind * (1 - lunge) + 0.55 * lunge, jaw,
      arms: tt > 0.7 ? Math.sin(tt * 20) * 0.6 : 0, tail: Math.sin(tt * (tt > 0.7 ? 14 : 4)) * 0.4, legs: tt > 0.9 ? Math.sin(tt * 12) * 0.12 : 0 });
    this.focus.set((x + cx) / 2, this.y + 0.3, (z + cz) / 2);
    if (tt - dt < 0.62 && tt >= 0.62) {
      // CHOMP: the cake bursts into pink and white crumbs
      if (this.cake) this.cake.visible = false;
      const cy = this.floor(cx, cz) + 0.18;
      for (let k = 0; k < 90; k++) {
        const a = Math.random() * Math.PI * 2, sp = 0.4 + Math.random() * 1.3;
        this.c.fx.spawn({ x: cx, y: cy, z: cz, vx: Math.cos(a) * sp, vy: 1.5 + Math.random() * 2.2, vz: Math.sin(a) * sp, size: 0.025 + Math.random() * 0.03,
          life: 1.6 + Math.random(), gravity: 4, drag: 1, grow: 0, ground: true, color: k % 3 ? 0xff8fbf : k % 2 ? 0xfff4f8 : 0xe0213a });
      }
      this.c.sound.say('chomp'); this.c.sound.fx('splat'); this.c.shake(0.15); this.c.sound.hit(0.6);
    }
    // then he chews away happily, while the party dolls facepalm (and a beat later their "oh no", the high take, under him)
    if (tt - dt < 0.9 && tt >= 0.9) this.c.sound.say('nomnom', { wait: 0.4 });
    if (tt - dt < 0.95 && tt >= 0.95) this.figs.forEach(f => f.play('facepalm'));
    if (tt - dt < 1.35 && tt >= 1.35) this.c.sound.fx('ohno', { take: 1, gain: 0.6 });
    if (tt >= CHOMP) { this.failMsg = `CHOMP!<small>${this.why}</small>`; return 'fail'; }
    return 'running';
  }

  stop() {
    this.ph = 'wait'; this.t = 0; this.s = 0; this.chatT = 6;
    if (this.cake) this.cake.visible = true;
    for (const f of this.figs) f.pose();
    this.idle(0);
  }

  /** for toysim: what he's up to */
  trace() { return `${this.ph} s=${this.s.toFixed(2)} y=${this.y.toFixed(3)} h0=${this.h0.toFixed(3)} dip=${this.dip.toFixed(3)} pit=${this.pit ? `${this.pit.s0.toFixed(2)}..${this.pit.s1.toFixed(2)} floor ${this.pit.floor.toFixed(3)}` : 'none'}`; }
}
