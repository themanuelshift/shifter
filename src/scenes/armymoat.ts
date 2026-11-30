import type { Level } from '../levels';
import { frame, noise } from '../shape';

// Army Men Can't Swim (placeholder: flat sand and the stub toy, for the scene's agent to build on; see
// tools/design/kidbox.json). The same toy as Alien Invasion, with who = 'army' and the pond.
const level: Level = {
  id: 'armymoat',
  title: "Army Men Can't Swim",
  blurb: "The tan army is marching on your sandcastle! They're tough: they can climb over ANY sand wall. But army men can't swim. Dig a moat from the duck pond to the fence, so the water cuts them off.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 110, icon: '🪖',
  machine: 'excavator',
  spawn: { x: 5.3, z: -0.3, heading: Math.PI },
  crew: [{ kind: 'excavator', x: 5.3, z: -0.3, heading: Math.PI }],
  walls: [...frame(), { x0: 2.6, z0: -4.8, x1: 3.8, z1: -3.6, h: 1.0, kind: 'castle' }],
  goals: [],
  toy: { kind: 'invade', who: 'army', from: [-4.4, 4.2], goal: [3.2, -3.3], near: 0.4, count: 5, rules: { maxSlope: 1.5, maxStep: 0.25, maxDrop: 99 },
    pond: { seed: [2.0, -1.9], level: 0.36, deep: 0.03 }, base: [-4.4, 4.2] },
  build: t => t.shape((x, z) => 0.5 + noise(x, z) * 0.4),
};
export default level;
