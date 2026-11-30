import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Float the Pirate Ship (placeholder: flat sand and the stub toy, for the scene's agent to build on; see
// tools/design/kidbox.json)
const level: Level = {
  id: 'pirate',
  title: 'Float the Pirate Ship',
  blurb: "Arrr! Captain Sandbeard's ship got stuck on the sand when the tide went out. When the tide comes back in, the sea will only come up to the mark on the post. Dig a channel from the sea to the ship, deeper than the mark, so the water can float it off!",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 160,
  machine: 'excavator',
  spawn: { x: -2.9, z: 1.9, heading: -Math.PI / 2 },
  crew: [{ kind: 'excavator', x: -2.9, z: 1.9, heading: -Math.PI / 2 }],
  walls: frame(), goals: [],
  toy: { kind: 'float', ship: [-1.2, 0.4], side: 'w', low: 0.34, high: 0.42, rise: 5, need: 0.08, post: [-4.3, 1.3] },
  build: t => t.shape((x, z) => 0.5 + noise(x, z) * 0.4),
};
export default level;
