import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Float the Pirate Ship: the sea along the west fence, a beach, and Captain Sandbeard's ship stuck in a hollow
// inland. The tide only comes up to the mark on the jetty post, so you dig a channel from the sea to the ship,
// deeper than the mark, and the water finds its level all the way in (fill.ts).
const SHIP: [number, number] = [-1.2, 0.4];

const level: Level = {
  id: 'pirate',
  title: 'Float the Pirate Ship',
  blurb: "Arrr! Captain Sandbeard's ship got stuck on the sand when the tide went out. When the tide comes back in, the sea will only come up to the blue mark on the jetty post. Dig a channel from the sea to the ship, deeper than the mark, so the water can float it off!",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 160,
  machine: 'excavator',
  spawn: { x: -2.9, z: 1.9, heading: -Math.PI / 2 },
  crew: [{ kind: 'excavator', x: -2.9, z: 1.9, heading: -Math.PI / 2 }],
  walls: frame(), goals: [],
  // the briefing camera looks at the ship
  see: [[-1.2, 0.4]],
  toy: { kind: 'float', ship: SHIP, heading: -0.93, side: 'w', low: 0.34, high: 0.42, rise: 5, need: 0.08, post: [-5.25, 1.3], crab: [-3.75, -0.5] },
  build: t => t.shape((x, z) => {
    // the sea bed, then a beach rising out of it, then the dunes inland
    const n = noise(x, z);
    const h = x < -4.8 ? 0.26 + n * 0.2 : x < -3.6 ? 0.3 + (x + 4.8) / 1.2 * 0.2 + n * 0.3 : 0.5 + n * 0.4;
    // the hollow the ship is stuck in: flat at 0.30 under her, rising gently all round
    const d = Math.hypot(x - SHIP[0], z - SHIP[1]);
    return Math.min(h, 0.3 + Math.max(0, d - 0.4) * 0.55);
  }),
};
export default level;
