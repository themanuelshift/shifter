// Headless balance harness: runs a scripted plan for any job with any crew.
// usage: npx tsx tools/bal.ts <levelId> [planFile.json] [v]
// Plan ops (machine kinds: dozer | excavator | truck | wagon | skid):
//   ["go", kind, x, z, gear, blade]      drive forward to a point (blade: 1 cut/bucket down, 0 float, -1 lift)
//   ["back", kind, x, z, gear, blade]    reverse to a point
//   ["dig", x, z]                        excavator: scoop at a point until the bucket is full
//   ["dump", x, z]                       excavator: swing to a point and dump
//   ["tip", kind]                        truck/wagon: tip the bed until empty
//   ["skiddump"]                         skid steer: lift and hold until the bucket is empty
//   ["aim", x, z, seconds]              excavator: swing toward a point and wait
//   ["stick", x, z, ang]                 plant a wall
//   ["track", kind]                      race scenes: lay a track piece on the end (S straight, L/R bend, B bridge)
//   ["rep", n, [ops...]]                 repeat
import { readFileSync, existsSync } from 'fs';
import * as THREE from 'three';
import { Terrain } from '../src/terrain';
import { Dozer } from '../src/dozer';
import { Excavator } from '../src/excavator';
import { Truck } from '../src/truck';
import { SkidSteer } from '../src/skid';
import { Rocks } from '../src/rocks';
import { Sticks } from '../src/sticks';
import { Tracked, world } from '../src/machine';
import { LEVELS, GRID, CELL } from '../src/levels';
import { RuleBook } from '../src/rules';
import { Water, FloodMeter } from '../src/water';
import { makeToy, type ToyDef } from '../src/toys';
import { findWalk } from '../src/toys/walk';

const [id, planArg, verb] = process.argv.slice(2); (globalThis as any).DBG = verb === 'v'; (globalThis as any).RACE = process.env.RACE;
const L = LEVELS.find(l => l.id === id)!;
const planPath = planArg ?? `tools/plans/${id}.json`;
const plan = JSON.parse(existsSync(planPath) ? readFileSync(planPath, 'utf8') : planArg);
const V = verb === 'v';

const t = new Terrain(GRID, CELL);
L.build(t);
const wallTop = new Float32Array(GRID * GRID);
for (const w of L.walls) {
  t.markSolidRect(w.x0, w.z0, w.x1, w.z1);
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const x = t.wx(i), z = t.wz(j); if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) wallTop[t.idx(i, j)] = w.h; }
}
for (let i = 0; i < 400; i++) if (t.relax() < 1e-3) break;
const rocks = new Rocks(t, wallTop);
for (const [x, z, r] of L.rocks ?? []) rocks.add(x, z, r);
const sticks = new Sticks(t, wallTop); sticks.reset(L.sticks ?? 0);
// toy scenes: the toy's own bits of the sandbox (a cup, a tower, a river) go in before anyone digs
const noop = () => {};
const crew: Tracked[] = [];   // (up here so the toy's machines() can see it)
const toyWater = L.toy ? new Water(t, wallTop) : null;
const toy = L.toy ? makeToy(L.toy, { terrain: t, wallTop, water: toyWater!, fx: new Proxy({}, { get: () => noop }) as never, sound: { hit: noop, roll: noop, splash: noop, go: noop, say: noop, fx: noop, loop: noop }, shake: noop,
  machines: () => crew.map(c => ({ x: c.pos.x, z: c.pos.y, heading: c.heading })) }) : null;
toy?.setup();

const solidTop = (x: number, z: number) => { const i = Math.round(t.gi(x)), j = Math.round(t.gi(z)); if (!t.inBounds(i, j)) return 2; const k = t.idx(i, j); return t.solid[k] ? wallTop[k] : null; };
const all: Record<string, Tracked> = {};
const haulers = () => crew.filter((c): c is Truck => c instanceof Truck);
const bedTop = (x: number, z: number) => { for (const h of haulers()) { const y = h.bedTop(x, z); if (y !== null) return y; } return null; };
const catchLoad = (x: number, z: number, y: number, v: number) => { for (const h of haulers()) { const g = h.catchLoad(x, z, y, v); if (g > 0) return g; } return 0; };
const catchRock = (x: number, z: number, y: number, r: any) => haulers().some(h => h.catchRock(x, z, y, r));
for (const c of L.crew ?? [{ kind: L.machine ?? 'dozer', ...L.spawn }]) {
  let m: Tracked;
  if (c.kind === 'dozer') m = new Dozer(t);
  else if (c.kind === 'excavator') { const e = new Excavator(t, (x, z) => solidTop(x, z) ?? bedTop(x, z)); e.catcher = catchLoad; e.rockCatcher = catchRock; m = e; }
  else if (c.kind === 'skid') { const s = new SkidSteer(t); s.catcher = catchLoad; s.rockCatcher = catchRock; m = s; }
  else m = new Truck(t, c.kind as 'truck' | 'wagon');
  m.rocks = rocks; m.others = () => crew;
  rocks.obstacles = () => crew;
  m.place(c.x, c.z, c.heading);
  all[c.kind] = m; crew.push(m);
}

// puzzle rules (keep-off zones, borrow pits, park-here spots), same as the game
const book = new RuleBook();
book.start(L.rules, t, L.goals, L.tier);
let broke = '';

// boss jobs: the water comes at `warning` seconds whatever the plan is doing, and has to be held for `hold`
const B = L.boss;
const water = B ? new Water(t, wallTop) : null;
water?.reset(B!.flood);
const meter = B ? new FloodMeter(B.protect, B.tolerance ?? 0.12) : null;
if (water) world.waterDepth = (x, z) => water.depthAt(x, z);   // machines wade slower, as in the game
let floodedAt = -1, planDone = -1;

// goals, same rules as the game
const zone = (g: any, k: number) => { const i = k % GRID, j = (k / GRID) | 0, x = t.wx(i), z = t.wz(j); return x >= g.x0 && x <= g.x1 && z >= g.z0 && z <= g.z1; };
const err = (g: any) => {
  if (g.type === 'rocks') return rocks.list.filter(r => !r.held && r.x >= g.x0 && r.x <= g.x1 && r.z >= g.z0 && r.z <= g.z1).length;
  let e = 0;
  for (let k = 0; k < t.h.length; k++) { if (t.solid[k] || !zone(g, k)) continue; e += g.type === 'fill' ? Math.max(0, g.target - 0.03 - t.h[k]) : Math.max(0, t.h[k] - g.target - 0.03); }
  return e;
};
const base = L.goals.map(err);
const prog = () => L.goals.map((g, i) => { const e = err(g); return g.type === 'rocks' ? (e === 0 ? 1 : 0.9 * (1 - e / base[i])) : Math.max(0, 1 - e / base[i]); });
const pct = () => prog().map(p => Math.min(100, Math.floor(p / 0.9 * 100)));

const cam = { fwd: new THREE.Vector2(-1, -1).normalize(), right: new THREE.Vector2(0.7071, -0.7071) };
const IDLE: any = { tank: true, throttle: 0, turn: 0, moveX: 0, moveY: 0, cut: false, raise: false, gearUp: false, gearDown: false };
const aim = new THREE.Vector3();
let time = 0, won = -1, frames = 0, buried = 0, maxRisk = 0;
const rolledLog: string[] = [];
const LIMIT = 900;

function tick(active: Tracked | null, inp: any) {
  for (const c of crew) c.update(1 / 60, c === active ? inp : IDLE, cam, false, c === all.excavator ? aim : null);
  if (all.dozer) (all.dozer as Dozer).markBlade(t.block); else t.block.fill(0);
  for (let i = 0; i < 3; i++) t.relax();
  time += 1 / 60; frames++;
  if (process.env.POS && frames % 20 === 0 && time < +process.env.POS) console.log("   t", time.toFixed(2), crew.map(c => `${c.kind} ${c.pos.x.toFixed(2)},${c.pos.y.toFixed(2)} h${c.heading.toFixed(2)} v${c.v.toFixed(2)} g${c.gear}`).join(" ") + (process.env.ROCK ? ` rock ${rocks.list[+process.env.ROCK].x.toFixed(2)},${rocks.list[+process.env.ROCK].z.toFixed(2)}` : ""));
  buried = Math.max(buried, ...crew.map(c => c.buriedRatio));
  for (const c of crew) { maxRisk = Math.max(maxRisk, c.tipRisk); if (c.rolled && !rolledLog.includes(c.kind)) rolledLog.push(c.kind + '@' + time.toFixed(0)); if (c.rolled) c.rightItself(); }
  rocks.update(1 / 60); rocks.events.length = 0;
  const b = book.update(crew, rocks.list);
  if (b && !broke) broke = `${b.title}(${b.cause}) @${time.toFixed(0)}s ${crew.map(c => `${c.kind}:${c.pos.x.toFixed(2)},${c.pos.y.toFixed(2)}`).join(' ')}`;
  if (water && B) {
    if (time >= B.warning) { water.active = true; water.step(1 / 60); if (meter!.update(1 / 60, water) && floodedAt < 0) floodedAt = time; }
    return;
  }
  if (!toy && won < 0 && !broke && frames % 30 === 0 && prog().every(p => p >= 0.9) && book.done) won = time;
}
const done = () => !!broke || (B ? floodedAt >= 0 || time > B.warning + B.hold : won >= 0 || time > LIMIT);

function stickToward(m: Tracked, x: number, z: number, reverse: boolean) {
  const dx = x - m.pos.x, dz = z - m.pos.y, d = Math.hypot(dx, dz);
  let wx = dx / d, wz = dz / d;
  if (!reverse) {
    const want = Math.atan2(wx, wz); let diff = want - m.heading;
    while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
    if (Math.abs(diff) > 1.6) { const a = m.heading + Math.sign(diff) * 1.5; wx = Math.sin(a); wz = Math.cos(a); }
  }
  return { tank: false, moveX: wx * cam.right.x + wz * cam.right.y, moveY: wx * cam.fwd.x + wz * cam.fwd.y };
}

function drive(kind: string, x: number, z: number, gear: number, blade: number, reverse: boolean) {
  const m = all[kind];
  let stuck = 0;
  for (let f = 0; f < 60 * 25 && !done(); f++) {
    if (Math.hypot(x - m.pos.x, z - m.pos.y) < 0.12) return;
    tick(m, { ...IDLE, ...stickToward(m, x, z, reverse), cut: blade === 1, raise: blade === -1, gearUp: m.gear < gear, gearDown: m.gear > gear });
    if (Math.abs(m.v) < 0.04) stuck++; else stuck = 0;
    if (stuck > 90) {
      stalls++;
      if (V) {
        const why: string[] = [], mm = m as any, s = Math.sin(m.heading), c = Math.cos(m.heading);
        for (const [f, l] of mm.footprint as number[][]) {
          const px = m.pos.x + s * f + c * l, pz = m.pos.y + c * f - s * l;
          if (t.isSolidAt(px, pz)) why.push(`solid@${px.toFixed(2)},${pz.toFixed(2)}`);
          for (const o of crew) if (o !== m && o.hits(px, pz)) why.push(`${o.kind}@${px.toFixed(2)},${pz.toFixed(2)}`);
        }
        console.log('  stuck', kind, 'at', m.pos.x.toFixed(2), m.pos.y.toFixed(2), 'hd', m.heading.toFixed(2), '->', x, z, 'gear', m.gear, 'load', mm.load?.toFixed?.(2) ?? mm.fill?.toFixed?.(3), why.slice(0, 4).join(' '));
      }
      return;
    }
  }
}
let stalls = 0;

function run(ops: any[]) {
  for (const op of ops) {
    if (done()) return;
    const [k] = op;
    if (k === 'go' || k === 'back') drive(op[1], op[2], op[3], op[4] ?? 0, op[5] ?? 0, k === 'back');
    else if (k === 'dig') {
      const e = all.excavator as Excavator; aim.set(op[1], 0, op[2]);
      for (let f = 0; f < 120; f++) tick(e, IDLE);                       // swing over first
      for (let f = 0; f < 600 && e.fill < 0.0299 && !done(); f++) tick(e, { ...IDLE, cut: true, gearDown: e.gear > 0 });
    } else if (k === 'aim') {
      // ["aim", x, z, seconds]: swing the excavator toward a point and wait (long swings before a dump)
      aim.set(op[1], 0, op[2]);
      for (let f = 0; f < 60 * (op[3] ?? 1) && !done(); f++) tick(all.excavator, IDLE);
    } else if (k === 'dump') {
      const e = all.excavator as Excavator; aim.set(op[1], 0, op[2]);
      for (let f = 0; f < 120; f++) tick(e, IDLE);
      for (let f = 0; f < 600 && e.fill > 0 && !done(); f++) tick(e, { ...IDLE, raise: true });
    } else if (k === 'push') {
      // ["push", kind, rockIndex, dirX, dirZ, gear]: line up behind a rock and shove it until it's off the zone
      const m = all[op[1]], r = rocks.list[op[2]], gear = op[5] ?? 0;
      const g = L.goals.find(g => g.type === 'rocks')!;
      let dx = op[3], dz = op[4];
      if (!dx && !dz) { // auto: shortest way off the zone
        const opts = [[r.x - g.x0, -1, 0], [g.x1 - r.x, 1, 0], [r.z - g.z0, 0, -1], [g.z1 - r.z, 0, 1]].sort((a, b) => a[0] - b[0]);
        dx = opts[0][1]; dz = opts[0][2];
      }
      const out = () => r.held || r.x < g.x0 - 0.35 || r.x > g.x1 + 0.35 || r.z < g.z0 - 0.35 || r.z > g.z1 + 0.35;
      if (out()) continue;
      drive(op[1], r.x - dx * 1.5, r.z - dz * 1.5, 2, -1, false);
      drive(op[1], r.x - dx * 1.1, r.z - dz * 1.1, 0, -1, false);
      let stuck = 0;
      for (let f = 0; f < 60 * 20 && !out() && !done(); f++) {
        const tx = r.x + dx * 0.4, tz = r.z + dz * 0.4;
        tick(m, { ...IDLE, ...stickToward(m, tx, tz, false), cut: m.kind === 'skid', gearUp: m.gear < gear, gearDown: m.gear > gear });
        if (Math.abs(m.v) < 0.04) stuck++; else stuck = 0;
        if (stuck > 90) { stalls++; break; }
      }
      drive(op[1], m.pos.x - dx * 0.7, m.pos.y - dz * 0.7, 1, -1, true);
      if (m.kind === 'skid') run([['skiddump']]);
    } else if (k === 'dumpbed') {
      const e = all.excavator as Excavator, h = all[op[1]] as Truck;
      const fm = (h.bf0 + h.bf1) / 2, sn = Math.sin(h.heading), cs = Math.cos(h.heading);
      aim.set(h.pos.x + sn * fm, 0, h.pos.y + cs * fm);
      for (let f = 0; f < 120; f++) tick(e, IDLE);
      for (let f = 0; f < 600 && e.fill > 0 && !done(); f++) tick(e, { ...IDLE, raise: true });
    } else if (k === 'tip') {
      const h = all[op[1]] as Truck;
      for (let f = 0; f < 600 && (h.fill > 0 || h.bedRocks.length) && !done(); f++) tick(h, { ...IDLE, raise: true });
      for (let f = 0; f < 50; f++) tick(h, IDLE);
    } else if (k === 'skiddump') {
      const s = all.skid as SkidSteer;
      const before = s.fill;
      for (let f = 0; f < 300 && (s.fill > 0 || s.held) && !done(); f++) tick(s, { ...IDLE, raise: true });
      for (let f = 0; f < 40; f++) tick(s, IDLE);
      if (process.env.TRACE) console.log('   dumped', (before / 0.045).toFixed(2), '-> fill', (s.fill / 0.045).toFixed(2), 'goal', pct(), 'skid', s.pos.x.toFixed(2), s.pos.y.toFixed(2), 'hd', s.heading.toFixed(2));
    } else if (k === 'stick') {
      sticks.building = true; sticks.ang = op[3]; const m = crew[0]; sticks.aimAt(op[1], op[2], 0, m.pos.x, m.pos.y);
      const r = sticks.act(); if (!r && V) console.log('stick failed at', op[1], op[2], sticks.mode); if (r) book.rebase(r.x, r.z);
      sticks.building = false;
    } else if (k === 'track') {
      const tk = (toy as any)?.track; if (!tk) continue;
      if (!tk.lay(op[1]) && V) console.log('track piece', op[1], 'would not go:', tk.says);
      for (let f = 0; f < 20; f++) tick(null, IDLE);
    } else if (k === 'wait') { while (time < op[1] && !done()) tick(null, IDLE); }
    else if (k === 'rep') for (let n = 0; n < op[1] && !done(); n++) { run(op[2]); if (V) console.log(`  rep ${n + 1} t=${time.toFixed(0)} ${pct()}${book.rules.length ? " rules " + book.level.map(v => Math.round(v * 100)) : ""}`); }
  }
}
run(plan);
if (toy) {
  // let's see!
  for (let f = 0; f < 60; f++) tick(null, IDLE);
  if (process.env.LINE) {
    const [ax, az, bx, bz] = process.env.LINE.split(',').map(Number); let row = '';
    for (let u = 0; u <= 1.0001; u += 0.04) { const x = ax + (bx - ax) * u, z = az + (bz - az) * u, k = t.idx(Math.round(t.gi(x)), Math.round(t.gi(z))); row += (t.solid[k] ? '#' + wallTop[k].toFixed(2) : t.h[k].toFixed(2)) + ' '; }
    console.log('line', row);
  }
  if (process.env.WALK && L.toy!.kind === 'climb') {
    // the shared walker (walk.ts) with The Big Climb's rules: it should agree with ClimbToy's own verdict
    const d = L.toy as Extract<ToyDef, { kind: 'climb' }>, w = d.tower;
    const c = { terrain: t, wallTop } as never, t0 = performance.now();
    const p = findWalk(c, d.start, [(w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2], 0.3, { maxSlope: d.maxSlope, maxStep: d.maxStep });
    const ms = performance.now() - t0, b = p.best, nx = p.next;
    console.log(`  findWalk: reached=${p.reached} pts=${p.pts.length} leaps=${p.leap.filter(Boolean).length} best=(${b.x.toFixed(2)},${b.y.toFixed(2)},${b.z.toFixed(2)})${nx ? ` next=(${nx.x.toFixed(2)},${nx.y.toFixed(2)},${nx.z.toFixed(2)})` : ''} in ${ms.toFixed(1)} ms`);
  }
  toy.start();
  let r = 'running', tt = 0;
  while (r === 'running' && tt < 60) { r = toy.update(1 / 60); tt += 1 / 60; for (let k = 0; k < 3; k++) t.relax(); }
  if (process.env.MAP && toyWater) {
    const rows: string[] = [];
    for (let j = 2; j < GRID; j += 4) { let r = ''; for (let i = 2; i < GRID; i += 2) { const k = t.idx(i, j), w = toyWater.w[k]; r += t.solid[k] ? '#' : w > 0.05 ? '≈' : w > 0.012 ? '~' : '.'; } rows.push(r); }
    console.log(rows.join(String.fromCharCode(10)));
  }
  if ((toy as any).report) console.log('  track:', (toy as any).report(), (toy as any).trace());
  if (process.env.WALK && (toy as any).trace) console.log('  ClimbToy:', (toy as any).trace());
  console.log(`${id}: building took ${time.toFixed(0)}s, then the toy: ${r.toUpperCase()} — ${(r === 'win' ? toy.winMsg : toy.failMsg).replace(/<[^>]+>/g, ' ')} stuck=${stalls} rolled=[${rolledLog}] par=${L.par}`);
  process.exit(0);
}
if (B) {
  planDone = time;
  if (process.env.LINE) {
    const [ax, az, bx, bz] = process.env.LINE.split(',').map(Number);
    let row = '';
    for (let u = 0; u <= 1.0001; u += 0.05) { const x = ax + (bx - ax) * u, z = az + (bz - az) * u; row += t.h[t.idx(Math.round(t.gi(x)), Math.round(t.gi(z)))].toFixed(2) + ' '; }
    console.log('line', process.env.LINE, ':', row);
  }
  while (!done()) tick(null, IDLE);
  console.log(`${id}: plan took ${planDone.toFixed(0)}s (water at ${B.warning}s) -> ${floodedAt >= 0 ? `FLOODED at ${(floodedAt - B.warning).toFixed(1)}s into the flood` : `HELD ${B.hold}s, meter peaked ${(meter!.worst * 100).toFixed(0)}%`} stuck=${stalls} rolled=[${rolledLog}]`);
  const rows: string[] = [];
  for (let j = 2; j < GRID; j += 4) {
    let r = '';
    for (let i = 2; i < GRID; i += 2) {
      const k = t.idx(i, j), x = t.wx(i), z = t.wz(j), w = water!.w[k];
      const inP = B.protect.some(p => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1);
      r += t.solid[k] ? '#' : w > 0.1 ? '≈' : w > 0.02 ? '~' : inP ? 'P' : '.';
    }
    rows.push(r);
  }
  if (V) console.log(rows.join(String.fromCharCode(10)));
  process.exit(0);
}
// idle out a little so slumps settle, then judge
for (let f = 0; f < 120 && won < 0; f++) tick(null, IDLE);
console.log(`${id}: won=${won >= 0 ? won.toFixed(0) + 's' : 'NO'} t=${time.toFixed(0)} goals=${pct()} stuck=${stalls} maxBuried=${buried.toFixed(2)} maxTip=${maxRisk.toFixed(2)} rolled=[${rolledLog}] par=${L.par}${book.rules.length ? ` rules=[${book.level.map(v => Math.round(v * 100))}]` : ''}${broke ? ' BROKE=' + broke : ''}`);
if (V) { console.log('rocks', rocks.list.map(r => `(${r.x.toFixed(1)},${r.z.toFixed(1)} r${r.r}${r.held ? ' held' : ''})`).join(' ')); for (const c of crew) console.log(c.kind, c.pos.x.toFixed(2), c.pos.y.toFixed(2), 'hd', c.heading.toFixed(2)); }
if (process.env.PROFILE) { const z = +process.env.PROFILE; const j = Math.round(t.gi(z)); let row = ''; for (let x = -0.5; x <= 4.6; x += 0.3) row += t.h[t.idx(Math.round(t.gi(x)), j)].toFixed(2) + ' '; console.log('profile z=' + z, row); }
if (process.env.COL) { const x = +process.env.COL, i = Math.round(t.gi(x)); let row = ''; for (let z = +(process.env.Z0 ?? -1.5); z <= +(process.env.Z1 ?? 1.55); z += 0.1) { const k = t.idx(i, Math.round(t.gi(z))); row += `${z.toFixed(1)}:${t.h[k].toFixed(2)} `; } console.log('column x=' + x, row); }
if (process.env.DMG) book.rules.forEach((r, ri) => {
  const cells = book.damaged(ri); if (!cells.length) return;
  const bins = new Map<string, number>();
  for (const [k, d] of cells) { const x = Math.round(t.wx(k % GRID) * 2) / 2, z = Math.round(t.wz((k / GRID) | 0) * 2) / 2; const key = `${x},${z}${d > 0 ? '+' : '-'}`; bins.set(key, (bins.get(key) ?? 0) + 1); }
  console.log(`rule ${ri} damaged cells:`, [...bins].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `${k}:${n}`).join(' '));
});
if (process.env.GOALMAP) L.goals.forEach((g, gi) => {
  if (g.type === 'rocks') return;
  const bins = new Map<string, number>();
  for (let k = 0; k < t.h.length; k++) { if (t.solid[k] || !zone(g, k)) continue; const e = g.type === 'fill' ? g.target - 0.03 - t.h[k] : t.h[k] - g.target - 0.03; if (e <= 0) continue; const key = `${Math.round(t.wx(k % GRID) * 2) / 2},${Math.round(t.wz((k / GRID) | 0) * 2) / 2}`; bins.set(key, (bins.get(key) ?? 0) + e); }
  console.log(`goal ${gi} error by area:`, [...bins].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, e]) => `${k}:${e.toFixed(2)}`).join(' '));
});
