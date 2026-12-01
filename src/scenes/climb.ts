import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Board the Pirate Ship! Pirate Pete's ship is beached in the sand, and Captain Sandy wants to plant our flag on its
// back deck. He can only scramble up gentle slopes, so you push him a long, gentle ramp up to the stern.
const level: Level = {
  id: 'climb',
  icon: '🏴‍☠️',
  title: 'Board the Pirate Ship!',
  blurb: "Pirate Pete's ship is stuck on the beach, and he says nobody can get on it. Captain Sandy wants to plant our flag on the back deck! He can only climb gentle slopes, and sand piles up too steep by itself. Push him a long, gentle ramp up to the ship, then press G.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 200,
  spawn: { x: -1.2, z: 0.4, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  // the briefing camera looks at the ship (its back deck)
  see: [[2.3, 1.1]],
  toy: {
    kind: 'climb', look: 'ship', start: [-3.6, 3.6], tower: { x0: 1.6, z0: 0.6, x1: 2.6, z1: 1.6, top: 0.88 }, bow: { x1: 3.9, top: 0.8 }, maxSlope: 0.45, maxStep: 0.12,
    text: {
      goal: "🏴‍☠️ Get Captain Sandy up onto the pirate ship's back deck",
      brief: ["🏴‍☠️ Captain Sandy has to climb aboard Pirate Pete's ship and plant our flag on the back deck", 'He can only climb gentle slopes, and sand piles up too steep on its own. Push him a long ramp'],
      win: 'Captain Sandy took the ship!',
      fail: 'TOO STEEP!<small>He slid back down. Make the ramp up to the ship longer and gentler</small>',
    },
  },
  build: t => t.shape((x, z) => 0.4 + noise(x, z) * 0.6 + mound(x, z, -0.2, 2.8, 1.5, 0.7) + mound(x, z, 3.9, -1.8, 1.4, 0.6) + mound(x, z, -2.6, -2.2, 1.4, 0.5)),
};
export default level;
