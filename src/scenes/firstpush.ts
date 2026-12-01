import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// The very first scene, coached step by step (coach.ts): the battery monster truck has to cross little brother's ditch.
const level: Level = {
  id: 'firstpush',
  title: 'First Push',
  blurb: "Your very own toy dozer! Your toy car wants to drive across the sandbox, but little brother dug a ditch right across its road. Push the sand pile into the ditch, back out of the way, then press G and watch it go.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 90,
  spawn: { x: 0, z: -3.4, heading: 0 },
  walls: frame(),
  // the ditch where the car crosses: tinted orange till it's filled, and the car bogs down in any of it that isn't
  goals: [{ type: 'fill', x0: -0.4, z0: -0.4, x1: 0.4, z1: 0.4, target: 0.37, label: 'Fill the ditch' }],
  toy: { kind: 'truck', start: [-2.8, 0], heading: Math.PI / 2, speed: 1.6, motor: true, finish: { x0: 3.8, z0: -2.6, x1: 5.6, z1: 2.6 }, path: true,
    pit: { x0: -0.35, z0: -0.25, x1: 0.35, z1: 0.25, floor: 0.33 },
    text: { goal: '🚗 Fill the ditch so the toy car can drive across', brief: ['🚗 Fill the ditch in the toy car\'s road with the sand pile', 'Then back the dozer out of the way and press G'],
      win: 'Vroom! Right across.', stuck: 'STUCK IN THE DITCH!<small>Push in more sand, then G again</small>' } },
  build: t => t.shape((x, z) => {
    let h = 0.45 + noise(x, z) * 0.3;
    // the ditch: across the car's road, a blade's width wide
    const across = Math.max(0, 1 - Math.abs(x) / 0.45), along = Math.min(1, Math.max(0, (0.75 - Math.abs(z)) / 0.25));
    h -= 0.25 * Math.min(1, across * 1.8) * along;
    // the pile, lined up with the ditch, between it and the dozer
    return h + mound(x, z, 0, -1.75, 0.8, 0.45);
  }),
};
export default level;
