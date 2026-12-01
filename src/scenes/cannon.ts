import type { Level } from '../levels';
import { frame, mound, noise } from '../shape';

// Army Attack: Cannonball Fort. The tan army's two cannons sit in the west corners and roll six iron cannonballs
// at the princess's castle in the east. The sand falls gently toward the castle, so a ball keeps rolling all
// the way unless something stops it, and a ball over the chalk line on the castle lawn (x 2.6) is a BONK. Two
// heaps of sand sit just outside the balls' lanes: push them together into a hill across the middle (taller
// than the blade). Each cannon aims at its own half of the castle, so the lanes stay apart: the one stick can
// wall off one cannon's lane (it catches all three of its balls), and the other side still needs the hill.
// The sand's low (0.3) so a stick stands well clear of it. The balls come out at 2.8, fast enough that the little
// ridge one cut pass leaves won't stop them: it takes a real hill (two pushes a side, or a stick and two pushes).
// North cannon (-z) fires first, then they take turns once a second from 0.8 s.
const AIM_N = [-0.3, -0.7, -0.5], AIM_S = [0.3, 0.7, 0.5];
const level: Level = {
  id: 'cannon',
  icon: '🪖',
  title: 'Army Attack: Cannonball Fort',
  blurb: "Attack! The tan army has two toy cannons, and they're rolling big cannonballs at the princess's castle. Don't let a single one over the chalk line! Build a hill they can't roll over. You've got one popsicle stick too: it bounces them right back!",
  tier: 'Sandbox', stage: 'play', pay: 0, needXp: 0, par: 110, sticks: 1, exactSticks: true,
  spawn: { x: -1.0, z: 0, heading: Math.PI / 2 },
  walls: [...frame(), { x0: 3.6, z0: -0.8, x1: 4.8, z1: 0.8, h: 1.0, kind: 'castle' }],
  goals: [],
  // the briefing camera looks at the princess's castle, then the north cannon (it fires first)
  see: [[4.2, 0], [-5.2, -3.5]],
  toy: { kind: 'cannon', cannons: [[-5.2, -3.5], [-5.2, 3.5]], speed: 2.8, castle: { x0: 3.6, z0: -0.8, x1: 4.8, z1: 0.8 }, near: 0.2, lawn: 2.6,
    shots: [0, 1, 2, 3, 4, 5].map(i => ({ gun: i % 2, t: 0.8 + i, at: [4.0, (i % 2 ? AIM_S : AIM_N)[i >> 1]] as [number, number] })) },
  build: t => t.shape((x, z) => 0.3 - 0.02 * x + noise(x, z) * 0.3 + mound(x, z, 0.4, -2.9, 1.1, 0.45) + mound(x, z, 0.4, 2.9, 1.1, 0.45)),
};
export default level;
