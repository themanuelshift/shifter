import * as THREE from 'three';
import type { Toy, ToyCtx, ToyStatus } from './index';

// Mech Drop: MEGA MECH drops in from space, and both his feet have to land on flat, level sand or he topples
// like a tree. (A stub for now: the scene's agent fills it in.)

export interface LandDef {
  kind: 'land';
  /** the chalk landing ring */
  ring: [number, number]; ringR: number;
  /** his two footprints' centres, and a footprint's size (x across, z along) */
  feet: [number, number][]; foot: [number, number];
  /** flat enough: each foot's highest minus lowest sample, and how far apart the two feet's heights can be */
  maxRange: number; maxDiff: number;
}

export class LandToy implements Toy {
  readonly goal = '🤖 Flatten the landing circle for MEGA MECH';
  readonly brief = [this.goal];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  constructor(private d: LandDef, private c: ToyCtx) {}
  setup() {}
  visuals(_g: THREE.Group) {}
  idle(_dt: number) { this.focus.set(this.d.ring[0], 0.5, this.d.ring[1]); }
  start() { this.c.sound.go(); }
  update(_dt: number): ToyStatus { this.failMsg = 'NOT BUILT YET'; return 'fail'; }
  stop() {}
}
