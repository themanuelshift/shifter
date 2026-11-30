import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Alien Invasion! (placeholder: flat sand and the stub toy, for the scene's agent to build on; see
// tools/design/kidbox.json)
const level: Level = {
  id: 'aliens',
  title: 'Alien Invasion!',
  blurb: "A flying saucer just landed in the sandbox, and the little green aliens are marching on the dollhouse! Aliens have teeny legs, so they can't climb steep sand. Push the sand pile into the gap in the toy-block wall so they can't get through.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 60,
  spawn: { x: -1.6, z: 0, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  toy: { kind: 'invade', who: 'aliens', from: [-4.2, -2.6], goal: [3.9, 0], near: 0.4, count: 4, rules: { maxSlope: 0.4, maxStep: 0.08, maxDrop: 0.7 },
    fence: [{ x0: 2.0, z0: -6.4, x1: 2.4, z1: -0.6 }, { x0: 2.0, z0: 0.6, x1: 2.4, z1: 6.4 }], fenceTop: 0.95,
    house: { x0: 4.2, z0: -0.9, x1: 5.6, z1: 0.9, top: 1.4 }, base: [-4.6, -3.0] },
  build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.4),
};
export default level;
