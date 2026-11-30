import * as THREE from 'three';
import type { Rect } from '../levels';
import type { Toy, ToyCtx, ToyStatus } from './index';

// High Tide at the Dollhouse: the sea comes in along one edge (Water's edge source, held at `max`), and your sand
// wall across the gap between the dunes has to keep the garden tea party dry. (A stub for now: the scene's agent
// fills it in.)

export interface TideDef {
  kind: 'tide';
  /** the sea: which edge, its level at the start, how fast it rises, and where it stops (edge source max) */
  side: 'n' | 's' | 'e' | 'w'; level: number; rise: number; max: number;
  /** how long the tide runs (seconds) */
  seconds: number;
  erosion?: number; soak?: number;
  /** the garden that has to stay dry (FloodMeter, with this tolerance), and the dolls at the tea party */
  garden: Rect; tolerance?: number;
  dolls: [number, number][];
  /** the dollhouse (solid), and the striped posts with the blue high-tide band */
  house: Rect & { top: number };
  posts: [number, number][]; band: number;
}

export class TideToy implements Toy {
  readonly goal = '🌊 Keep the high tide out of the dollhouse garden';
  readonly brief = [this.goal];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  constructor(private d: TideDef, private c: ToyCtx) {}
  setup() {}
  visuals(_g: THREE.Group) {}
  idle(_dt: number) { const r = this.d.garden; this.focus.set((r.x0 + r.x1) / 2, 0.5, (r.z0 + r.z1) / 2); }
  start() { this.c.sound.go(); }
  update(_dt: number): ToyStatus { this.failMsg = 'NOT BUILT YET'; return 'fail'; }
  stop() {}
}
