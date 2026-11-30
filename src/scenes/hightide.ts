import type { Level } from '../levels';
import { frame, noise } from '../shape';

// High Tide at the Dollhouse (placeholder: flat sand and the stub toy, for the scene's agent to build on; see
// tools/design/kidbox.json)
const level: Level = {
  id: 'hightide',
  title: 'High Tide at the Dollhouse',
  blurb: "The sea monster is splashing about and the tide's coming in! The water will come right up to the blue line on the posts, and the dolls' house is down on the low beach. Build a sand wall across the gap between the dunes, higher than the blue line, to keep the sea out.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 150, sticks: 1,
  spawn: { x: 0, z: 0.2, heading: Math.PI },
  walls: frame(), goals: [],
  toy: { kind: 'tide', side: 'n', level: 0.42, rise: 0.03, max: 0.54, seconds: 16, erosion: 0.5, soak: 0.0005,
    garden: { x0: -1.7, z0: -1.2, x1: 1.7, z1: 1.1 }, tolerance: 0.1, dolls: [[-0.9, -0.4], [0, -0.7], [0.9, -0.4]],
    house: { x0: -0.8, z0: 1.4, x1: 0.8, z1: 2.6, top: 1.4 }, posts: [[-1.9, -2.0], [1.9, -2.0], [0, -0.9]], band: 0.58 },
  build: t => t.shape((x, z) => 0.44 + noise(x, z) * 0.3),
};
export default level;
