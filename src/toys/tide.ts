import * as THREE from 'three';
import type { Rect } from '../levels';
import { FloodMeter, type Source } from '../water';
import { Figure } from '../people';
import { edgeSeeds, levelFill } from './fill';
import { dollhouse, levelPost, plastic, type Dollhouse } from './props';
import { floorAt, solidRect, type Toy, type ToyCtx, type ToyStatus } from './index';

// High Tide at the Dollhouse: the sea comes in along one edge (Water's edge source, rising to `max`), and your
// sand wall across the gap between the dunes has to keep the dolls' garden tea party dry. While you build it's low
// tide (levelFill, so you can see the sea). If the sea gets in, the dolls topple and the whole dollhouse floats off.

export interface TideDef {
  kind: 'tide';
  /** the sea: which edge, its level at the start, how fast it rises, and where it stops (edge source max) */
  side: 'n' | 's' | 'e' | 'w'; level: number; rise: number; max: number;
  /** how long the tide runs (seconds) */
  seconds: number;
  erosion?: number; soak?: number;
  /** low tide, while you build (and where the run starts from) */
  low?: number;
  /** the garden that has to stay dry (FloodMeter, with this tolerance), and the dolls at the tea party */
  garden: Rect; tolerance?: number;
  dolls: [number, number][];
  table?: [number, number];
  /** the dollhouse (solid), and the striped posts with the blue high-tide band */
  house: Rect & { top: number };
  posts: [number, number][]; band: number;
  /** the sea monster and the rubber duck, out in the sea */
  monster?: [number, number]; duck?: [number, number];
  /** the gap between the dunes: x from, x to, and the dunes' line (z) */
  gap?: [number, number, number];
  /** the kid's words: the fail lines for a low bit (fail), a gap at the dune ends (ends), and no wall at all (none) */
  text?: { goal?: string; brief?: string[]; win?: string; fail?: string; ends?: string; none?: string };
}

// WET: a doll in deeper water than this goes over. IN_VOL: once this much sea is in the garden, it's through.
// FLOAT_S: how long the dollhouse floats about before the verdict
const WET = 0.02, PARTY_S = 3.4, IN_VOL = 0.004, FLOAT_S = 4;
const DOLL_TINT = [0xff7ac6, 0xb07cff, 0x47c4ff];

export class TideToy implements Toy {
  readonly goal: string;
  readonly brief: string[];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private figs: Figure[];
  private down: boolean[] = [];
  private meter: FloodMeter | null = null;
  private t = 0;
  private phase: 'run' | 'float' | 'party' = 'run';
  private pt = 0;
  private fillT = 0;
  private mask: Uint8Array = new Uint8Array(0);
  private weak = new THREE.Vector3();
  /** the lowest top of the wall across the gap, and how much of the gap has any wall at all */
  private crestMin = 0; private built = 0;
  /** the lowest top away from the dune ends (high enough there, low at an end: the sea sneaks round it) */
  private midMin = 0;
  /** the wall's height across the gap when the run started (for tuning: bal.ts prints report()) */
  private profile = '';
  /** where each doll hops from (the start of a hop), and to (the wall top, or the roof) */
  private from: THREE.Vector3[] = [];
  private to: THREE.Vector3[] = [];
  // visuals (not there headless)
  private g: THREE.Group | null = null;
  private house: Dollhouse | null = null;
  private houseY = 0;
  private monster: Monster | null = null;
  private duck: THREE.Group | null = null;
  /** where the duck's floating (your machines nudge it out of the way) */
  private duckP = new THREE.Vector2();
  private party: THREE.Group | null = null;
  private rainbow: THREE.Group | null = null;
  private bow: THREE.MeshBasicMaterial[] = [];
  private clock = 0;
  /** the sea (Water's edge source: once it's through the wall it surges a little higher, so the garden floods) */
  private sea: Extract<Source, { kind: 'edge' }> | null = null;
  /** how long the dollhouse has been afloat (-1: not yet), and which way it drifts */
  private afloat = -1;
  private drift = new THREE.Vector2();
  private lap = 0;
  /** the dollhouse while it floats: where it is, how far it's gone, how afloat it is (0 sliding, 1 bobbing) and its spin */
  private hp = new THREE.Vector2();
  private gone = 0; private wet = 0; private spin = 0;
  /** how much sea is in the garden (volume), and the garden's cells */
  private inVol = 0;
  private cells: number[] | null = null;
  /** sound: the next bit of chatter while you build (and whose turn), and the tea table going over (once a run) */
  private chatT = 5; private chatN = 0; private tipped = false;

  constructor(private d: TideDef, private c: ToyCtx) {
    this.goal = d.text?.goal ?? '🌊 Keep the high tide out of the dollhouse garden';
    this.brief = d.text?.brief ?? [this.goal];
    this.figs = d.dolls.map((_, i) => new Figure(4 + (i % 3), 0.48, DOLL_TINT[i % 3]));
    this.down = d.dolls.map(() => false);
  }

  private get gap(): [number, number, number] { return this.d.gap ?? [-1.8, 1.8, -2]; }
  private get low() { return this.d.low ?? this.d.level - 0.04; }

  setup() {
    this.moor(true);
    this.c.water.reset(null);
  }

  /** the dollhouse is solid (the sea goes round it), until it floats off */
  private moor(on: boolean) {
    const h = this.d.house, t = this.c.terrain;
    if (on) { solidRect(t, this.c.wallTop, h.x0, h.z0, h.x1, h.z1, h.top); return; }
    for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
      const x = t.wx(i), z = t.wz(j), k = t.idx(i, j);
      if (x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1) { t.solid[k] = 0; this.c.wallTop[k] = 0; }
    }
  }

  /** how much sea has got into the garden (as a volume): a puddle's worth and it's through */
  private seaIn() {
    const t = this.c.terrain, w = this.c.water.w, r = this.d.garden;
    if (!this.cells) {
      this.cells = [];
      for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) { const x = t.wx(i), z = t.wz(j); if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) this.cells.push(t.idx(i, j)); }
    }
    let v = 0;
    for (const k of this.cells) v += w[k];
    return this.inVol = v * t.cell * t.cell;
  }

  visuals(g: THREE.Group) {
    this.g = g;
    const h = this.d.house;
    // the dollhouse, its door facing the garden and the sea
    const hw = h.x1 - h.x0, hd = h.z1 - h.z0;
    this.house = dollhouse({ w: hw, d: hd, h: 0.6 });
    this.house.g.rotation.y = Math.PI;
    g.add(this.house.g);
    // the striped posts with the blue high-tide band
    for (const [x, z] of this.d.posts) { const p = levelPost(this.d.band, 0x2f7bff); p.position.set(x, 0, z); p.scale.set(2, 1, 2); g.add(p); }
    // the tea party: a little table, a teapot and cups
    if (this.d.table) { this.party = teaParty(); g.add(this.party); }
    for (const f of this.figs) g.add(f.root);
    if (this.d.monster) { this.monster = seaMonster(); this.monster.g.scale.setScalar(1.5); g.add(this.monster.g); }
    if (this.d.duck) { this.duck = rubberDuck(); this.duckP.set(...this.d.duck); g.add(this.duck); }
    // the rainbow, for when it holds
    this.rainbow = new THREE.Group();
    const cols = [0xff4b4b, 0xff9a2e, 0xffe14a, 0x5fd35a, 0x4aa8ff, 0x9a6bff];
    const [x0, x1, gz] = this.gap, span = (x1 - x0) / 2 + 0.2;
    // it turns round its upright to face whichever camera is drawing it, so it never goes edge-on as the result
    // camera swings round (set just before each arc's drawn, while its matrices can still change this frame)
    const rb = this.rainbow, at = new THREE.Vector3(), eye = new THREE.Vector3();
    const face = (_r: unknown, _s: unknown, cam: THREE.Camera) => {
      at.setFromMatrixPosition(rb.matrixWorld); eye.setFromMatrixPosition(cam.matrixWorld);
      const a = Math.atan2(eye.x - at.x, eye.z - at.z);
      if (rb.rotation.y !== a) { rb.rotation.y = a; rb.updateMatrixWorld(true); }
    };
    cols.forEach((c, i) => {
      const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(span - i * 0.075, 0.042, 6, 40, Math.PI), m);
      arc.renderOrder = 3; arc.onBeforeRender = face; rb.add(arc); this.bow.push(m);
    });
    this.rainbow.position.set((x0 + x1) / 2, 0.6, gz - 1.3);
    this.rainbow.visible = false;
    g.add(this.rainbow);
    this.pose();
  }

  /** everything back where it starts: dolls round the table, the house on its lawn, the monster in the sea */
  private pose() {
    const t = this.c.terrain, h = this.d.house;
    this.d.dolls.forEach(([x, z], i) => {
      const r = this.figs[i].root, [tx, tz] = this.d.table ?? [x, z - 1];
      r.visible = true; r.position.set(x, t.heightAt(x, z), z);
      r.rotation.set(0, Math.atan2(tx - x, tz - z), 0);
    });
    if (this.house) {
      const cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
      this.houseY = Math.min(t.heightAt(cx, h.z0 + 0.1), t.heightAt(cx, cz)) - 0.01;
      this.house.g.position.set(cx, this.houseY, cz); this.house.g.rotation.set(0, Math.PI, 0); this.house.door.rotation.y = 0;
    }
    if (this.party && this.d.table) { const [x, z] = this.d.table; this.party.position.set(x, t.heightAt(x, z), z); this.party.rotation.set(0, 0, 0); }
    if (this.rainbow) { this.rainbow.visible = false; for (const m of this.bow) m.opacity = 0; }
  }

  /** the sea's surface at a point (or the sand, if it's dry there) */
  private surf(x: number, z: number) { return this.c.terrain.heightAt(x, z) + this.c.water.depthAt(x, z); }

  private animSea(dt: number, level: number) {
    this.clock += dt;
    const m = this.monster, k = this.clock;
    if (m && this.d.monster) {
      const [mx, mz] = this.d.monster, [gx0, gx1, gz] = this.gap;
      m.g.position.set(mx, level - 0.04 + Math.sin(k * 1.6) * 0.025 - m.sink, mz);
      m.g.rotation.y = Math.atan2((gx0 + gx1) / 2 - 1 - mx, gz - 1.6 - mz);
      m.humps.forEach((hp, i) => { hp.position.y = Math.sin(k * 2.4 - i * 0.9) * 0.035; });
      m.neck.rotation.x = 0.25 + Math.sin(k * 1.3) * 0.08 - m.rear; m.head.rotation.x = -m.neck.rotation.x * 0.8;
      m.head.rotation.z = Math.sin(k * 0.9) * 0.12;
      m.tail.rotation.z = 0.4 + Math.sin(k * 3) * 0.3;
    }
    if (this.duck && this.d.duck) {
      // bobbing about, and bumped along by any machine that comes too close (driving into it: quack! at most every
      // 3 s; one just parked beside it, or the duck drifting up to one, doesn't)
      for (const mc of this.c.machines?.() ?? []) {
        const dx = this.duckP.x - mc.x, dz = this.duckP.y - mc.z, dl = Math.hypot(dx, dz);
        if (dl < 0.75 && dl > 1e-3) this.duckP.addScaledVector(new THREE.Vector2(dx, dz), (0.75 - dl) / dl * Math.min(1, dt * 6));
        if (dl < 0.68) this.c.sound.fx('quack', { gap: 3 });
      }
      const x = this.duckP.x + Math.sin(k * 0.4) * 0.15, z = this.duckP.y;
      this.duck.position.set(x, Math.max(this.surf(x, z), level - 0.01) - 0.035 + Math.sin(k * 2.2) * 0.012, z);
      this.duck.rotation.set(Math.sin(k * 1.7) * 0.12, 2.6 + Math.sin(k * 0.5) * 0.5, Math.sin(k * 2.1) * 0.1);
    }
  }

  idle(dt: number) {
    this.pose();
    for (const f of this.figs) f.update(dt);
    if (!this.g) return;
    // low tide: the sea sits on the beach, and you can see where it'd seep in (4 times a second is plenty)
    this.fillT -= dt;
    if (this.fillT <= 0) { this.fillT = 0.25; this.mask = levelFill(this.c, edgeSeeds(this.c.terrain, this.d.side), this.low, this.mask); }
    if (this.monster) { this.monster.rear = 0; this.monster.sink = 0; this.monster.smile(1); }
    this.animSea(dt, this.low);
    const r = this.d.garden; this.focus.set((r.x0 + r.x1) / 2, 0.5, (r.z0 + r.z1) / 2);
    // now and then the monster burbles happily, or the dolls chat over their tea (chatter: the machines cut it)
    if ((this.chatT -= dt) <= 0) { this.chatT = 7 + (this.chatN % 3); this.c.sound.say(this.chatN++ % 2 ? 'teaparty' : 'burble', { prio: 1, wait: 1.5 }); }
  }

  /** how high the wall is across the gap: the lowest of its tops (and where), sticks and all */
  private crest() {
    const t = this.c.terrain, [x0, x1, gz] = this.gap;
    let lo = Infinity, n = 0, hi = 0; this.profile = ''; this.midMin = Infinity;
    for (let x = x0 + 0.05; x <= x1 - 0.05; x += 0.1) {
      let top = -1, tz = gz;
      for (let z = gz - 0.8; z <= gz + 0.6; z += 0.1) { const y = floorAt(t, this.c.wallTop, x, z); if (y > top) { top = y; tz = z; } }
      if (top < lo) { lo = top; this.weak.set(x, top, tz); }
      n++; if (top >= this.d.band - 0.08) hi++;
      if (Math.min(x - x0, x1 - x) >= 0.6) this.midMin = Math.min(this.midMin, top);
      this.profile += top.toFixed(2).slice(1) + ' ';
    }
    this.crestMin = lo; this.built = hi / Math.max(1, n);
    return lo;
  }

  start() {
    this.moor(true);
    this.pose();
    this.t = 0; this.pt = 0; this.phase = 'run'; this.down = this.d.dolls.map(() => false);
    this.sea = { kind: 'edge', side: this.d.side, level: this.d.level, rise: this.d.rise, max: this.d.max, from: -6.4, to: 6.4 };
    this.c.water.reset({ sources: [this.sea],
      soak: this.d.soak ?? 0.0005, erosion: this.d.erosion ?? 0.5 });
    // the run starts from the low tide you could see while you built
    this.mask = levelFill(this.c, edgeSeeds(this.c.terrain, this.d.side), this.low, this.mask);
    this.c.water.active = true;
    this.meter = new FloodMeter([this.d.garden], this.d.tolerance ?? 0.1);
    this.crest(); this.start0 = this.profile;
    this.focus.copy(this.weak);
    // the sea monster rears up with a gargly roar (and splashes down), then "here comes the tide!" once it's done
    this.c.sound.say('seamonster');
    this.c.sound.say('tide', { prio: 4.9, wait: 4 });
    this.tipped = false;
    if (this.monster) { this.monster.rear = 0; this.monster.sink = 0; this.monster.smile(1); }
  }

  private level() { return Math.min(this.d.max, this.d.level + this.d.rise * this.t); }

  update(dt: number): ToyStatus {
    this.t += dt;
    const w = this.c.water, t = this.c.terrain;
    w.step(dt);
    const lvl = this.level();
    this.animSea(dt, lvl);
    // the sea: one wave swell while the tide comes in (rises and falls with it), then quiet. A constant wash just
    // read as noise; the wave-lap splashes against your wall carry the rest
    const rise = Math.min(1, (lvl - this.low) / Math.max(0.01, this.d.max - this.low));
    const swell = this.phase === 'run' ? Math.sin(Math.PI * rise) : 0;
    if (swell > 0.02) this.c.sound.loop('sea', 0.6 * swell);
    if (this.phase === 'run') this.running(dt);
    // a doll standing in water goes over (and once the sea's in, it's all over)
    this.d.dolls.forEach(([x, z], i) => {
      if (!this.down[i] && w.depthAt(x, z) > WET) {
        this.down[i] = true; this.c.sound.splash(0.4);
        this.c.fx.splash(x, t.heightAt(x, z) + 0.03, z, 12, 0, 0, 0.8, 0.02);
      }
    });
    const flooded = this.meter!.update(dt, w), through = this.seaIn() > IN_VOL;
    if (this.phase === 'run' && (this.down.some(Boolean) || flooded || through)) {
      this.phase = 'float'; this.pt = 0; this.afloat = -1;
      // it's through! the sea surges in after it, so the garden really floods
      if (this.sea) this.sea.max = this.d.band + 0.02;
      this.c.sound.fx('fwoosh'); this.c.shake(0.06);   // (and a beat later, eep!)
      this.failMsg = this.why();
    }
    if (this.phase === 'float') { w.step(dt); return this.floating(dt); }
    if (this.phase === 'party') return this.partying(dt);
    for (const f of this.figs) f.update(dt);
    // it held
    if (this.t >= this.d.seconds) {
      this.phase = 'party'; this.pt = 0;
      this.winMsg = this.d.text?.win ?? 'High and dry! The tea party is saved.';
      this.crest();
      const [x0, x1] = this.gap, n = this.d.dolls.length;
      this.from = this.figs.map(f => f.root.position.clone());
      this.to = this.d.dolls.map((_, i) => {
        const x = x0 + 0.5 + (x1 - x0 - 1) * (n > 1 ? i / (n - 1) : 0.5);
        let top = -1, tz = this.gap[2];
        for (let z = this.gap[2] - 1.4; z <= this.gap[2] + 0.8; z += 0.1) { const y = floorAt(t, this.c.wallTop, x, z); if (y > top) { top = y; tz = z; } }
        return new THREE.Vector3(x, top, tz);
      });
      this.c.sound.say('woohoo');
    }
    return 'running';
  }

  /** what went wrong, from the wall as it was when the tide came: nothing there, the ends, or a low bit */
  private why() {
    const tx = this.d.text, [x0, x1] = this.gap;
    if (this.built < 0.4) return tx?.none ?? 'SPLOOSH!<small>Nothing stopped the sea! Push the heaps into the gap between the dunes, higher than the blue line</small>';
    // (the ends only if they're clearly lower than a good high middle: a wall that's just too low all over is a low bit)
    const ends = Math.min(this.weak.x - x0, x1 - this.weak.x) < 0.6 && this.midMin >= this.d.band - 0.02 && this.weak.y < this.midMin - 0.03;
    if (ends) return tx?.ends ?? 'SPLOOSH!<small>The sea sneaked round the end of your wall. Join it right up to the dunes, higher than the blue line</small>';
    return tx?.fail ?? 'SPLOOSH!<small>The sea found the low bit of your wall. Build it higher than the blue line, all the way from dune to dune</small>';
  }

  /** the tide comes in: splashes along the front, the camera on the weakest bit of the wall */
  private running(dt: number) {
    const t = this.c.terrain, w = this.c.water, [x0, x1, gz] = this.gap;
    if (this.monster) {
      // the sea monster rears up and splashes down: here comes the tide!
      const u = this.t / 1.1;
      this.monster.rear = u < 1 ? Math.sin(u * Math.PI) * 0.7 : 0;
      if (this.t - dt < 0.75 && this.t >= 0.75 && this.d.monster) {
        const [mx, mz] = this.d.monster;
        this.c.fx.splash(mx, this.level(), mz, 40, 0, 0, 1.6, 0.035); this.c.sound.splash(1); this.c.shake(0.08);
      }
    }
    // the duck rides in on the tide, as far as the water goes
    if (this.duck && this.d.duck) {
      const p = this.duckP;
      if (w.depthAt(p.x, p.y + 0.25) > 0.03 && p.y < gz - 0.9) p.y += dt * 0.12;
      if (this.t >= 8.5 && this.t - dt < 8.5) this.c.sound.say('quack', { prio: 3, wait: 1 });   // (after "here comes the tide!"; anything that matters cuts it)
    }
    // waves lap at the front, mostly round the gap
    if (this.g) for (let k = 0; k < 3; k++) {
      const x = x0 - 0.3 + Math.random() * (x1 - x0 + 0.6);
      for (let z = gz + 1.0; z > gz - 3.5; z -= 0.1) if (w.depthAt(x, z) > 0.006) {
        if (Math.random() < 0.5) this.c.fx.splash(x, t.heightAt(x, z) + w.depthAt(x, z), z, 2, 0, 0.4, 0.5, 0.016);
        break;
      }
    }
    // watch the weakest bit of the wall: that's where the sea will try first
    const y = Math.max(this.weak.y, this.level());
    this.focus.lerp(new THREE.Vector3(this.weak.x * 0.6, y, this.weak.z + 0.4), Math.min(1, dt * 2));
    this.lap -= dt;
    if (this.lap <= 0 && this.t > 4) { this.lap = 0.7 + Math.random() * 0.6; this.c.sound.splash(0.12 + Math.random() * 0.1); }
  }

  /** the sea's in: the dolls go over, the garden floods, then the whole dollhouse floats off with them waving
   *  from the roof */
  private floating(dt: number): ToyStatus {
    const p = this.pt += dt, w = this.c.water, h = this.d.house, hs = this.house;
    const cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
    if (p >= 0.3 && p - dt < 0.3) this.c.sound.say('eep', { wait: 0.5 });   // (just after the sea's fwoosh through the wall)
    this.figs.forEach((f, i) => {
      if (this.afloat < 0.3 && this.down[i]) f.root.rotation.x = Math.min(Math.PI / 2, f.root.rotation.x + dt * 6);
      f.update(dt);
    });
    if (this.party && this.d.table && w.depthAt(...this.d.table) > WET) {
      if (!this.tipped) { this.tipped = true; this.c.sound.fx('clatter'); }   // the tea things go over
      this.party.rotation.z = Math.min(1.4, this.party.rotation.z + dt * 3);
    }
    // the flood gets to the house (or near enough): off it goes
    if (this.afloat < 0 && (w.depthAt(cx, h.z0 - 0.15) > 0.008 || p > 4)) {
      this.afloat = 0; this.hp.set(cx, cz); this.gone = 0; this.wet = 0; this.spin = 0;
      this.moor(false);   // the flood can have its lawn now
      // off into the flood: toward the gap, unless it's deeper another way, and round any machine in the way
      const ms = this.c.machines?.() ?? [];
      let best = -Infinity; this.drift.set(0, -1);
      for (let a = -1.05; a <= 1.06; a += 0.35) {
        const dx = Math.sin(a), dz = -Math.cos(a);
        let score = -Math.abs(a) * 0.004;
        for (const r of [0.9, 1.4, 1.9]) score += w.depthAt(cx + dx * r, cz + dz * r);
        if (ms.some(m => segDist(m.x, m.z, cx, cz, cx + dx * 2.2, cz + dz * 2.2) < 1.15)) score -= 1;
        if (score > best) { best = score; this.drift.set(dx, dz); }
      }
      this.c.sound.splash(0.8); this.c.shake(0.05);
    }
    if (this.afloat < 0 || !hs) {
      if (this.afloat >= 0) this.afloat += dt;
      this.focus.lerp(new THREE.Vector3((this.weak.x + cx) / 2, 0.6, (this.weak.z + h.z0) / 2), Math.min(1, dt * 2));
      return this.afloat > FLOAT_S ? 'fail' : 'running';
    }
    // it slides off its lawn on the flood, then bobs and turns once it's really afloat
    const ft = this.afloat += dt, lift = Math.min(1, ft / 0.6), t = this.c.terrain;
    let sand = 0, top = -1;
    for (const [ox, oz] of [[0, 0], [-0.55, 0], [0.55, 0], [0, -0.5], [0, 0.5]]) {
      const x = this.hp.x + ox, z = this.hp.y + oz;
      sand = Math.max(sand, t.heightAt(x, z));
      if (w.depthAt(x, z) > 0.004) top = Math.max(top, this.surf(x, z));
    }
    this.wet += ((top > sand + 0.015 ? 1 : 0) - this.wet) * Math.min(1, dt * 2);
    const sp = (0.4 + 0.3 * this.wet) * Math.min(1, ft / 0.5) * (this.gone < 1.7 ? 1 : 0.2);
    this.hp.addScaledVector(this.drift, sp * dt); this.gone += sp * dt;
    const hx = this.hp.x, hz = this.hp.y;
    const y = Math.max(sand - 0.01 + 0.03 * lift, top - 0.05) + Math.sin(ft * 3.2) * 0.025 * this.wet;
    this.spin += dt * (0.15 + 0.7 * this.wet);
    hs.g.position.set(hx, y, hz);
    hs.g.rotation.set(Math.sin(ft * 2.3) * 0.07 * this.wet, Math.PI + this.spin, Math.sin(ft * 1.9) * 0.08 * this.wet + 0.03 * lift * (1 - this.wet));
    hs.door.rotation.y = Math.min(1.3, ft * 2);
    if (ft >= 0.15 && ft - dt < 0.15) this.c.sound.fx('creak');   // the door swings open (just after the KER-SPLOOSH)
    // bloop as it bobs, once it's really afloat (each time it dips)
    if (this.wet > 0.5 && Math.floor(ft * 3.2 / Math.PI) > Math.floor((ft - dt) * 3.2 / Math.PI)) this.c.sound.fx('bloop');
    // spray off the front as it goes, and all round once it's bobbing
    if (Math.random() < 0.7) {
      const a = Math.random() * Math.PI * 2, f = Math.random() < 0.6 ? 1 : 0;
      const sx = f ? hx + this.drift.x * 0.75 + (Math.random() - 0.5) * 0.8 : hx + Math.cos(a) * 0.8, sz = f ? hz + this.drift.y * 0.75 : hz + Math.sin(a) * 0.7;
      this.c.fx.splash(sx, y + 0.02, sz, 2, f ? this.drift.x * 0.6 : Math.cos(a) * 0.5, f ? this.drift.y * 0.6 : Math.sin(a) * 0.5, 0.6, 0.02);
    }
    // the dolls scramble up onto the roof and wave bye-bye
    if (ft >= 0.3 && ft - dt < 0.3) this.from = this.figs.map(f => f.root.position.clone());
    if (ft >= 0.3) {
      const ry = hs.g.rotation.y, ridge = 0.98;
      this.figs.forEach((f, i) => {
        const lz = (i - (this.figs.length - 1) / 2) * 0.34, u = Math.min(1, (ft - 0.3 - i * 0.12) / 0.45);
        if (u >= 0 && u - dt / 0.45 < 0) this.c.sound.fx('hup', { gap: 0.08 });
        if (u < 0) return;
        const to = new THREE.Vector3(hx + Math.sin(ry) * lz, y + ridge, hz + Math.cos(ry) * lz), fr = this.from[i];
        f.root.position.lerpVectors(fr, to, u); f.root.position.y += Math.sin(u * Math.PI) * 0.45;
        f.root.rotation.set(0, Math.atan2(4 - hx, 6 - hz) + (i - 1) * 0.25, 0);   // waving at the camera
        if (u >= 1 && f.root.userData.waved !== true) { f.root.userData.waved = true; f.play('wave'); }
      });
    }
    if (ft >= 0.9 && ft - dt < 0.9) this.c.sound.say('byee');
    this.focus.lerp(new THREE.Vector3(hx, y + 0.3, hz), Math.min(1, dt * 2.5));
    return ft >= FLOAT_S ? 'fail' : 'running';
  }

  /** it held: the monster sulks off, a rainbow, and the dolls climb up on your wall to wave */
  private partying(dt: number): ToyStatus {
    const p = this.pt += dt;
    if (this.monster) { this.monster.smile(-1); this.monster.sink = Math.min(0.9, Math.max(0, p - 0.3) * 0.5); }
    if (this.rainbow) { this.rainbow.visible = true; this.bow.forEach(m => { m.opacity = Math.min(0.75, p * 0.5); }); this.rainbow.position.y = this.crestMin + 0.05; }
    this.figs.forEach((f, i) => {
      const s = 0.2 + i * 0.18; if (p >= s && p - dt < s) this.c.sound.fx('hup');   // each doll hops up onto your wall
      const u = Math.min(1, Math.max(0, (p - 0.2 - i * 0.18) / 0.8)), r = f.root, fr = this.from[i], to = this.to[i];
      r.position.lerpVectors(fr, to, u); r.position.y += Math.sin(u * Math.PI) * 0.5;
      r.rotation.set(0, Math.atan2(to.x - fr.x, to.z - fr.z) * (1 - u) + 0.6 * u, 0);
      if (u >= 1 && r.userData.waved !== true) { r.userData.waved = true; f.play(i === 1 ? 'cheer' : 'wave'); }
      f.update(dt);
    });
    // the monster sinks off with a sad trombone (the short take, after the dolls' woo-hoo), then confetti: the
    // dolls on your wall cheer (quietly, under it) and beep beep
    if (p >= 1.2 && p - dt < 1.2) this.c.sound.say('wahwah', { take: 1, wait: 0.4 });
    if (p >= 1.4 && p - dt < 1.4) {
      const [x0, x1, gz] = this.gap;
      this.c.fx.confetti((x0 + x1) / 2, this.crestMin + 0.6, gz, 140); this.c.sound.go();
      this.c.sound.fx('yay', { gain: 0.6 });
    }
    const mid = this.to[1] ?? this.weak;
    this.focus.lerp(new THREE.Vector3(mid.x, mid.y + 0.2, mid.z + 0.6), Math.min(1, dt * 2));
    return p >= PARTY_S ? 'win' : 'running';
  }

  private start0 = '';
  report() { return `wall tops across the gap at the start: ${this.start0}`; }
  trace() {
    return `lvl=${this.level().toFixed(3)} crest=${this.crestMin.toFixed(3)}@${this.weak.x.toFixed(1)} dolls=${this.d.dolls.map(([x, z], i) => `${this.down[i] ? 'X' : 'o'}${this.c.water.depthAt(x, z).toFixed(3)}`).join(' ')} meter=${(this.meter?.levels[0] ?? 0).toFixed(2)} share=${(this.meter?.shares[0] ?? 0).toFixed(3)} in=${this.inVol.toFixed(4)} eroded=${this.c.water.eroded.toFixed(3)} ${this.phase}`;
  }

  stop() {
    this.moor(true);
    this.c.water.reset(null);
    this.phase = 'run'; this.pt = 0; this.fillT = 0; this.afloat = -1; this.chatT = 6;
    this.figs.forEach(f => { f.root.rotation.set(0, 0, 0); f.root.userData.waved = false; f.pose(); });
    if (this.d.duck) this.duckP.set(...this.d.duck);
    this.pose();
  }
}

/** how far a point is from a line segment */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, u = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - ax - dx * u, pz - az - dz * u);
}

// ---------------------------------------------------------------------------------------------------------------
// THE SEA MONSTER, THE RUBBER DUCK AND THE TEA PARTY (only this scene's, so they live here)

interface Monster { g: THREE.Group; neck: THREE.Group; head: THREE.Group; humps: THREE.Object3D[]; tail: THREE.Group; rear: number; sink: number; smile(s: number): void }

/** a goofy green sea monster: a long neck, a big head with googly eyes and a huge grin, humps behind */
function seaMonster(): Monster {
  const g = new THREE.Group(), green = plastic(0x45c46a, 0.4), belly = plastic(0xb8f07a, 0.45), purple = plastic(0x9a5bff, 0.4);
  const white = plastic(0xffffff, 0.25), black = plastic(0x15151a, 0.15), pink = plastic(0xff8fb8, 0.5), mouth = plastic(0x7a1830, 0.5);
  const mesh = (p: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o;
  };
  // the neck leans forward out of the water, the head on top
  const neck = new THREE.Group(); g.add(neck);
  mesh(neck, new THREE.CylinderGeometry(0.09, 0.13, 0.55, 12), green, 0, 0.22, 0);
  mesh(neck, new THREE.CylinderGeometry(0.075, 0.105, 0.5, 12), belly, 0, 0.2, 0.04).scale.set(0.9, 1, 0.7);
  const head = new THREE.Group(); head.position.set(0, 0.52, 0.04); neck.add(head);
  mesh(head, new THREE.SphereGeometry(0.16, 18, 14), green).scale.set(1.05, 0.9, 1.1);
  mesh(head, new THREE.SphereGeometry(0.12, 16, 12), green, 0, -0.04, 0.13).scale.set(1.1, 0.75, 1);
  for (const s of [-1, 1]) {
    // googly eyes on top, cheeks, nostrils and little purple horns
    mesh(head, new THREE.SphereGeometry(0.058, 14, 10), white, s * 0.07, 0.12, 0.06);
    mesh(head, new THREE.SphereGeometry(0.03, 10, 8), black, s * 0.075, 0.125, 0.11);
    mesh(head, new THREE.SphereGeometry(0.01, 6, 4), white, s * 0.068, 0.138, 0.135);
    mesh(head, new THREE.SphereGeometry(0.03, 8, 6), pink, s * 0.12, -0.02, 0.15).scale.set(1, 0.6, 0.5);
    mesh(head, new THREE.SphereGeometry(0.012, 6, 4), black, s * 0.035, 0.01, 0.245);
    const horn = mesh(head, new THREE.ConeGeometry(0.03, 0.09, 8), purple, s * 0.1, 0.17, -0.06); horn.rotation.z = -s * 0.4;
  }
  // the big grin (turn it over for a pout), with two buck teeth
  const grin = new THREE.Group(); grin.position.set(0, -0.06, 0.235); head.add(grin);
  mesh(grin, new THREE.TorusGeometry(0.075, 0.018, 6, 16, Math.PI), mouth).rotation.z = Math.PI;
  for (const s of [-1, 1]) mesh(grin, new THREE.BoxGeometry(0.025, 0.03, 0.01), white, s * 0.016, -0.012, 0.012);
  // three humps behind, getting smaller, each with a purple fin
  const humps: THREE.Object3D[] = [];
  for (let i = 0; i < 3; i++) {
    const hp = new THREE.Group(), r = 0.15 - i * 0.03; hp.userData.z = -0.32 - i * 0.3;
    const arch = mesh(hp, new THREE.TorusGeometry(r, 0.075 - i * 0.012, 10, 18, Math.PI), green); arch.rotation.y = Math.PI / 2;
    const fin = mesh(hp, new THREE.ConeGeometry(0.035, 0.1, 6), purple, 0, r + 0.08 - i * 0.01, 0); fin.rotation.x = -0.4;
    const wrap = new THREE.Group(); wrap.position.z = hp.userData.z; wrap.add(hp); g.add(wrap); humps.push(hp);
  }
  // the tail tip, curling up out of the water at the back
  const tail = new THREE.Group(); tail.position.set(0, 0, -1.25); g.add(tail);
  mesh(tail, new THREE.ConeGeometry(0.05, 0.28, 8), green, 0, 0.12, 0);
  mesh(tail, new THREE.ConeGeometry(0.05, 0.08, 4), purple, 0, 0.28, 0).scale.set(1.6, 1, 0.4);
  const m: Monster = { g, neck, head, humps, tail, rear: 0, sink: 0, smile: s => { grin.rotation.z = s > 0 ? 0 : Math.PI; grin.position.y = s > 0 ? -0.06 : -0.1; } };
  return m;
}

/** a yellow rubber duck */
function rubberDuck() {
  const g = new THREE.Group(), y = plastic(0xffd21f, 0.35);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, yy: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, yy, z); o.castShadow = true; g.add(o); return o; };
  add(new THREE.SphereGeometry(0.1, 14, 10), y, 0, 0.075, 0).scale.set(1, 0.75, 1.3);
  add(new THREE.SphereGeometry(0.065, 12, 10), y, 0, 0.17, 0.08);
  add(new THREE.ConeGeometry(0.025, 0.06, 8), plastic(0xff7a1a, 0.4), 0, 0.165, 0.16).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.012, 6, 4), plastic(0x15151a, 0.2), s * 0.035, 0.19, 0.13);
  add(new THREE.ConeGeometry(0.04, 0.07, 6), y, 0, 0.1, -0.13).rotation.x = -2.2;
  return g;
}

/** the dolls' tea party: a round table with a teapot and three cups */
function teaParty() {
  const g = new THREE.Group(), cloth = plastic(0xfff4fa, 0.6), rim = plastic(0xff7ac6, 0.45), pot = plastic(0x6fd0ff, 0.3), gold = plastic(0xffd54a, 0.3, 0.3);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  add(new THREE.CylinderGeometry(0.03, 0.06, 0.14, 8), rim, 0, 0.07, 0);
  add(new THREE.CylinderGeometry(0.2, 0.2, 0.025, 20), cloth, 0, 0.15, 0);
  add(new THREE.TorusGeometry(0.2, 0.012, 6, 24), rim, 0, 0.15, 0).rotation.x = Math.PI / 2;
  // the teapot
  add(new THREE.SphereGeometry(0.055, 12, 10), pot, 0, 0.205, 0).scale.set(1, 0.85, 1);
  add(new THREE.SphereGeometry(0.015, 8, 6), gold, 0, 0.255, 0);
  add(new THREE.CylinderGeometry(0.008, 0.014, 0.07, 6), pot, 0.06, 0.21, 0).rotation.z = -0.9;
  add(new THREE.TorusGeometry(0.025, 0.007, 5, 10), pot, -0.06, 0.21, 0);
  // the cups on their saucers
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + 0.5, x = Math.cos(a) * 0.13, z = Math.sin(a) * 0.13;
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 12), cloth, x, 0.166, z);
    add(new THREE.CylinderGeometry(0.02, 0.015, 0.025, 10), k === 1 ? rim : pot, x, 0.18, z);
  }
  return g;
}
