import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Volcano! A sand volcano at the west end of the box spills lava through a notch in its crater rim, and the lava
// runs east down the old lava path into the dinosaurs' nest. A wall across the path, just past where the old gully
// leaves it, turns the lava down the gully to the lava lake instead. PoolToy with look 'volcano': the "pool" is the
// nest with no fill target (depth 0), and the nest is the picnic that has to stay dry.
export const CONE = { x: -4.3, z: 0, r: 1.7, h: 0.6, crater: 0.5 };

const level: Level = {
  id: 'volcano',
  title: 'Volcano!',
  blurb: "The toy volcano is gonna BLOW! The lava will zoom down the old lava path right into the dinosaurs' nest. Build a big wall across the path, taller than the lava, so it goes down the old gully to the lava lake instead.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 110, icon: '🌋',
  spawn: { x: -2.0, z: 1.6, heading: Math.PI / 2 },
  crew: [{ kind: 'dozer', x: -2.0, z: 1.6, heading: Math.PI / 2 }, { kind: 'excavator', x: -2.8, z: 2.8, heading: Math.PI / 2 }],
  walls: frame(), goals: [],
  // the briefing camera looks at the dinosaurs' nest
  see: [[1.9, 0]],
  toy: { kind: 'pool', look: 'volcano', pool: [1.9, 0], poolR: 0.5, depth: 0, hose: [CONE.x, CONE.z], source: [CONE.x, CONE.z], rate: 0.07, seconds: 12,
    picnic: { x0: 1.2, z0: -0.7, x1: 2.6, z1: 0.7 }, dolls: [], jump: false, drain: { x0: 5.0, z0: 3.4, x1: 6.1, z1: 5.0 },
    text: { goal: '🌋 Keep the lava out of the dinosaur nest',
      brief: ['🌋 The volcano is gonna blow! The lava will run down the old lava path (the dark patches) right into the dino nest', 'The yellow arrows show the old gully. Build a big wall across the lava path just past the first arrow, from bank to bank, and the lava goes down the gully to the lava lake'],
      win: 'The eggs hatched! Hello, babies!', shallow: 'HOT FEET!',
      soaked: 'HOT FEET!<small>The lava ran into the nest. Build a bigger wall right across the dark lava path, just past the first yellow arrow</small>' } },
  // Hose Attack's sand (levels.ts 'hose'): the lava path runs east along z = 0, the old gully leaves its south bank
  // and runs off to the lava lake in the corner. Plus the volcano at the top of the path
  build: t => t.shape((x, z) => {
    let h = 0.62 - 0.035 * x - 0.025 * z + noise(x, z) * 0.4 + mound(x, z, -2.4, -3.4, 1.4, 0.35) + mound(x, z, 3.6, -3.4, 1.4, 0.3);
    if (x < 1.6) h -= 0.1 * Math.exp(-(z * z) / 0.16) * Math.min(1, (1.6 - x) / 0.6);
    const leg = (ax: number, az: number, bx: number, bz: number, start: boolean) => {
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      const u = ((x - ax) * dx + (z - az) * dz) / L2, uc = Math.max(0, Math.min(1, u));
      const d = Math.hypot(x - ax - uc * dx, z - az - uc * dz);
      return u < -0.05 || !start && u < 0 ? 0 : 0.1 * (start ? Math.min(1, (u + 0.05) * 5) : 1) * Math.exp(-(d * d) / 0.12);
    };
    h -= Math.max(leg(-1.4, 0.62, -0.6, 3.2, true), leg(-0.6, 3.2, 5.6, 4.2, false));
    // the volcano: a cone with a soft foot, a crater bowl on top, and a notch in the rim on the east side
    const d = Math.hypot(x - CONE.x, z - CONE.z);
    if (d < CONE.r) {
      const u = d / CONE.r, rimU = CONE.crater / CONE.r;
      let c = CONE.h * (u < rimU ? 1 - rimU : (1 - u) * (1 - u * 0.25) / (1 - rimU * 0.25));
      if (u > 0.85) c *= 1 - Math.pow((u - 0.85) / 0.15, 2) * 0.3;
      if (d < CONE.crater) c -= 0.14 * (1 - Math.pow(d / CONE.crater, 2));
      // the notch: a shallow groove down the east rim, so the lava spills toward the path
      if (x > CONE.x) c -= 0.1 * Math.exp(-((z - CONE.z) ** 2) / 0.025) * Math.min(1, Math.max(0, (d - 0.2) / 0.25));
      h += c;
    }
    return h;
  }),
};
export default level;
