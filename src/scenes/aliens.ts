import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Alien Invasion! A flying saucer has landed and the little green aliens march on the dollhouse. Their teeny legs
// can't climb tall, steep sand, so push the sand pile into the gap in the toy-block wall, block to block.
// (The saucer's on the east side, near the camera, so you can see them bonk into your wall; the dollhouse's front
// door faces them.)
const level: Level = {
  id: 'aliens',
  title: 'Alien Invasion!',
  icon: '👽',
  blurb: "A flying saucer just landed in the sandbox, and the little green aliens are marching on the dollhouse! Aliens have teeny legs, so they can't climb tall, steep sand. Push the sand pile into the gap in the toy-block wall, then back out and press G.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 75,
  spawn: { x: 1.6, z: 0, heading: -Math.PI / 2 },
  walls: frame(), goals: [],
  // the briefing camera looks at the dollhouse, then the gap in the blocks
  see: [[-4.9, 0], [-2.2, 0]],
  toy: { kind: 'invade', who: 'aliens', from: [4.2, -2.6], goal: [-4.05, 0], near: 0.25, count: 4,
    // gentle slopes only, and nothing more than 0.2 above the sand (it stands at 0.45)
    rules: { maxSlope: 0.4, maxStep: 0.08, maxDrop: 0.7 }, tall: 0.65,
    // the ABC-block wall, with one gap in the middle (z -0.6 to 0.6)
    fence: [{ x0: -2.4, z0: -6.4, x1: -2.0, z1: -0.6 }, { x0: -2.4, z0: 0.6, x1: -2.0, z1: 6.4 }], fenceTop: 0.95,
    house: { x0: -5.6, z0: -0.9, x1: -4.2, z1: 0.9, top: 1.4, face: Math.PI / 2 }, base: [4.6, -3.0],
    text: {
      goal: '👽 Block the gap so the aliens can\'t get to the dollhouse',
      brief: ['👽 The aliens are marching on the dollhouse, and there\'s a gap in the toy-block wall',
        'Their teeny legs can\'t climb tall, steep sand: push the sand pile right into the gap, nice and tall, from block to block',
        'Then back the dozer out of the way (aliens just hop right over it!) and press G'],
      win: 'Bonk! The aliens gave up and flew home.',
      fail: 'ALIENS IN THE DOLLHOUSE!<small>They got through the gap. Push the sand pile into it, nice and tall, from block to block</small>',
    } },
  build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.4 + mound(x, z, -0.4, 0, 0.9, 0.5) + mound(x, z, 2.6, 3.2, 1.2, 0.3)),
};
export default level;
