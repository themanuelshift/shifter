import type { Level } from '../levels';
import { frame, noise } from '../shape';

// The Floor Is Lava! (placeholder: flat sand and the stub toy, for the scene's agent to build on; see
// tools/design/kidbox.json)
const level: Level = {
  id: 'lava',
  title: 'The Floor Is Lava!',
  blurb: "THE FLOOR IS LAVA! Captain Sandy is on the couch cushion, and he has to get to the toy box without touching the floor. He can jump a little gap, but not a big one. Push the sand into stepping stones that poke up out of the lava!",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 160,
  spawn: { x: -3.3, z: -3.4, heading: 0 },
  walls: frame(), goals: [],
  toy: { kind: 'lava', start: [-4.7, 0], goal: [3.2, 0], near: 0.35, level: 0.48, safe: 0.02, pals: 2,
    pads: [{ what: 'cushion', x0: -5.4, z0: -0.7, x1: -4.0, z1: 0.7, top: 0.62 }, { what: 'pillow', x0: -2.6, z0: -0.5, x1: -1.8, z1: 0.5, top: 0.56 },
      { what: 'books', x0: 0.0, z0: -0.4, x1: 0.7, z1: 0.4, top: 0.58 }, { what: 'step', x0: 3.0, z0: -0.5, x1: 3.4, z1: 0.5, top: 0.58 },
      { what: 'toybox', x0: 3.4, z0: -0.9, x1: 5.0, z1: 0.9, top: 0.80 }],
    rules: { maxSlope: 0.6, maxStep: 0.15, maxDrop: 0.5, leap: 4, leapRise: 0.12, leapDrop: 0.3 } },
  build: t => t.shape((x, z) => 0.36 + noise(x, z) * 0.25),
};
export default level;
