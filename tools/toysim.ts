// Headless toy test: build a toy scene, optionally reshape the sand with a carve script, press "Let's see!"
// and trace what the toy does.
// usage: npx tsx tools/toysim.ts <levelId> [carve.js] [traceEvery=0.5]
import { readFileSync } from 'fs';
import * as THREE from 'three';
import { Terrain } from '../src/terrain';
import { Water } from '../src/water';
import { LEVELS, GRID, CELL } from '../src/levels';
import { makeToy } from '../src/toys';

const [id, carve, every = '0.5'] = process.argv.slice(2);
const L = LEVELS.find(l => l.id === id)!;
if (!L?.toy) throw new Error('not a toy level: ' + id);
const t = new Terrain(GRID, CELL);
L.build(t);
const wallTop = new Float32Array(GRID * GRID);
for (const w of L.walls) {
  t.markSolidRect(w.x0, w.z0, w.x1, w.z1);
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const x = t.wx(i), z = t.wz(j); if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) wallTop[t.idx(i, j)] = w.h; }
}
for (let i = 0; i < 400; i++) if (t.relax() < 1e-3) break;
const water = new Water(t, wallTop);
const noop = () => {};
const fx = new Proxy({}, { get: () => noop }) as never;
const toy = makeToy(L.toy, { terrain: t, wallTop, water, fx, sound: { hit: noop, roll: noop, splash: noop, go: noop, say: noop, fx: noop, loop: noop }, shake: noop, machines: () => [] });
toy.setup();
const g = new THREE.Group();
try { toy.visuals(g); } catch (e) { console.log('(visuals skipped:', String(e).slice(0, 60), ')'); }
if (carve) {
  (globalThis as any).window = { __shifter: { terrain: t } };
  const lib = readFileSync('tools/toycarve/lib.js', 'utf8'), code = readFileSync(carve, 'utf8');
  console.log('carve:', eval(lib + '\n' + code));
  for (let i = 0; i < 200; i++) if (t.relax() < 1e-4) break;   // the sand settles, as it would in the game
}
if (process.env.LINE) {
  const [ax, az, bx, bz] = process.env.LINE.split(',').map(Number); let row = '';
  for (let u = 0; u <= 1.0001; u += 0.04) { const x = ax + (bx - ax) * u, z = az + (bz - az) * u, i = Math.round(t.gi(x)), j = Math.round(t.gi(z)), k = t.idx(i, j); row += (t.solid[k] ? '#' + wallTop[k].toFixed(2) : t.h[k].toFixed(2)) + ' '; }
  console.log('line:', row);
}
toy.start();
let r = 'running', time = 0, next = 0;
const dt = 1 / 60;
while (r === 'running' && time < 60) {
  r = toy.update(dt); time += dt;
  for (let k = 0; k < 3; k++) t.relax();
  if (time >= next) { next += +every; const f = toy.focus; console.log(`t=${time.toFixed(2)} focus=(${f.x.toFixed(2)}, ${f.y.toFixed(2)}, ${f.z.toFixed(2)})${(toy as any).trace ? ' ' + (toy as any).trace() : ''}`); }
}
console.log(`${id}: ${r} after ${time.toFixed(1)}s — ${(r === 'win' ? toy.winMsg : toy.failMsg).replace(/<[^>]+>/g, ' ')}`);
