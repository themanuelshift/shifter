/// <reference types="vite/client" />
import * as THREE from 'three';
import type { Frame } from './input';
import type { Tracked } from './machine';
import type { Level } from './levels';
import type { Rocks } from './rocks';

// Watch the bot: plays a job from its balance-test plan (tools/plans/<id>.json, the same plans tools/bal.ts
// runs headless) by driving the real machines in the game. Each op becomes a little coroutine that hands
// the game one frame of input at a time, so you can see exactly what the bot does and why.

const plans = import.meta.glob('../tools/plans/*.json', { import: 'default' }) as Record<string, () => Promise<unknown[]>>;
const planKey = (id: string) => `../tools/plans/${id}.json`;
export const hasPlan = (id: string) => planKey(id) in plans;
export async function loadPlan(id: string) { return hasPlan(id) ? await plans[planKey(id)]() as unknown[] : null; }

export interface PilotCtx {
  level: Level;
  machine(kind: string): Tracked | undefined;
  active(): Tracked;
  setActive(m: Tracked): void;
  aim: THREE.Vector3;
  cam: { fwd: THREE.Vector2; right: THREE.Vector2 };
  rocks: Rocks;
  plant(x: number, z: number, ang: number): boolean;
  /** lay a race track piece on the end of the track */
  track(kind: string): boolean;
  time(): number;
}

const IDLE: Frame = { tank: true, throttle: 0, turn: 0, moveX: 0, moveY: 0, cut: false, raise: false, gearUp: false, gearDown: false } as Frame;
type Op = [string, ...unknown[]];
// what the generator yields each frame: the input for the machine the bot is using
type Gen = Generator<Partial<Frame>, void, number>;

const NAMES: Record<string, string> = { dozer: 'dozer', excavator: 'excavator', truck: 'truck', wagon: 'wagon', skid: 'skid steer' };
const GEAR = ['1st', '2nd', '3rd'];

export class Autopilot {
  caption = '';
  done = false;
  private it: Gen;
  constructor(plan: unknown[], private c: PilotCtx) { this.it = this.run(plan as Op[]); }

  /** advance one frame; returns the input to feed the active machine, or null once the plan is over */
  step(dt: number): Frame | null {
    if (this.done) return null;
    const r = this.it.next(dt);
    if (r.done) { this.done = true; this.caption = 'Plan finished'; return null; }
    return { ...IDLE, ...r.value } as Frame;
  }

  private use(kind: string) {
    const m = this.c.machine(kind);
    if (m && m !== this.c.active()) this.c.setActive(m);
    return m;
  }

  /** screen-relative stick toward a point (as tools/bal.ts does), turning on the spot when it's well off to one side */
  private toward(m: Tracked, x: number, z: number, reverse: boolean): Partial<Frame> {
    const { fwd, right } = this.c.cam;
    const dx = x - m.pos.x, dz = z - m.pos.y, d = Math.hypot(dx, dz) || 1;
    let wx = dx / d, wz = dz / d;
    if (!reverse) {
      const want = Math.atan2(wx, wz); let diff = want - m.heading;
      while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
      if (Math.abs(diff) > 1.6) { const a = m.heading + Math.sign(diff) * 1.5; wx = Math.sin(a); wz = Math.cos(a); }
    }
    return { tank: false, moveX: wx * right.x + wz * right.y, moveY: wx * fwd.x + wz * fwd.y };
  }

  private *hold(seconds: number, f: Partial<Frame> = {}): Gen {
    let t = 0;
    while (t < seconds) t += yield f;
  }

  private *drive(kind: string, x: number, z: number, gear: number, blade: number, reverse: boolean): Gen {
    const m = this.use(kind); if (!m) return;
    const what = blade === 1 ? (kind === 'dozer' ? 'pushing sand' : 'bucket down') : reverse ? 'backing up' : 'driving';
    this.caption = `${NAMES[kind] ?? kind}: ${what} in ${GEAR[gear] ?? gear + 1} gear`;
    let t = 0, stuck = 0;
    while (t < 25) {
      if (Math.hypot(x - m.pos.x, z - m.pos.y) < 0.12) return;
      const dt = yield { ...this.toward(m, x, z, reverse), cut: blade === 1, raise: blade === -1, gearUp: m.gear < gear, gearDown: m.gear > gear };
      t += dt;
      stuck = Math.abs(m.v) < 0.04 ? stuck + dt : 0;
      if (stuck > 1.5) { this.caption += ' (stuck, moving on)'; return; }
    }
  }

  private *run(ops: Op[]): Gen {
    for (const op of ops) {
      const k = op[0];
      if (k === 'go' || k === 'back') yield* this.drive(op[1] as string, op[2] as number, op[3] as number, (op[4] as number) ?? 0, (op[5] as number) ?? 0, k === 'back');
      else if (k === 'dig' || k === 'dump') {
        const e = this.use('excavator') as (Tracked & { meter: number; fill: number }) | undefined; if (!e) continue;
        this.c.aim.set(op[1] as number, 0, op[2] as number);
        this.caption = k === 'dig' ? 'excavator: swinging over to dig' : 'excavator: swinging over to dump';
        yield* this.hold(2);
        this.caption = k === 'dig' ? 'excavator: digging till the bucket is full' : 'excavator: dumping';
        let t = 0;
        if (k === 'dig') while (t < 10 && e.meter < 0.997) t += yield { cut: true, gearDown: e.gear > 0 };
        else while (t < 10 && e.fill > 0) t += yield { raise: true };
      } else if (k === 'dumpbed') {
        const e = this.use('excavator') as (Tracked & { fill: number }) | undefined;
        const h = this.c.machine(op[1] as string) as (Tracked & { bf0: number; bf1: number }) | undefined;
        if (!e || !h) continue;
        const fm = (h.bf0 + h.bf1) / 2;
        this.c.aim.set(h.pos.x + Math.sin(h.heading) * fm, 0, h.pos.y + Math.cos(h.heading) * fm);
        this.caption = `excavator: loading the ${NAMES[h.kind]}`;
        yield* this.hold(2);
        let t = 0;
        while (t < 10 && e.fill > 0) t += yield { raise: true };
      } else if (k === 'tip') {
        const h = this.use(op[1] as string) as (Tracked & { fill: number; bedRocks: unknown[] }) | undefined; if (!h) continue;
        this.caption = `${NAMES[h.kind]}: tipping the load`;
        let t = 0;
        while (t < 10 && (h.fill > 0 || h.bedRocks.length)) t += yield { raise: true };
        yield* this.hold(0.8);
      } else if (k === 'skiddump') {
        const s = this.use('skid') as (Tracked & { fill: number; held: unknown }) | undefined; if (!s) continue;
        this.caption = 'skid steer: lifting to dump';
        let t = 0;
        while (t < 5 && (s.fill > 0 || s.held)) t += yield { raise: true };
        yield* this.hold(0.7);
      } else if (k === 'push') {
        yield* this.push(op);
      } else if (k === 'stick') {
        this.caption = 'planting a wall';
        this.c.plant(op[1] as number, op[2] as number, op[3] as number);
        yield* this.hold(0.6);
      } else if (k === 'track') {
        this.caption = 'laying the race track';
        this.c.track(op[1] as string);
        yield* this.hold(0.35);
      } else if (k === 'wait') {
        this.caption = 'waiting for the right moment…';
        while (this.c.time() < (op[1] as number)) yield {};
      } else if (k === 'rep') {
        for (let n = 0; n < (op[1] as number); n++) yield* this.run(op[2] as Op[]);
      }
    }
  }

  /** line up behind a rock and shove it off the rocks goal (the same as tools/bal.ts) */
  private *push(op: Op): Gen {
    const kind = op[1] as string, m = this.use(kind); if (!m) return;
    const r = this.c.rocks.list[op[2] as number], gear = (op[5] as number) ?? 0;
    const g = this.c.level.goals.find(g => g.type === 'rocks');
    if (!r || !g) return;
    let dx = op[3] as number, dz = op[4] as number;
    if (!dx && !dz) {
      const opts = [[r.x - g.x0, -1, 0], [g.x1 - r.x, 1, 0], [r.z - g.z0, 0, -1], [g.z1 - r.z, 0, 1]].sort((a, b) => a[0] - b[0]);
      dx = opts[0][1]; dz = opts[0][2];
    }
    const out = () => r.held || r.x < g.x0 - 0.35 || r.x > g.x1 + 0.35 || r.z < g.z0 - 0.35 || r.z > g.z1 + 0.35;
    if (out()) return;
    yield* this.drive(kind, r.x - dx * 1.5, r.z - dz * 1.5, 2, -1, false);
    yield* this.drive(kind, r.x - dx * 1.1, r.z - dz * 1.1, 0, -1, false);
    this.caption = `${NAMES[kind]}: shoving a rock off the zone`;
    let t = 0, stuck = 0;
    while (t < 20 && !out()) {
      const dt = yield { ...this.toward(m, r.x + dx * 0.4, r.z + dz * 0.4, false), cut: kind === 'skid', gearUp: m.gear < gear, gearDown: m.gear > gear };
      t += dt;
      stuck = Math.abs(m.v) < 0.04 ? stuck + dt : 0;
      if (stuck > 1.5) break;
    }
    yield* this.drive(kind, m.pos.x - dx * 0.7, m.pos.y - dz * 0.7, 1, -1, true);
    if (kind === 'skid') yield* this.run([['skiddump']]);
  }
}
