import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// High Tide at the Dollhouse: the sea's coming in along the north fence, and the only way into the dolls' garden is
// the gap between two big dunes. Push the two heaps on the beach into the gap to make a sea-wall (the stick plugs
// the middle nicely). The tide comes up to the bottom of the blue band (max 0.56, band 0.58 +-0.025), so a wall that
// reaches the band holds: about 0.60 holds, 0.58 doesn't.
// DZ: the line of the dunes. GAP: half the gap between them. DUNE: how high they are (well over the tide)
const DZ = -1.4, GAP = 1.8, DUNE = 0.85;
// HX, HZ: where the two heaps sit on the beach (either side of the middle)
const HX = 1.2, HZ = -3.6;
const level: Level = {
  id: 'hightide',
  title: 'High Tide at the Dollhouse',
  blurb: "The sea monster is splashing about and the tide's coming in! The water will come right up to the blue line on the posts, and the dolls are having a tea party in the garden behind the dunes. Push the sand heaps into the gap between the dunes and build a wall higher than the blue line, to keep the sea out.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 150, sticks: 1,
  spawn: { x: 0.9, z: 0.7, heading: Math.PI },
  walls: frame(), goals: [],
  // the briefing camera looks at the gap between the dunes
  see: [[0, -1.4]],
  toy: { kind: 'tide', side: 'n', level: 0.42, rise: 0.03, max: 0.56, seconds: 16, erosion: 0.5, soak: 0.0005, low: 0.4,
    garden: { x0: -1.7, z0: -0.6, x1: 1.7, z1: 1.7 }, tolerance: 0.1, dolls: [[-1.35, 0.15], [-0.55, 0.05], [-0.95, -0.35]],
    table: [-0.95, 0.0], house: { x0: -0.7, z0: 2.1, x1: 0.7, z1: 3.3, top: 1.4 }, posts: [[-2.3, -2.6], [2.3, -2.6], [1.5, -0.3]], band: 0.58,
    monster: [3.7, -5.2], duck: [-2.3, -4.6], gap: [-GAP, GAP, DZ],
    text: {
      goal: '🌊 Keep the high tide out of the dolls\' garden',
      brief: ['🌊 The tide will come up to the blue line on the posts. Build a sand wall across the gap between the dunes, higher than the blue line',
        'Drive out onto the beach and push the two heaps into the gap. Your popsicle stick makes a good bit of wall too. The sea finds the lowest bit, so make it high all the way from dune to dune'],
      win: 'High and dry! The tea party is saved.',
      fail: 'SPLOOSH!<small>The sea found the low bit of your wall. Build it higher than the blue line, all the way from dune to dune</small>',
      ends: 'SPLOOSH!<small>The sea sneaked round the end of your wall. Push sand right up to the dunes, higher than the blue line</small>',
      none: 'SPLOOSH!<small>Nothing stopped the sea! Push the heaps into the gap between the dunes, higher than the blue line</small>' } },
  build: t => t.shape((x, z) => {
    // the beach slopes up from the sea at the north fence; the garden behind the dunes is flat, then rises to the south
    let h = z < DZ - 0.6 ? 0.3 + 0.14 * (z + 6.35) / (6.35 + DZ - 0.6) : 0.44 + 0.08 * Math.min(3, Math.max(0, z - 1.1));
    // the two dunes, from the side fences in to the gap, with soft shoulders
    const ax = Math.abs(x), along = ax >= GAP + 0.5 ? 1 : ax <= GAP ? 0 : (1 - Math.cos(Math.PI * (ax - GAP) / 0.5)) / 2;
    const across = Math.max(0, 1 - ((z - DZ) / 0.8) ** 2);
    if (along * across > 0) h = Math.max(h, 0.44 + (DUNE - 0.44) * along * across);
    // a flat lawn for the dollhouse
    if (Math.abs(x) < 0.95 && z > 1.95 && z < 3.55) h = 0.53;
    // the two heaps of sand out on the beach, with sea all round them (so they're not a wall until you push them)
    h += mound(x, z, -HX, HZ, 0.9, 0.6) + mound(x, z, HX, HZ, 0.9, 0.6);
    return h + noise(x, z) * 0.3;
  }),
};
export default level;
