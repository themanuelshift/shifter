import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// T-Rex Trap: Rexy stomps straight down his chalk line for the dolls' birthday cake. Dig a pit on the line with the
// toy digger, deep and wide, and he tumbles in. The heap on his line shows he just stomps over sand piles.
// Coached like The Deep End if you haven't done that yet (coach.ts).
const level: Level = {
  id: 'trexpit',
  title: 'T-Rex Trap',
  icon: '🦖',
  blurb: "Rexy the T-rex is stomping straight for the dolls' birthday cake! Dinosaurs only walk straight ahead, and they stomp right over sand piles. Dig a big hole on his chalk line, deeper than his knees, and he'll fall right in!",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 120,
  machine: 'excavator',
  spawn: { x: -0.4, z: 2.4, heading: Math.PI },
  crew: [{ kind: 'excavator', x: -0.4, z: 2.4, heading: Math.PI }],
  walls: frame(), goals: [],
  // the briefing camera looks at the birthday cake
  see: [[3.0, 0.8]],
  toy: { kind: 'stomp', from: [-4.0, 0.8], to: [3.0, 0.8], speed: 0.9, depth: 0.25, side: 0.15, len: 0.3 },
  build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.25 + mound(x, z, -3.0, -2.6, 1.1, 0.3) + mound(x, z, -2.4, 0.8, 0.5, 0.14)),
};
export default level;
