import * as THREE from 'three';
import type { Rect } from '../levels';
import type { Toy, ToyCtx, ToyStatus } from './index';

// Jet Runway: Ace's toy jet rolls along the runway on the sand's real profile, and it has to be smooth all the
// way to lift-off (train.ts's grade and kink rules, looser). (A stub for now: the scene's agent fills it in.)

export interface JetDef {
  kind: 'jet';
  /** the runway's centreline */
  from: [number, number]; to: [number, number];
  /** the solid apron it starts from */
  apron: Rect & { top: number };
  /** how far along the line the ground roll is judged (lift-off) */
  judged: number;
  /** limits: grade over the wheelbase, and the change of grade (a kink) */
  maxGrade: number; maxKink: number;
  /** how quickly it speeds up (units/s²) */
  accel: number;
}

export class JetToy implements Toy {
  readonly goal = '✈️ Make the runway smooth for the jet';
  readonly brief = [this.goal];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  constructor(private d: JetDef, private c: ToyCtx) {}
  setup() {}
  visuals(_g: THREE.Group) {}
  idle(_dt: number) { this.focus.set(this.d.from[0], 0.5, this.d.from[1]); }
  start() { this.c.sound.go(); }
  update(_dt: number): ToyStatus { this.failMsg = 'NOT BUILT YET'; return 'fail'; }
  stop() {}
}
