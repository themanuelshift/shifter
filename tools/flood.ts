// Headless flood check for boss jobs: does the water reach the protected zone if you do nothing,
// and can a plausible defence hold it?
// usage: npx tsx tools/flood.ts <levelId> [defence]
//   defence: none (default) | berm | channel | both  (hand-shaped terrain edits per level, below)
import { Terrain } from '../src/terrain';
import { Water, FloodMeter } from '../src/water';
import { LEVELS, GRID, CELL } from '../src/levels';

const [id, def = 'none'] = process.argv.slice(2);
const L = LEVELS.find(l => l.id === id)!;
if (!L?.boss) throw new Error('not a boss level: ' + id);
const b = L.boss;
const t = new Terrain(GRID, CELL);
L.build(t);
const wallTop = new Float32Array(GRID * GRID);
for (const w of L.walls) {
  t.markSolidRect(w.x0, w.z0, w.x1, w.z1);
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const x = t.wx(i), z = t.wz(j); if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) wallTop[t.idx(i, j)] = w.h; }
}
for (let i = 0; i < 400; i++) if (t.relax() < 1e-3) break;
const sand0 = t.totalSand(), h0 = t.h.slice();

// a defence: move sand along a line, from a cut (lower) to a berm (raise), keeping volume roughly honest
type Seg = { ax: number; az: number; bx: number; bz: number; w: number; dh: number };
function along(s: Seg, fn: (k: number, d: number) => void) {
  const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz;
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const x = t.wx(i), z = t.wz(j), k = t.idx(i, j);
    if (t.solid[k]) continue;
    const u = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L2));
    const d = Math.hypot(x - (s.ax + u * dx), z - (s.az + u * dz));
    if (d < s.w) fn(k, d);
  }
}
const berm = (s: Seg) => along(s, (k, d) => { t.h[k] += s.dh * Math.cos(d / s.w * Math.PI / 2); });
// a channel cut to an absolute floor that falls from a to b
const channel = (s: Seg & { floorA: number; floorB: number }) => {
  const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz;
  along(s, (k) => {
    const i = k % GRID, j = (k / GRID) | 0, x = t.wx(i), z = t.wz(j);
    const u = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / L2));
    t.h[k] = Math.min(t.h[k], s.floorA + (s.floorB - s.floorA) * u);
  });
};
// a levee/plug: fill up to an absolute top, with sand-like side slopes beyond the crest half-width
const fillTo = (s: Seg & { top: number }) => along({ ...s, w: s.w + 0.6 }, (k, d) => { t.h[k] = Math.max(t.h[k], s.top - Math.max(0, d - s.w) * 0.62); });
type Op = ['berm', Seg] | ['channel', Seg & { floorA: number; floorB: number }] | ['fill', Seg & { top: number }] | ['wall', Seg] | ['at', number, Op];
// a planted barrier/stick: solid cells, sand under it shoved aside (dropped here), top at the stick height
const wall = (s: Seg) => along({ ...s, w: 0.08 }, (k) => { t.solid[k] = 1; t.h[k] = 0; wallTop[k] = 0.7; });
const S = (ax: number, az: number, bx: number, bz: number, w: number, extra: object = {}) => ({ ax, az, bx, bz, w, dh: 0, ...extra });
const DEF: Record<string, Record<string, Op[]>> = {
  hose: {
    plug: [['fill', S(-0.9, -1.0, -0.6, 0.7, 0.15, { top: 0.76 })]],
    weak: [['fill', S(-0.9, -1.0, -0.6, 0.7, 0.08, { top: 0.69 })]],
    berm: [['berm', { ...S(0.2, -1.6, 0.2, 1.6, 0.3), dh: 0.2 }]],
  },
  storm: {
    swale: [['channel', S(0.4, -1.6, -0.2, 5.4, 0.3, { floorA: 0.58, floorB: 0.5 })], ['fill', S(-0.5, -2.6, -1.0, 5.0, 0.15, { top: 0.72 })]],
    berm: [['fill', S(-0.5, -2.6, -1.0, 5.0, 0.15, { top: 0.72 })]],
  },
  dambreak: {
    barriers: [['wall', S(-3.0, -3.2, -3.0, -2.0, 0)], ['wall', S(-3.0, 2.3, -3.0, 3.5, 0)]],
    plugs: [['fill', S(-3.0, -4.1, -3.0, -1.1, 0.3, { top: 0.72 })], ['fill', S(-3.0, 1.7, -3.0, 4.1, 0.3, { top: 0.72 })]],
    mixed: [['wall', S(-3.0, -3.2, -3.0, -2.0, 0)], ['fill', S(-3.0, -4.1, -3.0, -3.1, 0.3, { top: 0.72 })], ['fill', S(-3.0, -2.1, -3.0, -1.1, 0.3, { top: 0.72 })],
      ['fill', S(-3.0, 1.7, -3.0, 4.1, 0.3, { top: 0.72 })]],
    reserve: [['fill', S(-3.0, -4.1, -3.0, -1.1, 0.3, { top: 0.72 })], ['fill', S(-3.0, 1.7, -3.0, 4.1, 0.3, { top: 0.72 })], ['at', 33, ['wall', S(-3.0, -0.6, -3.0, 0.6, 0)]]],
    react: [['fill', S(-3.0, -4.1, -3.0, -1.1, 0.3, { top: 0.72 })], ['fill', S(-3.0, 1.7, -3.0, 4.1, 0.3, { top: 0.72 })], ['at', 40, ['fill', S(-2.6, -1.0, -2.6, 1.0, 0.3, { top: 0.72 })]]],
  },
};
const later: [number, Op][] = [];
const applyOp = (op: Op): void => {
  if (op[0] === 'at') { later.push([op[1], op[2]]); return; }
  if (op[0] === 'berm') berm(op[1]); else if (op[0] === 'channel') channel(op[1]); else if (op[0] === 'wall') wall(op[1]); else fillTo(op[1]);
};
for (const op of DEF[id]?.[def] ?? []) applyOp(op);
let moved = 0; for (let k = 0; k < t.h.length; k++) moved += Math.abs(t.h[k] - h0[k]); moved *= CELL * CELL / 2;
if (def !== 'none') console.log(`defence ${def}: ~${moved.toFixed(2)} vol of sand moved, net ${(t.totalSand() - sand0).toFixed(2)}`);

const water = new Water(t, wallTop);
water.reset(b.flood);
water.active = true;
if (process.env.NOERODE) water.erosion = 0;
function speeds() {
  if (!process.env.STATS) return '';
  const us: number[] = [];
  const n = GRID;
  for (let k = n; k < water.w.length - n; k++) if (water.w[k] > 0.002 && !t.solid[k]) {
    let d = 0; for (const q of [k - 1, k + 1, k - n, k + n]) if (!t.solid[q]) d = Math.max(d, t.h[k] + water.w[k] - t.h[q] - water.w[q]);
    us.push(Math.min(water.w[k], 0.1) * Math.min(1, d / CELL));
  }
  us.sort((a, b) => a - b);
  const q = (p: number) => (us[Math.floor(p * (us.length - 1))] ?? 0).toFixed(4);
  return ` s50=${q(0.5)} s90=${q(0.9)} s99=${q(0.99)} s999=${q(0.999)} smax=${q(1)}`;
}
const tol = b.tolerance ?? 0.12;
const dt = 1 / 60;
let worst = 0, failedAt = -1;
const meter = new FloodMeter(b.protect, tol);
let maxU = 0, cutHi = 0;
for (let f = 0; f <= b.hold * 60 * 1.5; f++) {
  for (const [at, op] of later) if (Math.abs(f / 60 - at) < 0.5 / 60) applyOp(op);   // things done during the flood
  water.step(dt);
  for (let r = 0; r < 3; r++) t.relax();   // the sand slumps, as in the game
  cutHi = Math.max(cutHi, water.maxCut);
  const sec = f / 60;
  const failed = meter.update(dt, water);
  const shares = meter.shares, r = Math.max(...meter.levels);
  if (sec <= b.hold) worst = meter.worst;
  if (failed && failedAt < 0) failedAt = sec;
  if (process.env.SNAP && f === +process.env.SNAP * 60) { console.log('--- at', sec); mapNow(); }
  if (process.env.LINEAT && f === +process.env.LINEAT * 60) { console.log('--- line at', sec); probeLine(); }
  if (f % ((process.env.EVERY ? +process.env.EVERY : 5) * 60) === 0)
    console.log(`t=${sec.toFixed(0).padStart(3)}s  eroded=${(water.eroded * CELL * CELL).toFixed(3)} cut=${cutHi.toFixed(3)}${(cutHi = 0, '')}${speeds()}  water=${water.total().toFixed(3)}  zone=${shares.map(s => (s * 100).toFixed(1) + '%').join(' ')}  meter ${(r * 100).toFixed(0)}%`);
}
console.log(`${id} [${def}]: hold ${b.hold}s -> ${failedAt >= 0 && failedAt <= b.hold ? `FLOODED at ${failedAt.toFixed(1)}s` : `HELD (meter peaked ${(worst * 100).toFixed(0)}%)`}${failedAt > b.hold ? `, would flood at ${failedAt.toFixed(1)}s` : ''}`);

// a coarse map of the end state: # wall, ~ water (deep ≈ ≈), . dry, P protect zone
mapNow();
function mapNow() {
const rows: string[] = [];
for (let j = 2; j < GRID; j += 4) {
  let r = '';
  for (let i = 2; i < GRID; i += 2) {
    const k = t.idx(i, j), x = t.wx(i), z = t.wz(j), w = water.w[k];
    const inP = b.protect.some(p => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1);
    const sc = process.env.SCOUR ? Math.max(water.scour[k], water.scour[k + 1], water.scour[k + GRID], water.scour[k + GRID + 1]) : 0;
    const fill = process.env.SCOUR ? Math.min(water.scour[k], water.scour[k + 1], water.scour[k + GRID], water.scour[k + GRID + 1]) : 0;
    r += t.solid[k] ? '#' : sc > 0.03 ? 'X' : sc > 0.01 ? 'x' : fill < -0.02 ? '+' : w > 0.1 ? '≈' : w > 0.02 ? '~' : inP ? 'P' : '.';
  }
  rows.push(r);
}
console.log(rows.join(String.fromCharCode(10)));
}
if (process.env.PROBE) {
  const [px, pz0, pz1] = process.env.PROBE.split(',').map(Number);
  for (let z = pz0; z <= pz1 + 1e-6; z += 0.1) {
    const i = Math.round(t.gi(px)), j = Math.round(t.gi(z)), k = t.idx(i, j);
    console.log(`x=${px} z=${z.toFixed(1)} h=${t.h[k].toFixed(3)} w=${water.w[k].toFixed(3)} surf=${(t.h[k] + water.w[k]).toFixed(3)}`);
  }
}
if (process.env.LINE && !process.env.LINEAT) probeLine();
function probeLine() {
  if (!process.env.LINE) return;
  const [ax, az, bx, bz] = process.env.LINE.split(',').map(Number);
  for (let u = 0; u <= 1.0001; u += 0.05) {
    const x = ax + (bx - ax) * u, z = az + (bz - az) * u;
    const k = t.idx(Math.round(t.gi(x)), Math.round(t.gi(z)));
    console.log(`(${x.toFixed(1)},${z.toFixed(1)}) h=${t.h[k].toFixed(3)} w=${water.w[k].toFixed(3)} surf=${(t.h[k] + water.w[k]).toFixed(3)} u=${Math.hypot(water.vx[k], water.vz[k]).toFixed(2)} shear=${(() => { const n = GRID; let d = 0; for (const q of [k - 1, k + 1, k - n, k + n]) d = Math.max(d, t.h[k] + water.w[k] - t.h[q] - water.w[q]); return (Math.min(water.w[k], 0.1) * Math.min(1, d / CELL)).toFixed(4); })()} sed=${water.sed[k].toFixed(4)}`);
  }
}
