import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Strike! Alien Bowling. (Was the soapbox derby, and before that Marble Mountain: a marble came off the mountain
// too fast for any sand track to steer. A rolling ball that keeps to a dug groove works, and here the sandbox falls
// away toward the pins, so it's a matter of steering it round the castle, not fighting the slope.) The garage's
// solid walls are the end of the bowling alley now, so the physics are just as they were.
const level: Level = {
  id: 'derby',
  title: 'Strike! Alien Bowling',
  icon: '🎳',
  blurb: "Ten cheeky little aliens are playing skittles at the bottom of Sand Mountain, and they say nobody can knock them over! Your bowling ball is waiting at the top. Let go and it rolls wherever the sand takes it, and the castle is right in the way. Dig it a lane down the mountain and round the castle (deep and wide on the bend, so it stays in), then press G. Strike!",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 165, sticks: 3,
  spawn: { x: -1.4, z: -1.0, heading: Math.PI * 0.75 },
  walls: [...frame(), { x0: -0.3, z0: -0.2, x1: 0.9, z1: 1.0, h: 1.0, kind: 'castle' }],
  goals: [],
  toy: { kind: 'truck', look: 'ball', start: [-3.7, -3.5], heading: Math.atan2(7.4, 7.1), speed: 0.4,
    finish: { x0: 3.0, z0: 2.7, x1: 4.4, z1: 4.5 }, garage: true,
    text: { goal: '🎳 Bowl a strike: dig the lane round the castle to the aliens',
      brief: ['🎳 The bowling ball rolls down Sand Mountain all by itself: it has to reach the ten alien skittles', 'It goes wherever the sand takes it. Dig it a lane round the castle, with a deep, wide bend to keep it in'],
      win: 'STRIKE! All ten aliens down!',
      slow: 'GUTTER BALL!<small>It stopped rolling. Keep the lane going downhill all the way to the aliens</small>',
      out: 'WRONG WAY!<small>It rolled off to the edge of the sandbox. Dig the lane deeper so it turns toward the aliens</small>' } },
  build: t => t.shape((x, z) => 0.5 - 0.02 * x + noise(x, z) * 0.7
    + mound(x, z, -3.7, -3.5, 2.5, 1.0) + mound(x, z, 3.0, -2.6, 1.3, 0.35) + mound(x, z, -2.4, 3.0, 1.2, 0.3)),
};
export default level;
