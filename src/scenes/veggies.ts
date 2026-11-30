import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// A ditch through the hump with the toy digger, so the hose water gets to the veg patch, not the tea party.
const level: Level = {
  id: 'veggies',
  title: 'Water the Veggies',
  blurb: "Dad's tomato patch is way over the other side of a sandy hump from the tap, and left alone the hose water just runs downhill into the dolls' tea party. Dig a ditch from the hose right through the hump to the veg patch with the digger, then G and turn the tap on.",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 230,
  machine: 'excavator',
  spawn: { x: -3.4, z: -3.0, heading: Math.PI / 2 },
  crew: [{ kind: 'excavator', x: -3.4, z: -3.0, heading: Math.PI / 2 }],
  walls: frame(), goals: [],
  toy: { kind: 'pool', pool: [1.5, -1.3], poolR: 0.6, depth: 0.05, hose: [-3.8, -1.0], source: [-3.3, -1.0], rate: 0.035, seconds: 12,
    picnic: { x0: -2.6, z0: 1.0, x1: -1.4, z1: 1.9 }, dolls: [[-3.0, 1.9], [-1.0, 1.8]], jump: false,
    text: { goal: '🍅 Water the veg patch, keep the tea party dry', brief: ['🍅 Get the hose water over the hump to the vegetable patch', "Left alone it runs downhill into the dolls' tea party. Dig it a ditch"], win: 'The tomatoes are watered!', shallow: 'THIRSTY TOMATOES!', soaked: 'OH NO, THE TEA PARTY!<small>The water ran downhill onto the blanket. Dig it a ditch to the veg patch</small>' } },
  build: t => t.shape((x, z) => 0.5 - 0.02 * x - 0.03 * z + noise(x, z) * 0.35 + mound(x, z, -0.9, -1.2, 1.2, 0.18) - mound(x, z, 1.5, -1.3, 0.65, 0.06)),
};
export default level;
