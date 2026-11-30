import * as THREE from 'three';
import type { Rect } from '../levels';
import type { Toy, ToyCtx, ToyStatus } from './index';
import type { WalkRules } from './walk';

// Alien Invasion! and Army Men Can't Swim: a little band of walkers (findWalk, walk.ts) heads for the house or
// the castle gate. Block every way in (a sand wall too steep for teeny legs, or a moat full of water) and they
// give up and go home. (A stub for now: the scene's agent fills it in.)

export interface InvadeDef {
  kind: 'invade';
  /** green aliens out of a flying saucer, or the tan army marching from camp */
  who: 'aliens' | 'army';
  /** where they set off from, where they're heading (the dollhouse door, the castle gate), and how close counts */
  from: [number, number]; goal: [number, number]; near: number;
  /** how many walkers */
  count: number;
  /** what they can climb (see WalkRules; the scene's own standable/wall rules are added by the toy) */
  rules: Pick<WalkRules, 'maxSlope' | 'maxStep' | 'maxDrop'>;
  /** the ABC toy-block wall, marked solid at fenceTop */
  fence?: Rect[]; fenceTop?: number;
  /** the dollhouse (solid) */
  house?: Rect & { top: number };
  /** where the saucer is parked (aliens) or the camp (army) */
  base?: [number, number];
  /** the duck pond, held at `level` by levelFill (fill.ts) from `seed`; deeper than `deep` is a wall */
  pond?: { seed: [number, number]; level: number; deep: number };
  text?: { goal?: string; brief?: string[]; win?: string; fail?: string };
}

export class InvadeToy implements Toy {
  readonly goal: string;
  readonly brief: string[];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  constructor(private d: InvadeDef, private c: ToyCtx) {
    this.goal = d.text?.goal ?? (d.who === 'army' ? '🪖 Keep the tan army out of your castle' : '👽 Keep the aliens out of the dollhouse');
    this.brief = d.text?.brief ?? [this.goal];
  }
  setup() {}
  visuals(_g: THREE.Group) {}
  idle(_dt: number) { this.focus.set(this.d.goal[0], 0.5, this.d.goal[1]); }
  start() { this.c.sound.go(); }
  update(_dt: number): ToyStatus { this.failMsg = 'NOT BUILT YET'; return 'fail'; }
  stop() {}
}
