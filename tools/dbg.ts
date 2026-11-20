import { Terrain } from '../src/terrain';
import { Dozer } from '../src/dozer';
import { LEVELS, GRID, CELL } from '../src/levels';
import * as THREE from 'three';
const L = LEVELS[+(process.argv[3] ?? 0)];
const t = new Terrain(GRID, CELL);
L.build(t); for (const w of L.walls) t.markSolidRect(w.x0, w.z0, w.x1, w.z1);
for (let i = 0; i < 400; i++) if (t.relax() < 1e-3) break;
const d = new Dozer(t); const [px,pz,ph]=JSON.parse(process.argv[4] ?? "[-4.6,-0.3,1.5708]"); d.place(px,pz,ph);
const camFwd = new THREE.Vector2(-1, -1).normalize(), camRight = new THREE.Vector2(-camFwd.y, camFwd.x);
const cut = process.argv[2] === 'cut';
for (let f = 0; f < 60*5; f++) {
  const fw=[Math.sin(d.heading),Math.cos(d.heading)]; const inp: any = { moveX: fw[0]*camRight.x+fw[1]*camRight.y, moveY: fw[0]*camFwd.x+fw[1]*camFwd.y, cut, raise: false, gearUp: false, gearDown: false };
  d.update(1/60, inp, camFwd, camRight, false);
  d.markBlade(t.block); for (let i = 0; i < 3; i++) t.relax();
  if (f % 15 === 0) { const bx = d.pos.x; console.log(`x=${d.pos.x.toFixed(2)} z=${d.pos.y.toFixed(2)} gY=${d.groundY.toFixed(3)} slope=${(d as any).slope.toFixed(2)} hAtBlade=${t.heightAt(bx, d.pos.y).toFixed(3)} hAhead=${t.heightAt(bx+0.3, d.pos.y).toFixed(3)} load=${d.load.toFixed(2)} v=${d.v.toFixed(2)}`); }
}
