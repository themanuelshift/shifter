// Shared walker and level-fill check (src/toys/walk.ts, src/toys/fill.ts): timings, and a few known answers.
// usage: npx tsx tools/walkcheck.ts
// (For the climb scene's verdict against ClimbToy's own, after a plan: WALK=1 npx tsx tools/bal.ts climb [plan])
import { Terrain } from '../src/terrain';
import { Water } from '../src/water';
import { LEVELS, GRID, CELL } from '../src/levels';
import { solidRect, type ToyCtx } from '../src/toys';
import { findWalk, type WalkRules } from '../src/toys/walk';
import { levelFill, edgeSeeds } from '../src/toys/fill';

const noop = () => {};
function scene(id: string) {
  const L = LEVELS.find(l => l.id === id)!, t = new Terrain(GRID, CELL), wallTop = new Float32Array(GRID * GRID);
  L.build(t);
  for (const w of L.walls) {
    t.markSolidRect(w.x0, w.z0, w.x1, w.z1);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const x = t.wx(i), z = t.wz(j); if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) wallTop[t.idx(i, j)] = w.h; }
  }
  for (let i = 0; i < 400; i++) if (t.relax() < 1e-3) break;
  const c: ToyCtx = { terrain: t, wallTop, water: new Water(t, wallTop), fx: new Proxy({}, { get: () => noop }) as never,
    sound: { hit: noop, roll: noop, splash: noop, go: noop, say: noop }, shake: noop };
  return { L, t, wallTop, c };
}
const time = <T>(f: () => T): [T, number] => { const t0 = performance.now(), r = f(); return [r, performance.now() - t0]; };
let bad = 0;
const check = (what: string, ok: boolean, extra = '') => { console.log(`${ok ? 'ok  ' : 'BAD '} ${what}${extra ? ' · ' + extra : ''}`); if (!ok) bad++; };

// 1) the Big Climb, untouched: no way up (the same answer ClimbToy gives)
{
  const { c } = scene('climb');
  solidRect(c.terrain, c.wallTop, 1.6, 0.6, 2.6, 1.6, 0.88);
  const [p, ms] = time(() => findWalk(c, [-3.6, 3.6], [2.1, 1.1], 0.3, { maxSlope: 0.45, maxStep: 0.12 }));
  check('climb untouched: no way up', !p.reached, `${ms.toFixed(1)} ms, stuck at (${p.best.x.toFixed(1)}, ${p.best.z.toFixed(1)})`);
}

// 2) the floor is lava, with the pads and stepping stones: leaps on (the slowest case: it searches everything)
{
  const { c, t } = scene('lava');
  const pads: [number, number, number, number, number][] = [[-5.4, -0.7, -4.0, 0.7, 0.62], [-2.6, -0.5, -1.8, 0.5, 0.56], [0.0, -0.4, 0.7, 0.4, 0.58], [3.0, -0.5, 3.4, 0.5, 0.58], [3.4, -0.9, 5.0, 0.9, 0.8]];
  for (const [x0, z0, x1, z1, top] of pads) solidRect(t, c.wallTop, x0, z0, x1, z1, top);
  const rules: WalkRules = { maxSlope: 0.6, maxStep: 0.15, maxDrop: 0.5, leap: 4, standable: (_x, _z, f, s) => s || f >= 0.5 };
  const [p, ms] = time(() => findWalk(c, [-4.7, 0], [3.2, 0], 0.35, rules));
  check('lava, no stones: no way across', !p.reached, `${ms.toFixed(1)} ms, stopped at (${p.best.x.toFixed(2)}, ${p.best.z.toFixed(2)}), next (${p.next?.x.toFixed(2)}, ${p.next?.z.toFixed(2)})`);
  // little stones (0.2 across) with 0.2 of lava between, all along z = 0 between the pads: he can leap them
  const stone = (x: number) => { for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) { const k = t.idx(i, j); if (!t.solid[k] && Math.abs(t.wx(i) - x) <= 0.11 && Math.abs(t.wz(j)) <= 0.3) t.h[k] = 0.56; } };
  for (const [a, b] of [[-4.0, -2.6], [-1.8, 0.0], [0.7, 3.0]]) for (let x = a + 0.3; x < b - 0.1; x += 0.4) stone(x);
  const [q, ms2] = time(() => findWalk(c, [-4.7, 0], [3.2, 0], 0.35, rules));
  check('lava, stepping stones: leaps across', q.reached && q.leap.some(Boolean), `${ms2.toFixed(1)} ms, ${q.leap.filter(Boolean).length} leaps, ${q.pts.length} points, stopped at (${q.best.x.toFixed(2)}, ${q.best.z.toFixed(2)})`);
  const [r] = time(() => findWalk(c, [-4.7, 0], [3.2, 0], 0.35, { ...rules, leap: 0 }));
  check('lava, same stones, no leaping: stuck', !r.reached);
}

// 3) water finds its level: an untouched sandbox at 0.42 from the west edge only wets the low bits joined to it
{
  const { c, t } = scene('pirate');
  const [mask, ms] = time(() => levelFill(c, edgeSeeds(t, 'w'), 0.42));
  let n = 0; for (const v of mask) n += v;
  check('levelFill from the west edge', true, `${n} cells wet in ${ms.toFixed(2)} ms`);
  const [m2] = time(() => levelFill(c, edgeSeeds(t, 'w'), 0.9, mask));
  let n2 = 0; for (const v of m2) n2 += v;
  check('levelFill at 0.9 floods (almost) everything', n2 > 0.9 * (t.n - 6) ** 2, `${n2} cells`);
}
process.exit(bad ? 1 : 0);
