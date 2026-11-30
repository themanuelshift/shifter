import * as THREE from 'three';
import type { Rect } from '../levels';
import { floorAt, solidRect, type Toy, type ToyCtx, type ToyStatus } from './index';
import { findWalk, Hopper, Footprints, type WalkPath, type WalkRules } from './walk';
import { levelFill } from './fill';
import { alien, armyMan, chalkLine, dollhouse, ufo, plastic, UFO_HATCH, type ArmyPose, type Dollhouse, type Ufo } from './props';

// Alien Invasion! and Army Men Can't Swim: a little band of walkers (findWalk, walk.ts) heads for the house or
// the castle gate. Block every way in (a sand wall too steep for teeny legs, or a moat full of water) and they
// give up and go home. If there's a way through, they find it, and their footprints show you where.

export interface InvadeDef {
  kind: 'invade';
  /** green aliens out of a flying saucer, or the tan army marching from camp */
  who: 'aliens' | 'army';
  /** where they set off from, where they're heading (the dollhouse door, the castle gate), and how close counts */
  from: [number, number]; goal: [number, number]; near: number;
  /** how many walkers */
  count: number;
  /** what they can climb (see WalkRules; the scene's own standable/wall rules are added by the toy) */
  rules: Pick<WalkRules, 'maxSlope' | 'maxStep' | 'maxDrop'>;
  /** the tallest sand they'll climb up onto, however gentle (teeny legs): any higher is a wall to them */
  tall?: number;
  /** the ABC toy-block wall, marked solid at fenceTop */
  fence?: Rect[]; fenceTop?: number;
  /** the dollhouse (solid), and which way its front door faces (0 south, +z; PI/2 east, +x) */
  house?: Rect & { top: number; face?: number };
  /** where the saucer is parked (aliens) or the camp (army) */
  base?: [number, number];
  /** the duck pond, held at `level` by levelFill (fill.ts) from `seed` (and any more ponds from `more`); deeper
   *  than `deep` is a wall. The duck swims round `seed` */
  pond?: { seed: [number, number]; more?: [number, number][]; level: number; deep: number };
  /** a chalk line on the sand: where to dig your moat */
  dig?: [number, number][];
  /** no way through: they march up to the closest they can get to this instead of the goal (your moat's bank,
   *  not the far side of the pond), so you see what stopped them */
  front?: [number, number];
  /** your sandcastle (a 'castle' wall of the level): the green army men stand on it */
  castle?: Rect & { top: number };
  text?: { goal?: string; brief?: string[]; win?: string; fail?: string };
}

const HOP = { aliens: 0.19, army: 0.2 }, LAG = { aliens: 0.45, army: 0.35 }, SPACE = { aliens: 0.25, army: 0.3 };
const OPEN = { aliens: 1.1, army: 1.0 };          // the hatch drops / the bugle, before anyone moves
const ALIEN_SCALE = 1.35, DOLL_SCALE = 1.7, ARMY_SCALE = 1.4;
// (the props' tan is the colour of the sand: these tan men are a toasty caramel, so you can see them)
const TAN = plastic(0xa8702e, 0.5);
const ARMY: ArmyPose[] = ['sergeant', 'rifle', 'radio', 'binoculars', 'flag'];
/** a parked machine's footprint (forward f0..f1, side to side ±side, from its middle) and how high its top is */
const MACH = { f0: -0.55, f1: 0.72, side: 0.45, top: 0.4 };

/** one marcher: the Hopper moves and turns `root`; `body` inside it squashes and wobbles */
interface Walker {
  root: THREE.Group; body: THREE.Group; hop: Hopper; path: WalkPath; done: boolean;
  boing: number; stride: number; lift: number; up: number; t0: number; home: THREE.Vector3; over: boolean;
  // the bits that move (once visuals() has built them)
  ant?: THREE.Object3D[]; arms?: THREE.Object3D[]; head?: THREE.Object3D; legs?: THREE.Object3D[];
}
type Phase = 'open' | 'march' | 'stuck' | 'in';

export class InvadeToy implements Toy {
  readonly goal: string;
  readonly brief: string[];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private ws: Walker[] = [];
  private path: WalkPath | null = null;
  private aim: [number, number] = [0, 0];       // where they were trying to get to (the goal, or the front)
  private phase: Phase = 'open';
  private T = 0;        // time in the run
  private pT = 0;       // time in this phase
  private slips = 0;
  private fillT = 0;
  private mask: Uint8Array | undefined;
  /** every cell of the pond as it was before you dug: it all stays wet (a heap dumped in it is an island) */
  private seeds: number[] | null = null;
  private over = false;   // the run got to a verdict (its footprints stay on the sand till the next go)
  /** the machines parked where they walk, as they were at G (they hop up and over them) */
  private parked: { x: number; z: number; y: number; h?: number }[] = [];
  private beat = new Set<string>();
  private chatT = 5;    // the next mumble (or quack) while you build
  private hum = 0;      // how loud the parked saucer hums this run (0: it's flown off)
  private ship = new THREE.Group();             // the saucer's spot (aliens)
  private shipFrom = new THREE.Vector3();
  private shipTo = new THREE.Vector3();
  private spot = new THREE.Vector3();           // where they all stopped (the camera rests here at the end)
  // visuals (none headless)
  private saucer: Ufo | null = null;
  private house: Dollhouse | null = null;
  private dolls: THREE.Group[] = [];
  private greens: THREE.Group[] = [];
  private flag: THREE.Group | null = null;
  private duck: THREE.Group | null = null;
  private prints: Footprints | null = null;
  private puzzle: THREE.Sprite | null = null;
  private chalk: ReturnType<typeof chalkLine> | null = null;     // where to dig the moat (relaid on the sand as you dig)
  private chalkT = 0;
  private glass: THREE.MeshStandardMaterial | null = null;
  /** the arms and heads we wave about, and how the props posed them, to put them back */
  private rest: [THREE.Object3D, THREE.Euler][] = [];
  private keep(...os: (THREE.Object3D | undefined)[]) { for (const o of os) if (o) this.rest.push([o, o.rotation.clone()]); }

  constructor(private d: InvadeDef, private c: ToyCtx) {
    this.goal = d.text?.goal ?? (d.who === 'army' ? '🪖 Keep the tan army out of your castle' : '👽 Keep the aliens out of the dollhouse');
    this.brief = d.text?.brief ?? [this.goal];
    for (let i = 0; i < d.count; i++) {
      const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
      this.ws.push({ root, body, hop: new Hopper(root, HOP[d.who]), path: { reached: false, pts: [], leap: [], best: new THREE.Vector3() }, done: false,
        boing: 0, stride: i % 2 ? 1 : -1, lift: 0, up: 0, t0: 0, home: new THREE.Vector3(), over: false });
    }
  }

  private fl(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }

  setup() {
    const t = this.c.terrain, d = this.d;
    for (const r of d.fence ?? []) solidRect(t, this.c.wallTop, r.x0, r.z0, r.x1, r.z1, d.fenceTop ?? 0.95);
    if (d.house) solidRect(t, this.c.wallTop, d.house.x0, d.house.z0, d.house.x1, d.house.z1, d.house.top);
    if (d.base && d.who === 'aliens') this.ship.rotation.y = Math.atan2(d.from[0] - d.base[0], d.from[1] - d.base[1]);
    if (d.pond) { this.seeds = null; this.fill(); }
  }

  // ---------- the props ----------

  visuals(g: THREE.Group) {
    const d = this.d, t = this.c.terrain;
    this.prints = new Footprints(g, d.who === 'army' ? 0x8a6a3a : 0x3f9a2a);
    if (d.who === 'aliens') {
      this.saucer = ufo(); this.ship.add(this.saucer.g); g.add(this.ship);
      for (const w of this.ws) {
        const a = alien(); a.g.scale.setScalar(ALIEN_SCALE); w.body.add(a.g); w.ant = a.antennae; w.arms = a.arms; w.head = a.head;
        this.keep(...a.arms, a.head);
        g.add(w.root);
      }
    } else {
      this.ws.forEach((w, i) => {
        const m = armyMan('tan', ARMY[i % ARMY.length]); m.scale.setScalar(ARMY_SCALE); w.body.add(m);
        m.traverse(o => { const me = o as THREE.Mesh; if (me.isMesh) me.material = TAN; });
        w.legs = m.children.filter(o => o.name === 'legs'); w.head = m.getObjectByName('head');
        w.arms = [m.getObjectByName('armR')!, m.getObjectByName('armL')!];
        this.keep(...w.arms, w.head);
        g.add(w.root);
      });
    }
    // the ABC-block wall: chunky letter blocks, red, yellow and blue, a little wonky like a kid stacked them
    if (d.fence) {
      const geo = new THREE.BoxGeometry(1, 1, 1), cols = ['#e8413a', '#f6c12b', '#3a7fe0'];
      let n = 0;
      for (const r of d.fence) {
        const z0 = Math.max(r.z0, -t.size / 2 + 0.25), z1 = Math.min(r.z1, t.size / 2 - 0.25), len = z1 - z0, k = Math.max(1, Math.round(len / 0.44)), s = len / k;
        for (let i = 0; i < k; i++, n++) {
          const cx = (r.x0 + r.x1) / 2, cz = z0 + s * (i + 0.5), top = d.fenceTop ?? 0.95, low = t.heightAt(cx, cz) - 0.04;
          const m = new THREE.Mesh(geo, blockMats(cols[n % 3], 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[(n * 7) % 26]));
          m.scale.set(r.x1 - r.x0 + 0.02, top - low, s - 0.02); m.position.set(cx, (top + low) / 2, cz);
          m.rotation.y = Math.sin(n * 2.3) * 0.06; m.castShadow = m.receiveShadow = true; g.add(m);
        }
      }
    }
    // the dollhouse, with the dolls peeking out of the windows
    if (d.house) {
      const h = d.house, f = h.face ?? 0, side = Math.abs(Math.sin(f)) > 0.5, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
      const w = side ? h.z1 - h.z0 : h.x1 - h.x0, dd = side ? h.x1 - h.x0 : h.z1 - h.z0;
      this.house = dollhouse({ w, d: dd, h: 0.62 });
      const [dx, dz] = this.door();
      this.house.g.position.set(cx, Math.min(t.heightAt(dx, dz), t.heightAt(h.x0 - 0.1, h.z1 + 0.1), t.heightAt(h.x1 + 0.1, h.z1 + 0.1)) - 0.03, cz);
      this.house.g.rotation.y = f;
      g.add(this.house.g);
      // (the side window a doll leans out of is the one facing the camera)
      const sx = Math.cos(f) - Math.sin(f) >= 0 ? 1 : -1;
      this.glass = this.house.windows[0].material as THREE.MeshStandardMaterial;
      const hi = 0.62 * 0.72 - 0.06;
      ([[-w * 0.3, dd / 2 + 0.02, 0, 0xffd54a, 0xff7ac6], [w * 0.3, dd / 2 + 0.02, 0, 0x6b3a1e, 0x47c4ff], [sx * (w / 2 + 0.02), dd * 0.25, sx * Math.PI / 2, 0xe0703a, 0x9b6fe0]] as const)
        .forEach(([x, z, ry, hair, dress]) => {
          const dl = doll(hair, dress); dl.scale.setScalar(DOLL_SCALE); dl.position.set(x, hi, z); dl.rotation.y = ry; this.house!.g.add(dl); this.dolls.push(dl);
        });
    }
    // the army's camp, your castle's green army men, and the duck on the pond
    if (d.who === 'army' && d.base) {
      const [bx, bz] = d.base, a = this.awayAngle();
      for (const [f, s] of [[0.75, -0.55], [0.85, 0.5]]) {
        const x = bx + Math.sin(a) * f + Math.cos(a) * s, z = bz + Math.cos(a) * f - Math.sin(a) * s;
        const tent = makeTent(); tent.position.set(x, t.heightAt(x, z) - 0.02, z); tent.rotation.y = a + 0.3 * s; g.add(tent);
      }
      const fx = bx + Math.sin(a) * 1.1, fz = bz + Math.cos(a) * 1.1, camp = tanFlag(); camp.scale.setScalar(1.3); camp.position.set(fx, t.heightAt(fx, fz) - 0.02, fz); g.add(camp);
    }
    if (d.castle) {
      const c = d.castle, cx = (c.x0 + c.x1) / 2, y = c.top * 0.6;
      for (const [x, z, pose] of [[cx - 0.32, c.z1 - 0.12, 'rifle'], [cx + 0.32, c.z1 - 0.12, 'binoculars'], [cx, (c.z0 + c.z1) / 2, 'sergeant']] as const) {
        const m = armyMan('green', pose); m.scale.setScalar(ARMY_SCALE); m.position.set(x, pose === 'sergeant' ? c.top * 1.2 : y, z); m.userData.y = m.position.y; g.add(m); this.greens.push(m);
        this.keep(m.getObjectByName('armR'), m.getObjectByName('armL'), m.getObjectByName('head'));
      }
      this.flag = tanFlag(); this.flag.position.set(cx - 0.13, c.top * 1.2, (c.z0 + c.z1) / 2 + 0.12); this.flag.visible = false; g.add(this.flag);
    }
    if (d.pond) { this.duck = makeDuck(); g.add(this.duck); }
    if (d.dig) this.chalk = chalkLine(g, t, d.dig);
    // a puzzled "?" over the leader's head
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const cx2 = cv.getContext('2d')!;
    cx2.fillStyle = '#fff'; cx2.beginPath(); cx2.arc(32, 32, 28, 0, Math.PI * 2); cx2.fill();
    cx2.fillStyle = '#2a7de0'; cx2.font = 'bold 46px sans-serif'; cx2.textAlign = 'center'; cx2.textBaseline = 'middle'; cx2.fillText('?', 32, 35);
    this.puzzle = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true }));
    this.puzzle.scale.setScalar(0.28); this.puzzle.renderOrder = 5; this.puzzle.visible = false; g.add(this.puzzle);
  }

  /** the dollhouse's front step */
  private door(): [number, number] {
    const h = this.d.house!, f = h.face ?? 0, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
    return [cx + Math.sin(f) * ((h.x1 - h.x0) / 2 + 0.05), cz + Math.cos(f) * ((h.z1 - h.z0) / 2 + 0.05)];
  }

  /** the army faces away from its tents: toward the castle */
  private awayAngle() { const [bx, bz] = this.d.base!; return Math.atan2(bx - this.d.goal[0], bz - this.d.goal[1]); }

  // ---------- waiting while you build ----------

  /** everyone back home: the aliens inside the saucer, the army lined up in front of its tents */
  private home() {
    const d = this.d;
    if (d.who === 'aliens' && d.base) {
      const [bx, bz] = d.base;
      this.ship.position.set(bx, this.c.terrain.heightAt(bx, bz) - 0.01, bz); this.ship.rotation.x = this.ship.rotation.z = 0; this.ship.visible = true;
      for (const w of this.ws) { w.home.copy(this.local(0, 0.16, 0.1)); w.root.position.copy(w.home); w.root.visible = false; w.root.rotation.y = this.ship.rotation.y; }
      if (this.saucer) { this.saucer.hatch.rotation.x = UFO_HATCH.shut; this.saucer.beam.visible = false; }
    } else if (d.base) {
      const [bx, bz] = d.base, a = this.awayAngle() + Math.PI, off = [0, -1, 1, -2, 2];
      this.ws.forEach((w, i) => {
        const s = off[i % 5] * SPACE.army, x = bx + Math.cos(a) * s, z = bz - Math.sin(a) * s;
        w.home.set(x, this.fl(x, z), z); w.root.position.copy(w.home); w.root.rotation.y = a; w.root.visible = true;
      });
    }
    for (const w of this.ws) { w.body.position.set(0, 0, 0); w.body.rotation.set(0, 0, 0); w.body.scale.set(1, 1, 1); w.up = 0; w.lift = 0; w.done = false; w.over = false; this.pose(w, 0); }
    if (this.flag) this.flag.visible = false;
    if (this.house) { this.house.door.rotation.y = 0; if (this.glass) { this.glass.emissive.setHex(0x15304a); this.glass.emissiveIntensity = 1; } }
    for (const dl of this.dolls) dollPose(dl, 0, 0);
    for (const m of this.greens) { m.position.y = m.userData.y; m.rotation.z = 0; }
    for (const [o, e] of this.rest) o.rotation.copy(e);
    if (this.puzzle) this.puzzle.visible = false;
  }

  /** a point on the saucer (its own x, y, z: +z is the hatch side) in the world */
  private local(x: number, y: number, z: number) {
    const a = this.ship.rotation.y, p = this.ship.position;
    return new THREE.Vector3(p.x + Math.cos(a) * x + Math.sin(a) * z, p.y + y, p.z - Math.sin(a) * x + Math.cos(a) * z);
  }

  /** the pond finds its level, so you can watch it pour into your trench as you dig */
  private fill() {
    const p = this.d.pond; if (!p) return;
    const t = this.c.terrain;
    if (!this.seeds) {
      // (the first fill, in setup: the ponds as the scene made them, from their seeds)
      const m = levelFill(this.c, [p.seed, ...p.more ?? []].map(([x, z]) => t.idx(Math.round(t.gi(x)), Math.round(t.gi(z)))), p.level);
      this.seeds = [];
      for (let k = 0; k < m.length; k++) if (m[k]) this.seeds.push(k);
    }
    this.mask = levelFill(this.c, this.seeds, p.level, this.mask);
  }

  idle(dt: number) {
    this.fillT -= dt;
    if (this.fillT <= 0) { this.fillT = 0.25; this.fill(); }
    if ((this.chalkT -= dt) <= 0) { this.chalkT = 0.25; this.chalk?.(); }
    this.T += dt;
    this.home();
    this.lights(0.6);
    this.duckBob();
    if (this.saucer) this.saucer.pilot.rotation.y = Math.sin(this.T * 1.3) * 0.6;
    for (const m of this.greens) m.rotation.y = Math.sin(this.T * 0.7 + m.position.x) * 0.25;
    this.focus.set(this.d.goal[0], 0.5, this.d.goal[1]);
    // the saucer hums on its pad, and now and then its pilot mumbles (or the duck quacks): chatter, so it never
    // talks over the machines
    if (this.d.who === 'aliens') this.c.sound.loop('ufohum', 0.15);
    if ((this.chatT -= dt) <= 0) {
      const alien = this.d.who === 'aliens';
      this.chatT = alien ? 9 + Math.random() * 5 : 12 + Math.random() * 6;
      if (alien) this.c.sound.say('bleep', { prio: 1, gain: 0.7 });
      else if (this.d.pond) this.c.sound.say('quack', { prio: 1 });
    }
  }

  private lights(speed: number) {
    if (!this.saucer) return;
    this.saucer.lights.forEach((l, i) => { (l.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.3 + 1.4 * Math.max(0, Math.cos(this.T * speed * 6 - i * 0.785)) ** 4; });
  }

  private duckBob() {
    const p = this.d.pond; if (!this.duck || !p) return;
    const a = this.T * 0.25, x = p.seed[0] + Math.cos(a) * 0.5, z = p.seed[1] + Math.sin(a) * 0.15;
    this.duck.position.set(x, Math.max(p.level, this.c.terrain.heightAt(x, z)) + Math.sin(this.T * 2.2) * 0.008 - 0.03, z);
    this.duck.rotation.set(Math.sin(this.T * 1.7) * 0.08, a + Math.PI, Math.sin(this.T * 2.2) * 0.06);
  }

  // ---------- let's see! ----------

  start() {
    const d = this.d, t = this.c.terrain;
    this.T = this.pT = 0; this.phase = 'open'; this.slips = 0; this.beat.clear(); this.over = false;
    this.prints?.clear();
    if (this.chalk) this.chalk.mesh.visible = false;   // (the chalk's for building: it'd show through your flooded moat)
    this.parked = (this.c.machines?.() ?? []).map(m => ({ x: m.x, z: m.z, y: this.fl(m.x, m.z), h: m.heading }));
    this.home();
    // the water's where it is (army men can't wade deeper than `deep`)
    let wall: WalkRules['wall'];
    if (d.pond) {
      this.fill();
      const m = this.mask!, w = this.c.water.w, deep = d.pond.deep;
      wall = (x, z) => { const k = t.idx(Math.round(t.gi(x)), Math.round(t.gi(z))); return m[k] === 1 && w[k] >= deep; };
    }
    const from: [number, number] = d.who === 'aliens' ? d.from : d.base ?? d.from;
    // nobody climbs onto the blocks, the house, the castle or the frame; and teeny alien legs don't go up tall sand
    const tall = d.tall ?? 99, standable: WalkRules['standable'] = (_x, _z, h, solid) => !solid && h <= tall;
    let p = findWalk(this.c, from, d.goal, d.near, { ...d.rules, wall, standable }), aim = d.goal;
    // no way in: they march up to whatever stopped them on the way to `front` (your moat), not the far side of the pond
    if (!p.reached && d.front) {
      const q = findWalk(this.c, from, d.front, 0.3, { ...d.rules, wall, standable });
      if (!q.reached) { p = q; aim = d.front; }
    }
    this.path = p; this.aim = aim;
    if ((globalThis as { DBG?: boolean }).DBG) console.log('  walk:', p.reached, p.pts.filter((_, i) => i % 2 === 0).map(q => `${q.x.toFixed(2)},${q.z.toFixed(2)}@${q.y.toFixed(2)}`).join(' '));
    // everyone takes the same way in single file; the ones behind stop a little short of the leader, or (when
    // there's no way through) spread out along whatever stopped them
    const P = p.pts, n = P.length, gx = aim[0] - p.best.x, gz = aim[1] - p.best.z, gl = Math.hypot(gx, gz) || 1;
    const tx = -gz / gl, tz = gx / gl, sp = SPACE[d.who];
    this.ws.forEach((w, i) => {
      let pts = P.slice(0, Math.max(2, n - (p.reached ? 4 : 2) * i)), leap = p.leap.slice(0, pts.length);
      if (!p.reached && i > 0) {
        const s = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * sp, end = pts[pts.length - 1];
        const line = this.along(end, p.best.x + tx * s, p.best.z + tz * s, wall);
        if (line) { pts = [...pts, ...line]; leap = [...leap, ...line.map(() => false)]; }
      }
      if (d.who === 'aliens') {
        // out of the hatch and down the ramp: one big boing
        const foot = this.local(0, 0, 0.5); foot.y = this.fl(foot.x, foot.z);
        pts = [w.home.clone(), foot, ...pts]; leap = [false, true, false, ...leap.slice(1)];
      } else { pts = [w.home.clone(), ...pts]; leap = [false, ...leap]; }
      w.path = { reached: p.reached, pts, leap, best: pts[pts.length - 1] };
      w.hop.go(w.path, i * LAG[d.who]);
    });
    this.spot.copy(p.best);
    this.focus.copy(this.ws[0].root.position);
    // psssh... k-CHUNK: the ramp drops (under the kid's "Let's see!"; the wooo or the bugle follows it, in update)
    this.hum = d.who === 'aliens' ? 0.2 : 0;
    if (d.who === 'aliens') this.c.sound.fx('hatch');
  }

  /** a walk from a point to (x, z) along dry level ground, or null if there's a bump, a hole or water in the way */
  private along(a: THREE.Vector3, x: number, z: number, wall?: WalkRules['wall']) {
    const dx = x - a.x, dz = z - a.z, L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / 0.1)), out: THREE.Vector3[] = [];
    for (let k = 1; k <= n; k++) {
      const px = a.x + dx * k / n, pz = a.z + dz * k / n, y = this.fl(px, pz);
      if (this.c.terrain.isSolidAt(px, pz) || wall?.(px, pz) || Math.abs(y - a.y) > (this.d.who === 'army' ? 0.25 : 0.08)) return null;
      out.push(new THREE.Vector3(px, y, pz));
    }
    return out;
  }

  update(dt: number): ToyStatus {
    this.T += dt; this.pT += dt;
    const d = this.d, lead = this.ws[0], p = this.path!;
    this.duckBob();
    this.lights(this.phase === 'open' ? 3 : 1.5);
    // once "Let's see!" is said: the saucer's wooo, or the army's bugle
    if (this.T >= 1.3 && this.T - dt < 1.3) this.c.sound.say(d.who === 'aliens' ? 'wooo' : 'bugle');
    // the saucer hums where it's parked (louder flying over to fetch them); hup-two-three-four while anyone marches
    if (this.hum > 0) this.c.sound.loop('ufohum', this.hum, this.hum > 0.3 ? 1.12 : 1);
    // (quieter under the bugle, so its "da-da-da-DAA" stands out)
    if (d.who === 'army' && this.phase !== 'open' && this.ws.some(w => !w.done)) this.c.sound.loop('march', this.T < 2.3 ? 0.25 : 0.5);
    // a safety net: whatever happens, it's decided inside a minute
    if (this.T > 55) return this.verdict(!p.reached);
    if (this.phase === 'open') {
      // the hatch drops and the saucer wobbles (or the bugle sounds and the sergeant waves them on)
      const u = Math.min(1, this.pT / 0.6);
      if (this.saucer) { this.saucer.hatch.rotation.x = UFO_HATCH.shut + (UFO_HATCH.open - UFO_HATCH.shut) * u; this.ship.rotation.z = Math.sin(this.pT * 14) * 0.05 * (1 - u); }
      if (d.who === 'army' && lead.arms) lead.arms[0].rotation.x = -2.75 + Math.sin(this.pT * 18) * 0.3;
      this.focus.lerp(lead.root.position, Math.min(1, dt * 3));
      if (this.pT >= OPEN[d.who]) this.go('march');
    }
    // everyone hops along
    if (this.phase === 'march' || this.phase === 'stuck' || this.phase === 'in') for (const w of this.ws) if (!w.done && w.up === 0) this.step(w, dt);
    if (this.phase === 'march') {
      this.focus.lerp(lead.root.position, Math.min(1, dt * 4));
      if (lead.done) {
        this.spot.copy(lead.root.position);
        this.go(p.reached ? 'in' : 'stuck');
      }
      return 'running';
    }
    if (this.phase === 'in') return d.who === 'aliens' ? this.knock(dt) : this.capture(dt);
    if (this.phase === 'stuck') return d.who === 'aliens' ? this.giveUp(dt) : this.retreat(dt);
    return 'running';
  }

  private go(ph: Phase) { this.phase = ph; this.pT = 0; }
  /** once per run: true the first time we get to this moment */
  private once(k: string, at: number) { if (this.pT < at || this.beat.has(k)) return false; this.beat.add(k); return true; }

  /** one walker's hop, with the springy bits */
  private step(w: Walker, dt: number) {
    const leapt = w.hop.leaping, r = w.hop.update(dt, this.c);
    if (r === 'wait') { w.root.visible = this.d.who === 'army'; return; }
    w.root.visible = true;
    if (r === 'done') w.done = true;
    const fy = this.fl(w.root.position.x, w.root.position.z);
    w.lift = Math.max(0, w.root.position.y - fy);
    // a machine parked in the way: up and over it they go (it doesn't stop them, it's just a toy in the way)
    const up = this.overMachine(w.root.position.x, w.root.position.z);
    w.root.position.y += up;
    if (up > 0.08 && !w.over) { w.over = true; w.boing = 1; this.c.sound.fx(this.d.who === 'aliens' ? 'boing' : 'hup'); }
    else if (up < 0.02) w.over = false;
    // stretch going up, squash on landing
    const st = 1 + Math.min(0.25, w.lift * 1.6) - (w.hop.landed ? 0.18 : 0);
    w.body.scale.set(1 / Math.sqrt(st), st, 1 / Math.sqrt(st));
    if (w.hop.landed) {
      w.boing = 1; w.stride = -w.stride;
      const q = w.root.position;
      this.c.fx.dust(q.x, q.y + 0.01, q.z, 1, 0.15, undefined, 0.035);
      if (leapt && this.d.who === 'aliens') this.c.sound.fx('boing');   // (off the ramp)
      this.showPrints();
    }
    if (this.d.who === 'army') w.body.rotation.x = 0.12 * Math.min(1, w.lift * 12);   // leaning into the march
    this.pose(w, dt);
  }

  /** how far up (x, z) is on top of a parked machine (0: not on one). It ramps up from just outside its
   *  footprint, so they scramble up and over rather than popping up */
  private overMachine(x: number, z: number) {
    let lift = 0;
    for (const m of this.parked) {
      const rx = x - m.x, rz = z - m.z;
      const d = m.h === undefined ? Math.hypot(rx, rz) - 0.6
        : Math.max(MACH.f0 - (rx * Math.sin(m.h) + rz * Math.cos(m.h)), rx * Math.sin(m.h) + rz * Math.cos(m.h) - MACH.f1, Math.abs(rx * Math.cos(m.h) - rz * Math.sin(m.h)) - MACH.side);
      const e = Math.min(1, Math.max(0, (0.1 - d) / 0.3));
      if (e > 0) lift = Math.max(lift, (m.y + MACH.top - this.fl(x, z)) * e * e * (3 - 2 * e));
    }
    return Math.max(0, lift);
  }

  /** the leader's footprints, as far as he's got */
  private showPrints() {
    const p = this.path, lead = this.ws[0]; if (!p || !this.prints) return;
    const off = lead.path.pts.length - p.pts.length, got = Math.round(lead.hop.progress * lead.path.pts.length) - off;
    if (got > 1) this.prints.show({ ...p, pts: p.pts.slice(0, Math.min(p.pts.length, got)) });
  }

  /** antennae boing, legs march */
  private pose(w: Walker, dt: number) {
    w.boing *= Math.exp(-5 * dt);
    if (w.ant) w.ant.forEach((a, k) => { a.rotation.z = (k ? 0.35 : -0.35) + Math.sin(this.T * 38 + k) * 0.55 * w.boing; a.rotation.x = Math.cos(this.T * 31 + k) * 0.3 * w.boing; });
    if (w.legs) w.legs.forEach((l, k) => { l.rotation.x = (k ? 1 : -1) * 0.24 * w.stride; });
  }

  // ---------- they got there ----------

  /** the aliens knock on the dollhouse door, it opens, and in they all hop. The windows flash green and the
   *  dolls facepalm */
  private knock(dt: number): ToyStatus {
    const lead = this.ws[0], [dx, dz] = this.door(), h = this.d.house!, k = this.pT, IN = 1.1, GAP = 0.3, HOP_IN = 0.35;
    const inside = new THREE.Vector3(dx + ((h.x0 + h.x1) / 2 - dx) * 0.25, 0, dz + ((h.z0 + h.z1) / 2 - dz) * 0.25);
    inside.y = this.fl(dx, dz);
    if (lead.up === 0) lead.root.rotation.y = Math.atan2(dx - lead.root.position.x, dz - lead.root.position.z);
    for (const w of this.ws) this.pose(w, dt);
    // knock, knock, knock
    if (k < 0.9 && lead.arms) lead.arms[1].rotation.set(-1.6 - Math.max(0, Math.sin(k * 22)) * 0.5, 0, 0.3);
    for (const t of [0.15, 0.4, 0.65]) if (this.once('knock' + t, t)) { this.c.sound.hit(0.02); lead.boing = 0.6; }
    if (this.once('open', 0.9)) { this.c.sound.say('bleep'); this.c.sound.fx('creak', { gain: 0.7 }); this.c.shake(0.04); }
    if (this.house && k > 0.9) this.house.door.rotation.y = Math.min(1.4, (k - 0.9) * 5);
    // in they go, one after another: a hop up the step and through the door
    let last = IN;
    this.ws.forEach((w, i) => {
      if (!w.done || k < IN + i * GAP) {
        // (waiting their turn: a happy little dance)
        if (k > 0.9 && w.done) { w.body.position.y = Math.abs(Math.sin(k * 9 + i)) * 0.05; if (w.arms) { w.arms[0].rotation.set(0, 0, -2.4); w.arms[1].rotation.set(0, 0, 2.4); } }
        last = Math.max(last, k + HOP_IN + GAP);
        return;
      }
      if (w.up === 0) { w.up = 1e-3; w.t0 = k; w.home.copy(w.root.position); w.body.position.y = 0; if (i % 2 === 0) this.c.sound.fx('eep'); }
      const u = Math.min(1, (k - w.t0) / HOP_IN);
      w.up = Math.max(1e-3, u);
      w.root.position.lerpVectors(w.home, inside, u); w.root.position.y += Math.sin(u * Math.PI) * 0.12;
      w.root.rotation.y = Math.atan2(inside.x - w.home.x, inside.z - w.home.z);
      w.body.scale.setScalar(1 - 0.3 * Math.max(0, u - 0.6) / 0.4);
      if (u >= 1) w.root.visible = false;
      last = Math.max(last, w.t0 + HOP_IN);
    });
    // the windows flash alien green, and the dolls facepalm
    if (k > IN + HOP_IN) {
      if (this.glass) { this.glass.emissive.setHex(0x44ff6e); this.glass.emissiveIntensity = 1.0 + 0.9 * Math.abs(Math.sin(k * 10)); }
      this.dolls.forEach((dl, i) => dollPose(dl, (k - IN - HOP_IN - i * 0.12) * 4, k));
      // the dolls' "oh no" (take 0 is the doll's), once the aliens' bleep is done
      if (this.once('inside', IN + HOP_IN)) this.c.sound.say('ohno', { take: 0, wait: 1.2 });
    }
    this.focus.lerp(new THREE.Vector3(dx, inside.y, dz), Math.min(1, dt * 3));
    if (k > last + 0.9) return this.verdict(false);
    return 'running';
  }

  /** the tan army plants its flag on your castle, and the green army men facepalm */
  private capture(dt: number): ToyStatus {
    const k = this.pT, c = this.d.castle;
    // (HOO-RAH, not the bugle: it's 4 s long and the verdict comes at 2 s; take 0 is the gloating one)
    if (this.once('flag', 0.2)) { this.c.sound.hit(0.02); this.c.shake(0.06); this.c.sound.say('hoorah', { take: 0 }); }
    if (this.flag && k > 0.2) { this.flag.visible = true; this.flag.scale.setScalar(1.4 * Math.min(1, (k - 0.2) * 5)); this.flag.rotation.z = Math.sin(k * 6) * 0.08; }
    this.ws.forEach((w, i) => {
      if (k > 0.3) { w.body.position.y = Math.abs(Math.sin(k * 8 + i * 1.3)) * 0.07; if (w.arms) { w.arms[0].rotation.set(-2.9, 0, 0); w.arms[1].rotation.set(-2.9, 0, 0); } }
      this.pose(w, dt);
    });
    this.greens.forEach((m, i) => { const u = Math.min(1, Math.max(0, (k - 0.5 - i * 0.1) * 4)); facepalm(m, u); });
    if (c) this.focus.lerp(new THREE.Vector3((c.x0 + c.x1) / 2, c.top * 0.6, c.z1 + 0.3), Math.min(1, dt * 2));
    if (k > 2.0) return this.verdict(false);
    return 'running';
  }

  // ---------- no way through ----------

  /** the aliens bonk into your wall, scratch their heads, shrug, and the saucer comes and beams them home */
  private giveUp(dt: number): ToyStatus {
    const lead = this.ws[0], g = this.d.goal, k = this.pT;
    // the leader has two goes at scrambling up it, and slides back down
    if (this.slips < 2) {
      if (lead.hop.slip(dt, { x: g[0], z: g[1] }, this.c)) { this.slips++; this.c.sound.fx(this.slips === 1 ? 'boing' : 'eep'); lead.boing = 1; }
      if (this.slips === 0 && this.once('bonk', 0.45)) { this.c.sound.hit(0.012); lead.boing = 1; }
      for (const w of this.ws) this.pose(w, dt);
      this.focus.lerp(lead.root.position, Math.min(1, dt * 3));
      if (this.slips >= 2) { this.pT = 0; this.beat.clear(); this.face(); }
      return 'running';
    }
    // scratch heads (antennae droop) and shrug
    const puzzled = k < 1.6;
    this.ws.forEach((w, i) => {
      w.boing *= Math.exp(-5 * dt);
      if (w.ant) w.ant.forEach((a, s) => { a.rotation.x = Math.min(1, k * 3) * 1.1; a.rotation.z = (s ? 0.6 : -0.6); });
      if (w.arms && puzzled) { w.arms[1].rotation.set(-0.3, 0, 2.7 + Math.sin(k * 26 + i) * 0.2); w.arms[0].rotation.set(0, 0, -0.55); }
      if (w.head) w.head.rotation.z = puzzled ? Math.sin(k * 2 + i) * 0.2 : 0;
      if (!puzzled && k < 2.3) {
        const s = Math.sin((k - 1.6) * 28 + i) * 0.22;
        w.body.rotation.z = s; if (w.arms) { w.arms[0].rotation.set(0, 0, -1.5); w.arms[1].rotation.set(0, 0, 1.5); }
        if (w.head) w.head.rotation.x = 0.25;
      } else if (!puzzled) w.body.rotation.z = 0;
    });
    if (this.puzzle) { const q = lead.root.position; this.puzzle.visible = k > 0.1 && k < 2.3; this.puzzle.position.set(q.x, q.y + 0.42 + Math.sin(k * 5) * 0.02, q.z); this.puzzle.scale.setScalar(0.28 * Math.min(1, k * 6)); }
    if (this.once('huh', 0.3)) this.c.sound.say('hmm', { take: 1 });   // scratching their heads (take 1: the squeaky alien "hmm?")
    // the saucer lifts off and flies over to pick them up (humming louder), and zips off home
    const P0 = 1.8, P1 = 3.0, B0 = 3.1, B1 = B0 + 0.35 * this.ws.length + 0.6, Z = B1 + 1.0;
    this.hum = k > B1 ? 0 : k > P0 ? 0.5 : 0.2;
    if (this.once('lift', P0)) { this.shipFrom.copy(this.ship.position); this.shipTo.set(this.spot.x, this.spot.y + 1.05, this.spot.z); this.c.sound.say('bleep'); }
    if (this.once('beam', B0)) this.c.sound.fx('beam');
    if (k > P0 && this.saucer) {
      const u = Math.min(1, (k - P0) / (P1 - P0)), e = u * u * (3 - 2 * u);
      this.ship.position.lerpVectors(this.shipFrom, this.shipTo, e); this.ship.position.y += Math.sin(u * Math.PI) * 0.6;
      this.ship.rotation.z = Math.sin(k * 9) * 0.06; this.saucer.hatch.rotation.x = UFO_HATCH.open + (UFO_HATCH.shut - UFO_HATCH.open) * Math.min(1, (k - P0) * 3);
    }
    if (k > B0 && k < B1 && this.saucer) {
      // the tractor beam, and up they go, one by one, spinning
      const beam = this.saucer.beam; beam.visible = true; beam.scale.y = Math.max(0.1, this.ship.position.y + 0.142 - this.spot.y);
      (beam.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(k * 20) * 0.06;
    }
    this.ws.forEach((w, i) => {
      const u = (k - B0 - i * 0.35) / 0.6;
      if (u <= 0) return;
      if (w.up === 0) { w.up = 1e-3; w.home.copy(w.root.position); this.c.sound.fx('fwip', { rate: 0.95 + i * 0.06 }); if (i === 0) this.c.sound.say('wooo'); }
      w.up = Math.min(1, u);
      const e = w.up * w.up;
      w.root.position.lerpVectors(w.home, this.local(0, 0.2, 0), e);
      w.root.rotation.y += dt * 12 * w.up; w.body.scale.setScalar(1 - 0.5 * e);
      if (w.up >= 1) w.root.visible = false;
    });
    if (this.saucer && k > B1) {
      // and zip! off home: whee-ooo
      this.saucer.beam.visible = false;
      // (byee waits a blink for the wooo, said 2 s before)
      if (this.once('zip', B1)) { this.c.sound.say('byee', { wait: 0.6 }); this.c.sound.fx('zoom'); this.shipFrom.copy(this.ship.position); }
      const u = k - B1;
      this.ship.position.set(this.shipFrom.x - u * u * 9, this.shipFrom.y + u * u * 7, this.shipFrom.z - u * u * 7);
      this.ship.rotation.z = -0.3;
      if (this.once('confetti', B1 + 0.2)) this.c.fx.confetti(this.spot.x, this.spot.y + 0.4, this.spot.z, 90);
    }
    this.focus.lerp(k > P0 && k < B1 ? this.ship.position.clone().add(this.spot).multiplyScalar(0.5) : this.spot, Math.min(1, dt * 2));
    if (!this.saucer && k > B1) return this.verdict(true);   // (headless: no saucer to watch)
    if (k > Z) return this.verdict(true);
    return 'running';
  }

  /** the army lines up at the water's edge, has a look, throws its arms up, and marches home. Your green army
   *  men cheer */
  private retreat(dt: number): ToyStatus {
    const k = this.pT, c = this.d.castle;
    if (this.once('face', 0)) this.face();
    this.ws.forEach((w, i) => {
      const pose = ARMY[i % ARMY.length];
      if (pose === 'binoculars' && w.head && k < 1.4) w.head.rotation.y = Math.sin(k * 4) * 0.6;
      if (pose === 'sergeant' && k > 1.0 && k < 2.0) {
        w.body.rotation.z = Math.sin(k * 26) * 0.2;
        if (w.arms) { w.arms[0].rotation.set(-2.9, 0, -0.4); w.arms[1].rotation.set(-2.9, 0, 0.4); }
      }
      if (k > 2.0) this.pose(w, dt);
    });
    if (this.puzzle) { const q = this.ws[0].root.position; this.puzzle.visible = k > 0.2 && k < 2.0; this.puzzle.position.set(q.x, q.y + 0.45, q.z); }
    // the sergeant at the water's edge: "Aww, NUTS! We can't swim!" (its words are in its first 1.5 s)
    if (this.once('nuts', 0.25)) this.c.sound.say('cantswim');
    if (this.once('back', 2.0)) {
      // about turn, quick march, home ("About... FACE!" cuts in over the tail of "can't swim")
      for (const [o, e] of this.rest) if (!this.greens.some(m => m === o.parent || m === o.parent?.parent)) o.rotation.copy(e);
      this.ws.forEach(w => {
        w.body.rotation.set(0, 0, 0); w.hop.back(); w.hop.hopT = HOP.army * 0.9; w.done = false;
      });
      this.c.sound.say('retreat', { prio: 5.5 });
      if (c) this.c.fx.confetti((c.x0 + c.x1) / 2, c.top + 0.5, (c.z0 + c.z1) / 2, 120);
    }
    if (this.once('yay', 3.2)) this.c.sound.fx('yay', { gain: 0.7 });   // your green army men (under the order's tail)
    // the green army men on your castle jump for joy
    if (k > 2.0) this.greens.forEach((m, i) => { m.position.y = m.userData.y + Math.abs(Math.sin(k * 8 + i)) * 0.08; armsUp(m); });
    this.focus.lerp(k < 2.4 || !c ? this.spot : new THREE.Vector3((this.spot.x + (c.x0 + c.x1) / 2) / 2, this.spot.y, (this.spot.z + c.z1) / 2), Math.min(1, dt * 2));
    if (k > 4.5) return this.verdict(true);
    return 'running';
  }

  /** everyone turns to look at whatever's stopping them */
  private face() {
    const g = this.aim;
    for (const w of this.ws) w.root.rotation.y = Math.atan2(g[0] - w.root.position.x, g[1] - w.root.position.z);
  }

  private verdict(win: boolean): ToyStatus {
    this.over = true;
    if (win) { this.winMsg = this.d.text?.win ?? 'They gave up and went home!'; return 'win'; }
    this.showPrints();
    if (this.path && this.prints) this.prints.show(this.path);
    this.failMsg = this.d.text?.fail ?? 'THEY GOT IN!';
    return 'fail';
  }

  stop() {
    this.phase = 'open'; this.pT = 0; this.chatT = 6;
    if (this.chalk) this.chalk.mesh.visible = true;
    // (picked up partway: no half a trail left on the sand. After a result the trail stays, to show the way in)
    if (!this.over) this.prints?.clear();
    this.home();
  }

  trace() {
    const p = this.path, b = p?.best, l = this.ws[0].root.position;
    return `reached=${p?.reached} pts=${p?.pts.length} best=(${b?.x.toFixed(2)},${b?.y.toFixed(2)},${b?.z.toFixed(2)}) lead=(${l.x.toFixed(2)},${l.z.toFixed(2)}) phase=${this.phase}`;
  }
}

// ---------- the little props only these scenes use ----------

const blockCache = new Map<string, THREE.Material[]>();
/** an ABC block's six faces: a coloured face with a white border and a big white letter (the top's plain) */
function blockMats(col: string, letter: string): THREE.Material[] {
  const key = col + letter; let m = blockCache.get(key); if (m) return m;
  const face = (ch: string) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d')!;
    x.fillStyle = '#fff8ea'; x.fillRect(0, 0, 64, 64); x.fillStyle = col; x.fillRect(5, 5, 54, 54);
    if (ch) { x.fillStyle = '#fff8ea'; x.font = 'bold 44px Arial Black, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, 32, 35); }
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: tx, roughness: 0.55 });
  };
  const lt = face(letter), top = face('');
  m = [lt, lt, top, top, lt, lt]; blockCache.set(key, m); return m;
}

/** a doll leaning out of a dollhouse window: head and shoulders, waving arms */
function doll(hair: number, dress: number) {
  const g = new THREE.Group(), skin = plastic(0xffd9bf, 0.5);
  const sh = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), plastic(dress, 0.5)); sh.scale.set(1.2, 0.8, 0.8); g.add(sh);
  const head = new THREE.Group(); head.name = 'head'; head.position.y = 0.075; g.add(head);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 10), skin));
  const hairM = new THREE.Mesh(new THREE.SphereGeometry(0.047, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), plastic(hair, 0.6)); hairM.position.set(0, 0.004, -0.006); hairM.rotation.x = -0.35; head.add(hairM);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 6, 4), plastic(0x1a1a1a, 0.2)); e.position.set(s * 0.016, 0.006, 0.039); head.add(e);
    const pig = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), plastic(hair, 0.6)); pig.position.set(s * 0.046, -0.005, -0.01); head.add(pig);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0025, 4, 8, Math.PI), plastic(0xd9437e, 0.5)); mouth.rotation.z = Math.PI; mouth.position.set(0, -0.016, 0.04); mouth.name = 'mouth'; head.add(mouth);
  for (const s of [-1, 1]) {
    const arm = new THREE.Group(); arm.name = s < 0 ? 'armR' : 'armL'; arm.position.set(s * 0.052, 0.028, 0.01); g.add(arm);
    const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.045, 3, 6), skin); a.position.y = 0.03; arm.add(a);
    arm.rotation.z = s * -0.4;
  }
  g.traverse(o => { o.castShadow = true; });
  return g;
}

/** u 0..1 into a facepalm (one hand over the eyes, head down, a sad little sway); u 0 waves happily */
function dollPose(dl: THREE.Group, u: number, t: number) {
  u = Math.max(0, Math.min(1, u));
  const head = dl.getObjectByName('head')!, r = dl.getObjectByName('armR')!, l = dl.getObjectByName('armL')!;
  r.rotation.set(-1.9 * u, 0, 0.4 - 0.75 * u + (1 - u) * Math.sin(t * 8) * 0.25);
  l.rotation.set(0, 0, -0.4 - (1 - u) * 0.3);
  head.rotation.set(0.35 * u, 0, u * Math.sin(t * 3) * 0.15);
  dl.getObjectByName('mouth')!.rotation.z = u > 0.5 ? 0 : Math.PI;
}

/** a green army man claps his hand to his helmet */
function facepalm(m: THREE.Object3D, u: number) {
  const r = m.getObjectByName('armR'), h = m.getObjectByName('head');
  if (r && u > 0) r.rotation.set(-2.4 * u, 0, -0.6 * u);
  if (h) h.rotation.x = 0.4 * u;
  m.rotation.z = u * 0.08;
}

/** both arms up, cheering */
function armsUp(m: THREE.Object3D) {
  const r = m.getObjectByName('armR'), l = m.getObjectByName('armL');
  if (r) r.rotation.set(-2.9, 0, -0.3); if (l) l.rotation.set(-2.9, 0, 0.3);
}

/** an army tent: a canvas ridge tent with a dark doorway */
function makeTent() {
  const g = new THREE.Group(), canvas = plastic(0x9ea65c, 0.8);
  const tri = new THREE.Shape([new THREE.Vector2(-0.28, 0), new THREE.Vector2(0.28, 0), new THREE.Vector2(0, 0.36)]);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.56, bevelEnabled: false }).translate(0, 0, -0.28), canvas); g.add(body);
  const door = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.08, 0), new THREE.Vector2(0.08, 0), new THREE.Vector2(0, 0.18)])), plastic(0x3d3220, 0.9));
  door.position.z = 0.282; g.add(door);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.08), plastic(0x6b5530)); pole.position.set(0, 0.39, 0.25); g.add(pole);
  g.traverse(o => { o.castShadow = o.receiveShadow = true; });
  return g;
}

/** the tan army's flag, planted on your castle when they take it */
function tanFlag() {
  const g = new THREE.Group(), tan = plastic(0xcfa96a, 0.5);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.55, 6), plastic(0x8a6a3a)); pole.position.y = 0.275; g.add(pole);
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.006), tan); cloth.position.set(0.125, 0.47, 0); g.add(cloth);
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.035, 5), plastic(0x6b4a1e)); star.position.set(0.125, 0.47, 0.004); g.add(star);
  g.traverse(o => { o.castShadow = true; });
  return g;
}

/** a rubber duck for the pond */
function makeDuck() {
  const g = new THREE.Group(), y = plastic(0xffd21f, 0.35);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), y); body.scale.set(1, 0.75, 1.3); body.position.y = 0.075; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), y); head.position.set(0, 0.17, 0.08); g.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.06, 8), plastic(0xff7a1a, 0.4)); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.165, 0.16); g.add(beak);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 4), plastic(0x111111, 0.2)); e.position.set(s * 0.035, 0.19, 0.125); g.add(e); }
  g.traverse(o => { o.castShadow = true; });
  return g;
}
