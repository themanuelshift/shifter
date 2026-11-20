// Excavator autopilot: node tools/exauto.ts <level> '<json {park:[x,z,heading], dig:[[x,z]...], dump:[[x,z]...]}>'
import { Terrain } from '../src/terrain';
import { Excavator } from '../src/excavator';
import { LEVELS, GRID, CELL } from '../src/levels';
import * as THREE from 'three';
const L = LEVELS[+process.argv[2]];
const plan = JSON.parse(process.argv[3]);
const t = new Terrain(GRID, CELL);
L.build(t);
const wallTop = new Float32Array(GRID * GRID);
for (const w of L.walls) { t.markSolidRect(w.x0, w.z0, w.x1, w.z1); for (let j=0;j<GRID;j++) for (let i=0;i<GRID;i++){const x=t.wx(i),z=t.wz(j); if(x>=w.x0&&x<=w.x1&&z>=w.z0&&z<=w.z1) wallTop[t.idx(i,j)]=w.h;} }
for (let i = 0; i < 400; i++) if (t.relax() < 1e-3) break;
const solidTop = (x: number, z: number) => { const i=Math.round(t.gi(x)), j=Math.round(t.gi(z)); if(!t.inBounds(i,j)) return 2; const k=t.idx(i,j); return t.solid[k]?wallTop[k]:null; };
const e = new Excavator(t, solidTop);
e.place(plan.park[0], plan.park[1], plan.park[2]); // teleport to working spot (driving tested elsewhere)
const cam = { fwd: new THREE.Vector2(-1, -1).normalize(), right: new THREE.Vector2(0.7071, -0.7071) };
const err = (g: any) => { let s=0; for (let j=0;j<GRID;j++) for (let i=0;i<GRID;i++){const x=t.wx(i),z=t.wz(j),k=t.idx(i,j); if(t.solid[k]||x<g.x0||x>g.x1||z<g.z0||z>g.z1)continue; const h=t.h[k]; s+= g.type==='fill'?Math.max(0,g.target-h):Math.max(0,h-g.target);} return s; };
const base = L.goals.map(err);
const goal = () => L.goals.map((g,i)=>Math.round((1-err(g)/base[i])/0.9*100));
let time = 0, cycles = 0, maxBur = 0;
const aim = new THREE.Vector3();
const step = (cut: boolean, raise: boolean) => {
  const inp: any = { tank: true, throttle: 0, turn: 0, moveX: 0, moveY: 0, cut, raise, gearUp: false, gearDown: false };
  e.update(1/60, inp, cam, false, aim); t.relax(); t.relax(); t.relax(); time += 1/60; maxBur = Math.max(maxBur, e.buriedRatio);
};
let won = -1;
while (time < 400 && won < 0) {
  const [dx, dz] = plan.dig[cycles % plan.dig.length];
  aim.set(dx, 0, dz);
  for (let f = 0; f < 600 && e.fill < 0.0299; f++) step(true, false);
  const [ux, uz] = plan.dump[cycles % plan.dump.length];
  aim.set(ux, 0, uz);
  for (let f = 0; f < 90; f++) step(false, false);           // swing over
  for (let f = 0; f < 600 && e.fill > 0; f++) step(false, true);
  cycles++;
  if (goal().every(v => v >= 100)) won = time;
  if (cycles % 10 === 0) console.log(`cycles=${cycles} t=${time.toFixed(0)} goal=${goal()} bur=${maxBur.toFixed(2)} gY=${e.groundY.toFixed(2)}`);
}
console.log(`won=${won.toFixed(1)} cycles=${cycles} goal=${goal()} maxBur=${maxBur.toFixed(2)}`);
