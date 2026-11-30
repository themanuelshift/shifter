import * as THREE from 'three';
import type { Rect } from '../levels';
import type { Toy, ToyCtx, ToyStatus } from './index';

// Army Attack: Cannonball Fort. The tan army's two toy cannons roll iron cannonballs (Marble, marble.ts) across
// the sand at the princess's castle: a hill they can't roll over, or stick walls, stops them. (A stub for now:
// the scene's agent fills it in.)

export interface CannonDef {
  kind: 'cannon';
  /** where the cannons stand */
  cannons: [number, number][];
  /** the shots: which cannon, when (seconds after G), and the point it's aimed at */
  shots: { gun: number; t: number; at: [number, number] }[];
  /** how fast a ball leaves the muzzle (horizontal) */
  speed: number;
  /** the castle: a ball whose centre comes within `near` of it is a hit */
  castle: Rect; near: number;
}

export class CannonToy implements Toy {
  readonly goal = '💣 Stop the cannonballs before they reach the castle';
  readonly brief = [this.goal];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  constructor(private d: CannonDef, private c: ToyCtx) {}
  setup() {}
  visuals(_g: THREE.Group) {}
  idle(_dt: number) { const r = this.d.castle; this.focus.set((r.x0 + r.x1) / 2, 0.5, (r.z0 + r.z1) / 2); }
  start() { this.c.sound.go(); }
  update(_dt: number): ToyStatus { this.failMsg = 'NOT BUILT YET'; return 'fail'; }
  stop() {}
}
