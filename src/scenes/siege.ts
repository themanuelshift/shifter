import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Big sister's water balloons against the toy soldiers at the bottom of the slope.
const level: Level = {
  id: 'siege',
  title: 'Sandcastle Siege',
  blurb: "Big sister's coming with water balloons, and your toy soldiers are standing right at the bottom of the slope. Build them a fort before she throws: walls tall and thick enough that the water can't pour over, or a moat to lead it away.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 150, sticks: 3,
  spawn: { x: -1.4, z: -0.4, heading: Math.PI / 2 },
  walls: frame(), goals: [],
  // the briefing camera looks at the soldiers, then where the balloons land (the chalk X's)
  see: [[2.1, 1.9], [2.2, -0.3]],
  toy: { kind: 'siege', soldiers: [[1.6, 1.8], [2.5, 1.4], [2.1, 2.6]], from: [2.0, -8.0],
    balloons: [{ x: 2.0, z: -0.4, t: 0.5, vol: 0.12 }, { x: 1.0, z: 0.2, t: 1.6, vol: 0.12 }, { x: 3.0, z: 0.0, t: 2.7, vol: 0.12 },
      { x: 2.2, z: -1.3, t: 3.8, vol: 0.12 }, { x: 1.4, z: -0.6, t: 4.9, vol: 0.12 }, { x: 3.4, z: 0.4, t: 6.0, vol: 0.12 }] },
  build: t => t.shape((x, z) => 0.52 - 0.035 * z + noise(x, z) * 0.5 + mound(x, z, -1.6, -1.8, 1.6, 0.5) + mound(x, z, 4.3, 3.8, 1.2, 0.4) - mound(x, z, 2.1, 2.0, 1.3, 0.08)),
};
export default level;
