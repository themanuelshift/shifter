// Real-world check: does the sand sim reward dozing technique the way a real site does, and by about as much?
// Each test pushes the same stockpile with the real Dozer, timing the whole cycle (push in 1st, reverse back in
// 3rd), and compares production (sand delivered per minute) against figures from operator guides and
// production handbooks. The game teaches these techniques (the guidebook), so they have to hold.
// usage: npx tsx tools/realism.ts [v]
import * as THREE from 'three';
import { Terrain } from '../src/terrain';
import { Dozer } from '../src/dozer';
import { Truck } from '../src/truck';
import { SkidSteer } from '../src/skid';
import type { Tracked } from '../src/machine';
import { GRID, CELL } from '../src/levels';

const V = process.argv[2] === 'v';
const cam = { fwd: new THREE.Vector2(-1, -1).normalize(), right: new THREE.Vector2(0.7071, -0.7071) };
const IDLE: any = { tank: true, throttle: 0, turn: 0, moveX: 0, moveY: 0, cut: false, raise: false, gearUp: false, gearDown: false };

interface Pass { x: number; z0: number; z1: number; blade?: 'cut' | 'float' }
interface Run { moved: number; time: number; perMin: number; stalls: number }

/** push each pass in 1st (blade down unless it says float), reverse back to its start in 3rd, blade up */
function run(shape: (x: number, z: number) => number, passes: Pass[], counts: (x: number, z: number) => boolean): Run {
  const t = new Terrain(GRID, CELL);
  t.shape(shape);
  for (let i = 0; i < 400; i++) if (t.relax() < 1e-3) break;
  const vol = () => { let s = 0; for (let k = 0; k < t.h.length; k++) if (counts(t.wx(k % GRID), t.wz((k / GRID) | 0))) s += t.h[k]; return s * CELL * CELL; };
  const v0 = vol();
  const d = new Dozer(t);
  let time = 0;
  const tick = (inp: any) => { d.update(1 / 60, inp, cam, false); d.markBlade(t.block); for (let i = 0; i < 3; i++) t.relax(); time += 1 / 60; };
  d.place(passes[0].x, passes[0].z0, 0);
  for (const p of passes) {
    d.pos.x = p.x;   // line up on the lane (lining up isn't what's being measured)
    for (let f = 0; f < 60 * 40 && d.pos.y < p.z1; f++) tick({ ...IDLE, throttle: 1, cut: (p.blade ?? 'cut') === 'cut', gearDown: d.gear > 0 });
    for (let f = 0; f < 60 * 40 && d.pos.y > p.z0; f++) tick({ ...IDLE, throttle: -1, raise: true, gearUp: d.gear < 2 });
    for (let f = 0; f < 20; f++) tick({ ...IDLE, gearDown: d.gear > 0 });   // the shift back down and a moment to settle
  }
  const moved = vol() - v0;
  return { moved, time, perMin: moved / time * 60, stalls: d.stalls };
}

const noise = (x: number, z: number) => 0.01 * Math.sin(x * 3.1 + z * 1.7);
// a stockpile 3 wide, 3 long and 0.3 high, pushed downfield past z = 1
const pile = (x: number, z: number) => 0.45 + noise(x, z) + (Math.abs(x) < 1.5 && z > -4 && z < -1 ? 0.3 : 0);
const past1 = (_x: number, z: number) => z > 1;
const lanes = (xs: number[], reps: number, z1 = 1.6, blade: 'cut' | 'float' = 'cut'): Pass[] => {
  const out: Pass[] = [];
  for (const x of xs) for (let r = 0; r < reps; r++) out.push({ x, z0: -4.6, z1, blade });
  return out;
};
const slot = lanes([-1.05, 0, 1.05], 3);
const open: Pass[] = [];
for (let r = 0; r < 3; r++) for (const x of [-1.0, 0.0, 1.0]) open.push({ x: x + (r - 1) * 0.3, z0: -4.6, z1: 1.6 });

interface Check { name: string; got: number; lo: number; hi: number; why: string }
const checks: Check[] = [];
const ratio = (name: string, a: Run, b: Run, lo: number, hi: number, why: string) => {
  checks.push({ name, got: a.perMin / b.perMin, lo, hi, why });
  if (V) console.log(`  ${name}: ${a.perMin.toFixed(3)}/min (${a.moved.toFixed(3)} in ${a.time.toFixed(0)}s, ${a.stalls} stalls) vs ${b.perMin.toFixed(3)}/min (${b.moved.toFixed(3)} in ${b.time.toFixed(0)}s, ${b.stalls} stalls)`);
};

// 1. slot dozing: Cat: the slot's walls raise blade capacity by up to ~20%
const flatSlot = run(pile, slot, past1), flatOpen = run(pile, open, past1);
ratio('slot dozing vs side by side', flatSlot, flatOpen, 1.08, 1.25, 'Cat: slot walls add up to ~20% blade capacity');

// 2. grade: production correction factors read off handbook charts: about 1.07 at -2%, 1.24 at -10%, and
//    falling on upgrades (roughly 1 - 0.024 per % of grade)
const graded = (g: number) => (x: number, z: number) => pile(x, z) - g * z;   // g > 0: the push goes downhill
const down6 = run(graded(0.06), slot, past1), up6 = run(graded(-0.06), slot, past1), down10 = run(graded(0.10), slot, past1);
ratio('downhill 6% vs flat', down6, flatSlot, 1.08, 1.25, 'chart: ~1.14 at -6%');
ratio('downhill 10% vs flat', down10, flatSlot, 1.14, 1.35, 'chart: ~1.24 at -10%');
ratio('uphill 6% vs flat', up6, flatSlot, 0.75, 0.94, 'chart: ~0.86 at +6%');

// 3. push distance: production falls off as the push gets longer (handbook curves); twice the push, well under
//    the production
const long = run(pile, lanes([-1.05, 0, 1.05], 3, 4.6), (_x, z) => z > 4);
ratio('push 3 further vs short push', long, flatSlot, 0.45, 0.85, 'production curves fall steeply with push distance');

// 4. load the blade by cutting: blade down fills the blade, floating rides over the pile
const hollow = (x: number, z: number) => pile(x, z) - (Math.abs(x) < 1.5 && z > 1 && z < 3 ? 0.2 : 0);
const inHollow = (x: number, z: number) => Math.abs(x) < 1.5 && z > 1 && z < 3;
const cutFill = run(hollow, lanes([-1.05, 0, 1.05], 3, 3.2), inHollow), floatFill = run(hollow, lanes([-1.05, 0, 1.05], 3, 3.2, 'float'), inHollow);
ratio('blade down vs floating (filling)', cutFill, floatFill, 1.4, 4, 'load the blade by cutting, then carry it');

// 5. the haulers and the loader feel the grade too, and more with a load on: a loaded truck crawls up a ramp
//    that an empty one takes in its stride, and rolls down it quicker. (Real haul trucks lose far more on a
//    grade than this, but they're power-limited at speed; these are geared toys at a crawl, so we only check
//    the direction and a sensible size.)
const travel = (make: (t: Terrain) => Tracked, grade: number, loaded: boolean) => {
  const t = new Terrain(GRID, CELL); t.shape((x, z) => 0.45 + grade * z);
  const mc = make(t); mc.place(0, -2, 0);
  if (loaded) { const a = mc as any; if ('cap' in a) a.fill = a.cap; else a.fill = 0.045; }
  let time = 0;
  while (mc.pos.y < 2 && time < 60) { mc.update(1 / 60, { ...IDLE, throttle: 1 }, cam, false, null); time += 1 / 60; }
  return 4 / time;
};
const truck = (t: Terrain) => new Truck(t), skid = (t: Terrain) => new SkidSteer(t);
const speedRatio = (name: string, make: (t: Terrain) => Tracked, grade: number, loaded: boolean, lo: number, hi: number, why: string) =>
  checks.push({ name, got: travel(make, grade, loaded) / travel(make, 0, loaded), lo, hi, why });
speedRatio('loaded truck up 10% vs flat', truck, 0.10, true, 0.75, 0.92, 'grade resistance, worse with a load');
speedRatio('empty truck up 10% vs flat', truck, 0.10, false, 0.85, 0.97, 'an empty truck feels it less');
speedRatio('loaded truck down 10% vs flat', truck, -0.10, true, 1.05, 1.3, 'the slope helps going down');
speedRatio('full skid steer up 10% vs flat', skid, 0.10, true, 0.8, 0.95, 'grade resistance');

let bad = 0;
for (const c of checks) {
  const ok = c.got >= c.lo && c.got <= c.hi;
  if (!ok) bad++;
  console.log(`${ok ? ' ok ' : 'FAIL'}  ${c.name.padEnd(36)} ${c.got.toFixed(2)}×   want ${c.lo}–${c.hi}   (${c.why})`);
}
console.log(bad ? `${bad} of ${checks.length} off the real-world range` : `all ${checks.length} within the real-world range`);
process.exit(bad ? 1 : 0);
