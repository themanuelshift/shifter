import * as THREE from 'three';
import type { Terrain } from './terrain';
import type { Tracked } from './machine';
import type { Rock } from './rocks';
import type { Rect } from './levels';
import type { TierId } from './themes';

// Puzzle rules on top of the fill / clear / rocks goals. A job can say:
//   keep   — something you must leave alone: don't drive on it, don't bury it, don't dig it out, don't dig
//            below a buried service line. Break it and the job's off.
//   borrow — the only place you may dig: everywhere else (outside the goals) is lawn / finished grade.
//   reach  — a machine has to finish parked in a spot (get the truck up onto the terrace).
//   overhead — power lines: nothing goes up into the strip under them (digger arm, tipping bed, raised loader).
// Rules are pure sand-and-machines logic (the balance bot runs them headless); the look and the HUD rows
// are built here too so main.ts only needs a handful of one-line hooks.

export type PropKind = 'cat' | 'flowers' | 'roses' | 'pies' | 'gas' | 'water' | 'cable' | 'pegs' | 'tree' | 'lawn' | 'gnome' | 'bridge' | 'paint' | 'none';

export interface KeepRule extends Rect {
  type: 'keep';
  /** HUD line, e.g. "Don't wake the cat" */
  label: string;
  prop?: PropKind;
  /** several patches under one rule (survey pegs); replaces the rect for checks */
  areas?: Rect[];
  /** machines may cross it (default: keep off) */
  drive?: boolean;
  /** ...except these, which may (a footbridge that takes the wagon but not the digger) */
  allow?: Tracked['kind'][];
  /** rocks may end up on it (default: no, if it's keep-off) */
  rocks?: boolean;
  /** how many cells may get buried before it's ruined (default 6; 0 = don't care). A cell counts in full once
   *  it's ~0.1 higher than it started, partly from 0.04. */
  bury?: number;
  /** how many cells may be dug out / slump away, same measure (default 6; 0 = don't care) */
  dig?: number;
  /** a buried service at this height: dig any of it below this and you've hit it */
  floor?: number;
  /** result panel headline and explanation */
  title: string;
  fail: string;
}

export interface BorrowRule extends Rect {
  type: 'borrow';
  label: string;
  /** how many cells of everything-else may be dug up before it's ruined (default 40) */
  dig?: number;
  /** ...and how many may have spoil dumped on them (default 0 = don't care) */
  bury?: number;
  /** the pit itself may not be dug below this (only the heap is yours, not the ground under it) */
  floor?: number;
  title: string;
  fail: string;
}

export interface ReachRule extends Rect {
  type: 'reach';
  label: string;
  who: Tracked['kind'];
}

/** live overhead lines: no excavator arm, raised tipper bed or lifted loader in the strip under them */
export interface OverheadRule extends Rect {
  type: 'overhead';
  label: string;
  title: string;
  fail: string;
}

export type Rule = KeepRule | BorrowRule | ReachRule | OverheadRule;

const TOL = 0.04;            // sand moving less than this per cell doesn't count (noise, track marks)
const FULL = 0.06;           // ...and a cell counts as fully ruined this much past that
const ICON: Record<PropKind, string> = { cat: '🐈', flowers: '🌷', roses: '🌹', pies: '🥧', gas: '⚠', water: '💧', cable: '⚡', pegs: '📍', tree: '🌳', lawn: '🌱', gnome: '🧙', bridge: '🌉', paint: '🖌', none: '⛔' };

/** the HUD / briefing icon for a rule */
export const ruleIcon = (r: Rule) => r.type === 'reach' ? '🚩' : r.type === 'borrow' ? '⛏' : r.type === 'overhead' ? '⚡' : ICON[r.prop ?? 'none'];

export interface Broken { title: string; text: string; /** what did it: touch, rock, bury, dig, floor */ cause: string }

export class RuleBook {
  rules: Rule[] = [];
  /** how close each rule is to being broken, 0..1 (keep/borrow), or met 0/1 (reach) */
  level: number[] = [];
  broken: Broken | null = null;
  private cells: number[][] = [];
  /** borrow rules: the cells of the pit itself */
  private pit: number[][] = [];
  private h0 = new Float32Array(0);
  /** per vertex: index+1 of the keep/borrow rule painting it */
  private paint = new Int8Array(0);
  private t: Terrain | null = null;
  private tier: TierId = 'Sandbox';
  private live: { o: THREE.Object3D; x: number; z: number; h0: number; up: number; down: number; base: number }[] = [];
  private cat: THREE.Object3D | null = null;
  private clock = 0;

  /** call after the level's sand has settled and its walls/rocks are in */
  start(rules: Rule[] | undefined, t: Terrain, goals: Rect[], tier: TierId) {
    this.t = t; this.tier = tier;
    this.rules = rules ?? [];
    this.broken = null;
    this.h0 = Float32Array.from(t.h);
    this.paint = new Int8Array(t.h.length);
    this.level = this.rules.map(() => 0);
    const inR = (r: Rect, x: number, z: number, m = 0) => x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;
    this.pit = this.rules.map(r => {
      const out: number[] = [];
      if (r.type === 'borrow') for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
        const k = t.idx(i, j);
        if (!t.solid[k] && inR(r, t.wx(i), t.wz(j))) out.push(k);
      }
      return out;
    });
    this.cells = this.rules.map((r, ri) => {
      const out: number[] = [];
      for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
        const k = t.idx(i, j);
        if (t.solid[k]) continue;
        const x = t.wx(i), z = t.wz(j);
        if (r.type === 'keep') { if ((r.areas ?? [r]).some(a => inR(a, x, z))) out.push(k); }
        else if (r.type === 'borrow') {
          // everything outside the pit and the goals (plus the slump around them) is off limits;
          // things with their own keep rule are judged by that instead
          if (!inR(r, x, z, 0.25) && !goals.some(g => inR(g, x, z, 0.45))
            && !this.rules.some(o => o.type === 'keep' && (o.areas ?? [o]).some(a => inR(a, x, z)))) out.push(k);
        }
        else if (inR(r, x, z)) out.push(k);
      }
      if (r.type !== 'reach' && r.type !== 'overhead') for (const k of out) if (!this.paint[k]) this.paint[k] = ri + 1;
      return out;
    });
  }

  /** a wall was planted or pulled here: the sand it shoved aside doesn't count against anything */
  rebase(x: number, z: number, r = 1.6) {
    const t = this.t;
    if (!t) return;
    for (let j = Math.floor(t.gi(z - r)); j <= Math.ceil(t.gi(z + r)); j++)
      for (let i = Math.floor(t.gi(x - r)); i <= Math.ceil(t.gi(x + r)); i++)
        if (t.inBounds(i, j)) { const k = t.idx(i, j); this.h0[k] = t.h[k]; }
  }

  /** cells of a rule that have moved past the tolerance, with how far (debugging / balance) */
  damaged(ri: number) { return this.cells[ri].map(k => [k, this.t!.h[k] - this.h0[k]] as const).filter(([, d]) => Math.abs(d) > TOL); }

  /** all the "be here" rules are satisfied */
  get done() { return this.rules.every((r, i) => r.type !== 'reach' || this.level[i] >= 1); }

  /** check the rules against the sand and the crew; returns the first broken rule (once) */
  update(crew: Tracked[], rocks: Rock[]): Broken | null {
    const t = this.t;
    if (!t || this.broken) return null;
    const h = t.h, h0 = this.h0;
    this.rules.forEach((r, ri) => {
      if (this.broken) return;
      const cells = this.cells[ri];
      if (r.type === 'reach') {
        this.level[ri] = crew.some(c => c.kind === r.who && c.pos.x >= r.x0 && c.pos.x <= r.x1 && c.pos.y >= r.z0 && c.pos.y <= r.z1) ? 1 : 0;
        return;
      }
      if (r.type === 'overhead') {
        const inside = (x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
        let near = 99, cause = '';
        for (const c of crew) {
          const m = c as unknown as { bucket?: THREE.Vector3; tip?: number; lift?: number };
          if (c.kind === 'excavator' && m.bucket) {
            // the boom and stick run from the house out to the bucket
            for (let u = 0.3; u <= 1.001; u += 0.1) {
              const x = c.pos.x + (m.bucket.x - c.pos.x) * u, z = c.pos.y + (m.bucket.z - c.pos.y) * u;
              if (inside(x, z)) cause = 'arm';
              near = Math.min(near, distToRect(x, z, r));
            }
          } else if ((c.kind === 'truck' || c.kind === 'wagon') && (m.tip ?? 0) > 0.25 && touches(c, r)) cause = 'bed:' + c.kind;
          else if (c.kind === 'skid' && (m.lift ?? 0) > 0.5 && touches(c, r)) cause = 'loader';
        }
        // the warning bar fills as the arm gets close
        this.level[ri] = cause ? 1 : Math.max(0, Math.min(0.95, 1 - near / 0.5));
        if (cause) this.broken = { title: r.title, text: r.fail, cause };
        return;
      }
      let up = 0, down = 0, under = 0;
      for (const k of cells) {
        const d = h[k] - h0[k];
        if (d > TOL) up += Math.min(1, (d - TOL) / FULL); else if (d < -TOL) down += Math.min(1, (-d - TOL) / FULL);
        if (r.type === 'keep' && r.floor !== undefined && h[k] < r.floor) under++;
      }
      let cause = 'dig';
      if (r.type === 'borrow') {
        if (r.floor !== undefined) for (const k of this.pit[ri]) if (h[k] < r.floor - TOL) down += Math.min(1, (r.floor - TOL - h[k]) / FULL);
        const d = down / (r.dig ?? 40), b = r.bury ? up / r.bury : 0;
        this.level[ri] = Math.max(d, b);
        cause = b > d ? 'bury' : 'dig';
      } else {
        const bury = r.bury ?? 6, dig = r.dig ?? 6;
        const b = bury > 0 ? up / bury : 0, d = dig > 0 ? down / dig : 0, f = r.floor !== undefined ? under / 3 : 0;
        this.level[ri] = Math.max(b, d, f);
        cause = f >= 1 ? 'floor' : b >= d ? 'bury' : 'dig';
        if (!r.drive) {
          const areas = r.areas ?? [r];
          for (const c of crew) if (!r.allow?.includes(c.kind) && areas.some(a => touches(c, a))) { this.level[ri] = 1; cause = 'touch:' + c.kind; }
          if (!r.rocks) for (const rk of rocks) if (!rk.held && areas.some(a => circleInRect(rk.x, rk.z, rk.r * 0.8, a))) { this.level[ri] = 1; cause = 'rock'; }
        }
      }
      if (this.level[ri] >= 1) this.broken = { title: r.title, text: r.fail, cause };
    });
    return this.broken;
  }

  // ───────────── look ─────────────

  /** per-vertex colour: grass that's still intact, paint lines over services, mulch under flowers */
  tint(k: number, col: THREE.Color) {
    const ri = this.paint[k];
    if (!ri) return;
    const r = this.rules[ri - 1];
    const t = this.t!, x = t.wx(k % t.n), z = t.wz((k / t.n) | 0);
    const d = t.h[k] - this.h0[k];
    if (r.type === 'borrow' || (r.type === 'keep' && r.prop === 'lawn')) {
      // grass survives until you dig it up (or bury it)
      if (Math.abs(d) < TOL * 1.5) col.lerp(GRASS[this.tier], r.type === 'borrow' ? 0.55 : 0.7);
      return;
    }
    if (r.type !== 'keep') return;
    if (r.prop === 'flowers' || r.prop === 'roses') { if (d < TOL * 2) col.lerp(MULCH, 0.6); return; }
    if (r.prop === 'gas' || r.prop === 'water' || r.prop === 'cable') {
      // locator paint along the run (gone once you've dug through it)
      const along = r.x1 - r.x0 >= r.z1 - r.z0;
      const off = along ? Math.abs(z - (r.z0 + r.z1) / 2) : Math.abs(x - (r.x0 + r.x1) / 2);
      if (off < 0.06 && d > -TOL * 2 && (((along ? x : z) * 4) % 1.6 + 1.6) % 1.6 < 1.1) col.lerp(SERVICE[r.prop], 0.85);
      else col.lerp(SERVICE[r.prop], 0.08);
      return;
    }
    if (r.prop === 'pies' || r.prop === 'cat' || r.prop === 'gnome') return;
    if (r.prop === 'bridge') { col.lerp(TIMBER, 0.75); return; }
    if (r.prop === 'paint') {
      // a painted race track: white edge lines and dashed centre line on blue-grey, scuffed off where the sand's been moved
      if (Math.abs(d) > TOL * 1.5) return;
      const zc = (r.z0 + r.z1) / 2, half = (r.z1 - r.z0) / 2, off = Math.abs(z - zc);
      const line = off > half - 0.09 || (off < 0.04 && ((x * 2) % 1 + 1) % 1 < 0.5);
      col.lerp(line ? PAINT_LINE : PAINT, line ? 0.9 : 0.75);
      return;
    }
    col.lerp(NOGO, 0.12);
  }

  /** outlines, props, flags. Call after the level's visuals are cleared; add the result to the scene. */
  visuals(): THREE.Group {
    const g = new THREE.Group();
    this.live = []; this.cat = null;
    const t = this.t!;
    const H = (x: number, z: number) => t.heightAt(x, z);
    this.rules.forEach(r => {
      if (r.type === 'reach') {
        g.add(outline(r, H, 0x5cd65c, false));
        g.add(flag((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, H, 0x5cd65c, this.tier));
        return;
      }
      if (r.type === 'overhead') { g.add(powerLine(r, H)); return; }
      if (r.type === 'borrow') {
        g.add(outline(r, H, 0xff8a1e, true));
        for (const [x, z] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]) g.add(stake(x, z, H(x, z), 0xff8a1e, this.tier));
        return;
      }
      const areas = r.areas ?? [r];
      if (r.prop !== 'pegs' && r.prop !== 'lawn' && r.prop !== 'bridge' && r.prop !== 'paint') for (const a of areas) g.add(outline(a, H, r.prop === 'gas' || r.prop === 'water' || r.prop === 'cable' ? SERVICE[r.prop].getHex() : 0xff4d4d, true));
      const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, w = r.x1 - r.x0, d = r.z1 - r.z0;
      switch (r.prop) {
        case 'cat': { const c = makeCat(Math.min(w, d * 1.4) * 0.85); c.position.set(cx, H(cx, cz), cz); c.rotation.y = w > d ? 0 : Math.PI / 2; g.add(c); this.cat = c; break; }
        case 'flowers': case 'roses': {
          const roses = r.prop === 'roses', step = roses ? 0.42 : 0.3;
          let n = 0;
          for (let z = r.z0 + step / 2; z < r.z1; z += step) for (let x = r.x0 + step / 2; x < r.x1; x += step) {
            const f = roses ? makeRose(n++) : makeFlower(n++, this.tier);
            const jx = x + Math.sin(n * 12.9) * step * 0.15, jz = z + Math.cos(n * 7.7) * step * 0.15;
            g.add(f); this.live.push({ o: f, x: jx, z: jz, h0: H(jx, jz), up: roses ? 0.18 : 0.1, down: 0.12, base: 0 });
          }
          break;
        }
        case 'pies': {
          const along = w >= d, len = along ? w : d, n = Math.max(2, Math.round(len / 0.55));
          for (let i = 0; i < n; i++) {
            const u = (i + 0.5) / n, x = along ? r.x0 + u * w : cx, z = along ? cz : r.z0 + u * d;
            const p = makePie(i); g.add(p); this.live.push({ o: p, x, z, h0: H(x, z), up: 0.08, down: 0.07, base: 0 });
          }
          break;
        }
        case 'gnome': { const gn = makeGnome(Math.min(w, d) * 0.9); gn.position.set(cx, H(cx, cz), cz); g.add(gn); this.live.push({ o: gn, x: cx, z: cz, h0: H(cx, cz), up: 0.25, down: 0.2, base: 0 }); break; }
        case 'gas': case 'water': case 'cable': {
          const along = w >= d, len = along ? w : d;
          const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 10), new THREE.MeshStandardMaterial({ color: SERVICE[r.prop], roughness: 0.5 }));
          pipe.rotation.set(along ? 0 : Math.PI / 2, 0, along ? Math.PI / 2 : 0);
          pipe.position.set(cx, (r.floor ?? 0.2) - 0.05, cz);
          pipe.castShadow = true;
          g.add(pipe);
          // marker posts where the line leaves the work area
          for (const s of [-1, 1]) {
            const x = along ? cx + s * (len / 2 - 0.1) : cx + 0.25, z = along ? cz + 0.25 : cz + s * (len / 2 - 0.1);
            g.add(marker(x, z, H(x, z), SERVICE[r.prop].getHex(), this.tier));
          }
          break;
        }
        case 'pegs': for (const a of areas) { const x = (a.x0 + a.x1) / 2, z = (a.z0 + a.z1) / 2; const p = stake(x, z, H(x, z), 0xff3fa4, this.tier); g.add(p); this.live.push({ o: p, x, z, h0: H(x, z), up: 0.3, down: 0.25, base: 0 }); } break;
        case 'bridge': {
          // timber decking across the drain, with a handrail each side
          const along = w < d;   // planks run across the direction of travel
          const wood = M(0x9a7048, 0.85), y = H(cx, cz) + 0.02;
          const n = Math.round((along ? d : w) / 0.12);
          for (let i = 0; i < n; i++) {
            const u = -0.5 + (i + 0.5) / n;
            g.add(mesh(new THREE.BoxGeometry(along ? w : 0.1, 0.03, along ? 0.1 : d), wood, along ? cx : cx + u * w, y, along ? cz + u * d : cz));
          }
          for (const s of [-1, 1]) {
            const rx = along ? cx + s * w / 2 : cx, rz = along ? cz : cz + s * d / 2;
            g.add(mesh(new THREE.BoxGeometry(along ? 0.04 : w, 0.04, along ? d : 0.04), wood, rx, y + 0.25, rz));
            for (const e of [-0.5, 0.5]) g.add(mesh(new THREE.BoxGeometry(0.05, 0.27, 0.05), wood, along ? rx : cx + e * w, y + 0.12, along ? cz + e * d : rz));
          }
          break;
        }
        case 'tree': {
          const tr = makeTree(Math.min(w, d), this.tier); tr.position.set(cx, H(cx, cz), cz); g.add(tr);
          g.add(fence(r, H, this.tier));
          break;
        }
      }
    });
    return g;
  }

  /** props ride the sand: flowers get buried or dug out, pies squash, the cat breathes */
  animate(dt: number) {
    const t = this.t;
    if (!t) return;
    this.clock += dt;
    for (const p of this.live) {
      const y = t.heightAt(p.x, p.z), d = y - p.h0;
      p.o.position.set(p.x, y, p.z);
      p.o.visible = d < p.up && -d < p.down;
    }
    if (this.cat) {
      const b = 1 + Math.sin(this.clock * 1.6) * 0.035;
      this.cat.scale.set(1, b, 1 + (b - 1) * 0.5);
      const zz = this.cat.getObjectByName('zzz');
      if (zz) { const u = (this.clock * 0.35) % 1; zz.position.y = 0.9 + u * 0.8; ((zz as THREE.Sprite).material as THREE.SpriteMaterial).opacity = Math.sin(u * Math.PI); }
    }
  }

  /** HUD rows to append under the goals */
  hudHtml() {
    return this.rules.map((r, i) => {
      const icon = ruleIcon(r);
      return `<div class="goal">${icon} ${r.label} <span id="rp${i}"></span>${r.type === 'reach' ? '' : `<div class="bar"><i id="rb${i}" style="background:#e5533d"></i></div>`}</div>`;
    }).join('');
  }

  hud() {
    if (typeof document === 'undefined') return;
    this.rules.forEach((r, i) => {
      const p = document.getElementById('rp' + i), b = document.getElementById('rb' + i);
      if (r.type === 'reach') { if (p) p.textContent = this.level[i] >= 1 ? '✔' : ''; return; }
      const v = Math.min(1, this.level[i]);
      if (b) b.style.width = Math.round(v * 100) + '%';
      if (p) p.textContent = v < 0.02 ? 'ok' : v >= 1 ? '✘' : r.type === 'overhead' ? 'close!' : Math.round(v * 100) + '%';
    });
  }
}

/** does a machine's body (two circles along its heading) overlap a rect? */
function touches(m: Tracked, a: Rect) {
  const s = Math.sin(m.heading), c = Math.cos(m.heading);
  for (const f of [-0.33, 0.33]) {
    const cx = m.pos.x + s * f, cz = m.pos.y + c * f;
    const px = Math.min(Math.max(cx, a.x0), a.x1), pz = Math.min(Math.max(cz, a.z0), a.z1);
    if (m.hits(px, pz)) return true;
  }
  return false;
}
function distToRect(x: number, z: number, a: Rect) {
  return Math.hypot(Math.max(a.x0 - x, 0, x - a.x1), Math.max(a.z0 - z, 0, z - a.z1));
}
function circleInRect(x: number, z: number, r: number, a: Rect) {
  const px = Math.min(Math.max(x, a.x0), a.x1), pz = Math.min(Math.max(z, a.z0), a.z1);
  return Math.hypot(x - px, z - pz) < r;
}

// ───────────── props (low-poly, built at the tier's scale) ─────────────
const GRASS: Record<TierId, THREE.Color> = { Sandbox: new THREE.Color(0x77b85a), Backyard: new THREE.Color(0x4f9440), 'Job Site': new THREE.Color(0x8a8f6a) };
const MULCH = new THREE.Color(0x4a3426);
const TIMBER = new THREE.Color(0x9a7048);
const PAINT = new THREE.Color(0x5a6f8c), PAINT_LINE = new THREE.Color(0xf4f4ee);
const NOGO = new THREE.Color(0xff4d4d);
const SERVICE: Record<'gas' | 'water' | 'cable', THREE.Color> = { gas: new THREE.Color(0xffd21f), water: new THREE.Color(0x3b8ee0), cable: new THREE.Color(0xff3b2f) };
const M = (c: number, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: r });
function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o;
}

function outline(r: Rect, H: (x: number, z: number) => number, color: number, dashed: boolean) {
  const pts: THREE.Vector3[] = [];
  const edge = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1));
    for (let i = 0; i < n; i++) { const u = i / n, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u; pts.push(new THREE.Vector3(x, H(x, z) + 0.025, z)); }
  };
  edge(r.x0, r.z0, r.x1, r.z0); edge(r.x1, r.z0, r.x1, r.z1); edge(r.x1, r.z1, r.x0, r.z1); edge(r.x0, r.z1, r.x0, r.z0);
  pts.push(pts[0].clone());
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(geo, dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.14, gapSize: 0.09 }) : new THREE.LineBasicMaterial({ color }));
  if (dashed) line.computeLineDistances();
  return line;
}

function stake(x: number, z: number, y: number, color: number, tier: TierId) {
  const g = new THREE.Group(), s = tier === 'Sandbox' ? 1.3 : tier === 'Backyard' ? 1 : 0.6;
  g.add(mesh(new THREE.BoxGeometry(0.05 * s, 0.42 * s, 0.05 * s), M(0xc9a26b), 0, 0.17 * s, 0));
  const tape = mesh(new THREE.BoxGeometry(0.16 * s, 0.07 * s, 0.01), M(color, 0.5), 0.08 * s, 0.33 * s, 0);
  g.add(tape);
  g.position.set(x, y, z);
  return g;
}

function marker(x: number, z: number, y: number, color: number, tier: TierId) {
  const g = new THREE.Group(), s = tier === 'Sandbox' ? 1.3 : 1;
  g.add(mesh(new THREE.CylinderGeometry(0.035 * s, 0.035 * s, 0.6 * s, 6), M(color, 0.5), 0, 0.3 * s, 0));
  g.add(mesh(new THREE.BoxGeometry(0.18 * s, 0.12 * s, 0.02), M(0x222222, 0.6), 0, 0.5 * s, 0.03));
  g.position.set(x, y, z);
  return g;
}

function flag(x: number, z: number, H: (x: number, z: number) => number, color: number, tier: TierId) {
  const g = new THREE.Group(), s = tier === 'Sandbox' ? 1.4 : 1;
  g.add(mesh(new THREE.CylinderGeometry(0.02 * s, 0.02 * s, 0.9 * s, 6), M(0xeeeeee, 0.4), 0, 0.45 * s, 0));
  const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.32 * s, -0.1 * s), new THREE.Vector2(0, -0.2 * s)]);
  const f = mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.6 }), 0, 0.88 * s, 0);
  g.add(f);
  g.position.set(x, H(x, z), z);
  return g;
}

function makeCat(len: number) {
  // a ginger cat curled up asleep, nose to tail
  const g = new THREE.Group(), u = len / 2.2;
  const fur = M(0xe8913a, 0.9), dark = M(0xb8642a, 0.9), pink = M(0xf4a3a8, 0.6);
  const body = mesh(new THREE.SphereGeometry(1, 14, 10), fur, 0, 0.42 * u, 0); body.scale.set(1.0 * u, 0.5 * u, 0.72 * u); g.add(body);
  for (const s of [-0.45, 0, 0.45]) { const st = mesh(new THREE.SphereGeometry(1, 10, 6), dark, s * u, 0.62 * u, 0); st.scale.set(0.1 * u, 0.32 * u, 0.6 * u); g.add(st); }
  const head = mesh(new THREE.SphereGeometry(0.42 * u, 12, 10), fur, 0.78 * u, 0.42 * u, 0.42 * u); g.add(head);
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.15 * u, 0.3 * u, 4), fur, 0.78 * u + s * 0.2 * u, 0.82 * u, 0.42 * u); ear.rotation.z = -s * 0.35; g.add(ear);
    const inner = mesh(new THREE.ConeGeometry(0.08 * u, 0.18 * u, 4), pink, 0.78 * u + s * 0.2 * u, 0.8 * u, 0.47 * u); inner.rotation.z = -s * 0.35; g.add(inner);
  }
  g.add(mesh(new THREE.SphereGeometry(0.06 * u, 6, 4), pink, 1.18 * u, 0.4 * u, 0.5 * u));
  const tail = mesh(new THREE.TorusGeometry(0.85 * u, 0.13 * u, 6, 16, Math.PI * 1.1), fur, 0, 0.14 * u, 0.05 * u);
  tail.rotation.x = -Math.PI / 2; tail.rotation.z = Math.PI * 0.05; tail.scale.set(1.1, 0.95, 1); g.add(tail);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const x = c.getContext('2d')!; x.font = 'bold 44px sans-serif'; x.fillStyle = '#fff'; x.strokeStyle = '#2a2a2a'; x.lineWidth = 6;
    x.strokeText('z Z z', 6, 48); x.fillText('z Z z', 6, 48);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    sp.name = 'zzz'; sp.scale.set(0.9 * u, 0.45 * u, 1); sp.position.set(0.9 * u, 0.9, 0.42 * u); g.add(sp);
  }
  return g;
}

const BLOOMS = [0xff5a7a, 0xffd23f, 0xff8a3d, 0xf5f0ff, 0xc77dff];
function makeFlower(n: number, tier: TierId) {
  const g = new THREE.Group(), s = tier === 'Sandbox' ? 1.6 : 0.8;
  g.add(mesh(new THREE.CylinderGeometry(0.012 * s, 0.012 * s, 0.16 * s, 4), M(0x3f8f3a), 0, 0.08 * s, 0));
  g.add(mesh(new THREE.IcosahedronGeometry(0.045 * s, 0), M(BLOOMS[n % BLOOMS.length], 0.5), 0, 0.17 * s, 0));
  const leaf = mesh(new THREE.BoxGeometry(0.07 * s, 0.01, 0.025 * s), M(0x4fa84a), 0.03 * s, 0.06 * s, 0); leaf.rotation.z = 0.5; g.add(leaf);
  return g;
}
function makeRose(n: number) {
  const g = new THREE.Group();
  const bush = mesh(new THREE.IcosahedronGeometry(0.13, 0), M(0x2f6b2c, 0.9), 0, 0.12, 0); bush.scale.y = 0.85; g.add(bush);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + n;
    g.add(mesh(new THREE.IcosahedronGeometry(0.035, 0), M(n % 3 ? 0xd7263d : 0xffb3c6, 0.5), Math.cos(a) * 0.09, 0.17 + (i % 2) * 0.05, Math.sin(a) * 0.09));
  }
  return g;
}
function makePie(n: number) {
  // a bucket-moulded sand pie, damp and dark, with a shell on top
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.16, 10), M(0xb88b55, 1), 0, 0.08, 0));
  const shell = mesh(new THREE.SphereGeometry(0.04, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), M(n % 2 ? 0xfff1e0 : 0xffc0a8, 0.5), 0, 0.16, 0);
  g.add(shell);
  return g;
}
function makeGnome(h: number) {
  const g = new THREE.Group(), u = h / 0.5;
  g.add(mesh(new THREE.CylinderGeometry(0.09 * u, 0.12 * u, 0.2 * u, 8), M(0x3b6fd8), 0, 0.1 * u, 0));
  g.add(mesh(new THREE.SphereGeometry(0.08 * u, 8, 6), M(0xf2c9a0), 0, 0.26 * u, 0));
  g.add(mesh(new THREE.ConeGeometry(0.07 * u, 0.12 * u, 8), M(0xffffff), 0, 0.2 * u, 0.05 * u));
  g.add(mesh(new THREE.ConeGeometry(0.085 * u, 0.22 * u, 8), M(0xe0413a), 0, 0.42 * u, 0));
  return g;
}
function makeTree(size: number, tier: TierId) {
  const g = new THREE.Group(), u = tier === 'Sandbox' ? size * 0.5 : Math.max(0.6, size * 0.45);
  g.add(mesh(new THREE.CylinderGeometry(0.09 * u, 0.13 * u, 1.4 * u, 7), M(0x6b4a2e, 0.9), 0, 0.7 * u, 0));
  const leaves = M(0x3f8a3a, 0.9);
  for (const [x, y, z, r] of [[0, 1.6, 0, 0.62], [0.35, 1.35, 0.2, 0.42], [-0.32, 1.4, -0.18, 0.45], [0.05, 1.95, -0.1, 0.4]])
    g.add(mesh(new THREE.IcosahedronGeometry(r * u, 0), leaves, x * u, y * u, z * u));
  return g;
}
function powerLine(r: Rect, H: (x: number, z: number) => number) {
  // timber poles off each end of the strip, three sagging wires, and a "danger" tag on each pole
  const g = new THREE.Group(), along = r.x1 - r.x0 >= r.z1 - r.z0;
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, len = along ? r.x1 - r.x0 : r.z1 - r.z0, top = 2.1;
  const ends = [-1, 1].map(s => along ? [cx + s * (len / 2 + 0.3), cz] : [cx, cz + s * (len / 2 + 0.3)]);
  for (const [x, z] of ends) {
    const y = H(Math.max(-6.2, Math.min(6.2, x)), Math.max(-6.2, Math.min(6.2, z)));
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, top + 0.2, 7), M(0x6b4f35, 0.9), x, y + (top + 0.2) / 2, z));
    const arm = mesh(new THREE.BoxGeometry(along ? 0.08 : 0.9, 0.08, along ? 0.9 : 0.08), M(0x6b4f35, 0.9), x, y + top, z); g.add(arm);
    g.add(mesh(new THREE.BoxGeometry(0.2, 0.2, 0.02), M(0xffd21f, 0.5), x + (along ? 0 : 0.07), y + 1.2, z + (along ? 0.07 : 0)));
  }
  const wire = new THREE.LineBasicMaterial({ color: 0x1d1d1d });
  for (const off of [-0.35, 0, 0.35]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24, a = ends[0], b = ends[1];
      const x = a[0] + (b[0] - a[0]) * u + (along ? 0 : off), z = a[1] + (b[1] - a[1]) * u + (along ? off : 0);
      pts.push(new THREE.Vector3(x, 0.5 + top - 0.02 - Math.sin(u * Math.PI) * 0.35, z));
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
  }
  // the danger strip on the ground under the wires
  g.add(outline(r, H, 0xffd21f, true));
  return g;
}

function fence(r: Rect, H: (x: number, z: number) => number, tier: TierId) {
  // orange tree-protection mesh on posts
  const g = new THREE.Group(), s = tier === 'Sandbox' ? 1.2 : 1, hgt = 0.28 * s;
  const net = new THREE.MeshStandardMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.6, side: THREE.DoubleSide, roughness: 0.8 });
  const corners = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
    const len = Math.hypot(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(len, hgt * 0.8), net);
    p.position.set(mx, H(mx, mz) + hgt * 0.55, mz); p.rotation.y = Math.atan2(bz - az, bx - ax) * -1; g.add(p);
    g.add(mesh(new THREE.BoxGeometry(0.035, hgt, 0.035), M(0x777777), ax, H(ax, az) + hgt / 2, az));
  }
  return g;
}
