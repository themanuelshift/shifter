import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// The toy digger's first scene (coached, see coach.ts): reach over the garden fence and dig the pool deep.
const level: Level = {
  id: 'deepend',
  title: 'The Deep End',
  blurb: "The dolls' garden has a fence round it now, and their pool is only a puddle. When the hose comes on, all that water has to fit in the pool or it'll swamp their tea party. The dozer can't get in, but the toy digger can reach over: dig the pool deep (dump the sand outside), then G.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 180,
  machine: 'excavator',
  spawn: { x: -3.2, z: 2.6, heading: Math.PI * 0.75 },
  crew: [{ kind: 'excavator', x: -3.2, z: 2.6, heading: Math.PI * 0.75 }],
  walls: [...frame(),
    { x0: -2.3, z0: -0.9, x1: 0.3, z1: -0.8, h: 0.7, kind: 'stick' }, { x0: -2.3, z0: 1.6, x1: 0.3, z1: 1.7, h: 0.7, kind: 'stick' },
    { x0: -2.3, z0: -0.9, x1: -2.2, z1: 1.7, h: 0.7, kind: 'stick' }, { x0: 0.2, z0: -0.9, x1: 0.3, z1: 1.7, h: 0.7, kind: 'stick' }],
  goals: [],
  toy: { kind: 'pool', pool: [-1.15, 0.55], poolR: 0.7, depth: 0.2, hose: [-3.0, 0.55], rate: 0.03, seconds: 10,
    picnic: { x0: -0.6, z0: -0.6, x1: 0.05, z1: 0.0 }, dolls: [[-1.9, -0.5], [-0.3, 1.35], [-1.9, 1.35]] },
  build: t => t.shape((x, z) => 0.48 - 0.02 * x + noise(x, z) * 0.3 - mound(x, z, -1.15, 0.55, 0.75, 0.08) + mound(x, z, 2.6, 2.6, 1.6, 0.4)),
};
export default level;
