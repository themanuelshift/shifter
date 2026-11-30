import * as THREE from 'three';
import { Figure } from '../people';
import { edgeSeeds, levelFill } from './fill';
import { pirateShip, levelPost, plastic, type PirateShip } from './props';
import type { Toy, ToyCtx, ToyStatus } from './index';

// Float the Pirate Ship: the tide comes in (levelFill, fill.ts: water finds its level), and if your channel
// reaches the ship, deeper than the mark on the post, it floats off. While you dig it's low tide, drawn live,
// so you can see the sea seep into the deep end of your channel. On G the tide rises to the mark; a few seconds
// later the ship is either afloat (she rights herself, fires a salute and sails out down your channel) or still
// stuck on the sand.

export interface FloatDef {
  kind: 'float';
  /** the stuck ship's centre */
  ship: [number, number];
  /** which way her bow points (radians about y, 0 = +z) */
  heading?: number;
  /** the sea comes in from this edge: low tide while you build, high tide on G, rising over `rise` seconds */
  side: 'n' | 's' | 'e' | 'w'; low: number; high: number; rise: number;
  /** water this deep under the ship floats it */
  need: number;
  /** the jetty post with the high-tide mark */
  post: [number, number];
  /** where the crab scuttles about on the beach */
  crab?: [number, number];
}

const CHECK = 2;      // seconds after the tide's all in before we look at the ship
const HEEL = 0.3;     // how far over she leans, stuck on the sand
const DRAFT = 0.07;   // how deep her keel sits, afloat
const SINK = 0.035;   // how far her keel is pushed into the sand, stuck
const CAPT = 0.22;    // the captain's height (on the ship, before it's scaled up)
const SC = 1.35;      // the shared ship prop, scaled up: she's the star of the scene
const HULL_TOP = 0.5; // her deck, for the digger: it can't drive through her or dig through her while you build
const HINT = 6;       // seconds the red dotted "dig here" line stays after a fail
const smooth = (u: number) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };

type Phase = 'wait' | 'tide' | 'float' | 'stuck';

export class FloatToy implements Toy {
  readonly goal = '🏴‍☠️ Dig a channel so the tide can float the pirate ship';
  readonly brief = ['🏴‍☠️ When the tide comes in, the sea only comes up to the blue mark on the jetty post',
    'Dig a channel from the sea all the way to the ship, deeper than the mark and a bucket wide. Dump the sand to the side, not back in the channel!'];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private phase: Phase = 'wait';
  private t = 0;    // since G
  private pt = 0;   // since the verdict
  private level = 0;
  private mask = new Uint8Array(0);
  private prev = new Uint8Array(0);
  private route: THREE.Vector2[] = [];
  private along = 0; private speed = 0;
  private idleT = 0; private refill = 0;
  // where the ship is now (she moves when she sails off)
  private sx = 0; private sz = 0; private yaw = 0;
  private y = 0; private heel = HEEL;
  // the props (visual only: none of these exist headless)
  private ship?: PirateShip;
  private rig?: THREE.Group; private tilt?: THREE.Group;
  private fig?: Figure; private hat?: THREE.Group;
  private parrot?: THREE.Group & { wings?: THREE.Object3D[] };
  private crab?: THREE.Group & { claws?: THREE.Object3D[] };
  private weeds: { m: THREE.Object3D; x: number; z: number }[] = [];
  private coins: { m: THREE.Mesh; v: THREE.Vector3 }[] = [];
  /** cotton-wool cannon smoke: puffs that billow out of the muzzle, swell and fade */
  private puffs: { m: THREE.Mesh; v: THREE.Vector3; age: number }[] = [];
  private fired = [false, false]; private lidOpen = false; private flagUp = 0;
  private crabX = 0; private crabZ = 0;
  // the sand cells under her hull (solid while you build), and where the sea gave up on a fail
  private hull: number[] = []; private hullOn = false; private keep = new Float32Array(0); private drawWait = false;
  private gap: [number, number] | null = null; private hintT = 0;
  private dashes: THREE.Mesh[] = [];
  private splashT = -9;   // (the last splash the tide front made: one now and then, not a patter)

  constructor(private d: FloatDef, private c: ToyCtx) { this.home(); }

  private home() { [this.sx, this.sz] = this.d.ship; this.yaw = this.d.heading ?? 0; this.heel = HEEL; this.route = []; this.along = 0; this.speed = 0; }

  setup() {
    this.c.water.reset(null);
    // her hull is solid while you build, so the digger bumps into her instead of driving or digging through her.
    // The sea still gets under her: fill() lets it in, and so does the run
    this.solidHull(false);
    const t = this.c.terrain, [x0, z0] = this.d.ship, yaw = this.d.heading ?? 0, s = Math.sin(yaw), co = Math.cos(yaw);
    this.hull = [];
    for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
      // in her own frame: lz along her keel (bow +), lx across. Wider than she looks, and blunt at the bow (her
      // bowsprit): the digger only feels for solid sand out at its tracks (0.4 either side), so a slim hull or a
      // pointy bow would slip between them
      const dx = t.wx(i) - x0, dz = t.wz(j) - z0, lz = dx * s + dz * co, lx = dx * co - dz * s;
      if (lz > -0.66 && lz < 0.78 && Math.abs(lx) < (lz < 0.62 ? 0.45 : 0.45 - (lz - 0.62) * 0.56) && !t.solid[t.idx(i, j)]) this.hull.push(t.idx(i, j));
    }
    this.keep = new Float32Array(this.hull.length);
    this.solidHull(true);
  }
  private solidHull(on: boolean) {
    if (on === this.hullOn) return;
    this.hullOn = on;
    const t = this.c.terrain;
    for (const k of this.hull) { t.solid[k] = on ? 1 : 0; this.c.wallTop[k] = on ? Math.max(HULL_TOP, t.h[k] + 0.05) : 0; }
  }

  // ---- the sea: everything joined to the edge and lower than the tide fills up to it ----
  private fill(level: number) {
    const t = this.c.terrain, N = t.n * t.n;
    if (this.mask.length !== N) { this.mask = new Uint8Array(N); this.prev = new Uint8Array(N); }
    this.prev.set(this.mask);
    this.level = level;
    // the water goes under her hull, even while it's solid to the digger. And her berth (the sand right round her,
    // that you can't dig) counts as reached once your channel touches it
    const on = this.hullOn; this.solidHull(false);
    const h = t.h, w = this.c.water.w, hull = this.hull, keep = this.keep;
    hull.forEach((k, n) => { keep[n] = h[k]; h[k] = Math.min(h[k], level - 1e-3); });
    levelFill(this.c, edgeSeeds(t, this.d.side), level, this.mask);
    hull.forEach((k, n) => { h[k] = keep[n]; w[k] = this.mask[k] ? Math.max(0, level - h[k]) : 0; });
    this.solidHull(on);
  }
  private depth(x: number, z: number) { return this.c.water.depthAt(x, z); }
  /** is any water in the ship's hollow (within r of her)? */
  private wetNear(r: number) {
    const t = this.c.terrain, [x0, z0] = this.d.ship;
    for (let j = Math.max(0, Math.floor(t.gi(z0 - r))); j <= Math.min(t.n - 1, Math.ceil(t.gi(z0 + r))); j++)
      for (let i = Math.max(0, Math.floor(t.gi(x0 - r))); i <= Math.min(t.n - 1, Math.ceil(t.gi(x0 + r))); i++)
        if (this.mask[t.idx(i, j)] && Math.hypot(t.wx(i) - x0, t.wz(j) - z0) < r) return true;
    return false;
  }
  /** how close the sea got to the ship, and where (for the fail line, and to show the dry gap) */
  private closest() {
    const t = this.c.terrain, [x0, z0] = this.d.ship; let d = 99, x = x0, z = z0;
    for (let k = 0; k < this.mask.length; k++) if (this.mask[k]) {
      const wx = t.wx(k % t.n), wz = t.wz((k / t.n) | 0), r = Math.hypot(wx - x0, wz - z0);
      if (r < d) { d = r; x = wx; z = wz; }
    }
    return { d, x, z };
  }

  /** the way out to sea through the water: back down a breadth-first search from the sea's edge */
  private findRoute() {
    const t = this.c.terrain, n = t.n, N = n * n, m = this.mask, w = this.c.water.w;
    const dist = new Int32Array(N).fill(-1), q = new Int32Array(N); let head = 0, tail = 0;
    for (const k of edgeSeeds(t, this.d.side)) if (m[k] && dist[k] < 0) { dist[k] = 0; q[tail++] = k; }
    while (head < tail) {
      const k = q[head++], i = k % n;
      for (const nb of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n])
        if (nb >= 0 && nb < N && m[nb] && dist[nb] < 0) { dist[nb] = dist[k] + 1; q[tail++] = nb; }
    }
    const [x0, z0] = this.d.ship;
    let k = t.idx(Math.round(t.gi(x0)), Math.round(t.gi(z0)));
    const pts = [new THREE.Vector2(x0, z0)];
    if (dist[k] < 0) return pts;
    for (let step = 0; dist[k] > 0 && step < 400; step++) {
      const i = k % n, j = (k / n) | 0; let best = k;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const kk = t.idx(ii, jj);
        // downhill toward the sea, and the deeper water when it's a tie
        if (dist[kk] >= 0 && (dist[kk] < dist[best] || (dist[kk] === dist[best] && w[kk] > w[best]))) best = kk;
      }
      if (best === k) break;
      k = best;
      const x = t.wx(k % n), z = t.wz((k / n) | 0);
      if (step % 2) pts.push(new THREE.Vector2(x, z));
      // out in the open sea, clear of the beach (but not up against the fence): far enough
      if (dist[k] <= 8) break;
    }
    // smooth the corners out of it
    for (let pass = 0; pass < 4; pass++) for (let p = 1; p < pts.length - 1; p++) pts[p].lerpVectors(pts[p - 1], pts[p + 1], 0.5).lerp(pts[p], 0.5);
    return pts;
  }

  // ---- the props ----
  visuals(g: THREE.Group) {
    // solid sand is drawn at whatever height it was last drawn at, so let the sandbox draw her berth once, open,
    // and make it solid on the first frame (idle)
    this.solidHull(false); this.drawWait = true;
    const s = pirateShip(); this.ship = s;
    this.rig = new THREE.Group(); this.tilt = new THREE.Group();
    this.rig.add(this.tilt); this.tilt.add(s.g); s.g.scale.setScalar(SC); g.add(this.rig);
    // Captain Sandbeard on the stern castle, in his tricorn hat
    this.fig = new Figure(2, CAPT, 0x2a2a33);
    this.fig.root.position.set(0, s.deckY + 0.205, -0.36);
    s.g.add(this.fig.root);
    this.hat = tricorn(); this.hat.position.y = CAPT * 0.93; this.fig.root.add(this.hat);
    // the parrot on the yardarm
    this.parrot = parrot(); this.parrot.position.set(0.17, 0.809, 0.042); s.g.add(this.parrot);
    // the jetty, with the high-tide mark on its end post
    const [px, pz] = this.d.post;
    const post = levelPost(this.d.high, 0x2f86d8, 'wood'); post.position.set(px, 0, pz); post.scale.set(1.8, 1, 1.8); g.add(post);
    g.add(jetty(px, pz, -3.85));
    // a row of seaweed and shells along the beach where the high tide will come up to
    const t = this.c.terrain;
    for (let z = -3.2, k = 0; z <= 3.6; z += 0.32, k++) {
      let x = -6; while (x < -3 && t.heightAt(x, z) < this.d.high) x += 0.05;
      if (x >= -3 || Math.abs(z - pz) < 0.3) continue;
      const m = k % 3 === 2 ? shell(k) : weed(k); m.rotation.y = k * 1.7;
      g.add(m); this.weeds.push({ m, x: x + Math.sin(k * 2.3) * 0.06, z: z + Math.cos(k * 1.3) * 0.08 });
    }
    // a palm tree up the beach, and a crab
    const palmTree = palm(); palmTree.position.set(-3.25, t.heightAt(-3.25, -1.7), -1.7); g.add(palmTree);
    this.crab = crab(); g.add(this.crab);
    for (let k = 0; k < 16; k++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 1, transparent: true, depthWrite: false }));
      m.visible = false; g.add(m); this.puffs.push({ m, v: new THREE.Vector3(), age: 9 });
    }
    // gold coins for the treasure chest
    const gold = plastic(0xf2c14e, 0.3, 0.45), cg = new THREE.CylinderGeometry(0.018, 0.018, 0.006, 10);
    for (let k = 0; k < 12; k++) { const m = new THREE.Mesh(cg, gold); m.visible = false; m.castShadow = true; g.add(m); this.coins.push({ m, v: new THREE.Vector3() }); }
    // a red dotted line, like on a treasure map: from where the sea gave up to the ship, on a fail
    const dg = new THREE.BoxGeometry(0.045, 0.01, 0.11), dm = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true });
    for (let k = 0; k < 28; k++) { const m = new THREE.Mesh(dg, dm); m.visible = false; g.add(m); this.dashes.push(m); }
    this.pose(0);
  }

  /** put everything where it is right now (visual only) */
  private pose(dt: number) {
    const s = this.ship, rig = this.rig, tilt = this.tilt; if (!s || !rig || !tilt) return;
    const t = this.c.terrain, now = this.t + this.idleT;
    // she floats if the water's deep enough under her, otherwise she lies over on the sand
    const floor = t.heightAt(this.sx, this.sz) - SINK, dp = this.depth(this.sx, this.sz);
    const afloat = this.phase === 'float';
    const wantY = afloat ? this.level - DRAFT : Math.max(floor, dp > 0.004 ? Math.min(this.level - DRAFT, floor + dp * 0.4) : floor);
    const wantHeel = afloat ? 0 : HEEL * (1 - 0.5 * smooth(dp / this.d.need));
    const k = dt > 0 ? Math.min(1, dt * 3) : 1;
    this.y += (wantY - this.y) * k; this.heel += (wantHeel - this.heel) * Math.min(1, dt > 0 ? dt / 0.4 : 1);
    const bob = afloat ? 1 : 0;
    rig.position.set(this.sx, this.y + bob * Math.sin(now * 2.6) * 0.012, this.sz);
    rig.rotation.y = this.yaw;
    tilt.rotation.set(bob * Math.sin(now * 1.5) * 0.025, 0, -this.heel + bob * Math.sin(now * 1.9) * 0.045);
    // the sail hangs slack until she's off, then fills; the Jolly Roger waits at the foot of the mast
    s.sail.scale.z = afloat ? 1 + 0.3 * Math.min(1, this.speed) + Math.sin(now * 3) * 0.08 : 0.25;
    const up = smooth(this.flagUp);
    s.flag.position.y = s.deckY + 0.2 + (0.93 - s.deckY - 0.2) * up;
    s.flag.scale.setScalar(0.55 + 0.45 * up);
    s.flag.rotation.y = Math.PI / 2 + 0.25 + (up > 0 ? Math.sin(now * 7) * 0.25 * up : 0);
    const lid = s.chest.getObjectByName('lid'); if (lid) lid.rotation.x += ((this.lidOpen ? -1.6 : 0) - lid.rotation.x) * k;
    for (const cn of s.cannons) { const b = cn.getObjectByName('barrel'); if (b) b.position.z += (0 - b.position.z) * Math.min(1, dt * 4); }
    // his hat goes on his head once the model's loaded (it rides the head bone from then on)
    if (this.fig && this.hat) {
      const head = this.fig.root.getObjectByName('head');
      if (head && this.hat.parent !== head) {
        this.fig.root.updateWorldMatrix(true, true);
        const at = head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.16 * CAPT * SC / 1.85, 0));
        this.fig.root.worldToLocal(at); this.hat.position.copy(at); this.hat.rotation.set(0, 0, 0);
        head.attach(this.hat);
      }
      this.fig.update(dt);
    }
    // the parrot flaps when there's something to squawk about
    const p = this.parrot;
    if (p?.wings) { const flap = this.phase === 'float' || this.phase === 'stuck' ? Math.sin(now * 22) * 0.7 : 0; p.wings[0].rotation.z = 0.15 + flap; p.wings[1].rotation.z = -0.15 - flap; p.position.y = 0.809 + (flap ? 0.03 + Math.abs(Math.sin(now * 11)) * 0.03 : 0); }
    // the seaweed lies on the sand (or floats a little)
    for (const w of this.weeds) w.m.position.set(w.x, t.heightAt(w.x, w.z) + 0.004, w.z);
    // the crab scuttles sideways up and down the beach, and runs from the tide
    const cr = this.crab;
    if (cr) {
      const [cx, cz] = this.d.crab ?? [this.d.post[0] + 0.5, this.d.post[1] - 1.8];
      const run = this.phase === 'wait' ? 0 : smooth(this.t / 2);
      this.crabX = cx + run * 0.5; this.crabZ = cz + Math.sin(now * 0.9) * 0.35 * (1 - run * 0.5);
      cr.position.set(this.crabX, t.heightAt(this.crabX, this.crabZ), this.crabZ);
      cr.rotation.y = Math.PI / 2 + Math.sin(now * 9) * 0.06;
      const wave = this.phase === 'float' ? Math.sin(now * 10) * 0.5 + 0.5 : this.phase === 'stuck' ? 0.3 : 0;
      if (cr.claws) { cr.claws[0].rotation.z = 0.2 + wave; cr.claws[1].rotation.z = -0.2 - wave; }
    }
    for (const p of this.puffs) if (p.m.visible) {
      p.age += dt; const u = p.age / 1.6;
      if (u >= 1) { p.m.visible = false; continue; }
      p.v.multiplyScalar(Math.max(0, 1 - dt * 3)); p.v.y += dt * 0.25; p.m.position.addScaledVector(p.v, dt);
      p.m.scale.setScalar(0.045 + 0.13 * Math.sqrt(u)); (p.m.material as THREE.MeshStandardMaterial).opacity = Math.pow(1 - u, 1.5);
    }
    for (const c of this.coins) if (c.m.visible) {
      c.v.y -= 4 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += dt * 9;
      if (c.m.position.y < this.level - 0.02 || c.m.position.y < t.heightAt(c.m.position.x, c.m.position.z)) c.m.visible = false;
    }
    // the dotted line across the dry gap: it draws itself out from where the sea stopped, toward the ship, and
    // stays a few seconds after you're back to digging
    const g = this.gap, ds = this.dashes;
    if (ds.length) {
      const [x0, z0] = this.d.ship, L = g ? Math.hypot(x0 - g[0], z0 - g[1]) : 0, ux = g ? (x0 - g[0]) / L : 0, uz = g ? (z0 - g[1]) / L : 0;
      const n = Math.max(0, Math.min(ds.length, Math.ceil((L - 0.36) / 0.17)));
      const shown = !g ? 0 : this.phase === 'stuck' ? Math.min(n, Math.floor((this.pt - 0.25) / 0.04)) : this.phase === 'wait' && this.hintT > 0 ? n : 0;
      ds.forEach((m, k) => {
        m.visible = k < shown; if (!m.visible || !g) return;
        const x = g[0] + ux * (0.06 + k * 0.17), z = g[1] + uz * (0.06 + k * 0.17);
        m.position.set(x, t.heightAt(x, z) + 0.012, z); m.rotation.y = Math.atan2(ux, uz);
      });
      (ds[0].material as THREE.MeshBasicMaterial).opacity = (this.phase === 'wait' ? Math.min(1, this.hintT) : 1) * (0.75 + 0.25 * Math.sin(now * 7));
    }
  }

  idle(dt: number) {
    this.idleT += dt; this.hintT = Math.max(0, this.hintT - dt);
    // low tide while you dig: no wave bed (a constant hiss just read as noise), only the crab's "tk-tk-tk" every third scuttle
    const k = (w: number) => Math.floor((w * 0.9 - Math.PI / 2) / Math.PI);
    if (k(this.idleT) !== k(this.idleT - dt) && k(this.idleT) % 3 === 0) this.c.sound.fx('tiktik', { gain: 0.5 });
    if (this.drawWait && dt > 0) { this.drawWait = false; this.solidHull(true); }
    // low tide, drawn live 4 times a second: you can see the sea seep into your channel as you dig
    this.refill -= dt;
    if (this.refill <= 0 || this.level !== this.d.low) { this.refill = 0.25; this.fill(this.d.low); }
    this.pose(dt);
    this.focus.set(this.d.ship[0], 0.5, this.d.ship[1]);
  }

  start() {
    this.phase = 'tide'; this.t = 0; this.pt = 0; this.idleT = 0; this.home(); this.failMsg = this.winMsg = '';
    this.fired = [false, false]; this.lidOpen = false; this.flagUp = 0; this.gap = null; this.hintT = 0;
    this.c.water.reset(null); this.c.water.tint = 'water';
    // she's not solid during the run: the tide comes in under her, and she sails off
    this.solidHull(false);
    this.fill(this.d.low);
    this.c.sound.say('tide');
    this.fig?.play('point');
    for (const c of this.coins) c.m.visible = false;
  }

  update(dt: number): ToyStatus {
    const d = this.d, c = this.c;
    if (this.phase === 'wait') this.start();
    this.t += dt;
    // one wave swell while the tide comes in (rises and falls with it), then quiet: a short "shhh" reads as the tide,
    // a constant one doesn't
    const swell = this.phase === 'tide' ? Math.sin(Math.PI * Math.min(1, this.t / d.rise)) : 0;
    if (swell > 0.02) c.sound.loop('sea', 0.6 * swell);
    if (this.t >= 0.6 && this.t - dt < 0.6) c.sound.fx('tiktik');   // the crab runs from the tide
    if (this.phase === 'tide') {
      // the tide comes in, and water finds its level: up the beach and, if it can, up your channel
      this.fill(d.low + (d.high - d.low) * smooth(this.t / d.rise));
      this.front();
      const u = smooth(this.t / d.rise);
      this.focus.set(-3.6 + (d.ship[0] + 3.6) * u, 0.45, d.ship[1] + 0.3 * (1 - u));
      if (this.t >= d.rise + CHECK) this.judge();
      this.pose(dt);
      return 'running';
    }
    this.pt += dt;
    this.pose(dt);
    if (this.phase === 'stuck') {
      // look at the dry gap, between where the sea gave up and the ship (or at her, if it got right to her)
      const g = this.gap;
      if (g) this.focus.set((g[0] + this.sx) / 2, 0.45, (g[1] + this.sz) / 2); else this.focus.set(this.sx, this.y + 0.3, this.sz);
      // the captain facepalms: "Arrr, NO! Me ship!" (it holds the mouth till it's done; the "Awww" follows)
      if (this.pt > 0.25 && this.pt - dt <= 0.25) { this.fig?.play('facepalm'); c.sound.say('arrrno', { prio: 5.5 }); }
      if (g && this.pt >= 0.3 && this.pt - dt < 0.3) c.sound.fx('tiktik');   // the red treasure-map line draws itself
      // and a few splashes where it stopped, to catch your eye
      if (g && [0.25, 0.8, 1.35].some(a => this.pt >= a && this.pt - dt < a)) { c.fx.splash(g[0], this.level, g[1], 12, 0, 0, 0.7, 0.02); c.sound.splash(0.2); }
      return this.pt > 1.8 ? 'fail' : 'running';
    }
    // afloat! the fanfare, then out to sea down your channel
    this.fanfare(dt);
    if (this.pt > 2.4) this.sail(dt);
    this.focus.set(this.sx, this.level + 0.25, this.sz);
    return this.along >= this.length() || this.pt > 12 ? 'win' : 'running';
  }

  /** splashes where the water's just got to */
  private front() {
    const t = this.c.terrain, m = this.mask, p = this.prev; let shown = 0;
    for (let k = (Math.random() * 7) | 0; k < m.length && shown < 5; k += 7) if (m[k] && !p[k]) {
      const x = t.wx(k % t.n), z = t.wz((k / t.n) | 0);
      this.c.fx.splash(x, this.level, z, 2, 0.6, 0, 0.6, 0.018); shown++;
    }
    if (shown && Math.random() < 0.08 && this.t - this.splashT > 0.7) { this.splashT = this.t; this.c.sound.splash(0.25); }
  }

  private judge() {
    const d = this.d, deep = this.depth(d.ship[0], d.ship[1]);
    if (deep >= d.need) {
      this.phase = 'float'; this.pt = 0;
      this.route = this.findRoute(); this.along = 0;
      this.winMsg = 'SHE FLOATS! Arrr, thank ye, matey!';
      return;
    }
    this.phase = 'stuck'; this.pt = 0;
    this.c.sound.fx('squawk', { gain: 0.6 });   // the parrot flaps in alarm
    const near = this.closest(), wet = this.wetNear(0.7);
    this.gap = wet || near.d > 50 ? null : [near.x, near.z]; this.hintT = this.gap ? HINT : 0;
    this.failMsg = wet
      ? 'STILL STUCK!<small>So close! The sea got right up to her, but there\'s still a lump of sand in the way. Dig the last bit, right up to the ship!</small>'
      : near.d < 2
        ? 'STILL STUCK!<small>The sea came up your channel, but it stopped short. Dig along the red dots, all the way to the ship!</small>'
        : 'STILL STUCK!<small>The sea didn\'t get to the ship. Dig the channel all the way, deeper than the mark on the post</small>';
  }

  /** she rights herself, the Jolly Roger goes up, the chest pops open and both cannons fire a salute */
  private fanfare(dt: number) {
    const c = this.c, pt = this.pt, s = this.ship;
    const at = (x: number) => pt >= x && pt - dt < x;
    if (at(dt)) { c.shake(0.05); c.fx.splash(this.sx, this.level, this.sz, 24, 0, 0, 1.2, 0.03); c.sound.splash(0.7); }
    if (at(0.12)) c.sound.fx('creak', { gain: 0.6 });   // she rights herself
    if (at(0.3)) { c.sound.say('arrr'); this.fig?.play('cheer'); }
    if (at(3.0)) c.sound.say('squawk');   // the parrot, flapping on the yardarm as she sails off
    if (pt > 0.5) this.flagUp = Math.min(1, this.flagUp + dt / 0.8);
    if (at(2.0)) {
      this.lidOpen = true; c.sound.fx('kaching');
      const p = this.world(0, (s?.deckY ?? 0.14) + 0.1, 0.3);
      c.fx.confetti(p.x, p.y, p.z, 60);
      for (let k = 0; k < 40; k++) c.fx.spawn({ x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5) * 1.2, vy: 1.6 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 1.2,
        size: 0.022, life: 1.4, gravity: 4, drag: 0.6, grow: 0, color: k % 3 ? 0xf2c14e : 0xffe27a });
      this.coins.forEach((co, k) => { co.m.visible = true; co.m.position.copy(p); const a = k / this.coins.length * Math.PI * 2; co.v.set(Math.cos(a) * 0.5, 1.6 + (k % 3) * 0.3, Math.sin(a) * 0.5); });
    }
    for (const [i, when] of [[0, 1.0], [1, 1.45]] as const) if (!this.fired[i] && pt >= when) {
      this.fired[i] = true;
      const cn = s?.cannons[i], b = cn?.getObjectByName('barrel'); if (b) b.position.z = -0.03;
      const side = i ? 1 : -1, m = this.world(side * 0.26, 0.2, 0.13), o = this.world(side * 0.6, 0.2, 0.13);
      c.fx.smoke(m.x, m.y, m.z, 0, 4);
      // a big round puff of smoke out of the muzzle (the props' own: visual only)
      this.puffs.filter(p => !p.m.visible).slice(0, 8).forEach((p, k) => {
        p.m.visible = true; p.age = k * 0.03; p.m.position.copy(m);
        p.v.set((o.x - m.x) * (2.2 + k * 0.5) + (Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.4, (o.z - m.z) * (2.2 + k * 0.5) + (Math.random() - 0.5) * 0.4);
      });
      for (let k = 0; k < 8; k++) c.fx.spawn({ x: m.x, y: m.y, z: m.z, vx: (o.x - m.x) * 4 + (Math.random() - 0.5), vy: 0.4 + Math.random() * 0.6, vz: (o.z - m.z) * 4 + (Math.random() - 0.5),
        size: 0.03, life: 0.35, gravity: 0, drag: 3, grow: 0, color: k % 2 ? 0xffd04a : 0xff7a1a });
      c.shake(0.12); c.sound.hit(1); c.sound.fx(i ? 'pchoo' : 'kaboom');   // the salute: KA-BOOM, then a PCHOO
    }
  }
  /** a point on the ship in the world (ship-local x, y, z), headless too */
  private world(x: number, y: number, z: number) {
    const s = Math.sin(this.yaw), co = Math.cos(this.yaw);
    x *= SC; y *= SC; z *= SC;
    return new THREE.Vector3(this.sx + co * x + s * z, this.level - DRAFT + y, this.sz - s * x + co * z);
  }

  private length() { let L = 0; for (let k = 1; k < this.route.length; k++) L += this.route[k].distanceTo(this.route[k - 1]); return L; }
  /** sail along the route, turning to face the way she's going */
  private sail(dt: number) {
    const r = this.route; if (r.length < 2) { this.along = 1; return; }
    if (this.speed === 0) this.c.sound.fx('fwoosh');   // the sail catches the wind
    this.speed = Math.min(1, this.speed + dt * 0.8);
    this.along += this.speed * 0.95 * dt;
    let s = this.along, k = 1;
    while (k < r.length - 1 && s > r[k].distanceTo(r[k - 1])) { s -= r[k].distanceTo(r[k - 1]); k++; }
    const a = r[k - 1], b = r[k], u = Math.min(1, s / Math.max(1e-6, a.distanceTo(b)));
    this.sx = a.x + (b.x - a.x) * u; this.sz = a.y + (b.y - a.y) * u;
    // the bow swings round to the way ahead
    const want = Math.atan2(b.x - a.x, b.y - a.y);
    let diff = want - this.yaw; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += Math.max(-1.6 * dt, Math.min(1.6 * dt, diff * 2.5 * dt * 2));
    if (Math.random() < dt * 10) {
      const w = this.world(0, 0.02, 0.5); this.c.fx.splash(w.x, this.level, w.z, 2, Math.sin(this.yaw), Math.cos(this.yaw), 0.5, 0.016);
    }
  }

  trace() { const [x, z] = this.d.ship; return `phase=${this.phase} level=${this.level.toFixed(3)} ship=${this.depth(x, z).toFixed(3)} at=(${this.sx.toFixed(2)},${this.sz.toFixed(2)}) route=${this.route.length}`; }

  stop() {
    this.phase = 'wait'; this.t = 0; this.pt = 0; this.home();
    this.fired = [false, false]; this.lidOpen = false; this.flagUp = 0;
    this.drawWait = false; this.solidHull(true);
    this.fill(this.d.low);
    this.fig?.pose();
    for (const c of this.coins) c.m.visible = false;
    for (const p of this.puffs) p.m.visible = false;
    this.pose(0);
  }
}

// ---- little procedural toys for the beach ----

const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m;
};

/** a black pirate tricorn hat with gold trim and a white skull (sized for the captain's head) */
function tricorn() {
  const g = new THREE.Group(), ink = plastic(0x1d1d24, 0.7), gold = plastic(0xf2c14e, 0.3, 0.35);
  const felt = new THREE.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.7, side: THREE.DoubleSide });
  // three turned-up sides (a flared, open three-sided cone, one corner to the front) with a gold rim, round a crown
  g.add(mesh(new THREE.CylinderGeometry(0.033, 0.024, 0.02, 3, 1, true), felt, 0, 0.009, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.0335, 0.0335, 0.003, 3, 1, true), gold, 0, 0.019, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.003, 3), ink, 0, 0, 0));
  g.add(mesh(new THREE.SphereGeometry(0.017, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), ink, 0, 0.001, 0));
  return g;
}

/** a red-and-blue toy parrot, perched (its wings are joints, to flap) */
function parrot() {
  const g = new THREE.Group() as THREE.Group & { wings?: THREE.Object3D[] };
  const red = plastic(0xe53935, 0.45), blue = plastic(0x2f6fd8, 0.45), yel = plastic(0xffc928, 0.4), ink = plastic(0x1c1c22, 0.6), white = plastic(0xffffff, 0.4);
  const body = mesh(new THREE.CapsuleGeometry(0.022, 0.035, 4, 8), red, 0, 0.04, 0); body.rotation.x = 0.35; g.add(body);
  g.add(mesh(new THREE.SphereGeometry(0.022, 10, 8), red, 0, 0.085, 0.012));
  const beak = mesh(new THREE.ConeGeometry(0.009, 0.022, 6), yel, 0, 0.08, 0.036); beak.rotation.x = 1.9; g.add(beak);
  for (const s of [-1, 1]) { g.add(mesh(new THREE.SphereGeometry(0.0065, 6, 5), white, s * 0.015, 0.091, 0.025)); g.add(mesh(new THREE.SphereGeometry(0.0035, 6, 5), ink, s * 0.0185, 0.092, 0.029)); }
  const tail = mesh(new THREE.BoxGeometry(0.018, 0.06, 0.006), blue, 0, 0.005, -0.022); tail.rotation.x = -0.5; g.add(tail);
  const wings = [-1, 1].map(s => {
    const j = new THREE.Group(); j.position.set(s * 0.02, 0.06, 0); g.add(j);
    const w = mesh(new THREE.BoxGeometry(0.012, 0.05, 0.03), blue, s * 0.004, -0.022, -0.004); j.add(w);
    j.add(mesh(new THREE.BoxGeometry(0.013, 0.016, 0.031), yel, s * 0.004, -0.004, -0.004));
    return j;
  });
  g.wings = wings;
  g.add(mesh(new THREE.BoxGeometry(0.02, 0.006, 0.01), yel, 0, 0.0, 0.006));
  return g;
}

/** a little red crab with eyes on stalks and two big claws (joints) */
function crab() {
  const g = new THREE.Group() as THREE.Group & { claws?: THREE.Object3D[] };
  const red = plastic(0xff5a36, 0.4), dark = plastic(0xd2401f, 0.5), ink = plastic(0x1c1c22, 0.6), white = plastic(0xffffff, 0.4);
  const body = mesh(new THREE.SphereGeometry(0.055, 14, 10), red, 0, 0.035, 0); body.scale.set(1.3, 0.55, 1); g.add(body);
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.035, 5), dark, s * 0.018, 0.07, 0.03));
    g.add(mesh(new THREE.SphereGeometry(0.011, 8, 6), white, s * 0.018, 0.09, 0.03));
    g.add(mesh(new THREE.SphereGeometry(0.006, 6, 5), ink, s * 0.018, 0.092, 0.039));
    for (let l = 0; l < 3; l++) { const leg = mesh(new THREE.CylinderGeometry(0.005, 0.004, 0.06, 5), dark, s * 0.07, 0.018, -0.02 + l * 0.022); leg.rotation.z = s * 1.0; g.add(leg); }
  }
  g.claws = [-1, 1].map(s => {
    const j = new THREE.Group(); j.position.set(s * 0.055, 0.04, 0.04); g.add(j);
    const arm = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.04, 5), dark, s * 0.012, 0.015, 0.0); arm.rotation.z = -s * 0.7; j.add(arm);
    const claw = mesh(new THREE.SphereGeometry(0.02, 10, 8), red, s * 0.025, 0.036, 0.008); claw.scale.set(0.8, 1.15, 0.6); j.add(claw);
    const nip = mesh(new THREE.ConeGeometry(0.008, 0.022, 5), red, s * 0.03, 0.06, 0.008); nip.rotation.z = -s * 0.3; j.add(nip);
    return j;
  });
  return g;
}

/** a wooden jetty from the beach (x1) out into the sea, to the level post at its far end (px, pz, on its near side) */
function jetty(px: number, pz: number, x1: number) {
  const g = new THREE.Group(), wood = plastic(0xa8703f, 0.8), wood2 = plastic(0x936035, 0.8), postM = plastic(0x8d5a32, 0.85);
  const z = pz - 0.17, y = 0.6, x0 = px - 0.06, leg = new THREE.CylinderGeometry(0.026, 0.026, y + 0.05, 8).translate(0, (y + 0.05) / 2, 0);
  for (let x = x0, k = 0; x < x1; x += 0.13, k++) g.add(mesh(new THREE.BoxGeometry(0.11, 0.025, 0.3), k % 2 ? wood : wood2, x + 0.055, y, z));
  for (let x = x0 + 0.04; x < x1 - 0.2; x += 0.6) for (const dz of [-0.13, 0.13]) if (x > x0 + 0.1 || dz < 0) g.add(mesh(leg, postM, x, 0, z + dz));
  return g;
}

function weed(k: number) {
  const g = new THREE.Group(), m = plastic(k % 2 ? 0x2f7a3a : 0x4b8f2a, 0.8);
  for (let s = 0; s < 3; s++) { const b = mesh(new THREE.TorusGeometry(0.035, 0.008, 4, 8, Math.PI * 1.2), m, s * 0.025 - 0.025, 0.004, (s % 2) * 0.02); b.rotation.x = -Math.PI / 2; g.add(b); }
  return g;
}
function shell(k: number) {
  const g = new THREE.Group();
  const m = mesh(new THREE.SphereGeometry(0.03, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), plastic(k % 2 ? 0xffc2d6 : 0xfff1dc, 0.4)); m.scale.set(1, 0.5, 1.15); g.add(m);
  return g;
}
/** a toy palm tree: a curvy trunk, drooping leaves, coconuts */
function palm() {
  const g = new THREE.Group(), bark = plastic(0x9b6b3c, 0.8), bark2 = plastic(0x86592f, 0.8), leaf = plastic(0x3cae3f, 0.6), nut = plastic(0x6b4423, 0.6);
  let x = 0, y = 0;
  for (let k = 0; k < 7; k++) { const s = mesh(new THREE.CylinderGeometry(0.03 - k * 0.002, 0.036 - k * 0.002, 0.12, 8), k % 2 ? bark : bark2, x, y + 0.06, 0); s.rotation.z = -0.12 - k * 0.03; g.add(s); x += 0.015 + k * 0.004; y += 0.115; }
  const top = new THREE.Group(); top.position.set(x, y, 0); g.add(top);
  for (let k = 0; k < 7; k++) {
    const j = new THREE.Group(); j.rotation.y = k / 7 * Math.PI * 2; top.add(j);
    const l = mesh(new THREE.ConeGeometry(0.06, 0.38, 4).rotateZ(-Math.PI / 2).scale(1, 0.18, 1), leaf, 0.17, -0.04, 0); l.rotation.z = -0.45; j.add(l);
  }
  for (let k = 0; k < 3; k++) top.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), nut, Math.cos(k * 2.1) * 0.035, -0.04, Math.sin(k * 2.1) * 0.035));
  return g;
}
