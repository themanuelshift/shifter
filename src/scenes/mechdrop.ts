import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Mech Drop (placeholder: flat sand and the stub toy, for the scene's agent to build on; see
// tools/design/kidbox.json)
const level: Level = {
  id: 'mechdrop',
  title: 'Mech Drop',
  blurb: "MEGA MECH is dropping in from space with a superhero SMASH! But he's top-heavy: if a foot lands on a lump or in a hole, he falls over like a tree. Flatten his landing circle until both footprints glow green.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 75,
  spawn: { x: -1.4, z: 0.6, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  toy: { kind: 'land', ring: [1.4, 0.6], ringR: 0.9, feet: [[1.15, 0.6], [1.65, 0.6]], foot: [0.22, 0.34], maxRange: 0.08, maxDiff: 0.06 },
  build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.3),
};
export default level;
