import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Dollhouse Fire! (was Water the Veggies: same sand, same rules). The dollhouse's roof is on fire, and the fire
// hydrant's water just runs downhill into the puppy's kennel. Dig a ditch with the toy digger, right through the
// hump, from the hydrant to the dollhouse, so the water puts the fire out and the puppy stays dry.
const level: Level = {
  id: 'veggies',
  title: 'Dollhouse Fire!',
  blurb: "FIRE! The dollhouse roof is on fire and the dolls are stuck upstairs! The fire hydrant is way over the other side of a sandy hump, and its water just runs downhill into the puppy's kennel (puppy HATES baths). Dig a ditch from the hydrant right through the hump to the dollhouse, then press G and open the hydrant.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 300, icon: '🚒',
  machine: 'excavator',
  spawn: { x: -3.4, z: -3.0, heading: Math.PI / 2 },
  crew: [{ kind: 'excavator', x: -3.4, z: -3.0, heading: Math.PI / 2 }],
  walls: frame(), goals: [],
  // the briefing camera looks at the dollhouse fire
  see: [[2.7, -1.3]],
  toy: { kind: 'pool', look: 'hydrant', pool: [1.5, -1.3], poolR: 0.6, depth: 0.05, hose: [-3.8, -1.0], source: [-3.3, -1.0], rate: 0.035, seconds: 12,
    picnic: { x0: -2.6, z0: 1.0, x1: -1.4, z1: 1.9 }, dolls: [[-4.5, -0.2], [-4.2, 0.35]], jump: false,
    house: { x0: 2.2, z0: -1.9, x1: 3.2, z1: -0.7 },
    text: { goal: '🚒 Put out the dollhouse fire, keep the puppy dry',
      brief: ['🚒 The dollhouse is on fire! Get the hydrant water over the hump to the house (the orange cones)', "Left alone it runs downhill into the puppy's kennel, and puppy hates baths. Dig it a ditch"],
      win: 'Fire\'s out! The dolls are safe!', shallow: 'STILL BURNING!', hint: 'Dig the ditch deeper, all the way from the hydrant to the orange cones',
      soaked: "SPLASH, PUPPY!<small>The water ran downhill into the kennel. Dig a ditch from the hydrant to the dollhouse</small>",
      leak: "SPLASH, PUPPY!<small>The fire's out, but your ditch leaked into the kennel. Pile the sand you dig on the kennel side, like a wall</small>" } },
  build: t => t.shape((x, z) => 0.5 - 0.02 * x - 0.03 * z + noise(x, z) * 0.35 + mound(x, z, -0.9, -1.2, 1.2, 0.18) - mound(x, z, 1.5, -1.3, 0.65, 0.06)),
};
export default level;
