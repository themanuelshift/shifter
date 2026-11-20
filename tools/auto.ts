// Waypoint autopilot for balancing: node tools/auto.ts <level> '<json [[x,z,mode,gear,blade]...]>'
// mode: 'f' drive forward to point, 'r' reverse to point. blade: 1 cut, 0 float, -1 raise
import { Terrain } from '../src/terrain';
import { Dozer } from '../src/dozer';
import { LEVELS, GRID, CELL } from '../src/levels';
import * as THREE from 'three';
import { Sticks } from '../src/sticks';
const L = LEVELS[+process.argv[2]];
const t = new Terrain(GRID, CELL);
L.build(t); for (const w of L.walls) t.markSolidRect(w.x0, w.z0, w.x1, w.z1);
for (let i = 0; i < 400; i++) if (t.relax() < 1e-3) break;
const stickPlan = JSON.parse(process.argv[5] ?? '[]') as [number, number, number][];
if (stickPlan.length) { const st = new Sticks(t, new Float32Array(GRID * GRID)); st.reset(stickPlan.length); for (const [sx, sz, sa] of stickPlan) { st.building = true; st.ang = sa; st.aimAt(sx, sz, 0, L.spawn.x, L.spawn.z); st.act(); } }
const d = new Dozer(t); d.place(L.spawn.x, L.spawn.z, L.spawn.heading);
const camFwd = new THREE.Vector2(-1, -1).normalize(), camRight = new THREE.Vector2(-camFwd.y, camFwd.x);
const pts = JSON.parse(process.argv[3]) as [number, number, string, number, number][];
const err = (g: any) => { let e=0; for (let j=0;j<GRID;j++) for (let i=0;i<GRID;i++){const x=t.wx(i),z=t.wz(j),k=t.idx(i,j); if(t.solid[k]||x<g.x0||x>g.x1||z<g.z0||z>g.z1)continue; const h=t.h[k]; e+= g.type==='fill'?Math.max(0,g.target-h):Math.max(0,h-g.target);} return e; };
const base = L.goals.map(err);
const goal = () => L.goals.map((g,i)=>Math.round((1-err(g)/base[i])/0.9*100));
const goalOld = () => L.goals.map(g => { let ok=0,tot=0; for (let j=0;j<GRID;j++) for (let i=0;i<GRID;i++){const x=t.wx(i),z=t.wz(j),k=t.idx(i,j); if(t.solid[k]||x<g.x0||x>g.x1||z<g.z0||z>g.z1)continue; tot++; const h=t.h[k]; if(g.type==='fill'?h>=g.target-0.03:h<=g.target+0.03)ok++;} return Math.round(ok/tot/0.9*100);});
let time = 0, maxBur = 0, stalls = 0;
const verbose = process.argv[4] === 'v';
let won = -1;
for (const [x, z, mode, gear, blade] of pts) {
  if (won < 0 && goal().every(v => v >= 100)) won = time;
  let stuck = 0;
  for (let f = 0; f < 60 * 30; f++) {
    const dx = x - d.pos.x, dz = z - d.pos.y, dist = Math.hypot(dx, dz);
    if (dist < 0.12) break;
    let wx = dx / dist, wz = dz / dist;
    if (mode === 'f' || mode === 't') { // ensure we face it (turn via 90deg steps if needed)
      const want = Math.atan2(wx, wz); let diff = want - d.heading; while (diff > Math.PI) diff -= 2*Math.PI; while (diff < -Math.PI) diff += 2*Math.PI;
      if (Math.abs(diff) > 1.6) { const a = d.heading + Math.sign(diff) * 1.5; wx = Math.sin(a); wz = Math.cos(a); }
    }

    const s = { moveX: wx * camRight.x + wz * camRight.y, moveY: wx * camFwd.x + wz * camFwd.y };
    const inp: any = { ...s, tank: false, throttle: 0, turn: 0, cut: blade === 1, raise: blade === -1, gearUp: d.gear < gear, gearDown: d.gear > gear };
    d.update(1 / 60, inp, { fwd: camFwd, right: camRight }, false, null);
    d.markBlade(t.block); for (let i = 0; i < 3; i++) t.relax();
    time += 1 / 60; maxBur = Math.max(maxBur, d.buriedRatio);
    if (Math.abs(d.v) < 0.05) stuck++; else stuck = 0;
    if (stuck > 120) { stalls++; break; }
  }
  if (verbose) console.log(`-> (${x},${z}) at (${d.pos.x.toFixed(2)},${d.pos.y.toFixed(2)}) t=${time.toFixed(1)} gY=${d.groundY.toFixed(2)} goal=${goal()} err=${L.goals.map(err).map(e=>e.toFixed(1))}`);
}
console.log(`won=${won.toFixed(1)} time=${time.toFixed(1)} goal=${goal()}% maxBur=${maxBur.toFixed(2)} stalls=${stalls}`);
import { writeFileSync } from 'fs';
writeFileSync('tools/shots/state.json', JSON.stringify({ h: Array.from(t.h, v => +v.toFixed(3)), x: d.pos.x, z: d.pos.y, hd: d.heading }));
for (const xx of [-0.3, 0.4, 1.1]) { let row=''; const i=Math.round(t.gi(xx)); for (let z=-1.5; z<=2.5; z+=0.2) row += t.h[t.idx(i, Math.round(t.gi(z)))].toFixed(2)+' '; console.log('x='+xx, row); }
