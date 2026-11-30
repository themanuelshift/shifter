import * as THREE from 'three';
import type { Terrain } from '../terrain';
import type { Water } from '../water';
import type { Particles } from '../fx';
import { MarbleToy, type MarbleDef } from './marble';
import { TruckToy, type TruckDef } from './truck';
import { TrainToy, type TrainDef } from './train';
import { ClimbToy, type ClimbDef } from './climb';
import { SiegeToy, type SiegeDef } from './siege';
import { PoolToy, type PoolDef } from './pool';
import { DeliveryToy, type DeliveryDef } from './delivery';
import { RaceToy, type RaceDef, type TrackKit } from './race';
import { InvadeToy, type InvadeDef } from './invade';
import { LavaToy, type LavaDef } from './lava';
import { StompToy, type StompDef } from './stomp';
import { LandToy, type LandDef } from './land';
import { CannonToy, type CannonDef } from './cannon';
import { TideToy, type TideDef } from './tide';
import { FloatToy, type FloatDef } from './float';
import { JetToy, type JetDef } from './jet';

// Build-then-test: every "Let's see!" scene is a Toy. You shape the sand while it waits (idle), press G,
// and it plays out on what you built (update) until it works (win) or doesn't (fail). The game owns the
// flow (tries, picking it up, the camera, stars); each toy owns its props, its physics and its verdict.

export type ToyStatus = 'running' | 'win' | 'fail';
export type ToyDef = MarbleDef | TruckDef | TrainDef | ClimbDef | SiegeDef | PoolDef | DeliveryDef | RaceDef
  | InvadeDef | LavaDef | StompDef | LandDef | CannonDef | TideDef | FloatDef | JetDef;

/** the lines a toy can shout (sound.say): a recorded public/audio/kid/<line>.m4a if the manifest lists it,
 *  otherwise a little synth voice (audio.ts). See public/audio/PROMPTS.md */
export type SayLine = 'roar' | 'arrr' | 'lava' | 'hothot' | 'wooo' | 'eep' | 'boing' | 'chomp' | 'timber' | 'beepboop'
  | 'kaboom' | 'neeow' | 'byee' | 'tide' | 'bugle' | 'pchoo' | 'strike' | 'shh';

export interface ToyCtx {
  terrain: Terrain;
  wallTop: Float32Array;
  /** the shared flood sim (water toys reset it for each run) */
  water: Water;
  fx: Particles;
  /** the Toy Shelf car that drives round your track (Free Play) */
  car?: string;
  sound: {
    hit(energy: number): void;     // a bump, a thud
    roll(rate: number): void;      // something rolling or scraping over the sand (per frame)
    splash(size: number): void;
    go(): void;                    // "let's see!" / beep beep
    say(line: SayLine | (string & {})): void;   // a toy shouts: "RAWR!", "arrr!", "kaboom!" (any other line: a little "ooh!")
  };
  /** shake the camera (it takes the bigger of this and whatever shake is going already; 0.25 is a big thump) */
  shake(a: number): void;
  /** where your machines are parked (x, z) and which way they face (heading: forward is (sin, cos)): a toy can't see them otherwise. Not every harness has it */
  machines?(): { x: number; z: number; heading?: number }[];
}

export interface Toy {
  /** the HUD goal line and the briefing lines */
  readonly goal: string;
  readonly brief: string[];
  /** set up anything that lives in the terrain (solid cells), after the scene's sand has settled */
  setup(): void;
  /** add props to the level's group (called when the level's visuals are built) */
  visuals(g: THREE.Group): void;
  /** while you build: the toy waiting at the start */
  idle(dt: number): void;
  start(): void;
  update(dt: number): ToyStatus;
  /** picked up mid-run, or reset after a result: back to waiting */
  stop(): void;
  /** where the camera looks during a run */
  readonly focus: THREE.Vector3;
  /** what the kid says when it doesn't work, and the line for the result screen */
  failMsg: string;
  winMsg: string;
  // a toy you drive (the race car): the game hands it your throttle and brake during the run, and doesn't take
  // driving as "pick it up"
  readonly driven?: boolean;
  control?(gas: boolean, brake: boolean): void;
  /** it drives itself (the bot, Watch the bot) */
  auto?: boolean;
  /** shown on the clock while it runs (lap, time) */
  hud?: string;
  /** a line to flash up mid-run, and for how long: the game shows it and clears it */
  note?: [string, number] | null;
  /** earned the bonus star (beat Captain Sandy), instead of the two-tries star */
  bonus?: boolean;
  /** the third star, when the toy has its own rule for it (a race: beat Captain Sandy by a mile) */
  starBonus?: boolean;
  /** track pieces to lay: F gets them out instead of sticks */
  track?: TrackKit;
}

export function makeToy(def: ToyDef, c: ToyCtx): Toy {
  switch (def.kind) {
    case 'marble': return new MarbleToy(def, c);
    case 'truck': return new TruckToy(def, c);
    case 'train': return new TrainToy(def, c);
    case 'climb': return new ClimbToy(def, c);
    case 'siege': return new SiegeToy(def, c);
    case 'pool': return new PoolToy(def, c);
    case 'delivery': return new DeliveryToy(def, c);
    case 'race': return new RaceToy(def, c);
    case 'invade': return new InvadeToy(def, c);
    case 'lava': return new LavaToy(def, c);
    case 'stomp': return new StompToy(def, c);
    case 'land': return new LandToy(def, c);
    case 'cannon': return new CannonToy(def, c);
    case 'tide': return new TideToy(def, c);
    case 'float': return new FloatToy(def, c);
    case 'jet': return new JetToy(def, c);
  }
}

/** the floor something rests on: sand, or the top of a solid cell (a cup floor, a stone, a tunnel pad) */
export function floorAt(t: Terrain, wallTop: Float32Array, x: number, z: number) {
  const i = Math.round(t.gi(x)), j = Math.round(t.gi(z));
  if (!t.inBounds(i, j)) return -9;
  const k = t.idx(i, j);
  return t.solid[k] ? wallTop[k] : t.heightAt(x, z);
}

/** mark the cells in a rectangle (or circle) solid at a given top */
export function solidRect(t: Terrain, wallTop: Float32Array, x0: number, z0: number, x1: number, z1: number, top: number) {
  for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
    const x = t.wx(i), z = t.wz(j);
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    const k = t.idx(i, j); t.solid[k] = 1; wallTop[k] = top;
  }
}

export const toyMat = (color: number, rough = 0.45) => new THREE.MeshStandardMaterial({ color, roughness: rough });
