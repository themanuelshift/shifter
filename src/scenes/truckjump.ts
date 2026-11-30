import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// The pull-back monster truck has to jump the river: a launch ramp right up to the bank, and somewhere to land.
const level: Level = {
  id: 'truckjump',
  title: 'Monster Truck Jump',
  blurb: "Your pull-back monster truck wants to jump the river. Wound up, it just goes straight. Build it a launch ramp right up to the riverbank and somewhere to land on the far side, then press G and let it rip.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 120, sticks: 2,
  spawn: { x: -2.4, z: 1.8, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  toy: { kind: 'truck', start: [-4.9, 0], heading: Math.PI / 2, speed: 6,
    river: { x0: 0.4, z0: -6.4, x1: 1.6, z1: 6.4 }, finish: { x0: 3.4, z0: -1.4, x1: 5.4, z1: 1.4 } },
  build: t => t.shape((x, z) => 0.45 + noise(x, z) * 0.6 + mound(x, z, -1.9, 2.6, 1.5, 0.55) + mound(x, z, -1.9, -2.6, 1.4, 0.5) + mound(x, z, 3.0, -2.8, 1.3, 0.45)),
};
export default level;
