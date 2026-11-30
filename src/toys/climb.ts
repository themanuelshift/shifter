import * as THREE from 'three';
import { Figure } from '../people';
import { pirateShip, plastic } from './props';
import { floorAt, solidRect, toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';

export interface ClimbDef {
  kind: 'climb';
  /** where the action figure starts, and the stone tower with the flag he has to plant on top */
  start: [number, number];
  tower: { x0: number; z0: number; x1: number; z1: number; top: number };
  /** steepest slope he can scramble up (rise over run), and the biggest step he can hop up */
  maxSlope: number; maxStep: number;
  /** 'ship': the tower is the raised back deck of Pirate Pete's beached ship (Board the Pirate Ship!) */
  look?: 'ship';
  /** the ship's front half: solid deck from the tower's east side out to x1 (a pointed bow, the tower's width) */
  bow?: { x1: number; top: number };
  text?: { goal?: string; brief?: string[]; win?: string; fail?: string };
}

const STEP = 0.1;     // path grid spacing (the sand's own resolution, so a ramp's last step is judged fairly)
const HOP_T = 0.24;   // seconds per hop

/** The Big Climb: the action figure finds his own way up to the flag, as long as you've made one.
 *  look 'ship': it's Board the Pirate Ship!, and Pirate Pete is on the deck waving his cutlass. */
export class ClimbToy implements Toy {
  readonly goal: string;
  readonly brief: string[];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private fig: Figure;
  private flag = new THREE.Group();
  private path: THREE.Vector3[] = [];
  private reached = false;
  private i = 0;
  private hopT = 0;
  private phase: 'go' | 'slip' | 'cheer' = 'go';
  private phaseT = 0;
  private flagY = 0;
  // the pirate ship and its crew of one
  private pete: Figure | null = null;
  private hat: THREE.Object3D | null = null;
  private sword: THREE.Object3D | null = null;
  private dressed = false;
  private pennant: THREE.Object3D | null = null;
  private lid: THREE.Object3D | null = null;
  private plank: THREE.Object3D | null = null;
  private sail: THREE.Object3D | null = null;
  private idleT = 0; private ahoyAt = 0; private ahoyN = 0;
  private said = false;
  /** Pete's "Arrr, NO! Me ship!" as Captain Sandy climbs aboard (said once a run) */
  private boo = false;

  constructor(private d: ClimbDef, private c: ToyCtx) {
    this.fig = new Figure(2, 0.55, 0x2e7d32);
    this.goal = d.text?.goal ?? '🧗 Get the action figure up to the flag';
    this.brief = d.text?.brief ?? ['🧗 The action figure has to reach the top of the stone tower and plant the flag', 'He can only scramble up gentle slopes: sand piles up too steep on its own, so build him a ramp'];
  }

  private get ship() { return this.d.look === 'ship' && !!this.d.bow; }
  private get cz() { return (this.d.tower.z0 + this.d.tower.z1) / 2; }

  /** the ship's half-width at x: the full tower width at the back, tapering to a point at the bow */
  private hw(x: number) {
    const w = this.d.tower, X1 = this.d.bow!.x1 + 0.1, half = (w.z1 - w.z0) / 2;
    if (x < w.x0 || x > X1) return 0;
    const u = (x - w.x1) / (X1 - w.x1);
    return u <= 0.25 ? half : half * Math.pow(Math.max(0, Math.cos((u - 0.25) / 0.75 * Math.PI / 2)), 0.75);
  }

  setup() {
    const w = this.d.tower, t = this.c.terrain;
    solidRect(t, this.c.wallTop, w.x0, w.z0, w.x1, w.z1, w.top);
    if (!this.ship) return;
    // the bow: solid deck inside the hull's outline, a little lower than the back deck
    const b = this.d.bow!, bow: number[] = [];
    for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
      const x = t.wx(i), z = t.wz(j);
      if (x <= w.x1 || x > b.x1 || Math.abs(z - this.cz) > this.hw(x)) continue;
      const k = t.idx(i, j); t.solid[k] = 1; this.c.wallTop[k] = b.top; bow.push(i, j);
    }
    // the hull's side comes up to the rail, as high as the back deck: he has to climb over it, not just step on
    for (let m = 0; m < bow.length; m += 2) {
      const i = bow[m], j = bow[m + 1];
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, c]) => !t.solid[t.idx(i + a, j + c)])) this.c.wallTop[t.idx(i, j)] = w.top;
    }
  }

  visuals(g: THREE.Group) {
    if (this.ship) this.shipVisuals(g); else this.stoneVisuals(g);
    g.add(this.flag, this.fig.root);
  }

  private stoneVisuals(g: THREE.Group) {
    const w = this.d.tower, cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2;
    const base = this.c.terrain.heightAt(w.x0 - 0.3, cz);
    // the stone: a lumpy grey block standing out of the sand
    const stone = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - w.x0, w.top - base + 0.3, w.z1 - w.z0, 3, 3, 3), toyMat(0x8d8a84, 0.95));
    const p = stone.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) { const s = Math.sin(p.getX(k) * 37 + p.getY(k) * 13 + p.getZ(k) * 23) * 0.02; p.setXYZ(k, p.getX(k) + s, p.getY(k), p.getZ(k) + s); }
    stone.geometry.computeVertexNormals();
    stone.position.set(cx, (w.top + base - 0.3) / 2, cz); stone.castShadow = stone.receiveShadow = true;
    (stone.material as THREE.MeshStandardMaterial).flatShading = true;
    g.add(stone);
    // the flag, rolled up on the stone, waiting to be planted
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 6), toyMat(0xf4f4f0)); pole.position.y = 0.3; this.flag.add(pole);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), new THREE.MeshStandardMaterial({ color: 0xe0413a, side: THREE.DoubleSide })); cloth.position.set(0.12, 0.5, 0); this.flag.add(cloth);
    this.flag.position.set(cx, w.top, cz); this.flagY = w.top;
    this.flag.traverse(o => { o.castShadow = true; });
  }

  /** Pirate Pete's beached ship: a chunky toy hull half-sunk in the sand, the back deck where the flag goes, a
   *  skull sail, cannons, a treasure chest, and a plank sticking out the side */
  private shipVisuals(g: THREE.Group) {
    const w = this.d.tower, b = this.d.bow!, cz = this.cz, X0 = w.x0, X1 = b.x1 + 0.1, BOT = 0.18;
    const gun = (x: number) => w.top + (x > 3.2 ? 0.08 * ((x - 3.2) / (X1 - 3.2)) ** 2 : 0);   // the rail, kicking up at the bow
    const gold = plastic(0xf2c14e, 0.3, 0.35), wood = plastic(0x7a4a26, 0.7), ink = plastic(0x1c1c22, 0.8), deckM = plastic(0xc48a52, 0.75);
    const ship = new THREE.Group(); ship.name = 'beachedShip';
    // the hull: sections along x, each a U of points (gold rail band, brown planks, dark bottom)
    const cols = [0xf2c14e, 0x8a4f2a, 0x7d4426, 0x5a3018, 0x4a2612].map(c => new THREE.Color(c));
    const section = (x: number) => {
      const h = this.hw(x), t = gun(x);
      const half = [[h, t], [h * 1.0, t - 0.035], [h * 0.985, t - 0.11], [h * 0.94, t - 0.3], [h * 0.75, BOT + 0.05], [0, BOT]];
      return [...half.map(([z, y]) => [-z, y]), ...half.slice(0, -1).reverse()];
    };
    const band = [0, 1, 2, 3, 4, 4, 3, 2, 1, 0];
    const pos: number[] = [], col: number[] = [], N = 30;
    const tri = (a: number[], b2: number[], c: number[], cl: THREE.Color) => { pos.push(...a, ...b2, ...c); for (let k = 0; k < 3; k++) col.push(cl.r, cl.g, cl.b); };
    for (let i = 0; i < N; i++) {
      const x0 = X0 + (X1 - X0) * i / N, x1 = X0 + (X1 - X0) * (i + 1) / N, s0 = section(x0), s1 = section(x1);
      for (let j = 0; j < s0.length - 1; j++) {
        const p = [x0, s0[j][1], cz + s0[j][0]], q = [x0, s0[j + 1][1], cz + s0[j + 1][0]], r = [x1, s1[j + 1][1], cz + s1[j + 1][0]], s = [x1, s1[j][1], cz + s1[j][0]];
        tri(p, q, r, cols[band[j]]); tri(p, r, s, cols[band[j]]);
      }
    }
    // the flat stern, fanned from its middle
    const st = section(X0), mid = [X0, (w.top + BOT) / 2, cz];
    for (let j = 0; j < st.length - 1; j++) tri(mid, [X0, st[j][1], cz + st[j][0]], [X0, st[j + 1][1], cz + st[j + 1][0]], cols[j < 2 || j > st.length - 3 ? 0 : 2]);
    tri(mid, [X0, st[st.length - 1][1], cz + st[st.length - 1][0]], [X0, st[0][1], cz + st[0][0]], cols[2]);
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    hg.computeVertexNormals();
    const hull = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
    hull.castShadow = hull.receiveShadow = true; ship.add(hull);
    // the decks: the main deck a little below the rail, the back deck right up at it
    const outline: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) { const x = w.x1 + (X1 - w.x1) * i / 24; outline.push(new THREE.Vector2(x, -(cz - this.hw(x) * 0.99))); }
    for (let i = 24; i >= 0; i--) { const x = w.x1 + (X1 - w.x1) * i / 24; outline.push(new THREE.Vector2(x, -(cz + this.hw(x) * 0.99))); }
    const main = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(outline)).rotateX(-Math.PI / 2), deckM); main.position.y = b.top; main.receiveShadow = true; ship.add(main);
    const back = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - X0, w.top - b.top + 0.02, (w.z1 - w.z0) * 0.985), deckM);
    back.position.set((X0 + w.x1) / 2, (w.top + b.top) / 2 - 0.01, cz); back.castShadow = back.receiveShadow = true; ship.add(back);
    const lines: THREE.BufferGeometry[] = [];
    for (let k = -4; k <= 4; k++) {
      const z = cz + k * 0.1;
      lines.push(new THREE.BoxGeometry(w.x1 - X0 - 0.02, 0.004, 0.008).translate((X0 + w.x1) / 2, w.top + 0.002, z));
      let x = w.x1; while (x < X1 && this.hw(x) * 0.95 > Math.abs(k * 0.1) + 0.01) x += 0.02;
      if (x > w.x1 + 0.05) lines.push(new THREE.BoxGeometry(x - w.x1, 0.004, 0.008).translate((w.x1 + x) / 2, b.top + 0.002, z));
    }
    lines.push(new THREE.BoxGeometry(0.02, w.top - b.top, (w.z1 - w.z0) * 0.98).translate(w.x1 + 0.005, (w.top + b.top) / 2, cz));
    ship.add(new THREE.Mesh(mergeAll(lines), plastic(0x6e4022, 0.8)));
    // a gold rail all round the top of the hull
    const rail: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) { const x = X0 + (X1 - X0) * i / 20; rail.push(new THREE.Vector3(x, gun(x) + 0.004, cz - this.hw(x))); }
    for (let i = 19; i >= 1; i--) { const x = X0 + (X1 - X0) * i / 20; rail.push(new THREE.Vector3(x, gun(x) + 0.004, cz + this.hw(x))); }
    rail.push(new THREE.Vector3(X0, w.top + 0.004, cz + this.hw(X0)));
    const railM = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail, true, 'centripetal'), 120, 0.014, 6, true), gold); railM.castShadow = true; ship.add(railM);
    // little railings along the back deck's sides (the stern's left open: that's where you climb aboard)
    const posts: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      const z = cz + s * (this.hw(X0) - 0.03);
      const n = s > 0 ? 4 : 5, x1 = X0 + 0.12 + (n - 1) * 0.2;   // (a gap at the end of the near side, for the plank)
      for (let k = 0; k < n; k++) posts.push(new THREE.CylinderGeometry(0.009, 0.009, 0.09, 6).translate(X0 + 0.12 + k * 0.2, w.top + 0.045, z));
      posts.push(new THREE.CylinderGeometry(0.012, 0.012, x1 - X0 - 0.06, 6).rotateZ(Math.PI / 2).translate((X0 + 0.06 + x1) / 2, w.top + 0.09, z));
    }
    const railings = new THREE.Mesh(mergeAll(posts), gold); railings.castShadow = true; ship.add(railings);
    // the stern: three lit cabin windows, and a lantern on each back corner
    const lampM = new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffb43a, emissiveIntensity: 0.9, roughness: 0.3 });
    for (const dz of [-0.28, 0, 0.28]) { const win = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.12), lampM); win.position.set(X0 - 0.004, w.top - 0.16, cz + dz); ship.add(win); }
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.16, 6), ink); post.position.set(X0 + 0.04, w.top + 0.08, cz + s * 0.44); ship.add(post);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), lampM); lamp.position.set(X0 + 0.04, w.top + 0.17, cz + s * 0.44); ship.add(lamp);
    }
    // the ship's wheel, up on the back deck
    const wheel = new THREE.Group();
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.17, 0.05), wood); stand.position.y = 0.085; wheel.add(stand);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.011, 6, 16), wood); rim.position.set(-0.035, 0.17, 0); rim.rotation.y = Math.PI / 2; wheel.add(rim);
    for (let k = 0; k < 4; k++) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 5), gold); sp.position.set(-0.035, 0.17, 0); sp.rotation.x = k * Math.PI / 4; wheel.add(sp); }
    wheel.position.set(w.x1 - 0.14, w.top, cz); wheel.traverse(o => { o.castShadow = true; }); ship.add(wheel);
    // the plank, sticking out over the sand on the near side (pivoting at the hull, so it bounces)
    const plank = new THREE.Group(), board = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.025, 0.6), plastic(0xb5824a, 0.8));
    board.position.set(0, -0.012, 0.3); board.castShadow = true; plank.add(board);
    plank.position.set(w.x1 - 0.13, w.top, w.z1 - 0.02); ship.add(plank); this.plank = plank;
    // the mast, its yards, the crow's nest and the bowsprit, with the toy ship's own skull sail, pennant, cannons and chest
    const mx = w.x1 + 0.45, top = 2.75;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, top - b.top, 10), wood); mast.position.set(mx, (top + b.top) / 2, cz); ship.add(mast);
    const nest = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.075, 0.08, 14), wood); nest.position.set(mx, 2.42, cz); ship.add(nest);
    for (const y of [2.25, 1.33]) { const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.15, 8), wood); yard.rotation.x = Math.PI / 2; yard.position.set(mx + 0.035, y, cz); ship.add(yard); }
    const rod = (a: THREE.Vector3, z: THREE.Vector3, r: number, m: THREE.Material) => {
      const l = a.distanceTo(z), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 6), m);
      o.position.copy(a).add(z).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), z.clone().sub(a).normalize()); ship.add(o); return o;
    };
    rod(new THREE.Vector3(X1 - 0.12, gun(X1) - 0.02, cz), new THREE.Vector3(X1 + 0.5, gun(X1) + 0.22, cz), 0.02, wood);
    rod(new THREE.Vector3(mx, top - 0.05, cz), new THREE.Vector3(X1 + 0.48, gun(X1) + 0.22, cz), 0.005, ink);
    for (const s of [-1, 1]) rod(new THREE.Vector3(mx, 2.4, cz), new THREE.Vector3(mx - 0.1, b.top + 0.08, cz + s * (this.hw(mx) - 0.02)), 0.004, ink);
    rod(new THREE.Vector3(mx, top - 0.05, cz), new THREE.Vector3(X0 + 0.04, w.top + 0.16, cz), 0.004, ink);
    const toy = pirateShip();
    const sail = toy.sail; sail.position.set(mx + 0.06, 1.79, cz); sail.rotation.set(0, Math.PI / 2, 0); sail.scale.setScalar(2.45); ship.add(sail); this.sail = sail;
    const pen = toy.flag; pen.position.set(mx, top - 0.06, cz); pen.rotation.set(0, Math.PI + 0.25, 0); pen.scale.setScalar(2.3); ship.add(pen); this.pennant = pen;
    toy.cannons.forEach((cn, k) => { cn.position.set(mx - 0.26, b.top, cz + (k ? 1 : -1) * 0.22); cn.rotation.set(0, k ? 0 : Math.PI, 0); cn.scale.setScalar(2.1); ship.add(cn); });
    const chest = toy.chest; chest.position.set(mx + 0.45, b.top, cz + 0.02); chest.rotation.set(0, Math.PI / 2 + 0.5, 0); chest.scale.setScalar(2.1); ship.add(chest);
    this.lid = chest.getObjectByName('lid') ?? null;
    // gun ports down each side
    const ports: THREE.BufferGeometry[] = [];
    for (const x of [w.x1 + 0.2, w.x1 + 0.6, w.x1 + 1.0]) for (const s of [-1, 1]) ports.push(new THREE.BoxGeometry(0.1, 0.08, 0.012).translate(x, w.top - 0.17, cz + s * (this.hw(x) * 0.987 + 0.004)));
    ship.add(new THREE.Mesh(mergeAll(ports), ink));
    ship.traverse(o => { if ((o as THREE.Mesh).isMesh && o !== main) o.castShadow = true; });
    g.add(ship);
    // Pirate Pete: a tricorn hat with a skull on it, and a cutlass
    const pete = new Figure(5, 0.55, 0x2a2a30); this.pete = pete;
    const hat = new THREE.Group(), black = plastic(0x1c1c22, 0.7);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.014, 3), black); hat.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.05, 12), black); crown.position.y = 0.03; hat.add(crown);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), plastic(0xf6f2e6, 0.5)); skull.position.set(0, 0.03, 0.048); hat.add(skull);
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.051, 0.012, 12), plastic(0xd8342c, 0.5)); ribbon.position.y = 0.012; hat.add(ribbon);
    hat.position.y = 0.53; pete.root.add(hat); this.hat = hat;
    const sword = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.17, 0.004), plastic(0xdfe6ee, 0.2, 0.6)); blade.position.y = 0.1; blade.rotation.z = 0.12; sword.add(blade);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 5, 10, Math.PI), gold); guard.position.y = 0.012; sword.add(guard);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.04, 6), wood); grip.position.y = -0.01; sword.add(grip);
    sword.position.set(-0.12, 0.25, 0.04); pete.root.add(sword); this.sword = sword;
    pete.root.traverse(o => { o.castShadow = true; });
    g.add(pete.root);
    // our flag: red, with a yellow star, carried up on Captain Sandy's back
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.6, 6), plastic(0xf4f4f0)); pole.position.y = 0.3; this.flag.add(pole);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.17), new THREE.MeshStandardMaterial({ color: 0xe0413a, side: THREE.DoubleSide, roughness: 0.7 }));
    cloth.position.set(0.13, 0.5, 0); this.flag.add(cloth);
    const star = new THREE.Shape();
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 + Math.PI / 2, r = k % 2 ? 0.024 : 0.055; if (k) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    for (const s of [-1, 1]) { const sm = new THREE.Mesh(new THREE.ShapeGeometry(star), plastic(0xffd23a, 0.4)); sm.position.set(0.13, 0.5, s * 0.003); if (s < 0) sm.rotation.y = Math.PI; this.flag.add(sm); }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), gold); knob.position.y = 0.61; this.flag.add(knob);
    this.flag.traverse(o => { o.castShadow = true; });
  }

  /** once Pete's model has loaded, move his hat onto his head and the cutlass into his hand, so they go where he goes */
  private dress() {
    const p = this.pete; if (!p || this.dressed || !this.hat || !this.sword) return;
    const head = p.root.getObjectByName('head'), hand = p.root.getObjectByName('hand_r');
    if (!head || !hand) return;
    p.root.updateWorldMatrix(true, true);
    const at = p.root.worldToLocal(head.getWorldPosition(new THREE.Vector3()));
    this.hat.position.set(at.x, at.y + 0.045, at.z + 0.005); this.hat.rotation.set(-0.08, 0, 0);
    const hp = p.root.worldToLocal(hand.getWorldPosition(new THREE.Vector3()));
    this.sword.position.set(hp.x, hp.y - 0.005, hp.z + 0.01); this.sword.rotation.set(1.25, 0, 0);
    p.root.updateWorldMatrix(false, true);
    head.attach(this.hat); hand.attach(this.sword);
    this.dressed = true;
  }

  private floor(x: number, z: number) { return floorAt(this.c.terrain, this.c.wallTop, x, z); }

  /** where Pete stands guard: on the back deck beside the wheel by the near rail (well clear of where the flag goes) */
  private peteHome() { const w = this.d.tower; return new THREE.Vector3(w.x1 - 0.18, w.top, this.cz + 0.4); }

  /** the flag rides on Captain Sandy's back until he plants it */
  private carryFlag() {
    const r = this.fig.root, a = r.rotation.y;
    this.flag.position.set(r.position.x - Math.sin(a) * 0.07, r.position.y + 0.12, r.position.z - Math.cos(a) * 0.07);
    this.flag.rotation.set(0, a + Math.PI / 2, -0.3, 'YXZ');   // the cloth streams out behind him, the pole leaning back
  }

  idle(dt: number) {
    const [x, z] = this.d.start;
    this.fig.root.visible = true;
    this.fig.root.position.set(x, this.floor(x, z), z);
    const w = this.d.tower;
    this.fig.root.rotation.y = Math.atan2((w.x0 + w.x1) / 2 - x, (w.z0 + w.z1) / 2 - z);
    this.fig.update(dt);
    if (!this.ship) { this.flag.position.y = this.flagY; this.flag.rotation.z = 1.4; return; }   // lying down until he plants it
    this.carryFlag();
    if (!this.pete) return;
    // Pete on guard: rocking on his heels, waving his cutlass every few seconds
    this.dress();
    const was = this.idleT; this.idleT += dt;
    const h = this.peteHome(), pr = this.pete.root;
    pr.position.copy(h); pr.rotation.set(0, -Math.PI / 2 + 0.5, Math.sin(this.idleT * 2.2) * 0.04);
    if (Math.floor(was / 4) !== Math.floor(this.idleT / 4) || was === 0) {
      this.pete.play('wave');
      // every other wave (8 s apart), then less often the longer the build goes on (16, then 24 s): "Arrr! Nobody
      // boards me ship!"
      if (Math.floor(this.idleT / 4) % 2 === 1 && this.idleT >= this.ahoyAt) {
        this.c.sound.say('ahoy', { prio: 1 }); this.ahoyAt = this.idleT + 7 + 4 * Math.min(4, this.ahoyN++);
      }
    }
    if (was % 4 < 2.6 && this.idleT % 4 >= 2.6) this.pete.play('idle');
    this.pete.update(dt);
    this.wave();
    if (this.pennant) this.pennant.position.y = 2.69;
    if (this.lid) this.lid.rotation.x = 0;
    if (this.plank) this.plank.rotation.x = 0;
  }

  /** the skull pennant flaps and the sail breathes */
  private wave() {
    const t = performance.now() / 1000;
    if (this.pennant) this.pennant.rotation.y = Math.PI + 0.25 + Math.sin(t * 3.1) * 0.25;
    if (this.sail) this.sail.scale.z = 2.45 * (1 + Math.sin(t * 1.3) * 0.12);
  }

  start() {
    this.fig.pose();
    this.findPath();
    this.i = 0; this.hopT = 0; this.phase = 'go'; this.phaseT = 0; this.said = this.boo = false;
    this.pete?.play('point');
  }

  /** A* over a coarse grid: he can walk anywhere he can climb, hop up small steps, and jump down a fair way */
  private findPath() {
    const t = this.c.terrain, half = t.size / 2 - 0.15, n = Math.floor((half * 2) / STEP) + 1;
    const X = (i: number) => -half + i * STEP;
    const H = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = this.floor(X(i), X(j));
    const w = this.d.tower, fx = (w.x0 + w.x1) / 2, fz = (w.z0 + w.z1) / 2;
    const idx = (x: number, z: number) => Math.round((z + half) / STEP) * n + Math.round((x + half) / STEP);
    const start = idx(this.d.start[0], this.d.start[1]);
    const goalNear = (k: number) => Math.hypot(X(k % n) - fx, X((k / n) | 0) - fz) < 0.3 && H[k] >= w.top - 0.01;
    const g = new Float32Array(n * n).fill(Infinity), came = new Int32Array(n * n).fill(-1);
    // a binary heap keyed on g + h
    const heap: number[] = [], f = new Float32Array(n * n);
    const push = (k: number) => { heap.push(k); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[heap[i]]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l; if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const heur = (k: number) => Math.hypot(X(k % n) - fx, X((k / n) | 0) - fz);
    g[start] = 0; f[start] = heur(start); push(start);
    let best = start, bestD = Infinity, found = -1;
    const closed = new Uint8Array(n * n);
    while (heap.length) {
      const k = pop();
      if (closed[k]) continue; closed[k] = 1;
      if (goalNear(k)) { found = k; break; }
      const dk = heur(k) - H[k] * 1.5; if (dk < bestD) { bestD = dk; best = k; }   // (if he can't get there: as high and close as he can)
      const ki = k % n, kj = (k / n) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ki + di, nj = kj + dj; if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
        const nk = nj * n + ni; if (closed[nk]) continue;
        const run = STEP * Math.hypot(di, dj), rise = H[nk] - H[k];
        if (rise < -0.7) continue;                                              // downhill: he'll jump down a fair way
        if (rise > 0) {
          // up onto stone (the tower, a rock): a small step will do. Up sand: the slope he's walking up, judged
          // over a stride rather than cell by cell, has to be gentle
          const x = X(ni), z = X(nj), ux = di / Math.hypot(di, dj), uz = dj / Math.hypot(di, dj);
          const onStone = t.isSolidAt(x, z);
          const ok = onStone ? rise <= this.d.maxStep || rise / run <= this.d.maxSlope
            : (this.floor(x + ux * 0.15, z + uz * 0.15) - this.floor(x - ux * 0.15, z - uz * 0.15)) / 0.3 <= this.d.maxSlope && rise / run <= this.d.maxSlope * 1.6;
          if (!ok) continue;
        }
        const ng = g[k] + run + Math.max(0, rise) * 2;
        if (ng < g[nk]) { g[nk] = ng; came[nk] = k; f[nk] = ng + heur(nk); push(nk); }
      }
    }
    const end = found >= 0 ? found : best;
    this.reached = found >= 0;
    const pts: THREE.Vector3[] = [];
    for (let k = end; k >= 0; k = came[k]) pts.push(new THREE.Vector3(X(k % n), H[k], X((k / n) | 0)));
    pts.reverse();
    // hop every other grid step (and always land the last one)
    this.path = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
  }

  update(dt: number): ToyStatus {
    this.fig.update(dt);
    const r = this.fig.root;
    this.focus.copy(r.position);
    if (this.ship) this.wave();
    if (this.phase === 'go') {
      if (this.ship) { this.carryFlag(); this.peteWatch(dt); }
      if (this.i >= this.path.length - 1) {
        this.phaseT = 0;
        // (on the ship the flag's "ta-da" is the cheer: a horn now would only be cut off)
        if (this.reached) { this.phase = 'cheer'; this.fig.play('cheer'); if (!this.ship) this.c.sound.go(); }
        else { this.phase = 'slip'; }
        return 'running';
      }
      this.hopT += dt;
      const a = this.path[this.i], b = this.path[this.i + 1], u = Math.min(1, this.hopT / HOP_T);
      r.position.lerpVectors(a, b, u);
      r.position.y += Math.sin(u * Math.PI) * 0.09 + Math.max(0, b.y - a.y) * Math.sin(u * Math.PI) * 0.6;
      r.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      if (u >= 1) {
        this.i++; this.hopT = 0; this.c.sound.hit(0.004);
        // "hup!" on the hops up a slope (not every hop: one every half second or so)
        if (b.y - a.y > 0.02) this.c.sound.fx('hup', { gain: 0.6, gap: 0.5 });
      }
      // Pete sees him coming, about three seconds out: "Arrr, NO! Me ship!" (well after "let's see")
      if (this.ship && this.reached && !this.boo && this.i >= 6 && (this.path.length - 1 - this.i) * HOP_T <= 3.1) { this.boo = true; this.c.sound.say('arrrno'); }
      return 'running';
    }
    this.phaseT += dt;
    if (this.phase === 'cheer') return this.ship ? this.boarded(dt) : this.planted();
    // can't get any further: try to scramble up toward the flag, and slide back down
    const w = this.d.tower, fx = (w.x0 + w.x1) / 2, fz = (w.z0 + w.z1) / 2;
    const last = this.path[this.path.length - 1];
    const dx = fx - last.x, dz = fz - last.z, dl = Math.hypot(dx, dz) || 1;
    const k = this.phaseT < 0.5 ? this.phaseT / 0.5 : Math.max(0, 1 - (this.phaseT - 0.5) / 0.4);
    r.position.set(last.x + dx / dl * 0.18 * k, last.y + 0.12 * k, last.z + dz / dl * 0.18 * k);
    r.rotation.y = Math.atan2(dx, dz);
    if (this.ship) { this.carryFlag(); this.peteWatch(dt); }
    if (this.phaseT > 0.5 && this.phaseT < 0.55) { this.c.fx.dust(r.position.x, r.position.y, r.position.z, 6, 0.6); this.fig.play('facepalm'); }
    if (this.ship && this.phaseT > 0.7 && !this.said) {
      // Pete has a good laugh at him
      this.said = true; this.c.sound.say('arrr'); this.pete?.play('cheer');
    }
    if (this.ship && this.phaseT > 1.0 && this.pete) this.focus.lerp(this.pete.root.position, Math.min(1, (this.phaseT - 1) * 1.5) * 0.5);
    if (this.phaseT > (this.ship ? 2.6 : 2.0)) { this.failMsg = this.d.text?.fail ?? 'TOO STEEP!<small>He can\'t climb that. Make the ramp gentler</small>'; return 'fail'; }
    return 'running';
  }

  /** the stone: plant the flag and wave it about */
  private planted(): ToyStatus {
    this.flag.rotation.z = Math.max(0, 1.4 - this.phaseT * 5);
    if (this.phaseT > 0.35 && this.phaseT < 0.4) this.c.fx.confetti(this.flag.position.x, this.flag.position.y + 0.6, this.flag.position.z, 90);
    if (this.phaseT > 2.2) { this.winMsg = this.d.text?.win ?? 'He made it to the top!'; return 'win'; }
    return 'running';
  }

  /** Pete keeps an eye on Captain Sandy as he comes */
  private peteWatch(dt: number) {
    const p = this.pete; if (!p) return;
    const pr = p.root, s = this.fig.root.position;
    pr.position.copy(this.peteHome());
    pr.rotation.set(0, Math.atan2(s.x - pr.position.x, s.z - pr.position.z), 0);
    p.update(dt);
  }

  /** the ship: plant our flag on the back deck, the skull flag comes down, and Pete walks the plank (splat) */
  private boarded(dt: number): ToyStatus {
    const T = this.phaseT, r = this.fig.root, p = this.pete, w = this.d.tower;
    // plant it, right where he's standing
    const fx = r.position.x + Math.sin(r.rotation.y) * 0.1, fz = r.position.z + Math.cos(r.rotation.y) * 0.1;
    const up = Math.min(1, T / 0.35);
    this.flag.position.set(fx, w.top, fz); this.flag.rotation.set(0, Math.PI / 4, (1 - up) * 1.2, 'YXZ');
    // (ta-da cuts in over Pete's grumbling, if he's still at it)
    if (T >= 0.35 && T - dt < 0.35) { this.c.fx.confetti(fx, w.top + 0.7, fz, 100); this.c.sound.say('tada', { prio: 6 }); this.c.shake(0.04); }
    // down comes Pete's skull flag (and a sad trombone once it's down)
    if (this.pennant) this.pennant.position.y = 2.69 - Math.min(1, Math.max(0, (T - 0.5) / 1.2)) * 1.25;
    if (T >= 1.75 && T - dt < 1.75) this.c.sound.fx('wahwah', { gain: 0.6 });
    if (this.lid) this.lid.rotation.x = -Math.min(1.6, Math.max(0, (T - 0.8) * 3));
    if (T >= 1.0 && T - dt < 1.0) { const ch = this.lid?.getWorldPosition(new THREE.Vector3()); if (ch) this.c.fx.confetti(ch.x, ch.y + 0.15, ch.z, 50); this.c.sound.fx('kaching', { gain: 0.7 }); }
    if (!p) { if (T > 2.2) { this.winMsg = this.d.text?.win ?? 'Captain Sandy took the ship!'; return 'win'; } return 'running'; }
    const pr = p.root, h = this.peteHome(), pl = this.plank!, px = pl.position.x, pz0 = pl.position.z, pz1 = pz0 + 0.55;
    const land = new THREE.Vector3(px, 0, pz1 + 0.42); land.y = this.floor(land.x, land.z);
    if (T < 0.9) {
      // "Arrr, no!": shakes his head at the flag
      if (T < dt * 1.5) p.play('headshake');
      pr.position.copy(h); pr.rotation.set(0, Math.atan2(r.position.x - h.x, r.position.z - h.z), 0);
    } else if (T < 2.1) {
      // off he trudges, to the plank and along it
      if (T - dt < 0.9) p.play('walk');
      const u = (T - 0.9) / 1.2, a = u < 0.35 ? u / 0.35 : 1, b2 = u < 0.35 ? 0 : (u - 0.35) / 0.65;
      const x = h.x + (px - h.x) * a, z = h.z + (pz0 - h.z) * a + (pz1 - 0.06 - pz0) * b2;
      pr.position.set(x, w.top + Math.abs(Math.sin(u * Math.PI * 6)) * 0.02 - (b2 > 0 ? b2 * 0.05 : 0), z);
      pr.rotation.set(0, b2 > 0 ? 0 : Math.atan2(px - h.x, pz0 - h.z), 0);
      pl.rotation.x = b2 * 0.09;
      // the plank creaks as it bends under him
      if (T >= 1.45 && T - dt < 1.45) this.c.sound.fx('creak', { gain: 0.45 });
      this.focus.lerp(pr.position, Math.min(1, (T - 0.9) * 1.6));
    } else if (T < 2.6) {
      // boing: off the end of the plank, into the sand
      if (T - dt < 2.1) { this.c.sound.say('whoa'); p.play('cheer'); }
      const u = (T - 2.1) / 0.5, a = new THREE.Vector3(px, w.top - 0.05, pz1 - 0.06);
      pr.position.lerpVectors(a, land, u); pr.position.y += Math.sin(u * Math.PI) * 0.28;
      pr.rotation.set(-u * 0.5, 0, 0);
      pl.rotation.x = Math.max(0, 0.09 - u * 0.4) - Math.sin(u * Math.PI * 3) * 0.05 * (1 - u);
      this.focus.copy(pr.position);
    } else {
      // OOF (cutting off the "whoa"), and the plank boings on behind him
      if (T - dt < 2.6) { this.c.fx.dust(land.x, land.y + 0.02, land.z, 14, 0.7); this.c.sound.hit(0.03); this.c.sound.say('oof', { prio: 5.5 }); this.c.shake(0.08); p.play('facepalm'); this.fig.play('cheer'); }
      if (T >= 2.72 && T - dt < 2.72) this.c.sound.fx('boing', { gain: 0.6 });
      pr.position.copy(land); pr.rotation.set(0, 0.6, 0);
      pl.rotation.x = Math.sin((T - 2.6) * 18) * 0.04 * Math.max(0, 1 - (T - 2.6) * 1.5);
      this.focus.lerp(pr.position, 0.5);
      if (T > 4.2) { this.winMsg = this.d.text?.win ?? 'Captain Sandy took the ship!'; return 'win'; }
    }
    p.update(dt);
    return 'running';
  }

  stop() {
    this.fig.pose();
    if (this.pete) { this.pete.play('idle'); this.pete.root.rotation.set(0, 0, 0); }
    if (this.pennant) this.pennant.position.y = 2.69;
    if (this.lid) this.lid.rotation.x = 0;
    if (this.plank) this.plank.rotation.x = 0;
    this.idleT = 0; this.ahoyAt = 0; this.ahoyN = 0;
  }
  trace() { const l = this.path[this.path.length - 1]; return `reached=${this.reached} pathLen=${this.path.length} end=(${l?.x.toFixed(2)},${l?.y.toFixed(2)},${l?.z.toFixed(2)}) phase=${this.phase}`; }
}

/** merge plain geometries into one (they're all non-indexed boxes and cylinders, or all indexed) */
function mergeAll(list: THREE.BufferGeometry[]) {
  const parts = list.map(g => g.index ? g.toNonIndexed() : g);
  const pos: number[] = [], nor: number[] = [];
  for (const g of parts) { pos.push(...(g.attributes.position.array as Float32Array)); nor.push(...(g.attributes.normal.array as Float32Array)); }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return m;
}
