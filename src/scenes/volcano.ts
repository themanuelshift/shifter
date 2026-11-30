import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Volcano! (placeholder for the scene's agent to build on; see tools/design/kidbox.json). It's PoolToy's hose
// and picnic rule on Hose Attack's sand (the cone, the crater, the look and the lava tint are still to come):
// the "pool" is the dinosaurs' nest with no fill target, and the nest is the picnic that has to stay dry.
const level: Level = {
  id: 'volcano',
  title: 'Volcano!',
  blurb: "The toy volcano is going to blow! When it erupts, the lava will run straight down the old lava path into the dinosaurs' nest. Build a wall across the path, taller than the lava, and send it down the old gully instead.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 110, icon: '🌋',
  spawn: { x: -2.0, z: 1.6, heading: Math.PI / 2 },
  crew: [{ kind: 'dozer', x: -2.0, z: 1.6, heading: Math.PI / 2 }, { kind: 'excavator', x: -2.8, z: 2.8, heading: Math.PI / 2 }],
  walls: frame(), goals: [],
  toy: { kind: 'pool', pool: [1.9, 0], poolR: 0.5, depth: 0, hose: [-4.3, 0], source: [-4.3, 0], rate: 0.05, seconds: 12,
    picnic: { x0: 1.2, z0: -0.7, x1: 2.6, z1: 0.7 }, dolls: [], jump: false, drain: { x0: 5.0, z0: 3.4, x1: 6.1, z1: 5.0 },
    text: { goal: '🌋 Keep the lava out of the dinosaurs\' nest', brief: ['🌋 The volcano is going to blow, and the lava will run down the old lava path into the nest', 'Build a wall across the path, taller than the lava, and send it down the old gully instead'],
      win: 'The eggs are safe!', shallow: 'HOT FEET!', soaked: 'HOT FEET!<small>The lava ran into the nest. Build a wall across the lava path past the old gully, taller than the lava</small>' } },
  // Hose Attack's sand (levels.ts 'hose'): the lava path runs east along z = 0, the old gully leaves its south bank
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
    return h;
  }),
};
export default level;
