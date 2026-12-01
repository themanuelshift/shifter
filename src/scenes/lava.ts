import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// The Floor Is Lava! Captain Sandy is on the couch cushion and has to get to the toy box without touching the
// floor. The sand is low (under the lava), and a heap sits beside each gap: push them onto his way so they
// poke up out of the lava as stepping stones.
const level: Level = {
  id: 'lava',
  title: 'The Floor Is Lava!',
  icon: '🔥',
  blurb: "THE FLOOR IS LAVA! Captain Sandy is stuck on the couch cushion and needs to get to the toy box. He can jump a little gap, but not a big one. Hold Space so your blade digs in, and push the sand heaps into stepping stones that poke up out of the lava. If it glows, it's hot!",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 160,
  spawn: { x: -3.3, z: -3.4, heading: 0 },
  walls: frame(), goals: [],
  // the briefing camera looks at the toy box
  see: [[4.2, 0]],
  toy: { kind: 'lava', start: [-4.7, 0], goal: [3.2, 0], near: 0.35, level: 0.48, safe: 0.02, pals: 2,
    pads: [{ what: 'cushion', x0: -5.4, z0: -0.7, x1: -4.0, z1: 0.7, top: 0.62 }, { what: 'pillow', x0: -2.6, z0: -0.5, x1: -1.8, z1: 0.5, top: 0.56 },
      { what: 'books', x0: 0.0, z0: -0.4, x1: 0.7, z1: 0.4, top: 0.58 }, { what: 'step', x0: 3.0, z0: -0.5, x1: 3.4, z1: 0.5, top: 0.58 },
      { what: 'toybox', x0: 3.4, z0: -0.9, x1: 5.0, z1: 0.9, top: 0.80 }],
    rules: { maxSlope: 0.6, maxStep: 0.15, maxDrop: 0.5, leap: 4, leapRise: 0.12, leapDrop: 0.3 } },
  build: t => t.shape((x, z) => 0.32 + noise(x, z) * 0.25
    + mound(x, z, -3.3, -2.0, 1.2, 0.3) + mound(x, z, -0.9, 2.1, 1.3, 0.3) + mound(x, z, 1.85, -2.2, 1.5, 0.32)),
};
export default level;
