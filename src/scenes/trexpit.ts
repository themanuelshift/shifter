import type { Level } from '../levels';
import { frame, noise } from '../shape';

// T-Rex Trap (placeholder: flat sand and the stub toy, for the scene's agent to build on; see
// tools/design/kidbox.json). Coached like The Deep End if you haven't done that yet (coach.ts).
const level: Level = {
  id: 'trexpit',
  title: 'T-Rex Trap',
  blurb: "Rexy the T-rex is stomping straight for the dolls' birthday cake! Dinosaurs only walk straight ahead, and they stomp right over sand piles. Dig a big hole on his chalk line, deeper than his knees, and he'll fall right in!",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 120,
  machine: 'excavator',
  spawn: { x: -0.6, z: 2.4, heading: Math.PI },
  crew: [{ kind: 'excavator', x: -0.6, z: 2.4, heading: Math.PI }],
  walls: frame(), goals: [],
  toy: { kind: 'stomp', from: [-4.4, 0.8], to: [4.2, 0.8], speed: 0.9, depth: 0.25, side: 0.15, len: 0.4 },
  build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.25),
};
export default level;
