import * as THREE from 'three';
import type { Rect } from '../levels';
import { Marble, type MarbleTest } from '../marble';
import type { Toy, ToyCtx, ToyStatus } from './index';
import { armyMan, chalkLine, plastic } from './props';

// Army Attack: Cannonball Fort. The tan army's two toy cannons roll iron cannonballs (Marble, marble.ts) across
// the sand at the princess's castle: a hill they can't roll over, or stick walls, stops them. Every ball rolls
// under the real marble physics, so a hill too low lets it over and a stick bounces it back.

export interface CannonDef {
  kind: 'cannon';
  /** where the cannons stand */
  cannons: [number, number][];
  /** the shots: which cannon, when (seconds after G), and the point it's aimed at */
  shots: { gun: number; t: number; at: [number, number] }[];
  /** how fast a ball leaves the muzzle (horizontal) */
  speed: number;
  /** the castle (a ball whose centre comes within `near` of it knocks a roof off) */
  castle: Rect; near: number;
  /** the chalk line across the castle lawn (an x): a ball over it is a BONK */
  lawn: number;
}

const TEST: MarbleTest = { start: [0, 0], cup: [99, 99], cupR: 0 };   // no cup: a ball only stops or rolls away
const MUZ = 0.5;          // muzzle, ahead of the cannon's middle
const FAIL_AFTER = 1.5;   // the other balls keep rolling a moment after the first BONK
const PARTY = 3.2;        // the win: white flags at the cannons, then the party at the castle
const FLAGS = 1.3;        // how long we look at the white flags before swinging over to the castle
const ROOF_AFTER = 0.5;   // a ball over the line knocks a roof off when it reaches the castle, or this long after
const MACH_F0 = -0.55, MACH_F1 = 0.75, MACH_W = 0.45;   // a machine's body, back to blade and half its width
const EDGE = 6.0;         // the lawn line runs right across the sandbox

interface Gun { g: THREE.Group; pivot: THREE.Group; barrel: THREE.Group; wheels: THREE.Mesh[]; flag: THREE.Group; crew: THREE.Group[]; pile: THREE.Mesh[] }
interface Doll { g: THREE.Group; head: THREE.Group; armL: THREE.Group; armR: THREE.Group }

/** a chunky toy cannon: a red carriage on two yellow wheels, a black barrel (muzzle along +z) that recoils */
function cannonProp() {
  const g = new THREE.Group(), red = plastic(0xc8402c, 0.5), yel = plastic(0xf2b417, 0.4), iron = plastic(0x2c2f35, 0.35, 0.5), gold = plastic(0xd9a520, 0.3, 0.4);
  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o;
  };
  // carriage: two cheeks and a trail that rests on the sand behind
  for (const s of [-1, 1]) { const c = mesh(new THREE.BoxGeometry(0.05, 0.16, 0.42), red, g, s * 0.13, 0.17, -0.06); c.rotation.x = 0.18; }
  const trail = mesh(new THREE.BoxGeometry(0.2, 0.06, 0.3), red, g, 0, 0.07, -0.3); trail.rotation.x = 0.3;
  mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 8).rotateZ(Math.PI / 2), iron, g, 0, 0.15, 0.02);
  const wheels = [-1, 1].map(s => {
    const w = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 14).rotateZ(Math.PI / 2), yel, g, s * 0.2, 0.15, 0.02);
    mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8).rotateZ(Math.PI / 2), red, w);
    for (let k = 0; k < 3; k++) { const sp = mesh(new THREE.BoxGeometry(0.052, 0.26, 0.03), red, w); sp.rotation.x = k * Math.PI / 3; }
    return w;
  });
  // the barrel: a fat iron tube on trunnions, the bore big enough for a ball
  const pivot = new THREE.Group(); pivot.position.set(0, 0.27, 0.02); g.add(pivot);
  const barrel = new THREE.Group(); pivot.add(barrel);
  mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.62, 16).rotateX(Math.PI / 2), iron, barrel, 0, 0, 0.12);
  mesh(new THREE.TorusGeometry(0.155, 0.03, 8, 16), gold, barrel, 0, 0, 0.43);
  mesh(new THREE.TorusGeometry(0.19, 0.025, 8, 16), gold, barrel, 0, 0, -0.17);
  mesh(new THREE.CircleGeometry(0.13, 16), plastic(0x0a0a0c, 0.9), barrel, 0, 0, 0.435);
  mesh(new THREE.SphereGeometry(0.07, 10, 8), iron, barrel, 0, 0, -0.24);
  pivot.rotation.x = -0.12;   // muzzle up a touch
  return { g, pivot, barrel, wheels };
}

/** a white surrender flag on a stick, folded away until they give up */
function whiteFlag() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.8, 6), plastic(0x9a7a50, 0.7)); pole.position.y = 0.4; g.add(pole);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.22, 4, 1).translate(0.17, 0, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x555555, roughness: 0.7, side: THREE.DoubleSide }));
  cloth.position.set(0, 0.68, 0); cloth.name = 'cloth'; g.add(cloth);
  g.traverse(o => { o.castShadow = true; });
  return g;
}

/** the princess doll: a pink bell dress, golden hair, a crown, and arms that wave (or go to her face) */
function princessDoll(): Doll {
  const g = new THREE.Group(), pink = plastic(0xff7ac6, 0.4), skin = plastic(0xf6d2b4, 0.6), hair = plastic(0xffd34d, 0.5), gold = plastic(0xffc21a, 0.25, 0.5);
  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o;
  };
  mesh(new THREE.ConeGeometry(0.12, 0.24, 16, 1, false), pink, g, 0, 0.12, 0);
  mesh(new THREE.TorusGeometry(0.115, 0.014, 6, 18).rotateX(Math.PI / 2), plastic(0xffffff, 0.5), g, 0, 0.012, 0);
  mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.1, 12), pink, g, 0, 0.27, 0);
  const head = new THREE.Group(); head.position.y = 0.33; g.add(head);
  mesh(new THREE.SphereGeometry(0.055, 14, 10), skin, head, 0, 0.04, 0);
  mesh(new THREE.SphereGeometry(0.062, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, head, 0, 0.045, -0.006);
  mesh(new THREE.BoxGeometry(0.1, 0.12, 0.03), hair, head, 0, -0.01, -0.045);
  for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.009, 6, 5), plastic(0x2a2a40, 0.3), head, s * 0.02, 0.045, 0.05);
  mesh(new THREE.TorusGeometry(0.012, 0.004, 4, 8, Math.PI).rotateZ(Math.PI), plastic(0xd0405a, 0.4), head, 0, 0.022, 0.052);
  const crown = new THREE.Group(); crown.position.y = 0.1; head.add(crown);
  mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.022, 10, 1, true), gold, crown);
  for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; mesh(new THREE.ConeGeometry(0.009, 0.03, 5), gold, crown, Math.sin(a) * 0.033, 0.024, Math.cos(a) * 0.033); }
  mesh(new THREE.SphereGeometry(0.008, 6, 5), plastic(0xe0204a, 0.2), crown, 0, 0, 0.037);
  const arm = (s: number) => {
    const j = new THREE.Group(); j.position.set(s * 0.05, 0.31, 0); g.add(j);
    mesh(new THREE.CylinderGeometry(0.013, 0.012, 0.11, 6), skin, j, 0, -0.055, 0);
    mesh(new THREE.SphereGeometry(0.016, 6, 5), skin, j, 0, -0.11, 0);
    j.rotation.z = s * 0.25;
    return j;
  };
  return { g, head, armR: arm(-1), armL: arm(1) };
}

/** Army Attack: the tan army rolls cannonballs at the princess's castle. Stop all six before they get there. */
export class CannonToy implements Toy {
  readonly goal = '💣 Stop every cannonball before the chalk line';
  readonly brief = ["💣 The tan army's cannons are going to roll six big cannonballs at the princess's castle. Not one can cross the chalk line!",
    'A ball rolls up a hill, slows down and rolls back, so build a hill taller than the dozer blade right across their way. Your one stick (F) bounces them too. Park the dozer out of their way'];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private balls: Marble[];
  private fired: boolean[] = [];
  private hitBy: boolean[] = [];
  private stopT: number[] = [];
  private slow: number[] = [];
  private safe: boolean[] = [];
  private minV: number[] = [];     // the slowest each ball has gone (a ball that slowed right down climbed a hill)
  private crossT: number[] = [];   // when each ball went over the lawn line
  private roofed: boolean[] = [];  // ...and whether it's knocked its roof off yet
  private first: '' | 'line' | 'clang' = '';   // what went wrong first: a ball over the line, or one bonking a machine
  private over = false;
  private chalk: (() => void) | null = null;
  private chalkT = 0;
  /** a ball we roll ahead in our heads (same physics) to see whether a slow one can still get there */
  private probe: Marble;
  private t = 0;
  private hits = 0;
  private failAt = -1;
  private wonAt = -1;
  private guns: Gun[] = [];
  private kick: number[] = [];      // each barrel's recoil, 1 just fired, easing back to 0
  private yaw: number[] = [];
  private iron = new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.35, metalness: 0.6 });
  private doll: Doll | null = null;
  private towers: { m: THREE.Group; home: THREE.Vector3; v: THREE.Vector3; spin: number; off: boolean }[] = [];
  private guards: THREE.Group[] = [];
  private look = new THREE.Vector3();

  constructor(private d: CannonDef, private c: ToyCtx) {
    this.balls = d.shots.map(() => {
      const m = new Marble(c.terrain, c.wallTop);
      // an iron cannonball, not a glass marble: swap the material, hide the swirl
      const ball = m.mesh.children[0] as THREE.Mesh;
      ball.material = this.iron;
      for (const k of ball.children) k.visible = false;
      return m;
    });
    this.yaw = d.cannons.map(([x, z]) => this.aimYaw(x, z, this.castleMid()));
    this.probe = new Marble(c.terrain, c.wallTop);
  }

  /** roll a copy of the ball on ahead: does it ever get to the castle? */
  private harmless(b: Marble) {
    const q = this.probe;
    q.ready(TEST); q.p.copy(b.p); q.v.copy(b.v); q.airborne = b.airborne; q.mesh.visible = false;
    for (let f = 0; f < 1500 && q.outcome === 'rolling'; f++) {
      q.update(1 / 60, TEST);
      if (this.onLawn(q)) return false;
    }
    return true;
  }

  /** over the chalk line (or at the castle) */
  private onLawn(b: Marble) { return b.p.x > this.d.lawn || this.castleDist(b.p.x, b.p.z) < this.d.near; }

  /** a parked machine the ball's touching (its body is a box from the back to the blade), as the way out of it */
  private bumped(b: Marble): [number, number] | null {
    for (const m of this.c.machines?.() ?? []) {
      const h = m.heading, dx = b.p.x - m.x, dz = b.p.z - m.z;
      if (h === undefined) { const L = Math.hypot(dx, dz); if (L < 0.5 + b.r) return [dx / (L || 1), dz / (L || 1)]; continue; }
      const s = Math.sin(h), c = Math.cos(h), f = dx * s + dz * c, l = dx * c - dz * s, r = b.r;
      if (f < MACH_F0 - r || f > MACH_F1 + r || Math.abs(l) > MACH_W + r) continue;
      // out through the nearest side
      const out = [[f - MACH_F0 + r, -s, -c], [MACH_F1 + r - f, s, c], [MACH_W + r - l, c, -s], [l + MACH_W + r, -c, s]].sort((a, q) => a[0] - q[0])[0];
      return [out[1], out[2]];
    }
    return null;
  }

  private castleMid(): [number, number] { const r = this.d.castle; return [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2]; }
  private aimYaw(x: number, z: number, [ax, az]: [number, number]) { return Math.atan2(ax - x, az - z); }
  private ground(x: number, z: number) { return this.balls[0].ground(x, z); }
  /** how far a point is from the castle's footprint */
  private castleDist(x: number, z: number) {
    const r = this.d.castle, dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1);
    return Math.hypot(dx, dz);
  }

  setup() {}

  visuals(g: THREE.Group) {
    for (const b of this.balls) { b.mesh.traverse(o => { o.castShadow = true; }); g.add(b.mesh); }
    const sh = new THREE.SphereGeometry(0.13, 16, 12);
    this.guns = this.d.cannons.map(([x, z], gi) => {
      const p = cannonProp();
      p.g.position.set(x, this.ground(x, z), z); g.add(p.g);
      // the tan army: a sergeant shouting the orders behind, a spotter with binoculars beside
      const crew = (['sergeant', 'binoculars'] as const).map(pose => { const a = armyMan('tan', pose); a.scale.setScalar(1.3); g.add(a); return a; });
      const flag = whiteFlag(); flag.visible = false; g.add(flag);
      // the ammo: a little pyramid of cannonballs by the wheel
      const pile: THREE.Mesh[] = [];
      const n = this.d.shots.filter(s => s.gun === gi).length;
      for (let k = 0; k < n; k++) { const m = new THREE.Mesh(sh, this.iron); m.castShadow = true; g.add(m); pile.push(m); }
      return { ...p, crew, flag, pile };
    });
    this.kick = this.guns.map(() => 0);
    // the castle's pink turret roofs (they pop off when a ball gets there) and the princess on the keep
    const r = this.d.castle, [cx, cz] = this.castleMid(), wx = r.x1 - r.x0, wz = r.z1 - r.z0, h = 1.0;
    const roof = plastic(0xff7ac6, 0.4), pole = plastic(0xffffff, 0.5), pen = new THREE.MeshStandardMaterial({ color: 0xffd34d, roughness: 0.6, side: THREE.DoubleSide });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const m = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.32, 10), roof); cone.position.y = 0.16; m.add(cone);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 5), pole); st.position.y = 0.4; m.add(st);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.06), pen); fl.position.set(0.05, 0.46, 0); m.add(fl);
      m.traverse(o => { o.castShadow = true; });
      const home = new THREE.Vector3(cx + sx * wx / 2.3, h + 0.02, cz + sz * wz / 2.3);
      m.position.copy(home); g.add(m);
      this.towers.push({ m, home, v: new THREE.Vector3(), spin: 0, off: false });
    }
    this.doll = princessDoll(); this.doll.g.scale.setScalar(1.8); g.add(this.doll.g);
    // the castle lawn's chalk line: not one ball over it. Doubled up so it reads from the far end of the box
    const L = this.d.lawn, lines = [L - 0.04, L + 0.04].map(x => chalkLine(g, this.c.terrain, [[x, -EDGE], [x, EDGE]]));
    this.chalk = () => lines.forEach(f => f());
    // three green army men guarding the front wall
    for (const [pose, dz] of [['rifle', -0.42], ['flag', 0], ['rifle', 0.42]] as const) {
      const a = armyMan('green', pose); a.scale.setScalar(1.3); g.add(a); this.guards.push(a);
      a.userData.home = new THREE.Vector3(r.x0 + 0.12, 0.6, cz + dz);
    }
    this.pose();
  }

  /** everyone in their places: cannons aimed, crews by them, balls piled, roofs on, princess on the keep */
  private pose() {
    if (!this.doll) return;
    const [cx, cz] = this.castleMid();
    this.d.cannons.forEach(([x, z], gi) => {
      const gun = this.guns[gi], yaw = this.yaw[gi], s = Math.sin(yaw), co = Math.cos(yaw);
      gun.g.rotation.y = yaw;
      gun.barrel.position.z = -0.14 * this.kick[gi];
      const back = 0.06 * this.kick[gi];
      gun.g.position.set(x - s * back, this.ground(x, z), z - co * back);
      gun.wheels.forEach(w => { w.rotation.x = -back * 6; });
      // crew: the sergeant behind and to the side, the spotter out front of the wheel, both facing the castle
      const spots: [number, number][] = [[-0.45, -0.55], [0.5, 0.15]];
      gun.crew.forEach((a, k) => {
        const [side, fwd] = spots[k], ax = x + co * side + s * fwd, az = z - s * side + co * fwd;
        a.position.set(ax, this.ground(ax, az), az); a.rotation.y = yaw;
      });
      const fx = x + co * -0.62 + s * -0.45, fz = z - s * -0.62 + co * -0.45;
      gun.flag.position.set(fx, this.ground(fx, fz), fz); gun.flag.rotation.y = yaw;
      // the ammo pile (minus the ones fired)
      const px = x + co * 0.5 - s * 0.35, pz = z - s * 0.5 - co * 0.35, gy = this.ground(px, pz);
      const spot = [[0, 0, 0], [0.27, 0, 0], [0.135, 0.22, 0]];
      let k = 0;
      this.d.shots.forEach((sh, i) => {
        if (sh.gun !== gi) return;
        const m = gun.pile[k], [ox, oy] = spot[k % 3]; k++;
        m.visible = !this.fired[i];
        m.position.set(px + co * ox, gy + 0.13 + oy, pz - s * ox);
      });
    });
    const d = this.doll;
    d.g.position.set(cx + 0.05, 1.2, cz); d.g.rotation.y = -Math.PI / 4;
    for (const tw of this.towers) if (!tw.off) { tw.m.position.copy(tw.home); tw.m.rotation.set(0, 0, 0); }
    this.guards.forEach(a => { const h = a.userData.home as THREE.Vector3; a.position.copy(h); a.rotation.set(0, -Math.PI / 2, 0); });
  }

  idle(dt: number) {
    // keep the chalk line lying on the sand as you push it about
    this.chalkT -= dt;
    if (this.chalkT <= 0) { this.chalkT = 0.25; this.chalk?.(); }
    this.fired = this.d.shots.map(() => false);
    this.kick = this.guns.map(() => 0);
    this.yaw = this.d.cannons.map(([x, z]) => this.aimYaw(x, z, this.castleMid()));
    for (const b of this.balls) b.hide();
    this.reset();
    this.pose();
    const d = this.doll;
    if (d) { const w = performance.now() * 0.002; d.head.rotation.y = Math.sin(w) * 0.3; d.armR.rotation.set(0, 0, -0.25); d.armL.rotation.set(0, 0, 0.25); }
    const [cx, cz] = this.castleMid(); this.focus.set(cx, 0.5, cz);
  }

  private reset() {
    for (const tw of this.towers) { tw.off = false; tw.v.set(0, 0, 0); }
    for (const g of this.guns) { g.flag.visible = false; g.pivot.rotation.x = -0.12; }
    if (this.doll) { this.doll.head.rotation.set(0, 0, 0); this.doll.g.rotation.z = 0; }
  }

  start() {
    this.t = 0; this.hits = 0; this.failAt = -1; this.wonAt = -1;
    this.fired = this.d.shots.map(() => false); this.hitBy = this.d.shots.map(() => false);
    this.stopT = []; this.slow = this.d.shots.map(() => 0); this.safe = this.d.shots.map(() => false); this.minV = this.d.shots.map(() => 9); this.over = false;
    this.crossT = this.d.shots.map(() => -1); this.roofed = this.d.shots.map(() => false); this.first = '';
    for (const b of this.balls) { b.hide(); b.outcome = 'rolling'; }
    this.reset();
    this.chalk?.();
    const [cx, cz] = this.castleMid();
    this.look.set(-1, 0.5, 0);
    this.focus.set(cx, 0.5, cz);
    this.c.sound.say('bugle');   // "Da-da-da-DAAA!": the tan army's charge
  }

  private fire(i: number) {
    const s = this.d.shots[i], [x, z] = this.d.cannons[s.gun], [ax, az] = s.at;
    const dx = ax - x, dz = az - z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    const mx = x + ux * MUZ, mz = z + uz * MUZ, b = this.balls[i];
    b.ready({ start: [mx, mz], cup: TEST.cup, cupR: 0 });
    b.p.set(mx, b.ground(mx, mz) + b.r + 0.02, mz);
    b.v.set(ux * this.d.speed, 0, uz * this.d.speed);
    b.mesh.position.copy(b.p);
    this.fired[i] = true; this.kick[s.gun] = 1;
    this.c.sound.fx('pchoo'); this.c.sound.hit(0.03); this.c.shake(0.04);
    this.c.fx.smoke(mx + ux * 0.1, b.p.y + 0.12, mz + uz * 0.1, 0.1, 4);
    this.c.fx.dust(mx, b.ground(mx, mz), mz, 6, 0.6);
  }

  /** a ball's over the line: that's a BONK coming */
  private crossed(i: number) {
    this.hitBy[i] = true; this.crossT[i] = this.t;
    if (!this.first) {
      this.first = 'line'; this.over = this.minV[i] < 1.3; this.failAt = this.t + ROOF_AFTER + FAIL_AFTER;
      this.c.sound.say('ohno', { take: 2, prio: 5.5 });   // the princess: "Oh no, my castle!"
    }
    this.hits++;
  }

  /** BONK: the turret roof nearest the ball pops off */
  private bonk(b: Marble) {
    this.c.sound.fx('boing'); this.c.sound.hit(0.05); this.c.shake(0.15);
    const tw = this.towers.filter(t => !t.off).sort((a, q) => a.home.distanceToSquared(b.p) - q.home.distanceToSquared(b.p))[0];
    if (tw) {
      tw.off = true; tw.v.set((tw.home.x - this.castleMid()[0]) * 2 + 0.4, 2.6, (tw.home.z - this.castleMid()[1]) * 2.5); tw.spin = 7;
      this.c.fx.dust(tw.home.x, tw.home.y, tw.home.z, 14, 0.8);
    }
    this.c.fx.dust(b.p.x, b.p.y - b.r, b.p.z, 10, 0.7);
  }

  /** CLANG: a ball ran into a parked machine. It bounces off, and that's a fail (keep out of their way) */
  private clank(b: Marble, [nx, nz]: [number, number]) {
    // only a ball still on its way to the castle counts: one rolling back off your hill just bumps the dozer
    const vn = b.v.x * nx + b.v.z * nz, attacking = b.v.x > 0.2;
    if (vn < 0) { b.v.x -= 1.45 * vn * nx; b.v.z -= 1.45 * vn * nz; }   // bounce out, losing some puff
    b.p.x += nx * 0.02; b.p.z += nz * 0.02;
    if (vn < -0.3) this.c.sound.hit(Math.min(0.04, -vn * 0.02));
    if (this.first || !attacking) return;
    this.first = 'clang'; this.failAt = this.t + FAIL_AFTER;
    this.c.sound.say('clang', { prio: 5.5 }); this.c.sound.hit(0.05); this.c.shake(0.12);
    this.c.fx.dust(b.p.x, b.p.y, b.p.z, 10, 0.8, 0x9aa0a8);
  }

  update(dt: number): ToyStatus {
    this.t += dt;
    const d = this.d;
    // the cannons swivel onto their next shot (a ratchety "rrk-rrk" while one's turning), then fire on the beat
    let turning = false;
    d.cannons.forEach(([x, z], gi) => {
      const next = d.shots.findIndex((s, i) => s.gun === gi && !this.fired[i]);
      const want = next >= 0 ? this.aimYaw(x, z, d.shots[next].at) : this.yaw[gi];
      if (Math.abs(want - this.yaw[gi]) > 0.006) turning = true;
      this.yaw[gi] += (want - this.yaw[gi]) * Math.min(1, dt * 5);
      this.kick[gi] = Math.max(0, this.kick[gi] - dt * 2.5);
    });
    if (turning) this.c.sound.loop('swivel', 0.45);
    d.shots.forEach((s, i) => { if (!this.fired[i] && this.t >= s.t && this.failAt < 0) this.fire(i); });
    // the balls roll
    let fast = 0;
    this.balls.forEach((b, i) => {
      if (!this.fired[i]) return;
      const was = b.outcome;
      b.update(dt, TEST);
      if (was === 'rolling' && b.outcome !== 'rolling') this.stopT[i] = this.t;
      if (b.outcome === 'rolling' && !b.airborne) fast = Math.max(fast, b.speed());
      // running out of puff: roll it on ahead in our heads to see if it can still make it (the same physics, so
      // once it can't, it never will), and check again each second if it might
      if (!this.safe[i] && b.outcome === 'rolling' && !b.airborne && b.speed() < 0.6) {
        this.slow[i] += dt;
        if (this.slow[i] >= 0.3) { this.safe[i] = this.harmless(b); this.slow[i] = -0.7; }
      }
      for (const e of b.events) {
        this.c.sound.hit(Math.min(0.05, e.energy * 0.004));
        if (e.kind === 'land') this.c.fx.dust(e.x, e.y - b.r, e.z, 3, 0.5);
        if (e.kind === 'wall') this.c.fx.dust(e.x, e.y - b.r * 0.5, e.z, 5, 0.5, 0xe9c98f);
      }
      b.events.length = 0;
      if (b.speed() < this.minV[i] && b.p.x < d.lawn - 0.4) this.minV[i] = b.speed();
      if (b.outcome === 'rolling') { const n = this.bumped(b); if (n) this.clank(b, n); }
      if (!this.hitBy[i] && b.outcome !== 'lost' && this.onLawn(b)) this.crossed(i);
      // over the line: its roof comes off when it gets to the castle (or in a moment, if it's going round)
      if (this.hitBy[i] && !this.roofed[i] && (this.castleDist(b.p.x, b.p.z) < d.near || this.t >= this.crossT[i] + ROOF_AFTER)) { this.roofed[i] = true; this.bonk(b); }
    });
    // the balls rumbling over the sand ("rrrrrr"), louder and higher the faster the fastest one goes
    if (fast > 0.08) this.c.sound.loop('ballroll', Math.min(1, fast * 0.38), 0.8 + Math.min(0.35, fast * 0.12));
    this.animate(dt);
    // where to look: the balls still rolling, or the castle once it's been hit
    const live = this.balls.filter((b, i) => this.fired[i] && b.outcome === 'rolling' && !this.safe[i] && b.p.x < d.castle.x1);
    const [cx, cz] = this.castleMid();
    if (this.wonAt >= 0) { /* the party picks where to look */ }
    else if (this.first === 'line') this.look.set(cx - 1, 0.7, cz);
    else if (live.length) { this.look.set(0, 0, 0); for (const b of live) this.look.add(b.p); this.look.multiplyScalar(1 / live.length); this.look.y = Math.max(0.4, this.look.y); }
    this.focus.lerp(this.look, Math.min(1, dt * 2.5));
    // the verdict
    if (this.failAt >= 0) {
      if (this.t < this.failAt) return 'running';
      const n = this.hits > 1 ? `${this.hits} cannonballs` : 'A cannonball';
      // it hit your machine, or it struggled up something and made it over (too low), or found a way with nothing in it
      this.failMsg = this.first === 'clang'
        ? 'CLANG!<small>A cannonball bonked your dozer! Park it out of their way, and let the sand stop them</small>'
        : this.over ? `BONK!<small>${n} rolled right over your hill. Make it taller than the dozer blade</small>`
        : `BONK!<small>${n} got over the chalk line. Build a hill right across their way, taller than the dozer blade, or bounce them with your stick</small>`;
      return 'fail';
    }
    // settled, or so slow it can't get there now
    const gone = (b: Marble, i: number) => b.outcome !== 'rolling' || this.safe[i] || this.t - d.shots[i].t > 25;
    const done = this.fired.every(Boolean) && this.balls.every(gone);
    if (done && this.wonAt < 0) this.party();
    if (this.wonAt >= 0 && this.t - dt < this.wonAt - PARTY + FLAGS && this.t >= this.wonAt - PARTY + FLAGS) this.cheer();
    // (they wave "Byeee!" just after the sad trombone; the guards' "Yaaay!" comes in under the castle's "Woo-HOO!")
    const since = (a: number) => this.wonAt >= 0 && this.t - dt < this.wonAt - PARTY + a && this.t >= this.wonAt - PARTY + a;
    if (since(0.4)) this.c.sound.say('byee');
    if (since(FLAGS + 0.45)) this.c.sound.fx('yay', { gain: 0.7 });
    if (this.wonAt >= 0 && this.t >= this.wonAt) { this.winMsg = 'The castle is safe! The tan army gives up.'; return 'win'; }
    if (this.t > 58) { this.failMsg = 'UH OH!<small>The cannonballs are still rolling about. Build the hill higher</small>'; return 'fail'; }
    return 'running';
  }

  /** they give up: white flags, droopy cannons, cheering, confetti */
  private party() {
    this.wonAt = this.t + PARTY;
    const cs = this.d.cannons, gx = cs.reduce((a, q) => a + q[0], 0) / cs.length, gz = cs.reduce((a, q) => a + q[1], 0) / cs.length;
    this.look.set(gx + 1.2, 0.5, gz);
    this.c.sound.fx('wahwah', { take: 1 });   // the barrels droop: the short sad trombone
    for (const g of this.guns) { g.flag.visible = true; g.flag.scale.setScalar(0.01); }
  }

  /** then over to the castle: confetti, cheering */
  private cheer() {
    const [cx, cz] = this.castleMid();
    this.look.set(cx - 1.2, 0.8, cz);
    this.c.fx.confetti(cx + 0.05, 1.9, cz, 160);
    this.c.sound.say('woohoo');
  }

  /** the toys acting it out (only with visuals) */
  private animate(dt: number) {
    if (!this.doll) return;
    this.pose();
    const t = this.t, d = this.doll, flags = this.wonAt >= 0, party = flags && t >= this.wonAt - PARTY + FLAGS, sad = this.hits > 0;
    for (const tw of this.towers) {
      if (!tw.off) continue;
      // a popped roof flies off, tumbles and lands on the sand
      tw.v.y -= 9 * dt; tw.m.position.addScaledVector(tw.v, dt); tw.m.rotation.x += tw.spin * dt; tw.m.rotation.z += tw.spin * 0.6 * dt;
      const gy = this.ground(tw.m.position.x, tw.m.position.z);
      if (tw.m.position.y < gy && tw.v.y < 0) { tw.m.position.y = gy; tw.v.multiplyScalar(0.3); tw.v.y = Math.abs(tw.v.y) > 0.4 ? -tw.v.y : 0; tw.spin *= 0.4; }
    }
    // the princess: shocked hands to her face when the castle's hit, a big wave when they give up
    if (sad) {
      const u = Math.min(1, (t - (this.failAt - FAIL_AFTER)) * 4);
      d.armR.rotation.set(-2.5 * u, 0, -0.1); d.armL.rotation.set(-0.4 * u, 0, 0.3);
      d.head.rotation.set(0.35 * u, 0, Math.sin(t * 9) * 0.15 * u);
    } else if (party) {
      d.armR.rotation.set(0, 0, -2.7 + Math.sin(t * 12) * 0.35); d.armL.rotation.set(0, 0, 0.3);
      d.g.position.y += Math.abs(Math.sin(t * 7)) * 0.05;
      d.head.rotation.set(-0.1, 0, Math.sin(t * 6) * 0.1);
    } else {
      // watching the balls come
      d.armR.rotation.set(0, 0, -0.25); d.armL.rotation.set(0, 0, 0.25);
      d.head.rotation.set(0, Math.sin(t * 1.5) * 0.25, 0);
    }
    // the guards hop and cheer on a win
    this.guards.forEach((a, k) => {
      if (!party) return;
      a.position.y += Math.abs(Math.sin(t * 8 + k * 1.3)) * 0.1;
      a.rotation.y = -Math.PI / 2 + Math.sin(t * 5 + k) * 0.4;
    });
    // the tan army: barrels droop, flags pop up and wave
    this.guns.forEach((g, gi) => {
      if (flags) {
        g.pivot.rotation.x = Math.min(0.45, g.pivot.rotation.x + dt * 1.2);
        g.flag.scale.setScalar(Math.min(1.3, g.flag.scale.x + dt * 4));
        const cloth = g.flag.getObjectByName('cloth'); if (cloth) cloth.rotation.y = Math.sin(t * 8 + gi) * 0.4;
        g.crew.forEach((a, k) => { a.rotation.x = k ? 0 : 0.25; });
      } else g.crew.forEach(a => { a.rotation.x = 0; });
    });
  }

  report() { return `t=${this.t.toFixed(1)}s hits=${this.hits}`; }
  trace() {
    return this.balls.map((b, i) => !this.fired[i] ? '-' : `${b.outcome[0]}(${b.p.x.toFixed(1)},${b.p.z.toFixed(1)})@${(this.stopT[i] ?? 0).toFixed(1)}v${this.minV[i].toFixed(1)}${this.hitBy[i] ? '!' : ''}`).join(' ');
  }

  stop() {
    for (const b of this.balls) b.hide();
    this.reset();
  }
}
