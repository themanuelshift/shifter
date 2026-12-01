import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Army Men Can't Swim: the tan army climbs over any sand, but not through water. Two ponds reach in from the
// side walls, right across the sandbox, and leave one dry gap in the middle (chalked). Dig a trench across it,
// from water to water, and both ponds pour in to finish the moat.

/** how far (x, z) is outside a rectangle, 0 inside */
const out = (x: number, z: number, x0: number, z0: number, x1: number, z1: number) => Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1));
/** about how far (x, z) is outside an ellipse, 0 inside */
const oval = (x: number, z: number, cx: number, cz: number, rx: number, rz: number) => Math.max(0, (Math.hypot((x - cx) / rx, (z - cz) / rz) - 1) * Math.min(rx, rz));
/** the pond bed: 1 in the ponds, easing to 0 over 0.3 round their edges */
const bed = (d: number) => d <= 0 ? 1 : d < 0.3 ? (1 + Math.cos(Math.PI * d / 0.3)) / 2 : 0;

// the gap: the ponds' ends are G either side of x = 0 (the water stops about 0.14 short of that, so the dry gap is
// about 1.4 across), and they run Z either side of z = 0
const G = 0.85, Z = 0.55;

const level: Level = {
  id: 'armymoat',
  title: "Army Men Can't Swim",
  blurb: "The tan army is marching on your sandcastle! They're tough: they can climb over ANY sand. But army men can't swim, and two ponds stretch right across the sandbox. There's just one dry gap in the middle. Dig a trench across it, from water to water, and the ponds pour in to cut them off.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 120, icon: '🪖',
  machine: 'excavator',
  // parked on the castle side, beside the gap and facing it: from the camera behind it you see the whole chalk line
  // (in front of the gap its arm hid the dig, and the men lined up there), and it reaches both ends of the trench
  spawn: { x: 0.6, z: -1.1, heading: -0.5 },
  crew: [{ kind: 'excavator', x: 0.6, z: -1.1, heading: -0.5 }],
  walls: [...frame(), { x0: 1.2, z0: -3.6, x1: 2.4, z1: -2.4, h: 1.0, kind: 'castle' }],
  goals: [],
  toy: { kind: 'invade', who: 'army', from: [-3.4, 3.6], goal: [1.8, -2.1], near: 0.4, count: 5, rules: { maxSlope: 1.5, maxStep: 0.25, maxDrop: 99 },
    pond: { seed: [-3.6, 0], more: [[3.4, 0]], level: 0.36, deep: 0.006 }, front: [0, -1.3], base: [-3.4, 3.6],
    castle: { x0: 1.2, z0: -3.6, x1: 2.4, z1: -2.4, top: 1.0 }, dig: [[-G, 0], [G, 0]],
    text: {
      goal: '🪖 Dig across the gap so the tan army can\'t reach your castle',
      brief: ['🪖 The tan army is marching on your sandcastle. They climb over any sand, but army men can\'t swim',
        'Two ponds reach right across the sandbox. Dig a trench along the chalk, across the dry gap from one pond to the other, deep enough to fill with water',
        'Dump the sand somewhere else: a heap in the water makes a bridge. <kbd>Z</kbd> <kbd>X</kbd> turn the camera if the digger\'s in your way'],
      win: 'Splash! The tan army can\'t swim. Your castle is safe!',
      fail: 'THEY TOOK THE CASTLE!<small>They found a dry way across: follow their footprints. Dig right across the gap, from pond to pond</small>',
    } },
  build: t => t.shape((x, z) => {
    // the duck's pond on the west, the other on the east: each a band out from its wall with a rounder belly
    const w = Math.max(bed(out(x, z, -6.6, -Z, -G, Z)), bed(oval(x, z, -3.6, 0.05, 1.7, 1.15)));
    const e = Math.max(bed(out(x, z, G, -Z, 6.6, Z)), bed(oval(x, z, 3.5, -0.1, 1.5, 1.0)));
    return 0.5 + noise(x, z) * 0.4 - 0.26 * Math.max(w, e);
  }),
};
export default level;
