// Race Day check: lay a scene's staked track, heap sand against the outside of every bend (berms, the easy
// way to bank), and race it flat out (W held, never braking). Does it beat Captain Sandy?
// usage: npx tsx tools/bermtest.ts <levelId> [bermHeight=0.3] [flat|auto]
import { Terrain } from '../src/terrain';
import { Water } from '../src/water';
import { LEVELS, GRID, CELL } from '../src/levels';
import { makeToy } from '../src/toys';

const [id, hArg = '0.3', mode = 'flat'] = process.argv.slice(2);
const L = LEVELS.find(l => l.id === id)!;
const t = new Terrain(GRID, CELL);
L.build(t);
const wallTop = new Float32Array(GRID * GRID);
for (const w of L.walls) {
  t.markSolidRect(w.x0, w.z0, w.x1, w.z1);
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const x = t.wx(i), z = t.wz(j); if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) wallTop[t.idx(i, j)] = w.h; }
}
for (let i = 0; i < 400; i++) if (t.relax() < 1e-3) break;
const noop = () => {};
const toy = makeToy(L.toy!, { terrain: t, wallTop, water: new Water(t, wallTop), fx: new Proxy({}, { get: () => noop }) as never, sound: { hit: noop, roll: noop, splash: noop, go: noop, say: noop, fx: noop, loop: noop }, shake: noop, machines: () => [] }) as any;
toy.setup();
const stakes: string = (L.toy as any).stakes ?? '';
for (const k of stakes) if (!toy.track.lay(k)) console.log('piece', k, 'would not go:', toy.track.says);
console.log('closed:', toy.track.closed);
const H = +hArg;
if (H > 0) {
  const P = toy.profile();
  // a heap along the outside of each bend: up H at 0.35-0.7 out from the track's line, tailing off beyond
  const lift = new Float32Array(GRID * GRID);
  for (let s = 0; s < P.n; s++) {
    const sk = Math.sign(P.k[s]); if (!sk || P.bridge[s]) continue;
    const rx = -Math.cos(P.hd[s]) * sk, rz = Math.sin(P.hd[s]) * sk;
    for (let o = 0.3; o <= 1.0; o += 0.05) {
      const x = P.x[s] + rx * o, z = P.z[s] + rz * o, i = Math.round(t.gi(x)), j = Math.round(t.gi(z));
      if (!t.inBounds(i, j)) continue;
      const k = t.idx(i, j), want = o < 0.7 ? H : H * Math.max(0, 1 - (o - 0.7) / 0.3);
      lift[k] = Math.max(lift[k], want);
    }
  }
  for (let k = 0; k < lift.length; k++) if (!t.solid[k]) t.h[k] += lift[k];
  for (let i = 0; i < 300; i++) if (t.relax() < 1e-4) break;
}
toy.rebuild?.();
if (mode === 'flat') (globalThis as any).RACE = 'flat';
toy.start();
let r = 'running', time = 0;
while (r === 'running' && time < 120) { r = toy.update(1 / 60); time += 1 / 60; }
console.log(`${id} berms ${H}, ${mode}: ${r} — ${(r === 'win' ? toy.winMsg : toy.failMsg).replace(/<[^>]+>/g, ' ')} crashes=${toy.crashes}`);
if (toy.report) console.log(toy.report());
