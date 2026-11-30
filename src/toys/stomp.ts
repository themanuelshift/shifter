import * as THREE from 'three';
import type { Toy, ToyCtx, ToyStatus } from './index';

// T-Rex Trap: Rexy stomps dead straight along his chalk line toward the birthday cake, right over any heaps.
// Dig a pit on the line, deeper than his knees, and in he goes. (A stub for now: the scene's agent fills it in.)

export interface StompDef {
  kind: 'stomp';
  /** where Rexy starts, and the cake at the end of his chalk line */
  from: [number, number]; to: [number, number];
  /** how fast he stomps (units a second) */
  speed: number;
  /** a pit: at least `len` long, the line's floor `depth` below his start, and `side` below it either side of the line */
  depth: number; side: number; len: number;
}

export class StompToy implements Toy {
  readonly goal = '🦖 Dig a pit on the T-rex\'s chalk line before he gets the cake';
  readonly brief = [this.goal];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  constructor(private d: StompDef, private c: ToyCtx) {}
  setup() {}
  visuals(_g: THREE.Group) {}
  idle(_dt: number) { this.focus.set(this.d.from[0], 0.5, this.d.from[1]); }
  start() { this.c.sound.go(); }
  update(_dt: number): ToyStatus { this.failMsg = 'NOT BUILT YET'; return 'fail'; }
  stop() {}
}
