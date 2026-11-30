import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Captain Sandy scrambles up to the top of the big stone, as long as you've built him a gentle enough ramp.
const level: Level = {
  id: 'climb',
  title: 'The Big Climb',
  blurb: "Captain Sandy has to plant his flag on top of the big stone. He can only scramble up gentle slopes and little steps, and sand piles up too steep all by itself. Build him a long, gentle ramp, then G and watch him go.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 150,
  spawn: { x: -1.2, z: 0.4, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  toy: { kind: 'climb', start: [-3.6, 3.6], tower: { x0: 1.6, z0: 0.6, x1: 2.6, z1: 1.6, top: 0.88 }, maxSlope: 0.45, maxStep: 0.12 },
  build: t => t.shape((x, z) => 0.4 + noise(x, z) * 0.6 + mound(x, z, -0.2, 2.8, 1.5, 0.7) + mound(x, z, 3.9, -1.8, 1.4, 0.6) + mound(x, z, -2.6, -2.2, 1.4, 0.5)),
};
export default level;
