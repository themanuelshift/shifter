import { Terrain } from './terrain';
import type { TierId } from './themes';
import { STAGES, type StageId } from './career';
import type { Rule } from './rules';
import { slotPuzzles } from './puzzles';
import type { Flood } from './water';
import type { ToyDef } from './toys';

export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Wall extends Rect { h: number; kind: 'stick' | 'frame' | 'castle' | 'bucket' }
export interface Goal extends Rect { type: 'fill' | 'clear' | 'rocks'; target: number; label: string }

/** a timed boss job: water arrives and the work has to hold it back (see water.ts) */
export interface Boss {
  /** seconds until the water comes */
  warning: number;
  /** seconds the defences must hold once it does */
  hold: number;
  /** where the water comes from and where it can drain away */
  flood: Flood;
  /** what has to stay dry */
  protect: (Rect & { label: string })[];
  /** share of a protected area that can get wet before it counts as flooded */
  tolerance?: number;
}

export interface Level {
  id: string;
  /** a "let's see!" job: shape the sand, then a toy plays out on it (a marble, a train, a water-balloon fight…) */
  toy?: ToyDef;
  /** Free Play: no goal and no clock, every tool at once, and the sandbox remembers what you built */
  free?: boolean;
  /** which chapter of the toy box it's in (default 1) */
  chapter?: number;
  title: string;
  blurb: string;
  tier: TierId;
  needXp: number;
  par: number; // seconds
  spawn: { x: number; z: number; heading: number };
  walls: Wall[];
  goals: Goal[];
  build: (t: Terrain) => void;
  machine?: 'dozer' | 'excavator';
  /** several machines on one job (Tab switches); overrides machine/spawn */
  crew?: { kind: 'dozer' | 'excavator' | 'truck' | 'wagon' | 'skid'; x: number; z: number; heading: number }[];
  /** boulders: [x, z, radius] */
  rocks?: [number, number, number][];
  /** popsicle sticks you can plant as retaining walls */
  sticks?: number;
  /** the stick count is the puzzle: the shop's extra walls don't apply */
  exactSticks?: boolean;
  /** career stage this job belongs to (sets the pay, and where it sits in the menu) */
  stage?: StageId;
  /** base pay in dollars before the stage's scale and the star bonus */
  pay?: number;
  /** the tier's end-of-stage timed challenge */
  boss?: Boss;
  /** buried toys revealed by digging */
  props?: { kind: 'dino'; x: number; z: number; heading: number }[];
  /** puzzle rules: keep-off zones, borrow pits, park-here spots (see rules.ts) */
  rules?: Rule[];
}

export const GRID = 128, CELL = 0.1;
const HALF = ((GRID - 1) * CELL) / 2; // 6.35

const frame = (): Wall[] => {
  const w = 0.25, h = 0.9;
  return [
    { x0: -HALF - 1, z0: -HALF - 1, x1: HALF + 1, z1: -HALF + w, h, kind: 'frame' },
    { x0: -HALF - 1, z0: HALF - w, x1: HALF + 1, z1: HALF + 1, h, kind: 'frame' },
    { x0: -HALF - 1, z0: -HALF - 1, x1: -HALF + w, z1: HALF + 1, h, kind: 'frame' },
    { x0: HALF - w, z0: -HALF - 1, x1: HALF + 1, z1: HALF + 1, h, kind: 'frame' },
  ];
};

const mound = (x: number, z: number, cx: number, cz: number, r: number, hgt: number) => {
  const d = Math.hypot(x - cx, z - cz) / r;
  return d < 1 ? hgt * (1 - d * d) : 0;
};
/** a toy jump across a track running in -x: a gentle ramp up from x0 to its lip at x1 (hgt tall), then a drop
 *  as steep as sand will stand; rz wide either side of cz, with soft ends */
const kicker = (x: number, z: number, x0: number, x1: number, cz: number, rz: number, hgt: number) => {
  const w = Math.abs(z - cz) / rz;
  if (w >= 1) return 0;
  const side = w < 0.6 ? 1 : (1 + Math.cos(Math.PI * (w - 0.6) / 0.4)) / 2;
  const up = x <= x0 && x >= x1 ? hgt * (x0 - x) / (x0 - x1) : 0, down = x < x1 ? Math.max(0, hgt - (x1 - x) * 0.6) : 0;
  return side * Math.max(up, down);
};
const noise = (x: number, z: number) =>
  0.02 * Math.sin(x * 3.1 + z * 1.7) + 0.015 * Math.sin(x * 7.3 - z * 5.1) + 0.01 * Math.cos(z * 11.0);

// Chapter 1 runs from easy to hard, by what the bot needs (tools/plans): the guided first push (with coaching,
// see coach.ts), a ramp for the monster truck (60s), a wall for the soldiers (73s), a drain for the pool (26s, but
// you have to see it), a long gentle ramp (123s), a precision-graded train bed (267s), cut-and-fill for the delivery
// truck (190s), and the soapbox derby down the mountain.
export const LEVELS: Level[] = [
  {
    id: 'firstpush',
    title: 'First Push',
    blurb: "Your very own toy dozer! Your toy car wants to drive across the sandbox, but little brother dug a ditch right across its road. Push the sand pile into the ditch, back out of the way, then press G and watch it go.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 90,
    spawn: { x: 0, z: -3.4, heading: 0 },
    walls: frame(),
    // the ditch where the car crosses: tinted orange till it's filled, and the car bogs down in any of it that isn't
    goals: [{ type: 'fill', x0: -0.4, z0: -0.4, x1: 0.4, z1: 0.4, target: 0.37, label: 'Fill the ditch' }],
    toy: { kind: 'truck', start: [-2.8, 0], heading: Math.PI / 2, speed: 1.6, motor: true, finish: { x0: 3.8, z0: -2.6, x1: 5.6, z1: 2.6 }, path: true,
      pit: { x0: -0.35, z0: -0.25, x1: 0.35, z1: 0.25, floor: 0.33 },
      text: { goal: '🚗 Fill the ditch so the toy car can drive across', brief: ['🚗 Fill the ditch in the toy car\'s road with the sand pile', 'Then back the dozer out of the way and press G'],
        win: 'Vroom! Right across.', stuck: 'STUCK IN THE DITCH!<small>Push in more sand, then G again</small>' } },
    build: t => t.shape((x, z) => {
      let h = 0.45 + noise(x, z) * 0.3;
      // the ditch: across the car's road, a blade's width wide
      const across = Math.max(0, 1 - Math.abs(x) / 0.45), along = Math.min(1, Math.max(0, (0.75 - Math.abs(z)) / 0.25));
      h -= 0.25 * Math.min(1, across * 1.8) * along;
      // the pile, lined up with the ditch, between it and the dozer
      return h + mound(x, z, 0, -1.75, 0.8, 0.45);
    }),
  },
  {
    id: 'truckjump',
    title: 'Monster Truck Jump',
    blurb: "Your pull-back monster truck wants to jump the river. Wound up, it just goes straight. Build it a launch ramp right up to the riverbank and somewhere to land on the far side, then press G and let it rip.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 120, sticks: 2,
    spawn: { x: -2.4, z: 1.8, heading: Math.PI / 2 },
    walls: frame(), goals: [],
    toy: { kind: 'truck', start: [-4.9, 0], heading: Math.PI / 2, speed: 6,
      river: { x0: 0.4, z0: -6.4, x1: 1.6, z1: 6.4 }, finish: { x0: 3.4, z0: -1.4, x1: 5.4, z1: 1.4 } },
    build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.6 + mound(x, z, -1.9, 2.6, 1.5, 0.55) + mound(x, z, -1.9, -2.6, 1.4, 0.5) + mound(x, z, 3.0, -2.8, 1.3, 0.45)),
  },
  {
    id: 'siege',
    title: 'Sandcastle Siege',
    blurb: "Big sister's coming with water balloons, and your toy soldiers are standing right at the bottom of the slope. Build them a fort before she throws: walls tall and thick enough that the water can't pour over, or a moat to lead it away.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 150, sticks: 3,
    spawn: { x: -1.4, z: -0.4, heading: Math.PI / 2 },
    walls: frame(), goals: [],
    toy: { kind: 'siege', soldiers: [[1.6, 1.8], [2.5, 1.4], [2.1, 2.6]], from: [2.0, -8.0],
      balloons: [{ x: 2.0, z: -0.4, t: 0.5, vol: 0.12 }, { x: 1.0, z: 0.2, t: 1.6, vol: 0.12 }, { x: 3.0, z: 0.0, t: 2.7, vol: 0.12 },
        { x: 2.2, z: -1.3, t: 3.8, vol: 0.12 }, { x: 1.4, z: -0.6, t: 4.9, vol: 0.12 }, { x: 3.4, z: 0.4, t: 6.0, vol: 0.12 }] },
    build: t => t.shape((x, z) => 0.52 - 0.035 * z + noise(x, z) * 0.5 + mound(x, z, -1.6, -1.8, 1.6, 0.5) + mound(x, z, 4.3, 3.8, 1.2, 0.4) - mound(x, z, 2.1, 2.0, 1.3, 0.08)),
  },
  {
    // (was 'pool', which the grown-up Dig the Pool also used: see the save migration in progress.ts)
    id: 'poolparty',
    title: "Dolls' Pool Party",
    blurb: "The dolls want a swim! The hose fills their pool, but it gives more water than the pool holds, and the spare runs straight for the picnic blanket. Give the spare water a way down the drain, and keep the sandwiches dry.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 150,
    spawn: { x: -3.2, z: -2.2, heading: Math.PI / 2 },
    walls: frame(), goals: [],
    toy: { kind: 'pool', pool: [-1.0, 0.4], poolR: 0.9, depth: 0.12, hose: [-2.5, 0.4], rate: 0.06, seconds: 10,
      picnic: { x0: 1.5, z0: -0.1, x1: 2.7, z1: 0.9 }, dolls: [[-1.0, -0.8], [0.25, 1.0], [-2.1, 1.4]], drain: { x0: -1.5, z0: 3.0, x1: -0.5, z1: 3.6 } },
    build: t => t.shape((x, z) => 0.5 - 0.03 * x + noise(x, z) * 0.4 - mound(x, z, -1.0, 0.4, 0.95, 0.26) + mound(x, z, -3.4, -3.0, 1.4, 0.45) + mound(x, z, 3.6, 3.4, 1.3, 0.4)),
  },
  {
    id: 'climb',
    title: 'The Big Climb',
    blurb: "Captain Sandy has to plant his flag on top of the big stone. He can only scramble up gentle slopes and little steps, and sand piles up too steep all by itself. Build him a long, gentle ramp, then G and watch him go.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 150,
    spawn: { x: -1.2, z: 0.4, heading: Math.PI / 2 },
    walls: frame(), goals: [],
    toy: { kind: 'climb', start: [-3.6, 3.6], tower: { x0: 1.6, z0: 0.6, x1: 2.6, z1: 1.6, top: 0.88 }, maxSlope: 0.45, maxStep: 0.12 },
    build: t => t.shape((x, z) => 0.4 + noise(x, z) * 0.6 + mound(x, z, -0.2, 2.8, 1.5, 0.7) + mound(x, z, 3.9, -1.8, 1.4, 0.6) + mound(x, z, -2.6, -2.2, 1.4, 0.5)),
  },
  {
    id: 'train',
    title: 'Toy Train',
    blurb: "The toy train runs from one tunnel to the other, right over a lump and a dip. Grade it a smooth, level bed: cut the hump down, fill the hole, nothing too steep. Then G and all aboard.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 320,
    spawn: { x: 0, z: 2.2, heading: Math.PI },
    walls: frame(), goals: [],
    toy: { kind: 'train', from: [-5.7, -1.0], to: [5.7, -1.0], bedFrom: 0.5, bedTo: 0.5, maxGrade: 0.18, maxKink: 0.24 },
    build: t => t.shape((x, z) => 0.47 + noise(x, z) * 0.5 + mound(x, z, -1.6, -1.0, 1.4, 0.42) - mound(x, z, 2.4, -1.0, 1.0, 0.28) + mound(x, z, 0.4, 2.8, 1.4, 0.35)),
  },
  {
    id: 'delivery',
    title: 'Delivery Day',
    blurb: "The toy dump truck has a load for the sandcastle building site up on the wooden platform, and a great big dune is in the way. It can't climb anything steep, and it tips if it leans too far sideways. Cut it a road through the dune and build a gentle ramp up to the platform, then G: it drives itself.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 230,
    spawn: { x: -1.0, z: 2.8, heading: Math.PI },
    walls: frame(), goals: [],
    toy: { kind: 'delivery', start: [-4.4, 4.3], site: { x0: 2.6, z0: -4.8, x1: 4.6, z1: -2.8, top: 0.88 }, maxGrade: 0.3, maxTilt: 0.25, maxStep: 0.08 },
    build: t => t.shape((x, z) => 0.46 + noise(x, z) * 0.4 + 0.55 * Math.max(0, 1 - ((z - 0.6) / 1.1) ** 2)),
  },
  {
    // (replaced Marble Mountain: a marble came off the mountain too fast for any sand track to steer, so even a
    // perfect bot only made it on one exact line. A soapbox car keeps to a dug groove, and here the sandbox falls
    // away toward the finish, so it's a matter of steering it round the castle, not fighting the slope.)
    id: 'derby',
    title: 'Soapbox Derby',
    blurb: "Captain Sandy's soapbox racer is waiting at the top of Sand Mountain. No engine, no brakes: let go and it rolls, straight down whatever you've dug for it, and the castle is right in the way of the garage at the bottom. Dig it a track down the mountain and round the castle (deep and wide enough to keep it in on the bend), then G and off he goes.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 165, sticks: 3,
    spawn: { x: -1.4, z: -1.0, heading: Math.PI * 0.75 },
    walls: [...frame(), { x0: -0.3, z0: -0.2, x1: 0.9, z1: 1.0, h: 1.0, kind: 'castle' }],
    goals: [],
    toy: { kind: 'truck', look: 'soapbox', start: [-3.7, -3.5], heading: Math.atan2(7.4, 7.1), speed: 0.4,
      finish: { x0: 3.0, z0: 2.7, x1: 4.4, z1: 4.5 }, garage: true,
      text: { goal: "🏁 Get Captain Sandy's soapbox racer round the castle and into the garage",
        brief: ['🏁 The soapbox racer rolls down the mountain by itself: it has to roll into the garage', 'It goes where the ground takes it. Dig it a track, and make the bend deep and wide enough to keep it in'],
        win: 'Captain Sandy wins the derby!', slow: 'UH OH!<small>It ran out of go. Keep the track running downhill all the way</small>' } },
    build: t => t.shape((x, z) => 0.5 - 0.02 * x + noise(x, z) * 0.7
      + mound(x, z, -3.7, -3.5, 2.5, 1.0) + mound(x, z, 3.0, -2.6, 1.3, 0.35) + mound(x, z, -2.4, 3.0, 1.2, 0.3)),
  },
  {
    id: 'deepend', chapter: 2,
    title: 'The Deep End',
    blurb: "The dolls' garden has a fence round it now, and their pool is only a puddle. When the hose comes on, all that water has to fit in the pool or it'll swamp their tea party. The dozer can't get in, but the toy digger can reach over: dig the pool deep (dump the sand outside), then G.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 180,
    machine: 'excavator',
    spawn: { x: -3.2, z: 2.6, heading: Math.PI * 0.75 },
    crew: [{ kind: 'excavator', x: -3.2, z: 2.6, heading: Math.PI * 0.75 }],
    walls: [...frame(),
      { x0: -2.3, z0: -0.9, x1: 0.3, z1: -0.8, h: 0.7, kind: 'stick' }, { x0: -2.3, z0: 1.6, x1: 0.3, z1: 1.7, h: 0.7, kind: 'stick' },
      { x0: -2.3, z0: -0.9, x1: -2.2, z1: 1.7, h: 0.7, kind: 'stick' }, { x0: 0.2, z0: -0.9, x1: 0.3, z1: 1.7, h: 0.7, kind: 'stick' }],
    goals: [],
    toy: { kind: 'pool', pool: [-1.15, 0.55], poolR: 0.7, depth: 0.2, hose: [-3.0, 0.55], rate: 0.03, seconds: 10,
      picnic: { x0: -0.6, z0: -0.6, x1: 0.05, z1: 0.0 }, dolls: [[-1.9, -0.5], [-0.3, 1.35], [-1.9, 1.35]] },
    build: t => t.shape((x, z) => 0.48 - 0.02 * x + noise(x, z) * 0.3 - mound(x, z, -1.15, 0.55, 0.75, 0.08) + mound(x, z, 2.6, 2.6, 1.6, 0.4)),
  },
  {
    id: 'moat', chapter: 2,
    title: 'Moat and Wall',
    blurb: "Big sister's back with more water balloons, and this time all you've got is the digger. Dig a trench across the slope above the soldiers and pile what you dig into a wall on their side of it, so the water has nowhere to go but round them.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 180,
    machine: 'excavator',
    spawn: { x: -3.2, z: 0.4, heading: Math.PI / 2 },
    crew: [{ kind: 'excavator', x: -3.2, z: 0.4, heading: Math.PI / 2 }],
    walls: frame(), goals: [],
    toy: { kind: 'siege', soldiers: [[1.4, 3.0], [2.2, 2.6], [1.8, 3.6]], from: [1.8, -8.0],
      balloons: [{ x: 1.8, z: -0.4, t: 0.5, vol: 0.12 }, { x: 0.8, z: 0.0, t: 1.6, vol: 0.12 }, { x: 2.8, z: -0.2, t: 2.7, vol: 0.12 },
        { x: 2.0, z: -1.4, t: 3.8, vol: 0.12 }, { x: 1.0, z: -1.0, t: 4.9, vol: 0.12 }, { x: 3.0, z: 0.6, t: 6.0, vol: 0.12 }] },
    build: t => t.shape((x, z) => 0.55 - 0.035 * z + noise(x, z) * 0.5),
  },
  {
    id: 'veggies', chapter: 2,
    title: 'Water the Veggies',
    blurb: "Dad's tomato patch is way over the other side of a sandy hump from the tap, and left alone the hose water just runs downhill into the dolls' tea party. Dig a ditch from the hose right through the hump to the veg patch with the digger, then G and turn the tap on.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 230,
    machine: 'excavator',
    spawn: { x: -3.4, z: -3.0, heading: Math.PI / 2 },
    crew: [{ kind: 'excavator', x: -3.4, z: -3.0, heading: Math.PI / 2 }],
    walls: frame(), goals: [],
    toy: { kind: 'pool', pool: [1.5, -1.3], poolR: 0.6, depth: 0.05, hose: [-3.8, -1.0], source: [-3.3, -1.0], rate: 0.035, seconds: 12,
      picnic: { x0: -2.6, z0: 1.0, x1: -1.4, z1: 1.9 }, dolls: [[-3.0, 1.9], [-1.0, 1.8]], jump: false,
      text: { goal: '🍅 Water the veg patch, keep the tea party dry', brief: ['🍅 Get the hose water over the hump to the vegetable patch', "Left alone it runs downhill into the dolls' tea party. Dig it a ditch"], win: 'The tomatoes are watered!', shallow: 'THIRSTY TOMATOES!', soaked: 'OH NO, THE TEA PARTY!<small>The water ran downhill onto the blanket. Dig it a ditch to the veg patch</small>' } },
    build: t => t.shape((x, z) => 0.5 - 0.02 * x - 0.03 * z + noise(x, z) * 0.35 + mound(x, z, -0.9, -1.2, 1.2, 0.18) - mound(x, z, 1.5, -1.3, 0.65, 0.06)),
  },
  // ---------- chapter 3: Race Day (a slot-car track you lay on the sand, and race) ----------
  {
    id: 'oval', chapter: 3,
    title: 'The Oval',
    blurb: "Captain Sandy got a slot-car set! Lay the track in a loop on the sand (F gets the pieces out), over the jump, and join it back up to the start. Then G and race it: W to go, S to brake. Sandy set his lap time on a flat table, so to beat him you'll want the bends banked up with sand under their outside edge (and watch that jump!).",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 200,
    spawn: { x: -1.2, z: 2.7, heading: Math.PI / 2 },
    walls: frame(), goals: [],
    toy: { kind: 'race', start: [-2.4, 1.2], dir: 1, kit: { straight: 5, curve: 4 }, stakes: 'SLLSSLL',
      gates: [{ x: -1.2, z: -1.2, label: 'over the jump' }],
      text: { goal: '🏁 Lay the track over the jump and back to the start, then race it',
        brief: ['🏁 Lay the slot-car track piece by piece: over the jump and back round to the start', 'Then race Captain Sandy: you have to beat him. Heap sand against the outside of each bend until its flag goes green, and mind the jump'] } },
    build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.3 + kicker(x, z, 0.2, -1.2, -1.2, 0.9, 0.3) + mound(x, z, 2.9, 0, 1.1, 0.4) + mound(x, z, -5.0, 0.2, 1.0, 0.35)),
  },
  {
    id: 'castlerun', chapter: 3,
    title: 'Round the Castle',
    blurb: "This time the track has to go all the way round the sandcastle, and the castle sits on a big dune that runs right across the sandbox. The little car can't climb anything that steep. Cut it a road through the dune on both sides (push the sand you cut out to the bends, to bank them), lay the loop, and race.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 260,
    spawn: { x: -2.7, z: 0.2, heading: 0 },
    walls: [...frame(), { x0: -1.1, z0: -0.5, x1: -0.1, z1: 0.5, h: 2.6, kind: 'castle' }],
    goals: [],
    toy: { kind: 'race', start: [-3.6, -1.2], dir: 0, kit: { straight: 9, curve: 4 }, stakes: 'SLSSSLSSLSSSL',
      around: [{ x: -0.6, z: 0, label: 'round the castle' }],
      text: { goal: '🏁 Lay the track all the way round the castle, then race it',
        brief: ["🏁 Lay the track all the way round the castle and back to the start", "The car can't climb the dune: cut it a gentle road through, then race Captain Sandy"] } },
    build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.3 + (Math.abs(x + 0.6) < 1.4 ? 1.05 * (1 + Math.cos(Math.PI * (x + 0.6) / 1.4)) / 2 : 0)),
  },
  {
    id: 'riverrun', chapter: 3,
    title: 'River Run',
    blurb: "The track has to go all the way round the duck pond, and the stream that runs into it. There's one toy bridge in the box, and it stands up on legs so the boats can get under: the little car can't hop up onto it. Build sand ramps up to both ends of the bridge, lay the loop over it, and race.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 360,
    spawn: { x: -3.0, z: 2.4, heading: Math.PI / 2 },
    walls: frame(), goals: [],
    toy: { kind: 'race', start: [-3.6, -1.2], dir: 0, kit: { straight: 9, curve: 4, bridge: 1 }, stakes: 'SLSBSLSSLSSSL',
      fill: [{ a: [-2.6, 2.4, 0.46], b: [-1.25, 2.4, 0.72] }, { a: [0.05, 2.4, 0.72], b: [1.3, 2.4, 0.46] }],
      river: { x0: -1.05, z0: 0.9, x1: -0.15, z1: 6.4, deck: 0.75 }, pond: { x0: -1.3, z0: -0.5, x1: 0.1, z1: 0.9 },
      around: [{ x: -0.6, z: 0.2, label: 'round the duck pond' }],
      text: { goal: '🏁 Lay the track round the duck pond, over the bridge, then race it',
        brief: ['🏁 Lay the track round the duck pond and back to the start: the bridge takes it over the stream', "The bridge is up on legs: build sand ramps up to both its ends, then race Captain Sandy"] } },
    build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.3 + mound(x, z, -2.6, 4.2, 1.2, 0.45) + mound(x, z, 1.4, 4.2, 1.2, 0.45)),
  },
  {
    id: 'grandprix', chapter: 3,
    title: 'Grand Prix',
    blurb: "The big one: a figure-eight, round the sandcastle one way and round the duck pond the other, crossing over itself on the toy bridge in the middle. The bridge stands up on its legs with the road running underneath, so build sand ramps up to both its ends (the wooden walls at each end hold the sand back off the road below). Then bank the six bends and race Captain Sandy.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 420,
    spawn: { x: 2.4, z: 2.4, heading: Math.PI * 1.25 },
    walls: [...frame(), { x0: 1.35, z0: -2.25, x1: 2.25, z1: -1.35, h: 1.3, kind: 'castle' }],
    goals: [],
    toy: { kind: 'race', start: [1.2, 0], dir: 1, kit: { straight: 9, curve: 6, half: 4, bridge: 1 }, deck: 0.74, figure8: true, stakes: 'LSLSLSHSHSRSRSRSHBH',
      fill: [{ a: [-2.3, 0, 0.46], b: [-0.62, 0, 0.7] }, { a: [0.62, 0, 0.7], b: [2.3, 0, 0.46] }],
      pond: { x0: -2.5, z0: 1.1, x1: -1.1, z1: 2.5 },
      around: [{ x: 1.8, z: -1.8, label: 'round the sandcastle' }, { x: -1.8, z: 1.8, label: 'round the duck pond' }],
      text: { goal: '🏁 A figure-eight round the castle and the pond, over the bridge, then race it',
        brief: ['🏁 Lay a figure-eight: round the sandcastle one way, round the duck pond the other, crossing over itself on the bridge', 'Half straights line the crossing up. Build sand ramps up to both ends of the bridge, bank the bends, and race Captain Sandy'] } },
    build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.3 + mound(x, z, -2.3, -0.75, 1.0, 0.5) + mound(x, z, 2.3, 0.75, 1.0, 0.5) + mound(x, z, 4.8, -0.6, 1.0, 0.35) + mound(x, z, -4.8, 0.6, 1.0, 0.35)),
  },
  // ---------- the end of the toy box: Free Play ----------
  {
    id: 'freeplay', chapter: 4, free: true,
    title: 'Free Play',
    blurb: "The whole sandbox, no job and no clock. The dozer and the toy digger (Tab swaps), as much track and as many popsicle sticks as you want, and every toy off your shelf to set out. Build anything, lay a loop of track, and G races it against Captain Sandy. The sandbox remembers what you built.",
    tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 0, sticks: 40, exactSticks: true,
    spawn: { x: -1.2, z: 0.6, heading: Math.PI / 2 },
    crew: [{ kind: 'dozer', x: -1.2, z: 0.6, heading: Math.PI / 2 }, { kind: 'excavator', x: -3.4, z: -2.6, heading: Math.PI / 4 }],
    walls: frame(), goals: [],
    toy: { kind: 'race', start: [-1.2, 3.6], dir: 1, kit: { straight: 99, curve: 99 }, casual: true,
      text: { goal: '🌟 Free Play: build anything. Lay a loop of track and G races it',
        brief: ['🌟 No goal and no clock: shape the sand however you like', '<kbd>F</kbd> gets your build tools out: track, popsicle sticks, and the toys off your shelf. Lay a loop, then <kbd>G</kbd> to race it'] } },
    build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.4 + mound(x, z, 2.6, -2.4, 1.8, 0.7) + mound(x, z, -3.6, -3.2, 1.1, 0.35) + mound(x, z, 3.8, 2.2, 1.0, 0.3)),
  },
  {
    id: 'road',
    stage: 'play', pay: 0,
    title: 'Make a Road',
    blurb: "Little brother dug a ditch right across the toy car road. Push the big pile in and bridge it.",
    tier: 'Sandbox',
    needXp: 0,
    par: 75,
    spawn: { x: -4.6, z: 1.4, heading: Math.PI / 2 },
    walls: frame(),
    goals: [{ type: 'fill', x0: -0.5, z0: -1.1, x1: 0.5, z1: 1.1, target: 0.42, label: 'Fill the ditch' }],
    build: t =>
      t.shape((x, z) => {
        let h = 0.45 + noise(x, z);
        if (Math.abs(x) < 0.7) h = 0.12 + Math.abs(x) * 0.25 + noise(x, z) * 0.5;
        h += mound(x, z, -2.6, -0.4, 1.6, 0.9);
        return h;
      }),
  },
  {
    id: 'pool',
    stage: 'allowance', pay: 5,
    title: 'Dig the Pool',
    blurb: "The action figures want a swimming pool. Dig it out — but that sand mountain will cave in where the popsicle-stick wall ends. You've got 2 spare sticks — plant them first (F).",
    tier: 'Sandbox',
    needXp: 40,
    par: 65,
    sticks: 2,
    spawn: { x: -4, z: 3.5, heading: Math.PI / 2 },
    walls: [...frame(), { x0: -1.2, z0: -1.75, x1: 1.6, z1: -1.6, h: 1.1, kind: 'stick' }],
    goals: [{ type: 'clear', x0: 0.5, z0: -0.55, x1: 2.0, z1: 0.15, target: 0.35, label: 'Dig the pool' }],
    build: t =>
      t.shape((x, z) => {
        let h = 0.45 + noise(x, z);
        h += mound(x, z, 1.0, -3.4, 2.6, 1.5) * (z < -1.6 ? 1 : 0.15);
        return h;
      }),
  },
  {
    id: 'pebbles',
    stage: 'play', pay: 0,
    title: 'Pebble Patrol',
    blurb: 'Somebody dumped rocks all over the race track. Shove them off with the blade — the big ones only budge in 1st gear.',
    tier: 'Sandbox',
    needXp: 60,
    par: 55,
    spawn: { x: -4.2, z: 0.2, heading: Math.PI / 2 },
    walls: frame(),
    rocks: [[-1.4, 0.35, 0.4], [0.7, -0.45, 0.38], [1.7, 0.55, 0.28], [-0.3, 0.75, 0.22], [0.4, 0.15, 0.3], [-0.9, -0.6, 0.26]],
    goals: [{ type: 'rocks', x0: -2.3, z0: -1.1, x1: 2.6, z1: 1.3, target: 0.46, label: 'Clear the race track' }],
    build: t => t.shape((x, z) => 0.45 + noise(x, z) * (Math.abs(z - 0.1) < 1.2 && Math.abs(x) < 2.5 ? 0.3 : 1)),
  },
  {
    id: 'dino',
    stage: 'allowance', pay: 5,
    title: 'Dino Dig',
    blurb: "Somebody buried the T-rex. Dig straight down and find it — a dozer can't dig this deep. Watch the hole walls slide in — sticks can shore them up.",
    tier: 'Sandbox',
    needXp: 80,
    par: 160,
    sticks: 3,
    machine: 'excavator',
    spawn: { x: -1.2, z: 1.6, heading: Math.PI * 0.75 },
    walls: frame(),
    goals: [{ type: 'clear', x0: 0.55, z0: -0.45, x1: 1.45, z1: 0.45, target: 0.12, label: 'Dig down to the dino' }],
    props: [{ kind: 'dino', x: 1.0, z: 0.0, heading: 0.6 }],
    build: t =>
      t.shape((x, z) => 0.48 + noise(x, z) + mound(x, z, 1.0, 0.0, 1.2, 0.12)),
  },
  {
    id: 'castle',
    stage: 'allowance', pay: 8,
    title: 'Moat Patrol',
    blurb: 'Build a berm in front of the sandcastle before the bucket brigade arrives. Keep the moat dug out too.',
    tier: 'Sandbox',
    needXp: 100,
    par: 270,
    sticks: 2,
    spawn: { x: -4.5, z: -4, heading: Math.PI / 4 },
    walls: [...frame(), { x0: 1.6, z0: 1.6, x1: 2.6, z1: 2.6, h: 1.0, kind: 'castle' },
      { x0: -4.4, z0: 3.6, x1: -3.6, z1: 4.4, h: 0.7, kind: 'bucket' }],
    goals: [
      { type: 'fill', x0: 0.2, z0: -0.4, x1: 3.6, z1: 0.2, target: 0.64, label: 'Build the berm' },
      { type: 'clear', x0: 1.0, z0: 1.0, x1: 3.2, z1: 1.4, target: 0.28, label: 'Dig the moat' },
    ],
    build: t =>
      t.shape((x, z) => {
        let h = 0.4 + noise(x, z);
        h += mound(x, z, -2.2, 1.4, 1.8, 0.8);
        h += mound(x, z, 3.2, -2.4, 1.6, 0.7);
        return h;
      }),
  },
  {
    id: 'court',
    stage: 'allowance', pay: 6,
    title: 'Castle Courtyard',
    blurb: "The fort's courtyard is a sunken mess. Lift sand over the popsicle-stick walls and fill it up level.",
    tier: 'Sandbox',
    needXp: 140,
    par: 105,
    machine: 'excavator',
    spawn: { x: -2.0, z: -1.6, heading: Math.PI * 0.5 },
    walls: [...frame(),
      { x0: -0.75, z0: -0.75, x1: 0.75, z1: -0.65, h: 0.75, kind: 'stick' },
      { x0: -0.75, z0: 0.65, x1: 0.75, z1: 0.75, h: 0.75, kind: 'stick' },
      { x0: -0.75, z0: -0.75, x1: -0.65, z1: 0.75, h: 0.75, kind: 'stick' },
      { x0: 0.65, z0: -0.75, x1: 0.75, z1: 0.75, h: 0.75, kind: 'stick' }],
    goals: [{ type: 'fill', x0: -0.6, z0: -0.6, x1: 0.6, z1: 0.6, target: 0.6, label: 'Fill the courtyard' }],
    build: t =>
      t.shape((x, z) => {
        if (Math.abs(x) < 0.7 && Math.abs(z) < 0.7) return 0.3 + noise(x, z) * 0.5;
        return 0.45 + noise(x, z) + mound(x, z, -2.6, 1.4, 1.8, 0.9) + mound(x, z, 2.4, 2.4, 1.4, 0.6);
      }),
  },
  {
    id: 'haul',
    stage: 'allowance', pay: 10,
    title: 'Haul Day',
    blurb: "Mom wants the sand pile moved to the planter across the yard. Too far to carry in a bucket — load the truck, drive it over and tip it in. Tab swaps machines.",
    tier: 'Sandbox',
    needXp: 180,
    par: 285,
    spawn: { x: -2.6, z: -1.2, heading: Math.PI * 1.2 },
    crew: [
      { kind: 'excavator', x: -2.6, z: -1.2, heading: Math.PI * 1.2 },
      { kind: 'truck', x: -1.3, z: -2.6, heading: Math.PI * 0.5 },
    ],
    walls: [...frame(),
      { x0: 2.5, z0: 2.5, x1: 4.3, z1: 2.6, h: 0.5, kind: 'stick' },
      { x0: 2.5, z0: 4.2, x1: 4.3, z1: 4.3, h: 0.5, kind: 'stick' },
      { x0: 4.2, z0: 2.5, x1: 4.3, z1: 4.3, h: 0.5, kind: 'stick' },
      { x0: 2.5, z0: 2.5, x1: 2.6, z1: 2.85, h: 0.5, kind: 'stick' },
      { x0: 2.5, z0: 3.95, x1: 2.6, z1: 4.3, h: 0.5, kind: 'stick' }],
    goals: [{ type: 'fill', x0: 2.8, z0: 2.8, x1: 4.0, z1: 4.0, target: 0.42, label: 'Fill the planter' }],
    build: t =>
      t.shape((x, z) => {
        if (x > 2.55 && x < 4.25 && z > 2.55 && z < 4.25) return 0.22 + noise(x, z) * 0.4;
        return 0.4 + noise(x, z) + mound(x, z, -3.9, -3.3, 2.2, 1.0);
      }),
  },
  {
    id: 'hose',
    title: 'Hose Attack!',
    blurb: "BOSS: Little brother has the garden hose, and the water's going to run straight down the old runnel into your castle. Before he turns the tap on, dam the runnel (taller than the water: if it pours over the top it'll cut right through) and turn the water into the old ditch that runs off to the gap under the frame. Keep the castle dry till he gets bored.",
    tier: 'Sandbox',
    stage: 'allowance', pay: 25,
    needXp: 200,
    par: 90,
    spawn: { x: -2.6, z: 2.0, heading: Math.PI / 2 },
    walls: [...frame(), { x0: 1.4, z0: -0.5, x1: 2.4, z1: 0.5, h: 1.0, kind: 'castle' }],
    goals: [],
    boss: {
      warning: 50, hold: 40,
      flood: { sources: [{ kind: 'hose', x: -4.9, z: 0, rate: 0.12 }], drains: [{ x0: 5.0, z0: 3.4, x1: 6.1, z1: 5.0 }], soak: 0.0008 },
      protect: [{ x0: 0.9, z0: -1.0, x1: 2.9, z1: 1.0, label: 'Keep the castle dry' }],
      tolerance: 0.15,
    },
    build: t => t.shape((x, z) => {
      let h = 0.62 - 0.035 * x - 0.025 * z + noise(x, z) * 0.4 + mound(x, z, -2.4, -3.4, 1.4, 0.35) + mound(x, z, 3.6, -3.4, 1.4, 0.3);
      // the runnel: straight from the tap to the castle
      if (x < 1.6) h -= 0.1 * Math.exp(-(z * z) / 0.16) * Math.min(1, (1.6 - x) / 0.6);
      // the old ditch: leaves the runnel's south bank and runs off to the corner
      // (heads south first, well away from the runnel, then east)
      const leg = (ax: number, az: number, bx: number, bz: number, start: boolean) => {
        const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
        const u = ((x - ax) * dx + (z - az) * dz) / L2, uc = Math.max(0, Math.min(1, u));
        const d = Math.hypot(x - ax - uc * dx, z - az - uc * dz);
        return u < -0.05 || !start && u < 0 ? 0 : 0.1 * (start ? Math.min(1, (u + 0.05) * 5) : 1) * Math.exp(-(d * d) / 0.12);
      };
      h -= Math.max(leg(-1.4, 0.62, -0.6, 3.2, true), leg(-0.6, 3.2, 5.6, 4.2, false));
      return h;
    }),
  },
  // ───────────── BACKYARD ─────────────
  {
    id: 'garden',
    stage: 'neighbourhood', pay: 40,
    title: 'New Garden Bed',
    blurb: 'Dad rented a skid steer! Clear the rocks out of the new vegetable bed (scoop the small ones, shove the big ones) and knock the hump flat.',
    tier: 'Backyard',
    needXp: 150,
    par: 285,
    spawn: { x: -4.4, z: 3.6, heading: Math.PI * 0.75 },
    crew: [{ kind: 'skid', x: -4.4, z: 3.6, heading: Math.PI * 0.75 }],
    walls: frame(),
    rocks: [[-1.2, -0.6, 0.42], [0.9, 0.8, 0.4], [1.5, -0.9, 0.3], [-0.4, 1.0, 0.28], [0.2, -0.2, 0.33], [-1.7, 0.9, 0.24]],
    goals: [
      { type: 'rocks', x0: -2.2, z0: -1.6, x1: 2.2, z1: 1.6, target: 0.45, label: 'Clear the rocks' },
      { type: 'clear', x0: -2.0, z0: -1.4, x1: 2.0, z1: 1.4, target: 0.49, label: 'Knock the hump flat' },
    ],
    build: t => t.shape((x, z) => 0.42 + noise(x, z) + mound(x, z, 0.4, 0.2, 1.6, 0.24)),
  },
  {
    id: 'pond',
    stage: 'neighbourhood', pay: 60,
    title: 'Koi Pond',
    blurb: 'Dig a pond for the fish and wagon the dirt over to the raised bed by the fence. Sleepers keep the pond walls from caving in.',
    tier: 'Backyard',
    needXp: 190,
    par: 210,
    sticks: 2,
    spawn: { x: 0.2, z: 1.6, heading: Math.PI },
    crew: [
      { kind: 'excavator', x: 0.2, z: 1.6, heading: Math.PI },
      { kind: 'wagon', x: -1.3, z: 1.8, heading: -Math.PI / 2 },
    ],
    walls: [...frame(),
      { x0: -4.6, z0: -4.6, x1: -2.9, z1: -4.45, h: 0.6, kind: 'stick' },
      { x0: -4.6, z0: -4.6, x1: -4.45, z1: -2.9, h: 0.6, kind: 'stick' },
      { x0: -4.6, z0: -3.05, x1: -3.6, z1: -2.9, h: 0.6, kind: 'stick' }],
    goals: [
      { type: 'clear', x0: 0.6, z0: -1.0, x1: 1.8, z1: 0.0, target: 0.16, label: 'Dig the pond' },
      { type: 'fill', x0: -4.35, z0: -4.35, x1: -3.1, z1: -3.15, target: 0.62, label: 'Fill the raised bed' },
    ],
    build: t => t.shape((x, z) => 0.44 + noise(x, z)),
  },
  {
    id: 'terrace',
    stage: 'neighbourhood', pay: 70,
    title: 'Hillside Terrace',
    blurb: 'Cut a flat terrace into the slope for the patio. Fill the low edge — and hold it up with sleepers or it all slides downhill.',
    tier: 'Backyard',
    needXp: 230,
    par: 230,
    sticks: 4,
    spawn: { x: -4.2, z: 3.4, heading: Math.PI * 0.6 },
    crew: [{ kind: 'skid', x: -4.2, z: 3.4, heading: Math.PI * 0.6 }, { kind: 'dozer', x: -4.4, z: 1.0, heading: Math.PI / 2 }],
    walls: frame(),
    goals: [{ type: 'fill', x0: -1.2, z0: -0.9, x1: 1.2, z1: 0.2, target: 0.56, label: 'Build the terrace' }],
    build: t => t.shape((x, z) => 0.3 + Math.max(0, -z) * 0.27 + noise(x, z) + mound(x, z, -3.4, 1.8, 1.7, 0.9) + mound(x, z, 3.4, 2.2, 1.5, 0.7)),
  },
  {
    id: 'storm',
    title: "Storm's Coming",
    blurb: "BOSS: A cloudburst is rolling in. The runoff from the top of the yard comes down the old runnel straight for the patio doors. Bank a berm and cut a swale to carry it round to the soakaway, and keep the patio dry till it passes. Don't let it pour over your berm: running water cuts sand. Sleepers don't wash away.",
    tier: 'Backyard',
    stage: 'neighbourhood', pay: 120,
    needXp: 270,
    par: 105,
    sticks: 3,
    spawn: { x: -1.2, z: -3.2, heading: 0 },
    crew: [
      { kind: 'dozer', x: -1.2, z: -3.2, heading: 0 },
      { kind: 'excavator', x: -2.2, z: 2.8, heading: Math.PI / 2 },
    ],
    walls: frame(),
    goals: [],
    boss: {
      warning: 70, hold: 45,
      flood: {
        sources: [{ kind: 'rain', rate: 0.0004 }, { kind: 'inflow', side: 'e', rate: 0.1, from: -2.2, to: -0.8 }],
        drains: [{ x0: -1.0, z0: 5.0, x1: 0.8, z1: 6.1 }], soak: 0.0015,
      },
      // the house is off to the west: the patio runs along that side
      protect: [{ x0: -6.1, z0: -3.0, x1: -5.0, z1: 3.0, label: 'Keep the patio dry' }],
      tolerance: 0.12,
    },
    build: t => t.shape((wx, wz) => {
      // laid out falling from the east fence (high) to the house on the west (low)
      const x = wz, z = -wx;
      const runnel = -0.12 * Math.exp(-((x - (-1.2 + 0.12 * z)) ** 2) / 0.35);
      return 0.68 - 0.028 * z - 0.01 * x + noise(x, z) + runnel + mound(x, z, -4.0, -2.0, 1.5, 0.3) + mound(x, z, 2.2, -2.6, 1.5, 0.28);
    }),
  },
  // ───────────── JOB SITE ─────────────
  {
    id: 'clearing',
    stage: 'apprentice', pay: 150,
    title: 'Site Clearing',
    blurb: 'Real iron now. Push the boulders off the building pad and level it. The big ones will stall anything but 1st gear.',
    tier: 'Job Site',
    needXp: 300,
    par: 80,
    spawn: { x: -4.4, z: -3.8, heading: Math.PI * 0.25 },
    walls: frame(),
    rocks: [[-1.0, 0.2, 0.5], [1.1, -0.7, 0.46], [0.3, 1.2, 0.38], [1.6, 0.9, 0.3], [-0.6, -1.3, 0.34]],
    goals: [
      { type: 'rocks', x0: -2.0, z0: -2.0, x1: 2.4, z1: 2.0, target: 0.45, label: 'Clear the boulders' },
      { type: 'fill', x0: -1.4, z0: -0.2, x1: 0.0, z1: 1.4, target: 0.4, label: 'Fill the hollow' },
    ],
    build: t => t.shape((x, z) => 0.46 + noise(x, z) - mound(x, z, -0.7, 0.6, 1.1, 0.12) + mound(x, z, 2.6, -2.4, 1.6, 0.6)),
  },
  {
    id: 'footing',
    stage: 'apprentice', pay: 200,
    title: 'Foundation Dig',
    blurb: 'Dig the footing pit to depth and truck the spoil to the spoil area. Barriers stop the pit walls collapsing back in.',
    tier: 'Job Site',
    needXp: 340,
    par: 215,
    sticks: 3,
    spawn: { x: -0.2, z: 1.9, heading: Math.PI },
    crew: [
      { kind: 'excavator', x: -0.2, z: 1.9, heading: Math.PI },
      { kind: 'truck', x: 1.9, z: 2.2, heading: Math.PI * 0.5 },
    ],
    walls: frame(),
    goals: [
      { type: 'clear', x0: -0.7, z0: -0.6, x1: 0.5, z1: 0.4, target: 0.18, label: 'Dig the footing' },
      { type: 'fill', x0: 3.5, z0: -4.8, x1: 4.8, z1: -3.5, target: 0.6, label: 'Build the spoil heap' },
    ],
    build: t => t.shape((x, z) => 0.46 + noise(x, z)),
  },
  {
    id: 'haulroad',
    stage: 'bigtime', pay: 300,
    title: 'Haul Road',
    blurb: 'The finale: a gully cuts the site in half. Cut the hill down and use it to build the road across the gully right next to it. Whole crew, your call.',
    tier: 'Job Site',
    needXp: 380,
    par: 180,
    sticks: 2,
    spawn: { x: -3.6, z: -1.0, heading: Math.PI / 2 },
    crew: [
      { kind: 'dozer', x: -3.6, z: -1.0, heading: Math.PI / 2 },
      { kind: 'excavator', x: -3.4, z: 1.6, heading: Math.PI / 2 },
      { kind: 'truck', x: -2.0, z: 3.3, heading: Math.PI / 2 },
    ],
    walls: frame(),
    rocks: [[-1.9, -2.6, 0.36], [-2.6, -3.4, 0.3]],
    goals: [
      { type: 'fill', x0: 0.4, z0: -3.5, x1: 1.6, z1: -2.0, target: 0.44, label: 'Fill the road across' },
      { type: 'clear', x0: -2.8, z0: -4.0, x1: -0.8, z1: -2.0, target: 0.62, label: 'Cut the hill down' },
    ],
    build: t => t.shape((x, z) => {
      let h = 0.46 + noise(x, z) + mound(x, z, -1.8, -3.0, 1.9, 0.75);
      if (x > 0.2 && x < 1.8) h = Math.min(h, 0.12 + Math.abs(x - 1.0) * 0.4 + noise(x, z) * 0.5);
      return h;
    }),
  },
  {
    id: 'dambreak',
    title: 'Dam Break',
    blurb: "FINALE: The dam upstream has failed and the river is rising against the old levee. It's already breached in two places, and the low ground runs straight into town. Plug the breaches higher than the flood will reach (or cut the water a way into the old gravel pit) and hold the river back till the crews upstream get it under control. Two concrete barriers won't close a breach on their own, and that old levee won't hold forever: keep something in reserve.",
    tier: 'Job Site',
    stage: 'bigtime', pay: 600,
    needXp: 440,
    par: 140,
    sticks: 2,
    exactSticks: true,
    spawn: { x: -0.8, z: -3.0, heading: -Math.PI / 2 },
    crew: [
      { kind: 'dozer', x: -0.8, z: -3.0, heading: -Math.PI / 2 },
      { kind: 'excavator', x: -1.0, z: 1.4, heading: -Math.PI / 2 },
      { kind: 'truck', x: 2.6, z: -0.6, heading: -Math.PI / 2 },
    ],
    walls: frame(),
    goals: [],
    boss: {
      warning: 100, hold: 60,
      flood: {
        sources: [{ kind: 'edge', side: 'w', level: 0.5, rise: 0.0022, from: -6.4, to: 6.4 }],
        drains: [{ x0: 1.6, z0: 4.0, x1: 3.0, z1: 5.2 }], soak: 0.0008,
        // halfway through the hold the levee gives way between the two breaches
        slumps: [{ at: 28, dur: 3, x0: -3.9, z0: -0.45, x1: -2.1, z1: 0.45, floor: 0.5 }],
      },
      protect: [{ x0: 5.0, z0: -2.6, x1: 6.1, z1: 2.6, label: 'Keep the town dry' }],
      tolerance: 0.1,
    },
    build: t => t.shape((x, z) => {
      // low ground falling gently east to the town; hills north and south; the old levee along x = -3
      let h = 0.3 - 0.008 * x + noise(x, z) * 0.7 + Math.pow(Math.abs(z) / 6, 3) * 0.6;
      if (x < -4.2) h = Math.max(h, 0.36 + noise(x, z) * 0.5);             // the river's flood plain
      const d = Math.abs(x + 3.0);
      let crest = d < 0.4 ? 0.82 : d < 1.2 ? 0.82 - (d - 0.4) / 0.8 * 0.5 : 0;
      // two breaches: a big one to the north, a narrower one to the south
      const br = (zc: number, half: number, floor: number) => {
        const e = Math.abs(z - zc); return e < half ? floor : e < half + 0.4 ? floor + (e - half) / 0.4 * (0.82 - floor) : 9;
      };
      crest = Math.min(crest, br(-2.6, 1.0, 0.46), br(2.9, 0.7, 0.5));
      h = Math.max(h, crest);
      h += mound(x, z, -0.6, -4.4, 1.3, 0.35) + mound(x, z, -0.4, 3.6, 1.1, 0.3);   // spoil heaps
      if (x > 1.6 && x < 3.0 && z > 4.0 && z < 5.2) h -= 0.22;                         // the old gravel pit
      return h;
    }),
  },
];

slotPuzzles(LEVELS); // thinking jobs (puzzles.ts), each ahead of its stage's boss

// The menu lists jobs by career stage, so LEVELS is kept in that order too (the result screen's "next job"
// follows it). Unlocks follow the same order: each job opens once you've cleared all but one of the jobs
// before it (a first clear earns at least 50 veterancy), so two are always open and you can skip one
// that's got you stuck; better stars open things sooner. Each stage (and its shop gear) opens with its
// first job.
const STAGE_ORDER = (l: Level) => STAGES.findIndex(s => s.id === (l.stage ?? 'play'));
LEVELS.sort((a, b) => STAGE_ORDER(a) - STAGE_ORDER(b));   // stable: keeps each stage's own order
export const XP_STEP = 45;
// the build-then-test toy scenes are all open from the start (they're the game now); the older jobs still unlock in order
{ let n = 0; for (const l of LEVELS) l.needXp = l.toy ? 0 : Math.max(0, XP_STEP * (n++ - 1)); }
for (const st of STAGES) st.needXp = LEVELS.find(l => (l.stage ?? 'play') === st.id)?.needXp ?? st.needXp;
/** veterancy at which a machine first turns up on a job (for the garage) */
export const firstNeedFor = (kind: string) =>
  LEVELS.find(l => (l.crew ?? [{ kind: l.machine ?? 'dozer' }]).some(c => c.kind === kind))?.needXp ?? 0;

/** Out of the sandbox the work area is a dig in the ground, not a box on the lawn: the surround sits at
 *  soil level (see GRADE in main.ts) and the perimeter is just a low edging / kerb, flush with it. */
export const GRADE_LIFT: Record<TierId, number> = { Sandbox: 0, Backyard: 0.47, 'Job Site': 0.47 };
for (const l of LEVELS) {
  if (l.tier === 'Sandbox') continue;
  for (const w of l.walls) if (w.kind === 'frame') w.h = l.tier === 'Backyard' ? 0.53 : 0.5;
}
