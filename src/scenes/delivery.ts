import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Cut and fill: a road through the dune, and a gentle ramp up to the platform for the toy dump truck.
const level: Level = {
  id: 'delivery',
  title: 'Delivery Day',
  blurb: "The toy dump truck has a load for the sandcastle building site up on the wooden platform, and a great big dune is in the way. It can't climb anything steep, and it tips if it leans too far sideways. Cut it a road through the dune and build a gentle ramp up to the platform, then G: it drives itself.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 230,
  spawn: { x: -1.0, z: 2.8, heading: Math.PI },
  walls: frame(), goals: [],
  toy: { kind: 'delivery', start: [-4.4, 4.3], site: { x0: 2.6, z0: -4.8, x1: 4.6, z1: -2.8, top: 0.88 }, maxGrade: 0.3, maxTilt: 0.25, maxStep: 0.08 },
  build: t => t.shape((x, z) => 0.46 + noise(x, z) * 0.4 + 0.55 * Math.max(0, 1 - ((z - 0.6) / 1.1) ** 2)),
};
export default level;
