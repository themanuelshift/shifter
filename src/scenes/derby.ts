import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// (replaced Marble Mountain: a marble came off the mountain too fast for any sand track to steer, so even a
// perfect bot only made it on one exact line. A soapbox car keeps to a dug groove, and here the sandbox falls
// away toward the finish, so it's a matter of steering it round the castle, not fighting the slope.)
const level: Level = {
  id: 'derby',
  title: 'Soapbox Derby',
  blurb: "Captain Sandy's soapbox racer is waiting at the top of Sand Mountain. No engine, no brakes: let go and it rolls, straight down whatever you've dug for it, and the castle is right in the way of the garage at the bottom. Dig it a track down the mountain and round the castle (deep and wide enough to keep it in on the bend), then G and off he goes.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 165, sticks: 3,
  spawn: { x: -1.4, z: -1.0, heading: Math.PI * 0.75 },
  walls: [...frame(), { x0: -0.3, z0: -0.2, x1: 0.9, z1: 1.0, h: 1.0, kind: 'castle' }],
  goals: [],
  toy: { kind: 'truck', look: 'soapbox', start: [-3.7, -3.5], heading: Math.atan2(7.4, 7.1), speed: 0.4,
    finish: { x0: 3.0, z0: 2.7, x1: 4.4, z1: 4.5 }, garage: true,
    text: { goal: "🏁 Get Captain Sandy's soapbox racer round the castle and into the garage",
      brief: ['🏁 The soapbox racer rolls down the mountain by itself: it has to roll into the garage', 'It goes where the ground takes it. Dig it a track, and make the bend deep and wide enough to keep it in'],
      win: 'Captain Sandy wins the derby!', slow: 'UH OH!<small>It ran out of go. Keep the track running downhill all the way</small>' } },
  build: t => t.shape((x, z) => 0.5 - 0.02 * x + noise(x, z) * 0.7
    + mound(x, z, -3.7, -3.5, 2.5, 1.0) + mound(x, z, 3.0, -2.6, 1.3, 0.35) + mound(x, z, -2.4, 3.0, 1.2, 0.3)),
};
export default level;
