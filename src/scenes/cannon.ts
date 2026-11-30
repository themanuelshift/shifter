import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Army Attack: Cannonball Fort (placeholder: flat sand and the stub toy, for the scene's agent to build on; see
// tools/design/kidbox.json). North cannon (-z) fires first, then they take turns once a second from 0.8 s.
const AIM_N = [0.3, 0, 0.5], AIM_S = [-0.3, 0, -0.5];
const level: Level = {
  id: 'cannon',
  title: 'Army Attack: Cannonball Fort',
  blurb: "Attack! The tan army has two toy cannons, and they're rolling big cannonballs across the sand at the princess's castle. Build a hill in front of the castle that they can't roll over, or put up stick walls to bounce them back!",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 110, sticks: 2,
  spawn: { x: -1.0, z: 0, heading: Math.PI / 2 },
  walls: [...frame(), { x0: 3.6, z0: -0.8, x1: 4.8, z1: 0.8, h: 1.0, kind: 'castle' }],
  goals: [],
  toy: { kind: 'cannon', cannons: [[-5.2, -3.5], [-5.2, 3.5]], speed: 2.6, castle: { x0: 3.6, z0: -0.8, x1: 4.8, z1: 0.8 }, near: 0.2,
    shots: [0, 1, 2, 3, 4, 5].map(i => ({ gun: i % 2, t: 0.8 + i, at: [4.0, (i % 2 ? AIM_S : AIM_N)[i >> 1]] as [number, number] })) },
  build: t => t.shape((x, z) => 0.5 - 0.02 * x + noise(x, z) * 0.3),
};
export default level;
