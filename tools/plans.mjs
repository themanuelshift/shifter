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
P.court = [go('excavator', -1.5, 0.2, 2, 0), rep(3, [[-2.6, 0.6], [-2.3, 1.0], [-2.9, 0.9], [-2.2, 0.5], [-2.6, 1.2], [-3.0, 0.4], [-2.0, 1.4], [-2.5, 0.2]]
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

for (const [k, v] of Object.entries(P)) writeFileSync(`tools/plans/${k}.json`, JSON.stringify(v));
console.log('plans:', Object.keys(P).join(' '));
