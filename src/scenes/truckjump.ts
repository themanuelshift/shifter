import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Don't Wake the Dragon! The pull-back monster truck has to jump the river, where a dragon lies fast asleep: a
// launch ramp right up to the bank, and somewhere to land. Land in the river (on him) and he wakes up.
const level: Level = {
  id: 'truckjump',
  title: "Don't Wake the Dragon!",
  icon: '🐉',
  blurb: "Shhh! A big green dragon is fast asleep in the river, and your monster truck has to get over him to the knight on the other side. Wound up, it only goes straight. Build it a tall ramp right up to the riverbank so it flies right over him, and somewhere to land, then press G. Whatever you do, don't land on him...",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 120, sticks: 2,
  spawn: { x: -2.4, z: 1.8, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  toy: { kind: 'truck', start: [-4.9, 0], heading: Math.PI / 2, speed: 6, dragon: true,
    river: { x0: 0.4, z0: -6.4, x1: 1.6, z1: 6.4 }, finish: { x0: 3.4, z0: -1.4, x1: 5.4, z1: 1.4 },
    text: { goal: '🐉 Jump the monster truck over the sleeping dragon',
      brief: ["🐉 The pull-back monster truck has to fly right over the sleeping dragon and reach the knight's flag", 'Build a tall launch ramp right up to the riverbank, and a slope to land on. Shhh!'],
      win: 'Shhh... right over him!',
      splash: 'ROAR! You woke the dragon!<small>It needs more air: a taller ramp right up to the riverbank</small>' } },
  build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.6 + mound(x, z, -1.9, 2.6, 1.5, 0.55) + mound(x, z, -1.9, -2.6, 1.4, 0.5) + mound(x, z, 3.0, -2.8, 1.3, 0.45)),
};
export default level;
