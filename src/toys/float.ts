import * as THREE from 'three';
import type { Toy, ToyCtx, ToyStatus } from './index';

// Float the Pirate Ship: the tide comes in (levelFill, fill.ts: water finds its level), and if your channel
// reaches the ship, deeper than the mark on the post, it floats off. (A stub for now: the scene's agent fills
// it in.)

export interface FloatDef {
  kind: 'float';
  /** the stuck ship's centre */
  ship: [number, number];
  /** the sea comes in from this edge: low tide while you build, high tide on G, rising over `rise` seconds */
  side: 'n' | 's' | 'e' | 'w'; low: number; high: number; rise: number;
  /** water this deep under the ship floats it */
  need: number;
  /** the jetty post with the high-tide mark */
  post: [number, number];
}

export class FloatToy implements Toy {
  readonly goal = '🏴‍☠️ Dig a channel so the tide can float the pirate ship';
  readonly brief = [this.goal];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  constructor(private d: FloatDef, private c: ToyCtx) {}
  setup() {}
  visuals(_g: THREE.Group) {}
  idle(_dt: number) { this.focus.set(this.d.ship[0], 0.5, this.d.ship[1]); }
  start() { this.c.sound.go(); }
  update(_dt: number): ToyStatus { this.failMsg = 'NOT BUILT YET'; return 'fail'; }
  stop() {}
}
