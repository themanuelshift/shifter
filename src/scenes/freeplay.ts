import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// The end of the toy box: no job and no clock, every tool at once, and the sandbox remembers what you built.
// The track is the slot-car set (race.ts, from the old Race Day) in its casual mode: lay a loop and G drives your shelf car round it.
const level: Level = {
  id: 'freeplay', icon: '🧸', free: true,
  title: 'Free Play',
  blurb: "The whole sandbox, no job and no clock. The dozer and the toy digger (Tab swaps), as many popsicle sticks as you want, and every toy off your shelf to set out. Build anything you like, and lay a loop of track for your toy car if you fancy. The sandbox remembers what you built.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 0, sticks: 40, exactSticks: true,
  spawn: { x: -1.2, z: 0.6, heading: Math.PI / 2 },
  crew: [{ kind: 'dozer', x: -1.2, z: 0.6, heading: Math.PI / 2 }, { kind: 'excavator', x: -3.4, z: -2.6, heading: Math.PI / 4 }],
  walls: frame(), goals: [],
  toy: { kind: 'race', start: [-1.2, 3.6], dir: 1, kit: { straight: 99, curve: 99 }, casual: true,
    text: { goal: '🌟 Free Play: build anything, set out your toys, lay a track if you like',
      brief: ['🌟 No goal and no clock: shape the sand however you like', '<kbd>F</kbd> gets your build tools out: track, popsicle sticks, and the toys off your shelf. Lay a loop of track and <kbd>G</kbd> drives your car round it'] } },
  build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.4 + mound(x, z, 2.6, -2.4, 1.8, 0.7) + mound(x, z, -3.6, -3.2, 1.1, 0.35) + mound(x, z, 3.8, 2.2, 1.0, 0.3)),
};
export default level;
