import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Army Men Can't Swim: the tan army climbs over any sand, but not through water. The duck pond already guards two
// sides of your sandcastle; dig a moat across the dry neck by the fence and the pond pours in to finish the job.

/** how far (x, z) is outside a rectangle, 0 inside */
const out = (x: number, z: number, x0: number, z0: number, x1: number, z1: number) => Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1));
/** the pond bed: 1 in the bands, easing to 0 over 0.3 round their edges */
const bed = (d: number) => d <= 0 ? 1 : d < 0.3 ? (1 + Math.cos(Math.PI * d / 0.3)) / 2 : 0;

const level: Level = {
  id: 'armymoat',
  title: "Army Men Can't Swim",
  blurb: "The tan army is marching on your sandcastle! They're tough: they can climb over ANY sand wall. But army men can't swim. Dig a moat from the duck pond right up to the fence, so the water cuts them off.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 110, icon: '🪖',
  machine: 'excavator',
  spawn: { x: 5.3, z: -0.3, heading: Math.PI },
  crew: [{ kind: 'excavator', x: 5.3, z: -0.3, heading: Math.PI }],
  walls: [...frame(), { x0: 2.6, z0: -4.8, x1: 3.8, z1: -3.6, h: 1.0, kind: 'castle' }],
  goals: [],
  toy: { kind: 'invade', who: 'army', from: [-4.4, 4.2], goal: [3.2, -3.3], near: 0.4, count: 5, rules: { maxSlope: 1.5, maxStep: 0.25, maxDrop: 99 },
    pond: { seed: [2.0, -1.9], level: 0.36, deep: 0.006 }, front: [5.4, -2.7], base: [-4.4, 4.2], castle: { x0: 2.6, z0: -4.8, x1: 3.8, z1: -3.6, top: 1.0 },
    text: {
      goal: '🪖 Dig a moat so the tan army can\'t get to your castle',
      brief: ['🪖 The tan army is marching on your sandcastle. They climb over any sand, but army men can\'t swim',
        'The duck pond guards two sides. Dig a trench from the pond right up to the fence, deep enough to fill with water',
        'Dump the sand somewhere else: a heap in the water makes a bridge'],
      win: 'Splash! The tan army can\'t swim. Your castle is safe!',
      fail: 'THEY TOOK THE CASTLE!<small>They walked across a dry bit. Dig the moat all the way from the pond to the fence, deep enough to fill with water</small>',
    } },
  build: t => t.shape((x, z) => {
    const a = bed(out(x, z, -0.6, -2.5, 4.6, -1.3)), b = bed(out(x, z, -0.6, -6.6, 0.6, -1.3));
    return 0.5 + noise(x, z) * 0.4 - 0.26 * Math.max(a, b);
  }),
};
export default level;
