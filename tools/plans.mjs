// Generates tools/plans/<job>.json — one "reasonable player" strategy per job.
import { writeFileSync } from 'fs';
const P = {};
const go = (k, x, z, g = 0, b = 0) => ['go', k, x, z, g, b];
const back = (k, x, z, g = 0, b = 0) => ['back', k, x, z, g, b];
const rep = (n, ops) => ['rep', n, ops];

// 1 Make a Road — push in 1st, run back in 3rd
P.road = [z => [go('dozer', -4.7, z, 2, -1), go('dozer', -4.6, z, 0, -1), go('dozer', -0.35, z, 0, 1), back('dozer', -4.0, z, 2, -1)]]
  .flatMap(f => [-0.9, -0.3, 0.3, 0.9, -0.6, 0, 0.6, -0.9, 0.9].flatMap(f));

// 2 Dig the Pool — plant both sticks first, then dig lanes
P.pool = [['stick', 2.2, -1.68, Math.PI / 2], ['stick', 3.35, -1.68, Math.PI / 2],
  rep(10, [0.9, 1.65].flatMap(x => [go('dozer', x, 2.0, 1, -1), back('dozer', x, -1.1, 1, -1), go('dozer', x, 1.0, 0, 1), go('dozer', x, 2.2, 0, -1)]))];

// 3 Pebble Patrol — line up behind each rock and shove it off the nearest edge (big ones in 1st)
P.pebbles = [['push', 'dozer', 5, 0, -1, 0], ['push', 'dozer', 0, 0, 1, 0], ['push', 'dozer', 3, 0, 1, 0], ['push', 'dozer', 4, 0, 1, 0],
  ['push', 'dozer', 1, 0, -1, 0], ['push', 'dozer', 2, 0, 1, 0]];
P.pebbles.push(rep(2, [0, 1, 2, 3, 4, 5].map(i => ['push', 'dozer', i, 0, 0, 0])));

// 4 Dino Dig — park by the hole, dig and swing the spoil away
const dinoDigs = [[0.8, -0.2], [1.2, 0.2], [0.8, 0.2], [1.2, -0.2], [1.0, 0], [0.7, 0], [1.3, 0], [1.0, -0.3], [1.0, 0.3]];
const dinoDumps = [[-1.0, 0.0], [-0.8, 0.6], [-1.2, -0.5], [-0.4, 1.9]];
P.dino = [go('excavator', 0.0, 1.25, 2, 0), rep(5, dinoDigs.flatMap((d, i) => [['dig', ...d], ['dump', ...dinoDumps[i % 4]]]))];

// 5 Moat Patrol — berm from the east mound, then cut the moat along x
P.castle = [
  rep(5, [2.0, 2.6, 3.2].flatMap(x => [go('dozer', x, -4.3, 2, -1), go('dozer', x, -0.75, 0, 1), back('dozer', x, -3.6, 2, -1)])),
  rep(3, [0.6, 1.2].flatMap(x => [go('dozer', x, -3.4, 2, -1), go('dozer', x, -0.75, 0, 1), back('dozer', x, -3.0, 2, -1)])),
  rep(3, [go('dozer', -0.2, 1.15, 2, -1), go('dozer', 0.2, 1.15, 0, 1), go('dozer', 4.4, 1.15, 0, 1), back('dozer', 3.6, 1.15, 0, -1), go('dozer', 4.5, -0.6, 2, -1), go('dozer', -0.6, -0.6, 2, -1)]),
];

// 6 Castle Courtyard — lift sand over the walls
// park on the flat, not the heap's flank: an excavator tips on a slope
P.court = [go('excavator', -1.15, 0.1, 2, 0), rep(3, [[-2.6, 0.6], [-2.3, 1.0], [-2.9, 0.9], [-2.2, 0.5], [-2.6, 1.2], [-3.0, 0.4], [-2.0, 1.4], [-2.5, 0.2]]
  .flatMap((d, i) => [['dig', ...d], ['dump', ...[[-0.3, 0], [0.3, 0.3], [0, -0.35], [0.35, -0.3], [-0.3, 0.35], [0.1, 0.1], [-0.35, -0.35], [0.3, -0.1]][i]]]))];

// 7 Haul Day — five scoops a load, drive over, back into the planter gate, tip
const haulDigs = [[-3.4, -2.2], [-3.6, -1.8], [-3.2, -2.5], [-3.7, -2.3], [-3.3, -1.6]];
P.haul = [rep(6, [
  ...haulDigs.flatMap(d => [['dig', ...d], ['dumpbed', 'truck']]),
  go('truck', 0.5, -1.0, 1), go('truck', 1.0, 3.4, 0), go('truck', 0.2, 3.4, 0), back('truck', 2.75, 3.4, 0), ['tip', 'truck'],
  go('truck', 0.2, 3.4, 2), go('truck', -0.6, -1.2, 2), go('truck', -2.2, -2.6, 1), go('truck', -1.3, -2.6, 0),
])];

// 8 New Garden Bed — skid steer: shove/scoop each rock off, then shave the hump and dump it off the bed
P.garden = [['push', 'skid', 0, 0, -1, 0], ['push', 'skid', 5, -1, 0, 0], ['push', 'skid', 3, 0, 1, 0], ['push', 'skid', 1, 0, 1, 0],
  ['push', 'skid', 4, 0, -1, 0], ['push', 'skid', 2, 0, -1, 0]];
P.garden.push(rep(2, [0, 1, 2, 3, 4, 5].map(i => ['push', 'skid', i, 0, 0, 0])));
P.garden.push(rep(6, [-1.0, -0.5, 0.0, 0.5, 1.0].flatMap(z => [go('skid', -3.2, z, 2, 0), go('skid', 2.8, z, 0, 1), ['skiddump'], back('skid', 2.0, z, 1, 0)])));

// 9 Koi Pond — mini excavator fills the wagon; wagon backs into the raised bed
P.pond = [go('excavator', 0.4, 0.9, 1, 0), go('wagon', -2.0, 1.0, 1), back('wagon', -1.1, 0.9, 0),
  rep(6, [
    ...[[1.0, -0.5], [1.4, -0.3], [1.2, -0.8]].flatMap(d => [['dig', ...d], ['dumpbed', 'wagon']]),
    go('wagon', -1.6, -2.0, 1), go('wagon', -1.8, -3.75, 0), go('wagon', -1.4, -3.75, 0), back('wagon', -2.75, -3.75, 0), ['tip', 'wagon'],
    go('wagon', -1.4, -1.6, 2), go('wagon', -2.0, 0.9, 1), back('wagon', -1.1, 0.9, 0),
  ])];

// 10 Hillside Terrace — sleepers along the low edge, skid steer lifts dirt over them
P.terrace = [['stick', -1.2, 0.34, Math.PI / 2], ['stick', 0.0, 0.34, Math.PI / 2], ['stick', 1.2, 0.34, Math.PI / 2],
  rep(12, [[-3.0, 1.7, -0.8], [3.0, 2.0, 0.8], [-3.2, 2.3, -0.2], [3.1, 2.5, 0.3]].flatMap(([mx, mz, tx]) => [
    go('skid', mx + (mx < 0 ? 1.3 : -1.3), mz + 0.6, 1, 0), go('skid', mx, mz, 0, 1), back('skid', mx + (mx < 0 ? 0.8 : -0.8), mz + 0.4, 0, 0),
    go('skid', tx, 1.9, 1, 0), go('skid', tx, 0.95, 0, 0), ['skiddump'], back('skid', tx, 1.7, 1, 0)]))];

// 11 Site Clearing — boulders off the pad in 1st, then fill the hollow from the west
P.clearing = [['push', 'dozer', 0, 0, 1, 0], ['push', 'dozer', 1, 0, -1, 0], ['push', 'dozer', 2, 0, 1, 0], ['push', 'dozer', 3, 0, 1, 0], ['push', 'dozer', 4, 0, -1, 0]];
P.clearing.push(rep(2, [0, 1, 2, 3, 4].map(i => ['push', 'dozer', i, 0, 0, 0])));
P.clearing.push(rep(5, [0.1, 0.6, 1.1].flatMap(z => [go('dozer', -3.8, z, 2, -1), go('dozer', -1.5, z, 0, 1), back('dozer', -3.6, z, 2, -1)])));

// 12 Foundation Dig — excavator loads the truck; truck backs onto the spoil heap
P.footing = [go('excavator', -0.2, 1.4, 1, 0), go('truck', 2.6, 1.0, 1), back('truck', 1.4, 1.0, 0),
  rep(8, [
    ...[[-0.4, -0.2], [0.2, -0.3], [-0.2, 0.2], [0.3, 0.2], [-0.5, 0.25]].flatMap(d => [['dig', ...d], ['dumpbed', 'truck']]),
    go('truck', 2.8, -2.4, 1), go('truck', 4.15, -1.6, 0), back('truck', 4.15, -3.0, 0), ['tip', 'truck'],
    go('truck', 2.8, -1.0, 2), go('truck', 2.6, 1.0, 1), back('truck', 1.4, 1.0, 0),
  ])];

// 13 Haul Road — dozer cuts the hill south, then shoves the spoil east into the gully
P.haulroad = [
  rep(8, [-3.7, -3.2, -2.7, -2.2].flatMap(z => [go('dozer', -3.9, z, 2, -1), go('dozer', -0.1, z, 0, 1), back('dozer', -3.5, z, 2, -1)])),
];

// ───────────── puzzles.ts ─────────────
// Cat Nap — lanes past the cat on both sides, then shove the far bank in to fill the middle of the ditch
P.catnap = [
  rep(1, [1.65, 2.1, -1.65, -2.1].flatMap(z => [go('dozer', -4.7, z, 2, -1), go('dozer', -4.6, z, 0, -1), go('dozer', 2.25, z, 0, 1), back('dozer', -3.8, z, 2, -1)])),
  go('dozer', -4.6, 2.9, 2, -1), go('dozer', 5.2, 2.9, 2, -1), go('dozer', 5.2, 0.6, 1, -1),
  rep(3, [1.2, 0.6, 0, -0.6, -1.2].flatMap(z => [go('dozer', 5.3, z, 1, -1), go('dozer', 5.2, z, 0, -1), go('dozer', 3.35, z, 0, 1), back('dozer', 5.1, z, 2, -1)])),
];

// Sand Pies — get between the bump and the pies, and push everything south, away from the picnic
P.pies = [go('dozer', -1.6, 0.7, 2, -1),
  rep(3, [-0.75, 0, 0.75, -0.4, 0.4].flatMap(x => [go('dozer', x, 0.7, 0, -1), go('dozer', x, -3.4, 0, 1), back('dozer', x, 0.0, 2, -1)]))];

// Two Sticks — sticks on the cat and pie sides (the castle is far enough away), dig, spoil to the east
P.twosticks = [['stick', 0, 0.4, Math.PI / 2], ['stick', 0, -0.4, Math.PI / 2], go('excavator', 1.3, 0, 0, 0),
  rep(4, [[-0.3, -0.15], [0, -0.15], [0.3, -0.15], [-0.3, 0.15], [0, 0.15], [0.3, 0.15], [-0.3, 0], [0, 0], [0.3, 0]]
    .flatMap((d, i) => [['dig', ...d], ['dump', ...[[2.6, 1.0], [2.9, 0.2], [2.6, -1.0], [2.9, -0.4]][i % 4]]]))];

// Don't Dig the Lawn — cut only while on the heap, float the blade across the grass, run back with it lifted
P.lawn = [rep(4, [0, -0.45, 0.45, -0.85, 0.85].flatMap(z => [go('dozer', -4.7, z, 1, -1), go('dozer', -4.6, z, 0, -1), go('dozer', -1.6, z, 0, 1), go('dozer', 1.4, z, 0, 0), back('dozer', -4.0, z, 2, -1)]))];

// Mrs Pike's Roses — sleeper between roses and pond, then park at the end of the rose bed: reaches pond and bed
const roseDigs = [[0.7, -0.8], [1.05, -0.8], [0.7, -1.05], [1.05, -1.05], [0.88, -0.92]];
const roseDumps = [[0.7, 0.8], [1.0, 0.8], [0.7, 1.05], [1.0, 1.05], [0.85, 0.92]];
P.roses = [['stick', 0.8, -0.52, Math.PI / 2], go('excavator', 3.0, -1.4, 2, 0), go('excavator', 1.9, -0.05, 0, 0),
  rep(8, roseDigs.flatMap((d, i) => [['dig', ...d], ['dump', ...roseDumps[i]]]))];

// Mind the Gas Line — come up from the south cutting, and the moment the blade reaches the paint let it float:
// from there it shaves everything down to the grade the tracks are already sitting on, right over the line
const gasX = [-1.0, -0.35, 0.35, 1.0, -0.7, 0, 0.7];
// three cutting passes that stop well short of the main (with the full blade a dozer cuts deep: cutting right up
// to it leaves you floating over it from the bottom of your own trench), then floating passes from the far side
P.gasline = [rep(1, [-1.0, 0, 1.0].flatMap(x => [go('dozer', x, -2.9, 2, -1), go('dozer', x, -2.6, 1, -1), go('dozer', x, -1.5, 0, 1), go('dozer', x, 2.2, 0, 0), back('dozer', x, -2.0, 2, -1)])),
  rep(2, gasX.flatMap(x => [go('dozer', x, -2.8, 2, -1), go('dozer', x, -2.6, 1, -1), go('dozer', x, 2.2, 0, 0), back('dozer', x, -2.5, 2, -1)]))];

// Haul Ramp — the dozer pushes fill up the slip to stretch it into a ramp a loaded truck can climb,
// then the excavator loads and the truck hauls up onto the bench and tips into the pad
const rampX = [-0.45, 0, 0.45, -0.2, 0.2];
P.haulramp = [
  rep(1, rampX.flatMap(x => [go('dozer', x, -4.8, 2, -1), go('dozer', x, -4.6, 0, -1), go('dozer', x, -1.6, 0, 1), go('dozer', x, 1.2, 0, 0), back('dozer', x, -0.8, 2, -1)])),
  go('dozer', -2.6, -0.6, 2, -1), go('dozer', -3.6, -1.6, 1, -1),
  rep(5, [
    ...[[1.1, -2.6], [1.2, -2.2], [1.1, -3.0], [1.3, -2.4], [1.3, -2.8]].flatMap(d => [['dig', ...d], ['dumpbed', 'truck']]),
    go('truck', 2.2, -0.2, 1), go('truck', 0, 0.3, 0), go('truck', 0, 3.0, 0), go('truck', 0, 4.8, 0), ['tip', 'truck'],
    go('truck', 1.3, 3.6, 2), go('truck', 0, 2.4, 1), go('truck', 0, 0.3, 1), go('truck', 2.6, -0.4, 2), go('truck', 3.7, -2.3, 1),
  ]),
];

// Pebbles and the Cat — every rock goes past the cat, never at her: the ones beside her get shoved sideways
P.catrocks = [
  go('dozer', -4.4, 2.7, 2, -1), go('dozer', 2.7, 2.7, 2, -1), go('dozer', 2.7, 1.35, 0, -1), go('dozer', 1.55, 1.35, 0, -1), ['push', 'dozer', 0, -1, 0, 0],
  go('dozer', -1.55, 2.7, 1, -1), go('dozer', 2.9, 2.7, 2, -1), go('dozer', 2.9, -2.7, 2, -1), go('dozer', 1.55, -2.7, 0, -1), go('dozer', 1.55, -1.55, 0, -1), ['push', 'dozer', 1, 0, 1, 0],
  go('dozer', 2.9, 2.0, 1, -1), go('dozer', 2.9, -2.7, 2, -1), go('dozer', -2.7, -2.7, 2, -1), go('dozer', -2.7, -1.35, 0, -1), go('dozer', -1.35, -1.35, 0, -1), ['push', 'dozer', 3, 1, 0, 0],
  go('dozer', 2.7, -2.7, 1, -1), go('dozer', -2.9, -2.7, 2, -1), go('dozer', -2.9, 2.7, 2, -1), go('dozer', -1.55, 2.7, 0, -1), go('dozer', -1.55, 1.85, 0, -1), ['push', 'dozer', 2, 0, -1, 0],
];

// The Right Toy — the dozer shoves the big rocks (too heavy for the digger), the digger lifts sand over the planter fence
P.righttool = [['push', 'dozer', 0, 0, 1, 0], ['push', 'dozer', 3, 0, 1, 0], ['push', 'dozer', 1, 0, -1, 0], ['push', 'dozer', 2, 1, 0, 0],
  rep(2, [0, 1, 2, 3].map(i => ['push', 'dozer', i, 0, 0, 0])),
  rep(3, [[0.6, 1.4], [0.4, 1.0], [0.8, 1.0], [0.3, 1.5], [0.6, 0.7]].flatMap((d, i) => [['dig', ...d], ['dump', ...[[2.5, 1.5], [2.95, 1.5], [2.5, 1.95], [2.95, 1.95], [2.72, 1.72]][i]]]))];

// The Footbridge — only the wagon may cross: the digger loads it out front, it trundles over, turns, backs up to the bed
P.footbridge = [go('wagon', -0.4, -1.2, 0), go('excavator', -1.7, -1.2, 0, 0),
  rep(5, [
    ...[[-2.4, -1.0], [-2.5, -0.6], [-2.4, -1.4]].flatMap(d => [['dig', ...d], ['dumpbed', 'wagon']]),
    go('wagon', -0.4, -0.4, 0), go('wagon', 0.2, 0, 0), go('wagon', 3.0, 0, 1), go('wagon', 2.4, 0, 0), back('wagon', 3.3, 0, 0), ['tip', 'wagon'],
    go('wagon', 0.4, 0, 2), go('wagon', 0.4, -2.2, 2), go('wagon', -0.4, -2.3, 1), go('wagon', -0.4, -1.2, 0),
  ])];

// Three Beds, One Heap — share the heap out evenly: four buckets a bed, then top up
const bedDump = { e: [[1.3, -0.15], [1.6, 0.15], [1.45, 0]], n: [[-0.15, 1.3], [0.15, 1.6], [0, 1.45]], s: [[0.15, -1.3], [-0.15, -1.6], [0, -1.45]] };
const heapDigs = [[-1.35, 0], [-1.6, 0.25], [-1.6, -0.25], [-1.8, 0], [-1.4, 0.3], [-1.4, -0.3]];
P.threebeds = [rep(4, ['e', 'n', 's'].flatMap((b, i) => [['dig', ...heapDigs[i % 6]], ['aim', ...bedDump[b][2], 1.2], ['dump', ...bedDump[b][0]], ['dig', ...heapDigs[(i + 3) % 6]], ['aim', ...bedDump[b][2], 1.2], ['dump', ...bedDump[b][1]]]))];

// Live Wires — the digger never reaches toward the lines; the truck goes under bed-down, turns round on the far side
// and backs up to the berm so it tips well clear of them
P.livewires = [1.45, 1.3, 1.4, 1.35].map(tz => rep(1, [
  ...[[-0.35, -1.4], [0.35, -1.4], [0, -1.15], [-0.35, -1.1], [0.35, -1.1]].flatMap(d => [['dig', ...d], ['dumpbed', 'truck']]),
  go('truck', 1.6, 1.0, 1), go('truck', 0.6, 1.1, 0), go('truck', 0.6, 0.5, 0), back('truck', 0.05, tz, 0), ['tip', 'truck'],
  go('truck', 0.6, 0.4, 2), go('truck', 1.6, -1.0, 2), go('truck', 1.6, -2.4, 1),
]));

// Two Services — the one barrier goes on the gas side (shallow), not the water side (closer, but deep), then dig
const pitDigs = [[-0.3, -0.15], [0, -0.15], [0.3, -0.15], [-0.3, 0.15], [0, 0.15], [0.3, 0.15], [-0.3, 0], [0, 0], [0.3, 0]];
const pitDumps = [[2.4, 1.6], [2.8, 1.2], [2.4, -1.6], [2.8, -1.2]];
P.twoservices = [['stick', 0, 0.52, Math.PI / 2], go('excavator', 1.25, 0, 0, 0),
  rep(6, pitDigs.flatMap((d, i) => [['dig', ...d], ['dump', ...pitDumps[i % 4]]]))];

// Wet Paint — nothing crosses the paint, but the digger's arm reaches over it: dig behind you, swing, drop in the ditch
P.wetpaint = [-0.8, 0, 0.8].map(x => rep(1, [go('excavator', x, -1.08, 0, 0),
  ...[[x - 0.3, -2.2], [x + 0.3, -2.3], [x, -2.6], [x - 0.3, -2.6], [x + 0.3, -2.0], [x, -2.1]].flatMap((d, i) => [['dig', ...d], ['aim', x, 0.4, 1.2], ['dump', x + [-0.35, 0, 0.35][i % 3], 0.65]])]));

// Survey Pegs — two lanes either side of the west peg carry the stockpile onto the pad; the blade never goes near a peg
P.pegs = [rep(7, [0.55, -0.55].flatMap(z => [go('dozer', -5.5, z, 1, -1), go('dozer', -5.4, z, 0, -1), go('dozer', -2.6, z, 0, 1), go('dozer', 0.1, z, 0, 0), back('dozer', -4.8, z, 2, -1)]))];

// The Whole Site — dozer pushes the pad's hump west (away from the oak) to the digger; the truck runs north under the
// lines bed-down, turns round past them, backs up to the berm and tips; back the long way round
P.wholesite = [
  rep(3, [-2.6, -2.15, -1.7, -1.25, -0.95].flatMap(z => [go('dozer', 0.4, z, 0, -1), go('dozer', -3.1, z, 0, 1), back('dozer', 0.05, z, 1, -1)])),
  rep(1, [-2.0, -1.5, -1.0, -0.5].flatMap(x => [go('dozer', x, -0.3, 1, -1), go('dozer', x, -3.5, 0, 0), back('dozer', x, -2.8, 2, -1)])),
  go('dozer', 0.5, -3.8, 2, -1),
  ...[0, 1].map(() => rep(1, [
    ...[[-3.7, -1.2], [-3.9, -1.5], [-3.5, -1.3], [-3.8, -1.0], [-3.6, -1.6]].flatMap(d => [['dig', ...d], ['dumpbed', 'truck']]),
    go('truck', -5.15, 2.1, 1), go('truck', -1.0, 2.1, 1), go('truck', -1.0, 1.55, 0), back('truck', -1.0, 2.1, 0), ['tip', 'truck'],
    go('truck', -1.0, 2.9, 1), go('truck', -5.2, 2.7, 2), go('truck', -5.15, -0.95, 1),
  ])),
];

for (const [k, v] of Object.entries(P)) writeFileSync(`tools/plans/${k}.json`, JSON.stringify(v));
console.log('plans:', Object.keys(P).join(' '));
