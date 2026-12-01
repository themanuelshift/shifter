import * as THREE from 'three';
import type { Terrain } from './terrain';
import type { Save } from './progress';
import { owned, figureModel, buildModel, carModel, type ShelfToy } from './shelf';
import type { Figure } from './people';

// Free Play: the sandbox with no job in it. Every tool at once (the dozer and the digger, all the track and
// popsicle sticks you want, and the toys off your shelf to set out), and G races whatever loop you've laid.
// The sandbox remembers what you built.

/** a toy from the shelf, set down in the sandbox */
interface PlacedToy { id: string; x: number; z: number; ang: number; obj: THREE.Object3D; fig: Figure | null }

function model(t: ShelfToy): { obj: THREE.Object3D; fig: Figure | null; spin: THREE.Object3D[] } {
  const spin: THREE.Object3D[] = [];
  if (t.kind === 'car') return { obj: carModel(t.id), fig: null, spin };
  if (t.kind === 'figure') { const { root, fig } = figureModel(t.id); return { obj: root, fig, spin }; }
  // buildings come at half their lawn size: they go in the sandbox among the sand
  const b = buildModel(t.id, spin); b.scale.setScalar(0.6);
  return { obj: b, fig: null, spin };
}

/** setting toys out: pick one off the shelf (Q/E), it follows your aim, click puts it down, right-click picks
 *  the nearest one back up */
export class Placer {
  readonly group = new THREE.Group();
  placed: PlacedToy[] = [];
  active = false;
  /** which shelf toy is in your hand */
  pick = 0;
  ang = 0;
  private choices: ShelfToy[] = [];
  private ghost: THREE.Object3D | null = null;
  private ghostId = '';
  private spin: THREE.Object3D[] = [];
  private t = 0;

  constructor(private terrain: Terrain) {}

  /** the toys you can set out: everything on your shelf (but the records: they're music) */
  reset(s: Save) {
    for (const p of this.placed) this.group.remove(p.obj);
    this.placed = []; this.spin = []; this.active = false;
    this.choices = owned(s).filter(t => t.kind !== 'record');
    this.pick = Math.min(this.pick, this.choices.length - 1);
    this.setGhost();
  }
  get current() { return this.choices[this.pick]; }
  cycle(d: number) { if (!this.choices.length) return; this.pick = (this.pick + (d > 0 ? 1 : this.choices.length - 1)) % this.choices.length; this.setGhost(); }

  private setGhost() {
    if (this.ghost) this.group.remove(this.ghost);
    this.ghost = null; this.ghostId = '';
    const t = this.current; if (!t) return;
    const { obj } = model(t);
    obj.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = false; m.material = (m.material as THREE.Material).clone(); (m.material as THREE.Material).transparent = true; (m.material as THREE.Material).opacity = 0.55; } });
    this.ghost = obj; this.ghostId = t.id; obj.visible = false; this.group.add(obj);
  }

  /** where the toy in your hand would go */
  aimAt(x: number, z: number) {
    if (!this.ghost) return;
    this.ghost.position.set(x, this.terrain.heightAt(x, z), z);
    this.ghost.rotation.y = this.ang;
  }

  /** put the toy in your hand down at x, z */
  drop(x: number, z: number, id = this.ghostId, ang = this.ang) {
    const t = this.choices.find(c => c.id === id); if (!t) return false;
    if (Math.abs(x) > 6.0 || Math.abs(z) > 6.0) return false;
    const { obj, fig, spin } = model(t);
    obj.position.set(x, this.terrain.heightAt(x, z), z); obj.rotation.y = ang;
    this.group.add(obj); this.spin.push(...spin);
    this.placed.push({ id, x, z, ang, obj, fig });
    return true;
  }

  /** pick up the toy nearest x, z (within reach) */
  lift(x: number, z: number) {
    let best = -1, bd = 0.6;
    this.placed.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = i; } });
    if (best < 0) return false;
    const [p] = this.placed.splice(best, 1);
    this.group.remove(p.obj);
    return true;
  }

  cheer() { for (const p of this.placed) p.fig?.play(Math.random() < 0.5 ? 'cheer' : 'clap'); }

  update(dt: number) {
    this.t += dt;
    if (this.ghost) this.ghost.visible = this.active;
    // the toys ride on the sand: push sand under one and it goes up with it
    for (const p of this.placed) { p.obj.position.y = this.terrain.heightAt(p.x, p.z); p.fig?.update(dt); }
    for (const s of this.spin) { if (s.type === 'Group') s.rotation.z += dt * 1.2; else s.rotation.y = Math.sin(this.t * 3) * 0.2; }
  }
}

// ---------- remembering the sandbox ----------
const KEY = 'shifter-freeplay-v1';
export interface Sandbox {
  /** the sand, in millimetres of toy (heights x 1000, rounded) */
  h: string;
  /** the track pieces laid after the start straight, in order (S, L, R) */
  track: string;
  sticks: [number, number, number][];
  toys: [string, number, number, number][];
  /** the machines: kind, x, z, heading */
  crew?: [string, number, number, number][];
}

export function packHeights(h: Float32Array) {
  const q = new Uint16Array(h.length);
  for (let i = 0; i < h.length; i++) q[i] = Math.max(0, Math.min(65535, Math.round(h[i] * 1000)));
  const bytes = new Uint8Array(q.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function unpackHeights(s: string, into: Float32Array) {
  const bin = atob(s), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const q = new Uint16Array(bytes.buffer);
  if (q.length !== into.length) return false;
  for (let i = 0; i < q.length; i++) into[i] = q[i] / 1000;
  return true;
}

export function loadSandbox(): Sandbox | null {
  try { const s = JSON.parse(localStorage.getItem(KEY) || ''); return s && typeof s.h === 'string' ? s : null; } catch { return null; }
}
export function storeSandbox(s: Sandbox) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* full: never mind */ } }
export function clearSandbox() { localStorage.removeItem(KEY); }
