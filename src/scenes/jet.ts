import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Jet Runway: the air show that closes the toy box. Classic cut and fill with the dozer: a hump and a hole in the
// runway, spare sand off to the side. Only the ground roll up to the yellow flags is judged, and only the wheel
// track, so it's a lot kinder than the old Toy Train.
const level: Level = {
  id: 'jet',
  icon: '✈️',
  title: 'Jet Runway',
  blurb: "Ace's jet is flying in the air show, but its runway is all lumpy and bumpy! Jets need a long, smooth, flat strip. Cut the hump down, fill the hole, make it smooth, and she can zoom up into the sky.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 240,
  spawn: { x: -3.6, z: 0.4, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  // the briefing camera looks at the runway, between the hump and the hole
  see: [[-0.9, -1.0]],
  toy: {
    kind: 'jet', from: [-5.0, -1.0], to: [3.6, -1.0], apron: { x0: -5.6, z0: -1.3, x1: -4.6, z1: -0.7, top: 0.47 },
    judged: 6.4, maxGrade: 0.2, maxKink: 0.35, accel: 1.0, loop: { x: 3.0, y: 2.55, r: 1.3 },
    text: {
      goal: '✈️ Make the runway smooth so Ace\'s jet can take off',
      brief: ['✈️ Ace\'s jet needs a smooth runway, all the way to the yellow flags', 'Push the big hump into the hole. Orange dashes mean still too bumpy!', 'Then park your dozer off the runway and press G'],
      win: 'WHOOSH! Ace loops the loop!',
      bump: 'BOING!<small>It hit a bump by the red flag and nosed in. Cut the hump down into the hole and make it smooth</small>',
      steep: 'TOO STEEP!<small>The runway slopes too much by the red flag. Push the high bit into the low bit till it\'s flat</small>',
      parked: 'BEEP BEEP!<small>Your dozer is in the jet\'s way! Drive it right off to the side of the runway, then G</small>',
    },
  },
  build: t => t.shape((x, z) => 0.47 + noise(x, z) * 0.4 + mound(x, z, -2.2, -1.0, 1.1, 0.24) - mound(x, z, 0.4, -1.0, 0.8, 0.16) + mound(x, z, 0.0, 2.4, 1.3, 0.3)),
};
export default level;
