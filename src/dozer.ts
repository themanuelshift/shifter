import * as THREE from 'three';
import { Terrain } from './terrain';
import { Frame } from './input';
import { Tracked, Gear, Cam, upgrades } from './machine';
import { Rock, rockMass } from './rocks';

// "Easy realism": 1st crawls but never stalls; 3rd flies on empty runs but stalls if you shove a pile with it.
interface DozerGear extends Gear { torque: number; spill: number }
export const DOZER_GEARS: DozerGear[] = [
  { name: '1', speed: 0.65, torque: 0.20, climb: 0.85, spill: 0.0, turn: 2.3, desc: 'big torque, slow' },
  { name: '2', speed: 1.5, torque: 0.10, climb: 0.6, spill: 0.1, turn: 2.0, desc: 'balanced' },
  { name: '3', speed: 3.0, torque: 0.045, climb: 0.4, spill: 0.3, turn: 1.7, desc: 'fast, weak, spills' },
];

const WID = 0.7, LEN = 1.0;
const BLADE_F0 = 0.52, BLADE_F1 = 0.68, DEPOSIT_F1 = 0.9, BLADE_W = 0.86;
// The windrow in front of the blade gets this tall (above the cutting edge) before it spills round the ends.
// Calibrated with tools/realism.ts: at 0.34 a long push lost ~70% of its load off the blade ends, which blew up
// every technique (slot dozing +30%, a 6% downhill push 1.6x); at 0.6 they land on the handbook figures.
const PILE_MAX = 0.6;
const ROCK_K = 1.9;   // rock mass → blade resistance (a big rock needs 1st gear)
/** grade resistance: speed lost per unit of slope driving uphill (and gained going down), as on a real site */
const GRADE = 0.8;

export type BladeMode = 'float' | 'cut' | 'raise';

export class Dozer extends Tracked {
  readonly kind = 'dozer';
  title = 'Toy Dozer';
  readonly baseName = 'Dozer';
  readonly icon = '🚜';
  readonly gears = DOZER_GEARS;
  readonly meterLabel = 'LOAD';
  blade: BladeMode = 'float';
  bladeY = 0;
  load = 0;             // ratio of pile resistance to gear torque
  /** sand carried by the blade and sand rolled off its ends, since the game last reset them (the guidebook's
   *  "slot dozing" page watches the ratio) */
  carried = 0; spilled = 0;
  /** shoving a rock this frame */
  pushingRock = false;
  private lug = 0;
  private bladeMesh = new THREE.Group();
  /** blade width, with the shop's wide blade */
  private get bw() { return BLADE_W * upgrades.blade; }

  constructor(t: Terrain) {
    super(t);
    this.footprint = [[0.5, 0.4], [0.5, -0.4], [-0.5, 0.35], [-0.5, -0.35], [0.7, 0.42], [0.7, -0.42], [0, 0.36], [0, -0.36]];
    // visuals come from src/models; the blade pivot sits at the back of the blade, gameplay lifts it
    this.eye.position.set(0, 0.6, 0.07); this.body.add(this.eye);          // defaults; models move these to their cab
    this.eyeLook.position.set(0, 0.25, 1.3); this.body.add(this.eyeLook);
    this.bladeMesh.position.set(0, 0, BLADE_F0 + 0.03);
    this.body.add(this.bladeMesh);
  }

  protected pivots() { return { body: this.body, blade: this.bladeMesh }; }
  protected modelDims() { return { width: WID, length: LEN, bladeW: BLADE_W }; }

  protected onPlace() { this.lug = 0; this.load = 0; }

  update(dt: number, inp: Frame, cam: Cam, swamped: boolean) {
    this.handleGears(inp, swamped);
    const g = this.gears[this.gear];
    this.blade = inp.cut ? 'cut' : inp.raise ? 'raise' : 'float';
    const throttle = this.steer(dt, inp, cam, swamped);

    const bladeOff = this.blade === 'cut' ? -0.09 : this.blade === 'raise' ? 0.2 : 0.0;
    this.bladeY += (bladeOff - this.bladeY) * Math.min(1, dt * 10);
    const bladeBottom = Math.max(0, this.groundY + Math.min(0, this.slope) * 0.25 + this.bladeY);

    // resistance from material piled in front of the blade — and any rocks riding on it
    let pile = 0;
    // a raised blade still catches anything taller than the gap under it
    const pushing = (this.v > 0.01 || throttle > 0) ? this.rocksOnBlade().filter(r => this.blade !== 'raise' || r.r * 1.1 > this.bladeY + 0.05) : [];
    this.pushingRock = pushing.length > 0;
    if (this.v > 0.01 || throttle > 0) pile = this.measurePile(bladeBottom);
    for (const r of pushing) pile += rockMass(r.r) * ROCK_K;
    this.load = pile / g.torque;
    this.meter = this.load / 1.7;
    let factor = 1;
    if (throttle > 0) factor = this.load < 1 ? 1 - 0.35 * this.load : Math.max(0, 0.65 * (1.7 - this.load) / 0.7);
    // uphill is slower and downhill quicker, whichever way you're facing
    if (throttle !== 0) factor *= Math.max(0.3, Math.min(1.6, 1 - GRADE * this.slope * Math.sign(throttle)));
    // shoving a big pile in a high gear lugs the engine until it dies
    if (this.gear > 0 && throttle > 0 && this.load > 1.35) this.lug += dt; else this.lug = Math.max(0, this.lug - dt * 2);
    if (this.lug > 0.7) { this.stall = 1.6; this.lug = 0; this.stalls++; this.v = 0; this.emitAt('stall', this.stackWorld(), 1); }
    if (this.gear === 0 && Math.abs(throttle) > 0.5 && this.load < 0.15) this.emptyRun += dt; else if (this.load > 0.3 || this.gear > 0) this.emptyRun = 0;

    this.hint = this.stall > 0 ? 'STALLED! Too much load for that gear — shift down (Q / LB)'
      : this.load > 1.1 && this.gear > 0 ? 'Engine is lugging — shift down! (Q / LB)'
      : this.emptyRun > 2.5 ? 'Running empty? Shift up for speed (E / RB)' : '';
    this.drive(dt, throttle, factor, () => {
      if (this.v > 0) this.doBlade(bladeBottom, g.spill + Math.max(0, this.load - 1) * 0.3);
    }, (nx, nz, step) => {
      if (step <= 0) return;
      // shove the rocks on the blade along with us; off-centre rocks skate off the blade ends
      const s = Math.sin(this.heading), c = Math.cos(this.heading);
      for (const r of pushing) {
        const dx = r.x - this.pos.x, dz = r.z - this.pos.y;
        let l = dx * c - dz * s;
        const edge = this.bw / 2 - r.r * 0.3;
        const skate = r.r > 0.33 ? 0.2 : r.r > 0.26 ? 0.35 : 0.55;     // heavy rocks barely slide along the blade
        if (Math.abs(l) > edge) l += Math.sign(l) * step * skate;
        const fNow = dx * s + dz * c - step;
        // stay ahead of the blade, but never jump: at most our own step per frame
        const f = Math.max(fNow, Math.min(BLADE_F1 + r.r * 0.85 + 0.03, fNow + step + 0.01));
        const tx = nx + s * f + c * l, tz = nz + c * f - s * l;
        const ox = r.x, oz = r.z;
        if (this.rocks!.move(r, tx, tz)) this.rocks!.roll(r, Math.hypot(tx - ox, tz - oz), s, c);
      }
    });
    this.follow(dt);
    this.poseMesh(dt, 1 + this.load);
    this.bladeMesh.position.y = this.bladeY;
    this.bladeMesh.scale.x = upgrades.blade;
    this.setCtl('blade', this.blade === 'cut' ? 1 : this.blade === 'raise' ? -1 : 0);   // right joystick: forward lowers
  }

  /** rocks touching the front of the blade */
  private rocksOnBlade(): Rock[] {
    if (!this.rocks) return [];
    const s = Math.sin(this.heading), c = Math.cos(this.heading), out: Rock[] = [];
    for (const r of this.rocks.list) {
      if (r.held) continue;
      const dx = r.x - this.pos.x, dz = r.z - this.pos.y;
      const f = dx * s + dz * c, l = dx * c - dz * s;
      if (f - r.r * 0.85 < BLADE_F1 + 0.08 && f > BLADE_F0 && Math.abs(l) < this.bw / 2 + r.r * 0.4) out.push(r);
    }
    return out;
  }

  /** Cells the blade physically occupies: sand can't slump through it. */
  markBlade(mask: Uint8Array) {
    mask.fill(0);
    if (this.blade === 'raise') return;
    this.forCells(BLADE_F0 - 0.04, BLADE_F1, -this.bw / 2, this.bw / 2, k => { mask[k] = 1; });
  }

  private measurePile(bottom: number) {
    let s = 0;
    this.forCells(BLADE_F0, DEPOSIT_F1 + 0.15, -this.bw / 2, this.bw / 2, k => { s += Math.max(0, this.t.h[k] - bottom); });
    return s * this.t.cell * this.t.cell;
  }

  private doBlade(bottom: number, spill: number) {
    const h = this.t.h;
    const ahead: number[] = [], sides: number[] = [];
    this.forCells(BLADE_F1, DEPOSIT_F1, -this.bw / 2, this.bw / 2, k => ahead.push(k));
    if (!ahead.length) return; // blade against a wall: nothing moves
    let carry = 0;
    this.forCells(BLADE_F0, BLADE_F1, -this.bw / 2, this.bw / 2, k => {
      const ex = h[k] - bottom;
      if (ex > 0) { h[k] -= ex; carry += ex; }
    });
    // with the blade down, sand that slumps in under the tracks gets crowded into the blade pile
    // instead of lifting the machine — so a dozer with its blade down pushes through, not over.
    if (this.blade !== 'raise') {
      const lim = this.groundY + 0.035;
      this.forCells(-0.45, BLADE_F0 - 0.04, -WID / 2, WID / 2, k => {
        const ex = h[k] - lim;
        if (ex > 0) { h[k] -= ex; carry += ex; }
      });
    }
    if (carry <= 0) return;
    const lip = this.local(0.72, (Math.random() - 0.5) * this.bw);
    this.emitAt('cut', { x: lip.x, y: bottom + 0.12, z: lip.z }, carry);
    this.forCells(BLADE_F0 - 0.1, BLADE_F1 + 0.05, -this.bw / 2 - 0.2, -this.bw / 2, k => sides.push(k));
    this.forCells(BLADE_F0 - 0.1, BLADE_F1 + 0.05, this.bw / 2, this.bw / 2 + 0.2, k => sides.push(k));
    // The pile in front of the blade can only get so tall before it rolls off the ends.
    // Pour into the cells ahead up to that height, overflow round the blade ends, and whatever
    // still won't fit stays on the blade — which shows up as load and stalls you against a wall.
    let tallest = 0;
    for (const k of ahead) tallest = Math.max(tallest, h[k]);
    const top = Math.max(bottom + PILE_MAX, tallest);
    const sp = sides.length ? Math.min(0.6, spill) : 0;
    let rest = pour(h, ahead, carry * (1 - sp), top);
    const offEnds = carry * sp + rest;
    rest = pour(h, sides, offEnds, top + 0.05);
    this.carried += carry; this.spilled += offEnds - rest;
    if (rest > 1e-6) {
      const strip: number[] = [];
      this.forCells(BLADE_F0, BLADE_F1, -this.bw / 2, this.bw / 2, k => strip.push(k));
      if (strip.length) for (const k of strip) h[k] += rest / strip.length;
      else for (const k of ahead) h[k] += rest / ahead.length;
    }
  }
}

/** fill cells toward a ceiling, evenly by available room; returns what didn't fit */
function pour(h: Float32Array, cells: number[], amt: number, ceiling: number) {
  if (amt <= 0 || !cells.length) return amt;
  let room = 0;
  for (const k of cells) room += Math.max(0, ceiling - h[k]);
  if (room <= 1e-6) return amt;
  const f = Math.min(1, amt / room);
  for (const k of cells) h[k] += Math.max(0, ceiling - h[k]) * f;
  return amt - room * f;
}
