import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Jet Runway (placeholder: flat sand and the stub toy, for the scene's agent to build on; see
// tools/design/kidbox.json). The last scene of the toy box before Free Play.
const level: Level = {
  id: 'jet',
  title: 'Jet Runway',
  blurb: "Ace's jet is flying in the air show, but its runway is all lumpy and bumpy! Jets need a long, smooth, flat strip. Cut the hump down, fill the hole, make it smooth, and he can zoom up into the sky.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 240,
  spawn: { x: -3.6, z: 0.4, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  toy: { kind: 'jet', from: [-5.0, -1.0], to: [3.6, -1.0], apron: { x0: -5.6, z0: -1.3, x1: -4.6, z1: -0.7, top: 0.47 }, judged: 6.4, maxGrade: 0.2, maxKink: 0.35, accel: 1.0 },
  build: t => t.shape((x, z) => 0.47 + noise(x, z) * 0.4),
};
export default level;
