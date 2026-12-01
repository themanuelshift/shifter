import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// (was 'pool', which the grown-up Dig the Pool also used: see the save migration in progress.ts)
const level: Level = {
  id: 'poolparty',
  title: "Dolls' Pool Party",
  blurb: "The dolls want a swim! The hose fills their pool, but it gives more water than the pool holds, and the spare runs straight for the picnic blanket. Give the spare water a way down the drain, and keep the sandwiches dry.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 150,
  spawn: { x: -3.2, z: -2.2, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  // the briefing camera looks at the picnic blanket, then the drain the spare water can go down
  see: [[2.1, 0.4], [-1.0, 3.3]],
  toy: { kind: 'pool', pool: [-1.0, 0.4], poolR: 0.9, depth: 0.12, hose: [-2.5, 0.4], rate: 0.06, seconds: 10,
    picnic: { x0: 1.5, z0: -0.1, x1: 2.7, z1: 0.9 }, dolls: [[-1.0, -0.8], [0.25, 1.0], [-2.1, 1.4]], drain: { x0: -1.5, z0: 3.0, x1: -0.5, z1: 3.6 } },
  build: t => t.shape((x, z) => 0.5 - 0.03 * x + noise(x, z) * 0.4 - mound(x, z, -1.0, 0.4, 0.95, 0.26) + mound(x, z, -3.4, -3.0, 1.4, 0.45) + mound(x, z, 3.6, 3.4, 1.3, 0.4)),
};
export default level;
