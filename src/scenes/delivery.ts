import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Dollhouse Moving Day. Cut and fill: a road through the dune, and a gentle, level ramp up to the platform, so the toy
// truck can carry the dolls' house to its new plot without it sliding off.
const level: Level = {
  id: 'delivery',
  icon: '🏠',
  title: 'Dollhouse Moving Day',
  blurb: "The dolls are moving house! Their whole dollhouse is on the back of the toy truck, and the new plot is up on the wooden platform, past a great big dune. The truck can't climb steep bits, and if the road leans sideways the house slides right off. Cut a road through the dune, push a gentle ramp up to the platform, then press G: it drives itself.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 310,
  spawn: { x: -1.0, z: 2.8, heading: Math.PI },
  walls: frame(), goals: [],
  // the briefing camera looks at the new plot up on the platform
  see: [[3.6, -3.8]],
  toy: {
    kind: 'delivery', look: 'house', start: [-4.4, 4.3], site: { x0: 2.6, z0: -4.8, x1: 4.6, z1: -2.8, top: 0.88 }, maxGrade: 0.3, maxTilt: 0.25, maxStep: 0.08,
    text: {
      goal: "🏠 Drive the dolls' house up to its new plot",
      brief: ["🏠 The toy truck has to carry the dolls' house all the way to the new plot up on the wooden platform", "It can't climb steep bits, and if the road leans sideways the house slides off. Cut through the dune and build a gentle ramp"],
      win: 'Home sweet home!',
      steep: "TOO STEEP!<small>The truck can't get up there with a house on. Make the ramp longer and gentler</small>",
      tip: 'WHOOPSIE!<small>The house slid off. Make the road level side to side</small>',
    },
  },
  build: t => t.shape((x, z) => 0.46 + noise(x, z) * 0.4 + 0.55 * Math.max(0, 1 - ((z - 0.6) / 1.1) ** 2)),
};
export default level;
