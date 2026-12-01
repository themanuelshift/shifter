import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Mech Drop: MEGA MECH drops onto the chalk ring east of the dozer. There's a lump under his west foot and a
// hole under his east one, bigger than the lump: floating the lump into the hole leaves it low, so cut along his
// footprints with the blade down (it carries enough sand to fill the hole), then float across them till they
// glow green. Spare sand sits beside the ring if you need more. Drive out of the ring before you press G! The
// dozer starts off to the side of his footprints (where you can see the ring), so you have to line up on them
// first: holding W from the start misses them.
const level: Level = {
  id: 'mechdrop',
  icon: '🤖',
  title: 'Mech Drop',
  blurb: "MEGA MECH is dropping in from space with a superhero SMASH! But he's top-heavy: if a foot lands on a lump or in a hole, he falls over like a tree. Flatten his landing circle until both footprints glow green.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 75,
  spawn: { x: -1.4, z: 2.1, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  // the briefing camera looks at the landing ring
  see: [[1.4, 0.6]],
  toy: { kind: 'land', ring: [1.4, 0.6], ringR: 0.9, feet: [[1.15, 0.6], [1.65, 0.6]], foot: [0.22, 0.34], maxRange: 0.08, maxDiff: 0.06 },
  build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.3
    + mound(x, z, 1.15, 0.5, 0.5, 0.2)       // the lump under his west foot
    - mound(x, z, 1.7, 0.65, 0.55, 0.3)      // the hole under his east foot (bigger than the lump)
    + mound(x, z, 1.6, -1.9, 0.8, 0.3)),     // spare sand, beside the ring
};
export default level;
