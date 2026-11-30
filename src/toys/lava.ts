import * as THREE from 'three';
import type { Rect } from '../levels';
import type { Toy, ToyCtx, ToyStatus } from './index';
import type { WalkRules } from './walk';

// The Floor Is Lava! Captain Sandy hops (and leaps) from the couch cushion to the toy box on whatever pokes up
// out of the lava: the pads, and any sand you've pushed up above the lava line. (A stub for now: the scene's
// agent fills it in.)

export interface LavaDef {
  kind: 'lava';
  /** the couch cushion he starts on, and the toy box's step he has to get to (and how close counts) */
  start: [number, number]; goal: [number, number]; near: number;
  /** the lava line, and how far above it sand has to poke to be safe (0.48 and 0.02: a stone is sand over 0.50) */
  level: number; safe: number;
  /** solid pads (the cushion, a pillow, a stack of books, the toy box and its step) */
  pads: (Rect & { top: number; what: 'cushion' | 'pillow' | 'books' | 'step' | 'toybox' })[];
  /** how he walks and leaps (leap is in grid cells of 0.1) */
  rules: Pick<WalkRules, 'maxSlope' | 'maxStep' | 'maxDrop' | 'leap' | 'leapRise' | 'leapDrop'>;
  /** his pals who follow him */
  pals?: number;
}

export class LavaToy implements Toy {
  readonly goal = '🔥 Get Captain Sandy to the toy box without touching the lava';
  readonly brief = [this.goal];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  constructor(private d: LavaDef, private c: ToyCtx) {}
  setup() {}
  visuals(_g: THREE.Group) {}
  idle(_dt: number) { this.focus.set(this.d.start[0], 0.5, this.d.start[1]); }
  start() { this.c.sound.go(); }
  update(_dt: number): ToyStatus { this.failMsg = 'NOT BUILT YET'; return 'fail'; }
  stop() {}
}
