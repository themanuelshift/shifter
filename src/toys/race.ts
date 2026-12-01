import * as THREE from 'three';
import { Figure } from '../people';
import { solidRect, toyMat, type Toy, type ToyCtx, type ToyStatus } from './index';
import { carModel } from '../shelf';

// Race Day: a toy slot-car track you lay piece by piece, train-set style, onto the sand you've shaped. Join it
// up into a loop, press G, and you race it: W is the throttle, S the brake, and the car keeps to the slot.
//
// The track rests on the sand, so the dozer work is the racing line:
//  - a bend has a speed limit (v²/R against grip), and a bend banked up on sand takes a lot more: the sand
//    under its outside edge tilted up, or simply a heap shoved up against the outside of it (a berm, like a
//    dirt track). Too fast and the car flies out of the slot (it's put back, but you lose the time). Each
//    bend has a flag: red, brake for it; amber, quicker; green, flat out
//  - a bump is a crest: over it too fast and the car leaves the track, and lands hard, or lands on a bend
//  - a hill too steep for the little motor and it can't get up at all
//
// Captain Sandy's ghost is his best lap on a flat table: the same pieces, no banking, no bumps, no hills. You
// have to beat him to win the race, so the sand has to be better than flat (driving slowly can't do it).
// Beat him by a mile for the third star.

export type PieceKind = 'S' | 'L' | 'R' | 'B' | 'H';
export const PIECE_NAME: Record<PieceKind, string> = { S: 'straight', L: 'left bend', R: 'right bend', B: 'bridge', H: 'half straight' };

export interface RaceDef {
  kind: 'race';
  /** the start/finish straight: the corner it starts from, and which way it runs (0 +z, 1 +x, 2 -z, 3 -x) */
  start: [number, number]; dir: 0 | 1 | 2 | 3;
  /** what's in the box (a bend goes either way; a half straight is half a straight) */
  kit: { straight: number; curve: number; bridge?: number; half?: number };
  /** places the track has to go: it must pass right over each */
  gates?: { x: number; z: number; label: string }[];
  /** the loop has to go all the way round each of these */
  around?: { x: number; z: number; label: string }[];
  /** a bridge stands this high when it isn't over the river (a flyover, over the track itself) */
  deck?: number;
  /** a figure-eight: the track has to cross over itself, on a bridge */
  figure8?: boolean;
  /** a layout that works, staked out on the sand like a surveyor would (the pieces after the start straight).
   *  Laying track follows the stakes unless you pick something else */
  stakes?: string;
  /** blue tops: grade stakes driven to the height the sand should come up to (a ramp from a to b), [x, z, y] */
  fill?: { a: [number, number, number]; b: [number, number, number] }[];
  /** a toy river: only a bridge can cross it, at its deck height (the track either side has to meet it) */
  river?: { x0: number; z0: number; x1: number; z1: number; deck: number };
  /** a pond the river runs into: no track piece can go over it */
  pond?: { x0: number; z0: number; x1: number; z1: number };
  laps?: number;
  text?: { goal?: string; brief?: string[] };
  /** just for fun (Free Play): finishing is enough, Captain Sandy doesn't have to be beaten */
  casual?: boolean;
}

/** what the game needs to lay track: F gets it out, Q/E pick a piece, Space lays it, Shift takes one back */
export interface TrackKit {
  building: boolean;
  piece: PieceKind;
  readonly closed: boolean;
  /** pieces laid (not counting the start straight) */
  readonly laid: number;
  /** the pieces laid after the start straight, in order */
  readonly laidKinds: string;
  /** why the last piece wouldn't go down */
  says: string;
  cycle(d: number): void;
  /** lay a piece on the end (force: no checks, for putting a saved track back) */
  lay(kind?: PieceKind, force?: boolean): boolean;
  /** is any of the track within r of x, z? */
  near(x: number, z: number, r: number): boolean;
  takeBack(): boolean;
  kitHtml(): string;
}

const U = 1.2;            // a straight's length and a bend's radius: every piece end lands on a 0.6 grid (half straights)
const HW = 0.2;           // half the track's width
const SPAN = 0.3;         // the track's tilt is read off the sand this far either side of its line
const BERM = 0.5;         // and a berm (a heap against the outside of a bend) this far out: sand up here banks it too
const MILE = 0.92;        // beat Sandy's time by this much (8%) for the third star
const DS = 0.1;           // how finely the track is sampled
const G = 10, MU = 0.6;   // grip: a flat bend of radius 1.2 is good for about 2.7
const ACC = 4.2, VTOP = 4.2, BRAKE = 7, COAST = 0.8, GK = 0.9;
const LAND = 1.6;         // land harder than this and it's knocked out of the slot
const SANDY = 0.97;       // Captain Sandy drives his flat-table lap at this much of the limit
const BOT = 0.95;         // and the bot drives yours at this much of its limit
const F: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** where a piece starts: a corner of the half-piece grid (0.6 apart) and the way it runs */
interface Pose { i: number; j: number; d: number }
interface Piece { kind: PieceKind; at: Pose }
/** the track, sampled: positions, heading, bend (+ left), and the height and tilt it takes from the sand */
interface Prof {
  n: number; closed: boolean; len: number;
  x: Float64Array; z: Float64Array; hd: Float64Array; k: Float64Array; s: Float64Array;
  y: Float64Array; tilt: Float64Array; dy: Float64Array; ddy: Float64Array;
  /** how much the bend here is banked, for the car (+ helps): the tilt under it, or a berm outside it */
  bank: Float64Array;
  bridge: Uint8Array; piece: Int16Array;
  /** how far along its own piece each sample is */
  u: Float64Array;
}

const pieceLen = (k: PieceKind) => k === 'L' || k === 'R' ? Math.PI / 2 * U : k === 'H' ? U / 2 : U;
function next(p: Pose, k: PieceKind): Pose {
  const f = F[p.d];
  if (k === 'L') { const l = F[(p.d + 1) % 4]; return { i: p.i + 2 * (f[0] + l[0]), j: p.j + 2 * (f[1] + l[1]), d: (p.d + 1) % 4 }; }
  if (k === 'R') { const r = F[(p.d + 3) % 4]; return { i: p.i + 2 * (f[0] + r[0]), j: p.j + 2 * (f[1] + r[1]), d: (p.d + 3) % 4 }; }
  const n = k === 'H' ? 1 : 2;
  return { i: p.i + n * f[0], j: p.j + n * f[1], d: p.d };
}
const same = (a: Pose, b: Pose) => a.i === b.i && a.j === b.j && a.d === b.d;

export class RaceToy implements Toy, TrackKit {
  readonly goal: string;
  readonly brief: string[];
  failMsg = ''; winMsg = '';
  /** a line to flash up mid-race (the game shows it and clears it), and how long */
  note: [string, number] | null = null;
  hud = '';
  readonly focus = new THREE.Vector3();
  readonly driven = true;
  /** drives itself (the bot, Watch the bot); off when it's you at the controls */
  auto = true;
  /** beat Captain Sandy */
  bonus = false;
  /** beat him by a mile: the third star */
  starBonus = false;
  readonly track: TrackKit = this;
  building = false;
  piece: PieceKind = 'S';
  says = '';

  private pieces: Piece[] = [];
  /** the staked-out layout, and its stakes (per piece, so they come out as the track covers them) */
  private plan: PieceKind[] = [];
  private stakeGroup = new THREE.Group();
  private stakeSets: { piece: number; posts: THREE.Object3D[]; pts: [number, number][]; lines: THREE.Mesh[] }[] = [];
  private suggested = -1;
  private P: Prof | null = null;
  private sig = '';
  private sandT = 0;
  private group: THREE.Group | null = null;
  private trackMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }));
  private ghostMat = new THREE.MeshBasicMaterial({ color: 0x47c4ff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
  private ghostMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostMat);
  private props = new THREE.Group();
  private car: THREE.Group;
  private wheels: THREE.Mesh[] = [];
  private ghostCar: THREE.Group;
  private sandy = new Figure(2, 0.4, 0x2e7d32);
  private gateMarks: THREE.Mesh[] = [];

  // the race
  private phase: 'idle' | 'bad' | 'count' | 'race' | 'done' = 'idle';
  private t = 0;          // since G (the countdown's in it)
  private rt = 0;         // race clock, from GO
  private s = 0; private v = 0;
  private air = false; private airT = 0; private cy = 0; private vy = 0;
  private off = 0;        // out of the slot: tumbling, then put back
  private offAt = 0;
  private offV = new THREE.Vector3(); private offP = new THREE.Vector3();
  private crashes = 0;
  private stuck = 0;
  private lap = 0; private lapStart = 0; private best = 0;
  private gas = false; private brake = false;
  private prof: Float64Array | null = null;   // the bot's speeds
  private ghostT: Float64Array | null = null; // Sandy: time at each sample on lap 1 and on a flying lap
  private ghostF: Float64Array | null = null;
  private ghostLap1 = 0; private ghostLap = 0;
  private sandyTime = 0;
  private count = 0;
  /** sounds: the speed last frame (a hard brake skids), who's in front (Sandy's ghost zooming past), each bend's
   *  flag colour last time (one turning green goes ding; null: the pieces just changed, so just note them) */
  private vWas = 0; private ahead = 0; private crashAt = -9; private flagWas: Map<number, number> | null = null;

  constructor(private d: RaceDef, private c: ToyCtx) {
    this.goal = d.text?.goal ?? '🏁 Lay a track that joins up, then race it';
    this.brief = [...(d.text?.brief ?? ['🏁 Lay the track piece by piece and join it back up to the start', 'Then race Captain Sandy: you have to beat him. Heap sand against the outside of each bend until its flag goes green']),
      ...(d.stakes ? ['📍 The orange survey stakes mark out a track that works: laying track follows them (or pick your own pieces and go your own way)'] : []),
      ...(d.fill ? ['🔵 The blue-topped stakes are driven to the height a ramp has to reach: fill until the sand comes up to their tops'] : [])];
    this.plan = (d.stakes ?? '').split('') as PieceKind[];
    this.pieces = [{ kind: 'S', at: { i: 0, j: 0, d: d.dir } }];
    this.car = carModel(c.car ?? 'racer', this.wheels); this.car.rotation.order = 'YXZ';
    this.ghostCar = this.makeCar(0x3ccf6a, true);
    this.ghostCar.visible = false;
    this.trackMesh.castShadow = false; this.trackMesh.receiveShadow = true;
    this.ghostMesh.visible = false; this.ghostMesh.renderOrder = 2;
  }

  // ---------- the pieces ----------
  private get kitLeft() {
    const used = { S: 0, C: 0, B: 0, H: 0 };
    for (const p of this.pieces.slice(1)) { if (p.kind === 'S') used.S++; else if (p.kind === 'B') used.B++; else if (p.kind === 'H') used.H++; else used.C++; }
    return { S: this.d.kit.straight - used.S, C: this.d.kit.curve - used.C, B: (this.d.kit.bridge ?? 0) - used.B, H: (this.d.kit.half ?? 0) - used.H };
  }
  private leftOf(k: PieceKind) { const l = this.kitLeft; return k === 'S' ? l.S : k === 'B' ? l.B : k === 'H' ? l.H : l.C; }
  private kinds(): PieceKind[] { return ['S', 'L', 'R', ...(this.d.kit.half ? ['H' as const] : []), ...(this.d.kit.bridge ? ['B' as const] : [])]; }
  /** how high a bridge stands: the river's deck, or the flyover's */
  private get deck() { return this.d.river?.deck ?? this.d.deck ?? 0.8; }
  private end(): Pose { const l = this.pieces[this.pieces.length - 1]; return next(l.at, l.kind); }
  get closed() { return this.pieces.length > 1 && same(this.end(), this.pieces[0].at); }
  get laid() { return this.pieces.length - 1; }

  cycle(dir: number) {
    const ks = this.kinds(), i = ks.indexOf(this.piece);
    this.piece = ks[(i + (dir > 0 ? 1 : ks.length - 1)) % ks.length];
    this.ghostPiece();
  }

  /** world corner of a grid pose */
  private wp(p: Pose): [number, number] { return [this.d.start[0] + p.i * U / 2, this.d.start[1] + p.j * U / 2]; }

  /** a piece's centreline, every DS or so, from its start (the end isn't included: it's the next piece's start) */
  private samplesOf(pc: Piece) {
    const L = pieceLen(pc.kind), n = Math.round(L / DS), [x0, z0] = this.wp(pc.at), h0 = pc.at.d * Math.PI / 2;
    const k = pc.kind === 'L' ? 1 / U : pc.kind === 'R' ? -1 / U : 0;
    const out: { x: number; z: number; hd: number; k: number; ds: number }[] = [];
    for (let m = 0; m < n; m++) {
      const s = m * L / n;
      if (k === 0) out.push({ x: x0 + Math.sin(h0) * s, z: z0 + Math.cos(h0) * s, hd: h0, k, ds: L / n });
      else { const h = h0 + k * s; out.push({ x: x0 + (Math.cos(h0) - Math.cos(h)) / k, z: z0 + (Math.sin(h) - Math.sin(h0)) / k, hd: h, k, ds: L / n }); }
    }
    return out;
  }

  private inRiver(x: number, z: number, pad = 0) {
    const r = this.d.river;
    return !!r && x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;
  }
  private inPond(x: number, z: number) { const r = this.d.pond; return !!r && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1; }

  /** can this piece go on the end? (and why not) */
  private check(kind: PieceKind): string {
    if (this.closed) return "The track's joined up! Shift takes a piece back";
    if (this.leftOf(kind) <= 0) return `No ${PIECE_NAME[kind]}s left in the box`;
    const pc: Piece = { kind, at: this.end() }, pts = this.samplesOf(pc), nxt = next(pc.at, kind), closes = same(nxt, this.pieces[0].at);
    const [ex, ez] = this.wp(nxt), L = pieceLen(kind);
    const t = this.c.terrain;
    let wet = 0;
    for (const p of [...pts, { x: ex, z: ez, hd: nxt.d * Math.PI / 2, k: 0, ds: 0 }]) {
      if (Math.abs(p.x) > 5.9 || Math.abs(p.z) > 5.9) return "That's off the edge of the sandbox";
      const rx = -Math.cos(p.hd), rz = Math.sin(p.hd);
      for (const o of [-HW, 0, HW]) {
        const x = p.x + rx * o, z = p.z + rz * o;
        if (this.inPond(x, z)) return "That's in the pond";
        if (this.inRiver(x, z, 0.06)) { wet++; continue; }   // (half a cell: the water's edge cells are solid)
        const i = Math.round(t.gi(x)), j = Math.round(t.gi(z));
        if (!t.inBounds(i, j)) return "That's off the edge of the sandbox";
        if (t.solid[t.idx(i, j)]) return "There's something in the way";
      }
    }
    if (kind === 'B') {
      const [sx, sz] = this.wp(pc.at);
      if (wet && (this.inRiver(sx, sz, 0.1) || this.inRiver(ex, ez, 0.1))) return 'The bridge has to reach right across the river';
    } else if (wet) return 'Only a bridge can cross the river';
    // not over (or through) the track that's already down, apart from where they join, and apart from going
    // under (or over) the middle of a bridge
    const have = this.allSamples(), total = have.reduce((a, p) => a + p.ds, 0);
    let along = 0;
    for (const p of pts) {
      let at = 0;
      for (const q of have) {
        const near = total - at + along < 0.5 || (closes && at + (L - along) < 0.5);
        at += q.ds;
        if (near) continue;
        if (Math.hypot(p.x - q.x, p.z - q.z) >= 0.3) continue;
        const mid = (u: number) => Math.abs(u - U / 2) < 0.35;
        if (kind === 'B' && !q.bridge && mid(along)) continue;
        if (kind !== 'B' && q.bridge && mid(q.u)) continue;
        return kind === 'B' || q.bridge ? 'It has to cross right under the middle of the bridge' : 'It would run into the track';
      }
      along += p.ds;
    }
    return '';
  }

  lay(kind: PieceKind = this.piece, force = false) {
    this.says = force ? (this.closed || this.leftOf(kind) <= 0 ? 'no' : '') : this.check(kind);
    if (this.says) return false;
    const pc: Piece = { kind, at: this.end() };
    this.pieces.push(pc); this.flagWas = null;
    if (kind === 'B') this.abutments(pc);
    this.placeStakes();
    if (this.leftOf(this.piece) <= 0) { const k = this.kinds().find(k => this.leftOf(k) > 0); if (k) this.piece = k; }
    this.rebuild();
    return true;
  }
  takeBack() {
    if (this.pieces.length <= 1) { this.says = "That's the start: it stays"; return false; }
    const pc = this.pieces.pop()!;
    this.piece = pc.kind; this.says = ''; this.flagWas = null;
    // a flyover's abutments come out with it
    for (const k of this.abut.get(pc) ?? []) { this.c.terrain.solid[k] = 0; this.c.wallTop[k] = 0; }
    this.abut.delete(pc);
    this.suggested = -1;
    this.placeStakes();
    this.rebuild();
    return true;
  }
  kitHtml() {
    const l = this.kitLeft, joined = this.closed ? ' · <b style="color:#2e9e4f">joined up!</b>' : '';
    const staked = this.nextStaked, off = this.plan.length && !staked && !this.closed && this.onStakes() < this.laid;
    const hand = this.building ? ` · laying a <b>${PIECE_NAME[this.piece]}</b>${staked && staked === this.piece ? ' (on the stakes)' : off ? ' · <span style="opacity:.7">off the stakes: Shift takes pieces back</span>' : ''}` : '';
    // (Free Play: all the track you want)
    if (this.d.kit.straight >= 99) return `🏁 Track: ${this.laid} piece${this.laid === 1 ? "" : "s"} down${hand}${joined}`;
    const bits = [`straight ${l.S}`, `bends ${l.C}`]; if (this.d.kit.half) bits.push(`half ${l.H}`); if (this.d.kit.bridge) bits.push(`bridge ${l.B}`);
    return `🏁 Track: ${bits.join(' · ')}${hand}${joined}`;
  }
  near(x: number, z: number, r: number) {
    for (const p of this.allSamples()) if (Math.hypot(p.x - x, p.z - z) < r) return true;
    return false;
  }
  /** A flyover (a bridge that isn't over the river) stands on two abutments, solid blocks across its ends just
   *  inside the span: they hold the ramp sand back from the road underneath (and a blade can't shove sand past
   *  them), with room between for the road to run under the middle */
  private abut = new Map<Piece, number[]>();
  private abutments(pc: Piece) {
    const pts = this.samplesOf(pc), mid = pts[Math.floor(pts.length / 2)];
    if (this.inRiver(mid.x, mid.z, 0.06)) return;
    const t = this.c.terrain, [x0, z0] = this.wp(pc.at), h = pc.at.d * Math.PI / 2, fx = Math.sin(h), fz = Math.cos(h), cells: number[] = [];
    for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
      const dx = t.wx(i) - x0, dz = t.wz(j) - z0, u = dx * fx + dz * fz, a = Math.abs(dx * fz - dz * fx);
      if (a > 0.45 || !((u > 0.05 && u < 0.33) || (u > U - 0.33 && u < U - 0.05))) continue;
      const k = t.idx(i, j);
      if (t.solid[k]) continue;
      t.solid[k] = 1; this.c.wallTop[k] = this.deck; cells.push(k);
    }
    this.abut.set(pc, cells);
  }
  /** how many of the laid pieces follow the stakes, from the start (-1: none staked out) */
  private onStakes() {
    if (!this.plan.length) return -1;
    let n = 0;
    while (n < this.pieces.length - 1 && n < this.plan.length && this.pieces[n + 1].kind === this.plan[n]) n++;
    return n;
  }
  /** still on the stakes, with more to go? then the next piece is the one they mark */
  get nextStaked(): PieceKind | null {
    const n = this.onStakes();
    return n >= 0 && n === this.pieces.length - 1 && n < this.plan.length ? this.plan[n] : null;
  }
  /** the pieces laid after the start straight, in order (Free Play remembers them) */
  get laidKinds() { return this.pieces.slice(1).map(p => p.kind).join(''); }

  private allSamples() { return this.pieces.flatMap((p, i) => { let u = 0; return this.samplesOf(p).map(q => { const o = { ...q, piece: i, bridge: p.kind === 'B', u }; u += q.ds; return o; }); }); }

  // ---------- the track on the sand ----------
  /** sample the track and read its heights and tilt off the sand. A track piece is stiff: it doesn't follow
   *  every little lump, so the sand's heights are smoothed along it (about half a piece) */
  private profile(): Prof {
    const pts = this.allSamples(), closed = this.closed;
    if (!closed) { const [x, z] = this.wp(this.end()), l = pts[pts.length - 1]; pts.push({ x, z, hd: this.end().d * Math.PI / 2, k: 0, ds: 0, piece: l.piece, bridge: false, u: 0 }); }
    const n = pts.length, t = this.c.terrain;
    const P: Prof = { n, closed, len: 0, x: new Float64Array(n), z: new Float64Array(n), hd: new Float64Array(n), k: new Float64Array(n), s: new Float64Array(n),
      y: new Float64Array(n), tilt: new Float64Array(n), dy: new Float64Array(n), ddy: new Float64Array(n), bank: new Float64Array(n), bridge: new Uint8Array(n), piece: new Int16Array(n), u: new Float64Array(n) };
    const raw = new Float64Array(n), rt = new Float64Array(n), rb = new Float64Array(n), lb = new Float64Array(n);
    let s = 0;
    pts.forEach((p, i) => {
      P.x[i] = p.x; P.z[i] = p.z; P.hd[i] = p.hd; P.k[i] = p.k; P.s[i] = s; P.bridge[i] = p.bridge ? 1 : 0; P.piece[i] = p.piece; P.u[i] = p.u; s += p.ds;
      const rx = -Math.cos(p.hd), rz = Math.sin(p.hd);
      if (p.bridge) { raw[i] = this.deck; rt[i] = 0; return; }
      raw[i] = t.heightAt(p.x, p.z);
      rt[i] = (t.heightAt(p.x + rx * SPAN, p.z + rz * SPAN) - t.heightAt(p.x - rx * SPAN, p.z - rz * SPAN)) / (2 * SPAN);
      // a berm: the highest the sand stands just off this side of the track (wherever exactly the heap ended up)
      rb[i] = Math.max(t.heightAt(p.x + rx * BERM, p.z + rz * BERM), t.heightAt(p.x + rx * (BERM + 0.2), p.z + rz * (BERM + 0.2))) - raw[i];
      lb[i] = Math.max(t.heightAt(p.x - rx * BERM, p.z - rz * BERM), t.heightAt(p.x - rx * (BERM + 0.2), p.z - rz * (BERM + 0.2))) - raw[i];
    });
    P.len = closed ? s : P.s[n - 1];
    const at = (a: Float64Array, i: number) => closed ? a[(i % n + n) % n] : a[Math.max(0, Math.min(n - 1, i))];
    const smooth = (a: Float64Array, r: number) => {
      const o = new Float64Array(n);
      for (let i = 0; i < n; i++) { let sum = 0, w = 0; for (let m = -r; m <= r; m++) { const q = r + 1 - Math.abs(m); sum += at(a, i + m) * q; w += q; } o[i] = sum / w; }
      return o;
    };
    P.y = smooth(smooth(raw, 3), 3);
    P.tilt = smooth(rt, 3).map(v => Math.max(-0.8, Math.min(0.8, v)));
    // the bank: tilted sand under the outside edge (+r is the outside of a left bend), or a berm standing up
    // outside it, like a dirt track (a heap about a fifth of a unit tall there is enough to take the bend flat out)
    const rbs = smooth(rb, 3), lbs = smooth(lb, 3);
    for (let i = 0; i < n; i++) {
      const sk = Math.sign(P.k[i]);
      if (!sk || P.bridge[i]) continue;
      const under = P.tilt[i] * sk, berm = Math.max(0, Math.min(0.8, (sk > 0 ? rbs[i] : lbs[i]) / BERM * 1.2));
      P.bank[i] = Math.max(-0.8, Math.min(0.8, Math.max(under, berm)));
    }
    // a bend is one stiff piece: it's banked as well as its sand is on average, not just at its weakest point
    for (let i = 0; i < n; i++) {
      const sk = Math.sign(P.k[i]); if (!sk || P.bridge[i]) continue;
      let j = i; while (j + 1 < n && Math.sign(P.k[j + 1]) === sk && !P.bridge[j + 1]) j++;
      let sum = 0; for (let q = i; q <= j; q++) sum += P.bank[q];
      for (let q = i; q <= j; q++) P.bank[q] = sum / (j - i + 1);
      i = j;
    }
    for (let i = 0; i < n; i++) {
      P.dy[i] = (at(P.y, i + 1) - at(P.y, i - 1)) / (2 * DS);
      P.ddy[i] = (at(P.y, i + 1) - 2 * P.y[i] + at(P.y, i - 1)) / (DS * DS);
    }
    return P;
  }

  /** the speed it can take each sample at: the bends (with their banking), and the crests (it leaves the track) */
  private limits(P: Prof, flat: boolean) {
    const out = new Float64Array(P.n);
    for (let i = 0; i < P.n; i++) {
      let v = VTOP;
      const k = Math.abs(P.k[i]);
      if (k > 0) {
        const b = flat ? 0 : P.bank[i];
        const lat = G * Math.max(0.1, (MU + b) / Math.max(0.3, 1 - MU * b));
        v = Math.min(v, Math.sqrt(lat / k));
      }
      if (!flat && P.ddy[i] < 0) v = Math.min(v, Math.sqrt(G / -P.ddy[i]));
      out[i] = v;
    }
    return out;
  }

  /** the fastest you could go everywhere, accelerating and braking as hard as the car can (round and round,
   *  or from a standing start) */
  private speeds(P: Prof, lim: Float64Array, flat: boolean, fromRest: boolean, k = 1) {
    const n = P.n, v = Float64Array.from(lim, x => x * k);
    const slope = (i: number) => flat ? 0 : P.dy[i];
    const acc = (u: number, i: number) => ACC * (1 - u / VTOP) - G * GK * slope(i);
    const ds = (i: number) => (i + 1 < n ? P.s[i + 1] : P.len) - P.s[i];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; v[j] = Math.min(v[j], Math.sqrt(Math.max(0, v[i] * v[i] + 2 * acc(v[i], i) * ds(i)))); }
      for (let i = n - 1; i >= 0; i--) { const j = (i - 1 + n) % n; v[j] = Math.min(v[j], Math.sqrt(v[i] * v[i] + 2 * Math.max(0.5, BRAKE * 0.85 + G * GK * slope(j)) * ds(j))); }
    }
    if (fromRest) {
      const w = Float64Array.from(v); w[0] = 0;
      for (let i = 0; i + 1 < n; i++) w[i + 1] = Math.min(w[i + 1], Math.sqrt(Math.max(0, w[i] * w[i] + 2 * acc(w[i], i) * ds(i))));
      return w;
    }
    return v;
  }
  /** time at each sample along a lap at those speeds (and the whole lap's) */
  private times(P: Prof, v: Float64Array) {
    const t = new Float64Array(P.n + 1);
    for (let i = 0; i < P.n; i++) { const ds = (i + 1 < P.n ? P.s[i + 1] : P.len) - P.s[i]; t[i + 1] = t[i] + ds / Math.max(0.05, (v[i] + v[(i + 1) % P.n]) / 2); }
    return t;
  }

  /** which samples s falls between, and how far: [before, after, fraction, s on this lap] */
  private seg(s: number): [number, number, number, number] {
    const P = this.P!;
    s = P.closed ? ((s % P.len) + P.len) % P.len : Math.max(0, Math.min(P.len, s));
    let lo = 0, hi = P.n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P.s[m] <= s) lo = m; else hi = m; }
    const nx = lo + 1 < P.n ? lo + 1 : P.closed ? 0 : lo, s1 = lo + 1 < P.n ? P.s[lo + 1] : P.len;
    return [lo, nx, s1 > P.s[lo] ? Math.min(1, (s - P.s[lo]) / (s1 - P.s[lo])) : 0, s];
  }
  /** interpolate a profile array at distance s along the track */
  private atS(a: Float64Array, s: number) { const [lo, nx, f] = this.seg(s); return a[lo] + (a[nx] - a[lo]) * f; }
  /** the bot's speed for here: the lower of the samples either side (a bend's limit holds right to its end) */
  private wantAt(s: number) { const [lo, nx] = this.seg(s); return Math.min(this.prof![lo], this.prof![nx]); }
  private kAt(s: number) { return this.P!.k[this.seg(s)[0]]; }
  /** heading (exact: a piece's heading turns steadily along it) */
  private headAt(s: number) { const P = this.P!, [lo, , , ss] = this.seg(s); return P.hd[lo] + P.k[lo] * (ss - P.s[lo]); }

  // ---------- visuals ----------
  setup() {
    // the water sits a little below the banks, as the sand was before anyone dug (kept: the banks will change)
    const ws = this.waters(), t = this.c.terrain, r = ws[0];
    if (!r) return;
    this.waterY = Math.min(t.heightAt(r.x0 - 0.2, (r.z0 + r.z1) / 2), t.heightAt(r.x1 + 0.2, (r.z0 + r.z1) / 2)) - 0.15;
    for (const w of ws) solidRect(t, this.c.wallTop, w.x0, w.z0, w.x1, w.z1, this.waterY - 0.02);
  }
  private waterY = 0;
  private waters() { return [this.d.river, this.d.pond].filter((w): w is { x0: number; z0: number; x1: number; z1: number } => !!w); }
  private riverY() { return this.waterY; }

  visuals(g: THREE.Group) {
    this.group = g;
    g.add(this.trackMesh, this.ghostMesh, this.props, this.car, this.ghostCar, this.sandy.root, this.flags);
    const t = this.c.terrain;
    const r = this.d.river;
    if (r || this.d.pond) {
      const y = this.riverY() + 0.02, blue = new THREE.MeshStandardMaterial({ color: 0x3f8fe0, roughness: 0.1, metalness: 0.1 });
      for (const w of this.waters()) {
        const water = new THREE.Mesh(new THREE.BoxGeometry(w.x1 - w.x0, 0.04, w.z1 - w.z0), blue);
        water.position.set((w.x0 + w.x1) / 2, y, (w.z0 + w.z1) / 2); water.receiveShadow = true; g.add(water);
      }
      const p = this.d.pond;
      if (p) {
        // a rubber duck
        const yellow = toyMat(0xffd21f, 0.4), duck = new THREE.Group();
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), yellow); body.scale.set(1, 0.75, 1.3); duck.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), yellow); head.position.set(0, 0.11, 0.1); duck.add(head);
        const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 8), toyMat(0xff7a1a, 0.4)); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.1, 0.19); duck.add(beak);
        duck.position.set((p.x0 + p.x1) / 2 + 0.15, y + 0.06, (p.z0 + p.z1) / 2 - 0.1); duck.rotation.y = 2.2;
        duck.traverse(o => { o.castShadow = true; }); g.add(duck);
      }
      const long = !!r && r.x1 - r.x0 > r.z1 - r.z0;
      for (let k = 0; k < (r ? 8 : 0); k++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(long ? 0.3 : (r!.x1 - r!.x0) * 0.25, 0.005, long ? 0.03 : 0.3), new THREE.MeshBasicMaterial({ color: 0xe8f4ff }));
        const u = (k + 0.5) / 8, w = 0.2 + (k % 3) * 0.3;
        s.position.set(long ? r!.x0 + (r!.x1 - r!.x0) * u : r!.x0 + (r!.x1 - r!.x0) * w, y + 0.025, long ? r!.z0 + (r!.z1 - r!.z0) * w : r!.z0 + (r!.z1 - r!.z0) * u); g.add(s);
      }
    }
    // the gates: a ring on the sand and a pennant, orange until the track goes over them
    for (const gt of this.d.gates ?? []) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.36, 24), new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(gt.x, t.heightAt(gt.x, gt.z) + 0.03, gt.z); g.add(ring); this.gateMarks.push(ring);
    }
    this.buildStakes();
    g.add(this.stakeGroup);
    // the start/finish: a gantry over the start straight, with Captain Sandy beside it
    const [sx, sz] = this.d.start, h0 = this.d.dir * Math.PI / 2, rx = -Math.cos(h0), rz = Math.sin(h0);
    const lx = sx + Math.sin(h0) * 0.15, lz = sz + Math.cos(h0) * 0.15;
    const white = toyMat(0xf4f4f0, 0.5), gy = t.heightAt(lx, lz);
    for (const o of [-0.36, 0.36]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6), white); p.position.set(lx + rx * o, gy + 0.25, lz + rz * o); p.castShadow = true; g.add(p); }
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 4;
    const cx = cv.getContext('2d')!; for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { cx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; cx.fillRect(i * 2, j * 2, 2, 2); }
    const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter;
    const chq = new THREE.MeshBasicMaterial({ map: tex });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.02), [white, white, white, white, chq, chq]);
    banner.position.set(lx, gy + 0.5, lz); banner.rotation.y = h0; g.add(banner);
    this.sandy.root.position.set(sx + rx * 0.6, t.heightAt(sx + rx * 0.6, sz + rz * 0.6), sz + rz * 0.6);
    this.sandy.root.rotation.y = h0 - Math.PI / 2;
    this.rebuild();
    this.idle(0);
  }

  /** Survey stakes along the staked-out layout (orange flagging, a string line between them), and blue tops
   *  for the ramps: posts whose tops sit at the height the sand has to reach */
  private buildStakes() {
    this.stakeGroup.clear(); this.stakeSets = [];
    const wood = toyMat(0xd9b98a, 0.85), flag = new THREE.MeshBasicMaterial({ color: 0xff7a1a, side: THREE.DoubleSide });
    const string = new THREE.MeshBasicMaterial({ color: 0xff9a3c });
    let at = next(this.pieces[0].at, 'S');
    this.plan.forEach((kind, i) => {
      const pc: Piece = { kind, at }, pts = this.samplesOf(pc), L = pieceLen(kind);
      // a stake where the piece starts, and along a bend every third of the way
      const marks = kind === 'L' || kind === 'R' ? [0, Math.round(pts.length / 3), Math.round(pts.length * 2 / 3)] : [0];
      const set = { piece: i, posts: [] as THREE.Object3D[], pts: [] as [number, number][], lines: [] as THREE.Mesh[] };
      for (const m of marks) {
        const p = pts[m], post = new THREE.Group();
        const stick = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.03), wood); stick.position.y = 0.11; post.add(stick);
        const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.035), flag); tape.position.set(0.045, 0.2, 0); post.add(tape);
        post.rotation.y = p.hd + Math.PI / 2;
        post.traverse(o => { o.castShadow = true; });
        this.stakeGroup.add(post); set.posts.push(post); set.pts.push([p.x, p.z]);
      }
      // the string runs on to the next piece's first stake
      const [ex, ez] = this.wp(next(pc.at, kind));
      set.pts.push([ex, ez]);
      for (let k = 0; k + 1 < set.pts.length; k++) { const line = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 1), string); this.stakeGroup.add(line); set.lines.push(line); }
      this.stakeSets.push(set);
      at = next(at, kind);
      void L;
    });
    // blue tops
    const blue = toyMat(0x2f7fe0, 0.4);
    for (const f of this.d.fill ?? []) {
      const [ax, az, ay] = f.a, [bx, bz, by] = f.b, len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 0.35));
      const rx = -(bz - az) / len, rz = (bx - ax) / len;
      for (let k = 0; k <= n; k++) for (const o of [-0.36, 0.36]) {
        const u = k / n, x = ax + (bx - ax) * u + rx * o, z = az + (bz - az) * u + rz * o, y = ay + (by - ay) * u;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.6, 0.03), wood); post.position.set(x, y - 0.3, z); this.stakeGroup.add(post);
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.025, 0.045), blue); top.position.set(x, y, z); this.stakeGroup.add(top);
      }
    }
    this.placeStakes();
  }
  /** stand the stakes on the sand as it is now, and pull the ones the track has covered */
  private placeStakes() {
    const t = this.c.terrain, done = Math.max(0, this.onStakes()), racing = this.phase !== 'idle';
    for (const set of this.stakeSets) {
      const show = set.piece >= done && !racing;
      const tops = set.pts.map(([x, z]) => new THREE.Vector3(x, t.heightAt(x, z) + 0.22, z));
      set.posts.forEach((p, k) => { p.visible = show; p.position.set(tops[k].x, tops[k].y - 0.22, tops[k].z); });
      set.lines.forEach((l, k) => {
        const a = tops[k], b = tops[k + 1];
        l.visible = show; l.position.copy(a).add(b).multiplyScalar(0.5); l.scale.z = a.distanceTo(b); l.lookAt(b);
      });
    }
  }

  private makeCar(color: number, ghost: boolean) {
    const car = new THREE.Group();
    const m = (c: number) => ghost ? new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.45, depthWrite: false }) : toyMat(c, 0.35);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.05, 0.3), m(color)); body.position.y = 0.05; car.add(body);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, 0.08), m(color)); nose.position.set(0, 0.04, 0.18); car.add(nose);
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.09), m(ghost ? 0x2a6b3c : 0x1d2a3a)); pod.position.set(0, 0.09, -0.01); car.add(pod);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.052, 0.31), m(0xffffff)); stripe.position.y = 0.051; car.add(stripe);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.05), m(color)); wing.position.set(0, 0.11, -0.14); car.add(wing);
    for (const [x, z] of [[-0.085, 0.1], [0.085, 0.1], [-0.085, -0.1], [0.085, -0.1]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10), m(0x1d1d1f));
      w.rotation.z = Math.PI / 2; w.position.set(x, 0.035, z); car.add(w); if (!ghost) this.wheels.push(w);
    }
    car.traverse(o => { if (!ghost) o.castShadow = true; });
    car.rotation.order = 'YXZ';
    return car;
  }

  /** the track's mesh: kerbs, grey lanes, the slot, a white start line, wooden planks on a bridge, and its sides */
  private ribbon(P: Prof, ghost: boolean) {
    const cols = [-0.23, -0.18, -0.014, 0.014, 0.18, 0.23];
    const pos: number[] = [], col: number[] = [];
    const c = new THREE.Color();
    const rows = P.closed ? P.n + 1 : P.n;
    const vx = (i: number, o: number, dy = 0): [number, number, number] => {
      const q = i % P.n, rx = -Math.cos(P.hd[q]), rz = Math.sin(P.hd[q]);
      return [P.x[q] + rx * o, P.y[q] + 0.03 + P.tilt[q] * o + Math.abs(P.tilt[q]) * HW + dy, P.z[q] + rz * o];   // (tilted on its low edge)
    };
    const quad = (a: number[], b: number[], cc: number[], d: number[], color: number) => {
      pos.push(...a, ...cc, ...b, ...a, ...d, ...cc);   // (wound to face up)
      c.set(color); for (let m = 0; m < 6; m++) col.push(c.r, c.g, c.b);
    };
    for (let i = 0; i + 1 < rows; i++) {
      const q = i % P.n, s = P.s[q], joint = i > 0 && P.piece[q] !== P.piece[(i - 1 + P.n) % P.n];
      const br = P.bridge[q];
      for (let cI = 0; cI < cols.length - 1; cI++) {
        let color: number;
        if (cI === 0 || cI === 4) color = br ? 0x8a5a32 : (Math.floor(s / 0.15) % 2 ? 0xf4f4f0 : 0xd8342c);
        else if (cI === 2) color = 0x141414;
        else color = br ? 0xb98552 : P.piece[q] === 0 && s < 0.08 ? 0xf8f8f8 : joint ? 0x34373c : 0x4a4e55;
        quad(vx(i, cols[cI]), vx(i + 1, cols[cI]), vx(i + 1, cols[cI + 1]), vx(i, cols[cI + 1]), color);
      }
      // the sides of the piece, down into the sand
      for (const o of [cols[0], cols[cols.length - 1]]) quad(vx(i, o), vx(i, o, -0.07), vx(i + 1, o, -0.07), vx(i + 1, o), 0x2b2d31);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (!ghost) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }

  /** a flag beside each bend, on its outside: red, you'll have to brake for it; amber, quicker; green, flat out */
  private flags = new THREE.Group();
  private flagMats = [0xe0402a, 0xf2b417, 0x3fbf4a].map(c => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
  private bendFlags(P: Prof) {
    this.flags.clear();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0 }), was = this.flagWas, now = new Map<number, number>();
    for (let i = 0; i < P.n; i++) {
      const sk = Math.sign(P.k[i]);
      if (!sk || P.bridge[i] || (i > 0 && Math.sign(P.k[i - 1]) === sk)) continue;
      let j = i; while (j + 1 < P.n && Math.sign(P.k[j + 1]) === sk && !P.bridge[j + 1]) j++;
      // the bend's limit is its slowest sample
      let vb = VTOP;
      for (let q = i; q <= j; q++) {
        const k = Math.abs(P.k[q]), b = P.bank[q];
        vb = Math.min(vb, Math.sqrt(G * Math.max(0.1, (MU + b) / Math.max(0.3, 1 - MU * b)) / k));
      }
      const vflat = Math.sqrt(G * MU / Math.abs(P.k[i]));
      const col = vb >= VTOP * 0.97 ? 2 : vb >= vflat * 1.12 ? 1 : 0;
      // the sand you've shoved up has turned this bend's flag green: ding! (a high one)
      const prev = was?.get(P.piece[i]); now.set(P.piece[i], col);
      if (prev !== undefined && prev < 2 && col === 2 && this.phase === 'idle') this.c.sound.fx('ding', { take: 2 });
      const m = (i + j) >> 1, rx = -Math.cos(P.hd[m]) * sk, rz = Math.sin(P.hd[m]) * sk;
      const x = P.x[m] + rx * 0.66, z = P.z[m] + rz * 0.66, y = this.c.terrain.heightAt(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.55, 5), poleMat); pole.position.set(x, y + 0.275, z);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), this.flagMats[col]); flag.position.set(x + 0.11, y + 0.47, z);
      flag.rotation.y = Math.PI / 4;
      this.flags.add(pole, flag);
      i = j;
    }
    this.flagWas = now;
  }

  /** rebuild the track (pieces changed, or the sand under it has) */
  private rebuild() {
    if (this.pieces.length === 0) return;
    this.P = this.profile();
    this.sig = this.sandSig(this.P);
    if (!this.group) return;
    this.bendFlags(this.P);
    this.trackMesh.geometry.dispose(); this.trackMesh.geometry = this.ribbon(this.P, false);
    // bridge piers, down to the river bed
    this.props.clear();
    const P = this.P;
    for (let i = 0; i < P.n; i++) {
      if (!P.bridge[i] || (i > 0 && P.bridge[i - 1] && i % 4)) continue;
      const rx = -Math.cos(P.hd[i]), rz = Math.sin(P.hd[i]), base = this.d.river ? this.riverY() - 0.05 : this.c.terrain.heightAt(P.x[i], P.z[i]) - 0.05;
      for (const o of [-0.17, 0.17]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, P.y[i] - base, 0.04), toyMat(0x6b4426, 0.9));
        post.position.set(P.x[i] + rx * o, (P.y[i] + base) / 2, P.z[i] + rz * o); this.props.add(post);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.42), toyMat(0x8a5a32, 0.9));
        rail.position.set(P.x[i] + rx * o * 1.3, P.y[i] + 0.09, P.z[i] + rz * o * 1.3); rail.rotation.y = P.hd[i]; this.props.add(rail);
      }
    }
    for (const pc of this.abut.keys()) {
      const [x0, z0] = this.wp(pc.at), h = pc.at.d * Math.PI / 2, fx = Math.sin(h), fz = Math.cos(h);
      for (const u of [0.19, U - 0.19]) {
        const x = x0 + fx * u, z = z0 + fz * u, base = this.c.terrain.heightAt(x, z) - 0.1;
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.92, this.deck - base, 0.28), toyMat(0x8a5a32, 0.85));
        b.position.set(x, (this.deck + base) / 2, z); b.rotation.y = h; b.castShadow = b.receiveShadow = true; this.props.add(b);
      }
    }
    this.gateMarks.forEach((m, i) => { const g = this.d.gates![i]; (m.material as THREE.MeshBasicMaterial).color.set(this.overGate(g) ? 0x2ecc71 : 0xff8a1f); });
    this.ghostPiece();
  }
  private sandSig(P: Prof) { let s = 0; for (let i = 0; i < P.n; i += 3) s += P.y[i] * (i + 1) + P.tilt[i] * 7 + P.bank[i] * 5; return s.toFixed(3); }

  /** the next piece, see-through, at the end of the track: blue if it'll go, red if not */
  private ghostPiece() {
    this.ghostMesh.visible = this.building && !this.closed;
    if (!this.ghostMesh.visible) return;
    // on the stakes: pick up the piece they mark next (once per piece, so Q/E can still choose another)
    const want = this.nextStaked;
    if (want && this.suggested !== this.laid) { this.suggested = this.laid; this.piece = want; }
    const pc: Piece = { kind: this.piece, at: this.end() }, pts = this.samplesOf(pc), [ex, ez] = this.wp(next(pc.at, pc.kind));
    pts.push({ x: ex, z: ez, hd: next(pc.at, pc.kind).d * Math.PI / 2, k: 0, ds: 0 });
    // its own little profile, straight off the sand
    const n = pts.length, t = this.c.terrain;
    const P: Prof = { n, closed: false, len: 0, x: new Float64Array(n), z: new Float64Array(n), hd: new Float64Array(n), k: new Float64Array(n), s: new Float64Array(n),
      y: new Float64Array(n), tilt: new Float64Array(n), dy: new Float64Array(n), ddy: new Float64Array(n), bank: new Float64Array(n), bridge: new Uint8Array(n), piece: new Int16Array(n), u: new Float64Array(n) };
    pts.forEach((p, i) => { P.x[i] = p.x; P.z[i] = p.z; P.hd[i] = p.hd; P.y[i] = pc.kind === 'B' ? this.deck : t.heightAt(p.x, p.z) + 0.02; P.piece[i] = 1; });
    this.ghostMesh.geometry.dispose(); this.ghostMesh.geometry = this.ribbon(P, true);
    this.ghostMat.color.set(this.check(this.piece) ? 0xff5a4a : 0x47c4ff);
  }

  private overGate(g: { x: number; z: number }) {
    const P = this.P; if (!P) return false;
    for (let i = 0; i < P.n; i++) if (Math.hypot(P.x[i] - g.x, P.z[i] - g.z) < 0.35) return true;
    return false;
  }
  /** samples of the track that go under a bridge */
  private crossings() {
    const P = this.P!, out: number[] = [];
    for (let i = 0; i < P.n; i++) {
      if (P.bridge[i]) continue;
      for (let j = 0; j < P.n; j++) if (P.bridge[j] && Math.abs(P.u[j] - U / 2) < 0.2 && Math.hypot(P.x[i] - P.x[j], P.z[i] - P.z[j]) < 0.3) { out.push(i); break; }
    }
    return out;
  }
  private encloses(x: number, z: number) {
    const P = this.P!; let w = 0;
    for (let i = 0; i < P.n; i++) {
      const j = (i + 1) % P.n;
      let a = Math.atan2(P.z[j] - z, P.x[j] - x) - Math.atan2(P.z[i] - z, P.x[i] - x);
      while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
      w += a;
    }
    return Math.abs(w) > Math.PI;
  }

  // ---------- the race ----------
  idle(dt: number) {
    this.sandy.update(dt);
    // the sand under the track changes as you work: read it again now and then
    this.sandT -= dt;
    if (this.sandT <= 0 && this.P) {
      this.sandT = 0.25;
      const P = this.profile(), sig = this.sandSig(P);
      if (sig !== this.sig) this.rebuild(); else this.ghostPiece();
      this.placeStakes();
    }
    if (this.ghostMesh.visible !== (this.building && !this.closed)) this.ghostPiece();
    this.ghostCar.visible = false;
    this.place(this.car, 0.06, 0);
  }

  /** put a car on the track at s */
  private place(car: THREE.Group, s: number, lift: number) {
    if (!this.P) return;
    const P = this.P, x = this.atS(P.x, s), z = this.atS(P.z, s), y = this.atS(P.y, s) + 0.03 + Math.abs(this.atS(P.tilt, s)) * HW + lift;
    car.position.set(x, y, z);
    car.rotation.set(-Math.atan(this.atS(P.dy, s)), this.headAt(s), -Math.atan(this.atS(P.tilt, s)), 'YXZ');
  }

  start() {
    this.rebuild();
    this.phase = 'idle'; this.t = 0; this.rt = 0; this.s = 0; this.v = 0; this.air = false; this.off = 0; this.crashes = 0; this.stuck = 0;
    this.lap = 0; this.lapStart = 0; this.best = 0; this.bonus = false; this.count = -1; this.hud = ''; this.note = null;
    this.building = false; this.ghostMesh.visible = false;
    const P = this.P!;
    // is it a track you can race?
    const miss = (this.d.gates ?? []).find(g => !this.overGate(g));
    if (!this.closed) { this.phase = 'bad'; this.failMsg = "NOT YET!<small>The track has to join back up to the start. F gets the pieces out</small>"; this.c.sound.say('nope'); return; }
    if (miss) { this.phase = 'bad'; this.failMsg = `NOT YET!<small>The track has to go ${miss.label}</small>`; this.c.sound.say('nope'); return; }
    // a bridge stands up on its legs: the sand has to come right up to both its ends
    const t = this.c.terrain, deck = this.deck;
    const dangling = this.pieces.some(pc => pc.kind === 'B' && [pc.at, next(pc.at, 'B')].some(e => { const [x, z] = this.wp(e); return t.heightAt(x, z) < deck - 0.12; }));
    if (dangling) { this.phase = 'bad'; this.failMsg = "NOT YET!<small>The bridge's ends are up in the air. Push sand up to both of them to make ramps</small>"; this.c.sound.say('nope'); return; }
    const out = (this.d.around ?? []).find(a => !this.encloses(a.x, a.z));
    if (out) { this.phase = 'bad'; this.failMsg = `NOT YET!<small>The track has to go all the way ${out.label}</small>`; this.c.sound.say('nope'); return; }
    // where it crosses itself: the road underneath has to fit under the bridge
    const cross = this.crossings();
    if (this.d.figure8 && !cross.length) { this.phase = 'bad'; this.failMsg = 'NOT YET!<small>A figure-eight has to cross over itself: run the track under the middle of the bridge</small>'; this.c.sound.say('nope'); return; }
    if (cross.some(i => P.y[i] > deck - 0.22)) { this.phase = 'bad'; this.failMsg = "NOT YET!<small>There's too much sand under the bridge: the cars underneath would hit it</small>"; this.c.sound.say('nope'); return; }
    // Sandy's flat-table lap, and the bot's line round yours
    const flat = this.speeds(P, this.limits(P, true), true, false, SANDY), flat1 = this.speeds(P, this.limits(P, true), true, true, SANDY);
    this.ghostF = this.times(P, flat); this.ghostT = this.times(P, flat1);
    this.ghostLap1 = this.ghostT[P.n]; this.ghostLap = this.ghostF[P.n];
    const laps = this.d.laps ?? 3;
    this.sandyTime = this.ghostLap1 + (laps - 1) * this.ghostLap;
    this.prof = this.speeds(P, this.limits(P, false), false, false, BOT);
    this.phase = 'count';
    this.placeStakes();
    this.sandy.pose();
    // "Three!" right away, in place of "let's see" (update's own call for it, a frame later, counts as the same one)
    this.c.sound.say('countdown', { take: 0 }); this.vWas = 0; this.ahead = 0; this.crashAt = -9;
  }

  control(gas: boolean, brake: boolean) { this.gas = gas; this.brake = brake; }

  update(dt: number): ToyStatus {
    this.t += dt;
    this.sandy.update(dt);
    if (this.phase === 'bad') return 'fail';
    const P = this.P!, laps = this.d.laps ?? 3;
    if (this.phase === 'count') {
      // 3, 2, 1, GO
      const c = Math.floor(this.t / 0.6);
      if (c !== this.count) { this.count = c; this.note = [c < 3 ? `<span style="font-size:1.6em">${3 - c}</span>` : 'GO!', 0.55]; this.c.sound.say('countdown', { take: Math.min(3, c), prio: 5 + Math.min(3, c) * 0.1 }); }
      this.place(this.car, 0.06, 0);
      this.hud = `Lap 1/${laps}<small>get ready…</small>`;
      this.focusOn();
      if (this.t >= 1.8) { this.phase = 'race'; this.ghostCar.visible = true; }
      return 'running';
    }
    this.rt += dt;
    // Captain Sandy's ghost
    this.place(this.ghostCar, this.ghostS(this.rt), 0.002);
    const SUB = 4, h = dt / SUB;
    for (let q = 0; q < SUB; q++) {
      if (this.off > 0) { this.tumble(h); continue; }
      let gas = this.gas, brake = this.brake;
      if ((globalThis as { RACE?: string }).RACE === 'flat') { gas = true; brake = false; }   // (balance tools: flat out everywhere)
      else if (this.auto && this.prof) {
        const want = Math.min(this.wantAt(this.s), this.wantAt(this.s + this.v * 0.05));
        gas = this.v < want - 0.02; brake = this.v > want + 0.03;
      }
      const slope = this.atS(P.dy, this.s);
      let a = brake ? -BRAKE : gas ? ACC * (1 - this.v / VTOP) : -COAST;
      a -= G * GK * slope;
      this.v = Math.max(0, this.v + a * h);
      const lo = this.seg(this.s)[0], k = Math.abs(P.k[lo]);
      if (!this.air) {
        // the slot holds it round a bend up to its grip, and more with the bend banked up (read at the sample
        // it's on, as the bot's speeds are)
        if (k > 0) {
          const b = P.bank[lo];
          const lat = G * Math.max(0.1, (MU + b) / Math.max(0.3, 1 - MU * b));
          if (this.v * this.v * k > lat) { this.deslot('bend'); continue; }
        }
        // over a crest faster than the track falls away, and it takes off
        if (this.v * this.v * this.atS(P.ddy, this.s) < -G) { this.air = true; this.airT = 0; this.cy = this.atS(P.y, this.s); this.vy = this.v * slope; }
      }
      this.s += this.v * h;
      if (this.air) {
        this.cy += this.vy * h; this.vy -= G * h;
        // a hop is fine, but in the air for more than a moment and the guide blade's come right out of the slot
        this.airT += h;
        if (this.airT > 0.12) { this.deslot('bump'); continue; }
        const ty = this.atS(P.y, this.s), ts = this.atS(P.dy, this.s);
        if (k > 0 && this.cy - ty > 0.03) { this.deslot('air'); continue; }
        if (this.cy <= ty) {
          const hit = (this.v * ts - this.vy) / Math.sqrt(1 + ts * ts);
          this.air = false;
          if (hit > LAND) { this.deslot('bump'); continue; }
          this.v *= 1 - Math.min(0.3, hit * 0.15);
          if (hit > 0.5) this.c.sound.hit(Math.min(0.03, hit * 0.01));
        }
      }
      // laps
      if (this.s >= P.len * (this.lap + 1)) {
        this.lap++;
        const lt = this.rt - this.lapStart; this.lapStart = this.rt;
        this.best = this.best ? Math.min(this.best, lt) : lt;
        if (this.lap >= laps) return this.finish();
        this.note = [`LAP ${this.lap + 1}${this.lap + 1 === laps ? ' · LAST LAP!' : ''}<small>${lt.toFixed(1)} s</small>`, 1.2];
        this.c.sound.say('lap', { take: this.lap + 1 === laps ? 1 : 0, wait: 0.8 });   // "Lap two!" or "Last lap!"
      }
    }
    // stuck on a hill: it can't get up there
    const slope = this.atS(P.dy, this.s);
    if (this.off <= 0 && !this.air && (this.gas || this.auto) && this.v < 0.08 && slope > 0.05) this.stuck += dt; else this.stuck = 0;
    if (this.stuck > 0.1) this.c.sound.loop('struggle', 0.6, 1.2);   // wheels spinning on the hill
    if (this.stuck > 1.2) { this.failMsg = "TOO STEEP!<small>The little car can't get up that hill. Make the climb longer and gentler</small>"; this.sandy.play('facepalm'); return 'fail'; }
    if (this.rt > 120) { this.failMsg = 'OUT OF TIME!'; return 'fail'; }
    if (this.off <= 0) {
      this.place(this.car, this.s, this.air ? this.cy - this.atS(P.y, this.s) : 0);
      for (const w of this.wheels) w.rotation.x += this.v * dt / 0.035;
      this.c.sound.roll(this.air ? 0 : Math.min(300, this.v * 60));
      // the slot car's electric whine, higher the faster it goes; a hard brake at speed into a bend skids (EEEERT)
      const q = Math.min(1, this.v / VTOP);
      this.c.sound.loop('carloop', Math.min(1, this.v / 1.5) * (0.3 + 0.35 * q), 0.8 + 0.5 * q);
      if (this.vWas > 2.4 && (this.vWas - this.v) / Math.max(dt, 1e-3) > 4 && this.kAt(this.s + this.v * 0.3)) this.c.sound.fx('skid', { gain: 0.5, gap: 5 });
    }
    this.vWas = this.off > 0 ? 0 : this.v;
    // the HUD: lap, clock, and how you stand against Sandy
    const gs = this.ghostS(this.rt), gap = (gs - this.s) / Math.max(1.5, this.v);
    // Captain Sandy's ghost going past you (or you past him): NYYEEOOOWW
    const lead = gs > this.s + 0.05 ? 1 : gs < this.s - 0.05 ? -1 : this.ahead;
    if (this.ahead && lead !== this.ahead && this.rt > 1.5 && this.rt < this.sandyTime) this.c.sound.fx('zoom', { gain: 0.5, gap: 4 });
    this.ahead = lead;
    this.hud = `Lap ${Math.min(laps, this.lap + 1)}/${laps} · ${this.rt.toFixed(1)}<small>${Math.abs(gap) < 0.1 ? 'side by side with Captain Sandy' : gap > 0 ? `Captain Sandy ${gap.toFixed(1)} s ahead` : `you're ${(-gap).toFixed(1)} s ahead of Captain Sandy`}</small>`;
    this.focusOn();
    return 'running';
  }

  /** the camera sits between the car and the middle of the track, so you see the bend coming */
  private focusOn() {
    const P = this.P!; let cx = 0, cz = 0;
    for (let i = 0; i < P.n; i++) { cx += P.x[i]; cz += P.z[i]; }
    cx /= P.n; cz /= P.n;
    const p = this.off > 0 ? this.offP : this.car.position;
    this.focus.set(cx + (p.x - cx) * 0.5, p.y, cz + (p.z - cz) * 0.5);
  }

  /** where Sandy's ghost is at race time t */
  private ghostS(t: number) {
    const P = this.P!, laps = this.d.laps ?? 3;
    const find = (tab: Float64Array, tt: number) => {
      let lo = 0, hi = P.n;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m] <= tt) lo = m; else hi = m; }
      const s0 = P.s[lo], s1 = lo + 1 < P.n ? P.s[lo + 1] : P.len;
      return s0 + (s1 - s0) * Math.min(1, (tt - tab[lo]) / Math.max(1e-6, tab[lo + 1] - tab[lo]));
    };
    if (t >= this.sandyTime) return P.len * laps + (t - this.sandyTime) * 0.5;
    if (t < this.ghostLap1) return find(this.ghostT!, t);
    const lt = t - this.ghostLap1, k = Math.floor(lt / this.ghostLap);
    return P.len * (1 + k) + find(this.ghostF!, lt - k * this.ghostLap);
  }

  private deslot(why: 'bend' | 'air' | 'bump') {
    const P = this.P!;
    this.crashes++;
    if ((globalThis as { DBG?: boolean }).DBG) console.log(`deslot ${why} s=${this.s.toFixed(2)} (${(this.s % P.len).toFixed(2)}) v=${this.v.toFixed(2)} want=${this.prof ? this.atS(this.prof, this.s).toFixed(2) : '-'} k=${this.kAt(this.s).toFixed(2)} tilt=${this.atS(P.tilt, this.s).toFixed(2)} ddy=${this.atS(P.ddy, this.s).toFixed(2)}`);
    this.off = 1.1; this.offAt = this.s; this.air = false;
    // it flies off along the way it was going (and outward, off a bend)
    const hd = this.headAt(this.s), k = this.kAt(this.s);
    const fx = Math.sin(hd), fz = Math.cos(hd), rx = -Math.cos(hd), rz = Math.sin(hd), out = k > 0 ? 1 : k < 0 ? -1 : 0;
    this.offP.copy(this.car.position);
    this.offV.set(fx * this.v * 0.7 + rx * out * this.v * 0.5, 1.2 + this.v * 0.2, fz * this.v * 0.7 + rz * out * this.v * 0.5);
    this.v = 0;
    // (KRRR-RUNCH, at most every 6 s: flying off again and again is just the thump and the click back into the slot)
    this.c.sound.hit(0.04); if (this.rt - this.crashAt >= 6) { this.c.sound.fx('crash', { gain: 0.6 }); this.crashAt = this.rt; }
    this.c.fx.dust(this.offP.x, this.offP.y, this.offP.z, 8, 0.8);
    const first = this.crashes === 1;
    this.note = why === 'bend'
      ? [`OFF THE TRACK!${first ? '<small>Too fast for that bend. Brake (S) before it, or bank it up with sand under its outside edge</small>' : ''}`, first ? 2.4 : 1]
      : why === 'air' ? [`OFF THE TRACK!${first ? '<small>It took off over a bump going into a bend. Flatten it, or slow down</small>' : ''}`, first ? 2.4 : 1]
      : [`BUMPED OFF!${first ? '<small>It flew off a bump and out of the slot. Flatten it, or slow down for it</small>' : ''}`, first ? 2.4 : 1];
    void P;
  }
  private tumble(h: number) {
    this.off -= h;
    this.offV.y -= G * h;
    this.offP.addScaledVector(this.offV, h);
    const g = this.c.terrain.heightAt(this.offP.x, this.offP.z);
    if (this.offP.y < g) { this.offP.y = g; this.offV.multiplyScalar(0.4); this.offV.y = Math.abs(this.offV.y) * 0.3; }
    this.car.position.copy(this.offP);
    this.car.rotation.x += h * 11; this.car.rotation.z += h * 7;
    if (this.off <= 0) {
      // back in the slot, a little way back, from a standstill
      this.s = Math.max(this.lap * this.P!.len, this.offAt - 0.2); this.v = 0;
      this.place(this.car, this.s, 0); this.c.sound.fx('click');   // tk! back in its slot
    }
  }

  private finish(): ToyStatus {
    this.phase = 'done';
    const me = this.rt, sandy = this.sandyTime;
    this.bonus = me < sandy;
    this.starBonus = me < sandy * MILE;
    if (!this.bonus && !this.d.casual) {
      // a race is won by beating him: on a flat track you can't, however well you drive
      this.sandy.play('fistpump');
      this.hud = `🏁 ${me.toFixed(1)} s<small>Captain Sandy ${sandy.toFixed(1)} s</small>`;
      this.failMsg = `CAPTAIN SANDY WINS!<small>${sandy.toFixed(1)} s to your ${me.toFixed(1)} s. Shove sand up against the outside of the bends until their flags go green</small>`;
      return 'fail';
    }
    const p = this.car.position;
    this.c.fx.confetti(p.x, p.y + 0.4, p.z, 120);
    this.sandy.play(this.bonus ? 'clap' : 'cheer');
    this.hud = `🏁 ${me.toFixed(1)} s<small>Captain Sandy ${sandy.toFixed(1)} s</small>`;
    this.winMsg = this.bonus
      ? `You beat Captain Sandy! ${me.toFixed(1)} s to his ${sandy.toFixed(1)} s (best lap ${this.best.toFixed(1)} s).`
      : `Captain Sandy wins it, ${sandy.toFixed(1)} s to your ${me.toFixed(1)} s. Bank the bends with sand to take them faster.`;
    return 'win';
  }

  stop() {
    this.phase = 'idle'; this.hud = ''; this.note = null; this.off = 0; this.air = false;
    this.placeStakes();
    this.ghostCar.visible = false;
    this.sandy.pose();
    this.place(this.car, 0.06, 0);
  }

  trace() { return `s=${this.s.toFixed(2)} v=${this.v.toFixed(2)} lap=${this.lap} air=${this.air} off=${this.off > 0} crashes=${this.crashes} t=${this.rt.toFixed(2)} sandy=${this.sandyTime.toFixed(2)}`; }

  /** a report on the track for the balance tools: length, Sandy's lap, the bot's lap, the worst bend and bump */
  report() {
    const P = this.profile(); this.P = P;
    if (!P.closed) return `open track (${this.laid} pieces)`;
    const lim = this.limits(P, false), flat = this.limits(P, true);
    const sandy = this.times(P, this.speeds(P, flat, true, false, SANDY))[P.n], bot = this.times(P, this.speeds(P, lim, false, false, BOT))[P.n];
    let minBend = 9, minCrest = 9, maxSlope = 0;
    for (let i = 0; i < P.n; i++) {
      if (P.k[i]) minBend = Math.min(minBend, lim[i]);
      if (P.ddy[i] < 0) minCrest = Math.min(minCrest, Math.sqrt(G / -P.ddy[i]));
      maxSlope = Math.max(maxSlope, P.dy[i]);
    }
    const per: string[] = [];
    for (let pc = 0; pc < this.pieces.length; pc++) { let m = 9; for (let i = 0; i < P.n; i++) if (P.piece[i] === pc) m = Math.min(m, lim[i]); per.push(this.pieces[pc].kind + m.toFixed(1)); }
    if ((globalThis as { DBG?: boolean }).DBG) console.log('  per piece:', per.join(' '));
    return `len ${P.len.toFixed(1)} · Sandy lap ${sandy.toFixed(2)} · bot lap ${bot.toFixed(2)} · slowest bend ${minBend.toFixed(2)} · lowest crest ${minCrest.toFixed(2)} · steepest ${maxSlope.toFixed(2)}`;
  }
}
