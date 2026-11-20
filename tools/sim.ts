// Headless mechanics test: scripted dozer drives in level 1.
import { Terrain } from '../src/terrain';
import { Dozer } from '../src/dozer';
import { LEVELS, GRID, CELL } from '../src/levels';
import * as THREE from 'three';
const L = LEVELS[+(process.argv[2] ?? 0)];
const t = new Terrain(GRID, CELL);
L.build(t); for (const w of L.walls) t.markSolidRect(w.x0, w.z0, w.x1, w.z1);
for (let i = 0; i < 400; i++) if (t.relax() < 1e-3) break;
const d = new Dozer(t); d.place(L.spawn.x, L.spawn.z, L.spawn.heading);
const camFwd = new THREE.Vector2(-1, -1).normalize(), camRight = new THREE.Vector2(-camFwd.y, camFwd.x);
const sand0 = t.totalSand();
function goal() { return L.goals.map(g => { let ok=0,tot=0; for (let j=0;j<GRID;j++) for (let i=0;i<GRID;i++){const x=t.wx(i),z=t.wz(j),k=t.idx(i,j); if(t.solid[k]||x<g.x0||x>g.x1||z<g.z0||z>g.z1)continue; tot++; const h=t.h[k]; if(g.type==='fill'?h>=g.target-0.03:h<=g.target+0.03)ok++;} return (ok/tot).toFixed(2);}).join(','); }
// drive in world direction (wx,wz): convert to screen stick
function stick(wx: number, wz: number) { return { moveX: wx*camRight.x+wz*camRight.y, moveY: wx*camFwd.x+wz*camFwd.y }; }
const script = JSON.parse(process.argv[3] ?? '[]') as [number, number, number, number, number][]; // secs, wx, wz, gear, cut
let time = 0;
for (const [secs, wx, wz, gear, cut] of script) {
  for (let f = 0; f < secs * 60; f++) {
    const s = stick(wx, wz);
    const inp: any = { ...s, cut: cut===1, raise: cut===-1, gearUp: d.gear < gear, gearDown: d.gear > gear, reset: false, pause: false, confirm: false, zoom: 0, usingPad: false };
    d.update(1/60, inp, camFwd, camRight, false);
    d.markBlade(t.block); for (let i = 0; i < 3; i++) t.relax();
    time += 1/60;
  }
  console.log(`t=${time.toFixed(1)} pos=(${d.pos.x.toFixed(2)},${d.pos.y.toFixed(2)}) hd=${d.heading.toFixed(2)} v=${d.v.toFixed(2)} gear=${d.gear+1} load=${d.load.toFixed(2)} bur=${d.buriedRatio.toFixed(2)} blocked=${d.blocked} goal=${goal()}`);
}
console.log('sand conserved:', sand0.toFixed(3), t.totalSand().toFixed(3));
for (const zz of [-0.8, -0.4, 0, 0.4, 0.8]) {
  const j = Math.round(t.gi(zz)); let row = '';
  for (let x = -1.0; x <= 1.01; x += 0.1) row += t.h[t.idx(Math.round(t.gi(x)), j)].toFixed(2) + ' ';
  console.log('z=' + zz, row);
}
