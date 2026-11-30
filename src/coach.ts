// Coaching: step-by-step tips at the bottom of the screen that walk you through a scene's new controls. Each step
// waits until you've done the thing (or, for a tip, a few seconds), ticks itself off and moves on. The first
// scene is coached every time; the others only until you've cleared them once.

export interface CoachCtx {
  pad: boolean;
  /** the machine you're driving */
  m: { kind: string; gear: number; x: number; z: number };
  // everything below counts from the start of the current step
  /** distance driven forward / in reverse */
  fwd: number; back: number;
  /** seconds spent shoving sand with the blade down */
  cutT: number;
  /** shifted up / down a gear */
  upshift: boolean; downshift: boolean;
  /** turned or zoomed the camera */
  camera: boolean;
  /** seconds spent moving the digger's aim (mouse or right stick) */
  aim: number;
  /** buckets emptied */
  dumps: number;
  // these are the scene's state right now
  /** the digger's bucket, 0..1 */
  bucket: number;
  /** a goal zone's progress, 0..1 (1 is done) */
  goal: (i: number) => number;
  /** "let's see!" runs so far */
  tests: number;
  /** popsicle sticks: in build mode, and how many are planted */
  building: boolean; planted: number;
  /** race track: pieces laid, and whether it's joined up into a loop (null: not a race scene) */
  track: { laid: number; closed: boolean } | null;
}

import type { PageId } from './guidebook';

export interface CoachStep {
  /** what to do, keyboard and mouse (HTML) */
  kb: string;
  /** the same for a gamepad, if it differs */
  pad?: string;
  done: (c: CoachCtx) => boolean;
  /** a tip rather than a task: moves on by itself after this many seconds */
  after?: number;
  /** the Dozer Guidebook page this step teaches: ticking it off adds the page */
  page?: PageId;
}

export interface Coaching {
  /** coach it every time, not just until it's cleared */
  always?: boolean;
  /** don't coach it once you've cleared this other scene (it teaches the same thing) */
  unless?: string;
  steps: CoachStep[];
}

const k = (s: string) => `<kbd>${s}</kbd>`;

export const COACH: Record<string, Coaching> = {
  // the first scene: drive, push, reverse, steer, get out of the way, let's see
  firstpush: {
    always: true,
    steps: [
      { kb: `Hold ${k('W')} to drive forward`, pad: 'Push the <b>left stick</b> to drive', done: c => c.fwd > 0.5 },
      { kb: 'Drive into the pile. The blade shoves the sand along: push it into the ditch!', done: c => c.goal(0) > 0.3 },
      { kb: `Hold ${k('S')} to back up for another push`, pad: 'Pull the <b>left stick</b> back to reverse', done: c => c.back > 0.8 },
      { kb: `Push more in till the ditch turns green. ${k('A')} ${k('D')} steer`, pad: 'Push more in till the ditch turns green. The stick steers', done: c => c.goal(0) > 0.95 },
      { kb: `Now back the dozer out of the toy car's way (${k('S')})`, pad: "Now back the dozer out of the toy car's way", done: c => Math.abs(c.m.z) > 0.95 || c.m.x < -3.4 },
      { kb: `Press ${k('G')}: <b>Let's see!</b>`, pad: "Press <b>L3</b> (click the left stick): <b>Let's see!</b>", done: c => c.tests > 0 },
    ],
  },
  // second scene (the monster truck's ramp): the blade's cut, the gears, the camera, and popsicle sticks
  truckjump: {
    steps: [
      { kb: `New trick: hold ${k('Space')} as you drive to drop the blade and cut into a sand pile`, pad: 'New trick: hold <b>RT</b> as you drive to drop the blade and cut into a sand pile', done: c => c.cutT > 1.2, page: 'cut' },
      { kb: `Tap ${k('E')} to shift up a gear. Higher gears are quick for driving back, but too weak to push`, pad: 'Tap <b>RB</b> to shift up a gear. Higher gears are quick for driving back, but too weak to push', done: c => c.upshift, page: 'gears' },
      { kb: `Tap ${k('Q')} to drop back to 1st before you push again`, pad: 'Tap <b>LB</b> to drop back to 1st before you push again', done: c => c.m.gear === 0 && c.downshift },
      { kb: `Tip: ${k('Z')} ${k('X')} turn the camera, the mouse wheel zooms`, pad: 'Tip: the d-pad turns the camera (◀ ▶) and zooms (▲ ▼)', done: c => c.camera, after: 8 },
      { kb: `Popsicle sticks hold up sand steeper than it'll stand by itself. ${k('F')} gets one out`, pad: "Popsicle sticks hold up sand steeper than it'll stand by itself. <b>X</b> gets one out", done: c => c.building || c.planted > 0, after: 14 },
      { kb: `Aim it with the mouse, ${k('Q')} ${k('E')} turn it, click to plant it. ${k('F')} again to put it away`, pad: 'Aim it with the right stick, <b>LB</b> <b>RB</b> turn it, <b>RT</b> plants it, <b>X</b> puts it away', done: c => c.planted > 0 || !c.building, after: 20 },
      { kb: `Build the truck a ramp right up to the river, then ${k('G')}`, pad: 'Build the truck a ramp right up to the river, then <b>L3</b>', done: c => c.tests > 0 },
    ],
  },
  // a long, gentle ramp: spreading in lifts, and keeping straight on slopes
  climb: {
    steps: [
      { kb: `Captain Sandy needs a long, gentle ramp. Build it in layers: hold ${k('Shift')} as you push and the blade lays the sand down as it goes`, pad: 'Captain Sandy needs a long, gentle ramp. Build it in layers: hold <b>LT</b> as you push and the blade lays the sand down as it goes', done: () => false, after: 14, page: 'spread' },
      { kb: 'Drive straight up and down your ramp, never across it: side-on, a dozer tips', done: () => false, after: 10, page: 'slopes' },
    ],
  },
  // cut and fill: the dune's sand makes the ramp, and it's downhill all the way to the platform
  delivery: {
    steps: [
      { kb: "Cut the road through the dune and push its sand on downhill toward the platform: it's easier going down", done: () => false, after: 12, page: 'downhill' },
      { kb: `For the ramp, stop each push a little sooner than the last, then lift the blade a touch (${k('Shift')}) to spread it gentle`, pad: 'For the ramp, stop each push a little sooner than the last, then lift the blade a touch (<b>LT</b>) to spread it gentle', done: () => false, after: 14, page: 'spread' },
    ],
  },
  // grown-up jobs with something buried or a lawn you mustn't touch
  gasline: { steps: [{ kb: "See the yellow paint? There's a gas main just under it. Over a service, let go of the blade and let it float", done: () => false, after: 12, page: 'float' }] },
  lawn: { steps: [{ kb: 'Cut only on the heap. Over the lawn, let go of the blade: it floats at track level and only skims', done: () => false, after: 12, page: 'float' }] },
  // the end of the toy box
  freeplay: {
    steps: [
      { kb: `Free Play! ${k('F')} steps through your tools: track, popsicle sticks, then the toys off your shelf. ${k('F')} once more and you're driving again`, pad: 'Free Play! <b>X</b> steps through your tools: track, popsicle sticks, then the toys off your shelf', done: c => c.building, after: 14 },
      { kb: `${k('Tab')} swaps to the toy digger. Lay a loop of track anywhere and ${k('G')} drives your car round it`, pad: '<b>View</b> swaps to the toy digger. Lay a loop of track anywhere and <b>L3</b> drives your car round it', done: () => false, after: 12 },
    ],
  },
  // chapter 3: both toys at once
  volcano: {
    steps: [
      { kb: `${k('Tab')} swaps to the digger: drop big scoops of sand on top of your wall to make it taller`, pad: '<b>View</b> swaps to the digger: drop big scoops of sand on top of your wall to make it taller', done: c => c.m.kind === 'excavator', after: 14 },
    ],
  },
  // chapter 2: the toy digger
  deepend: {
    steps: [
      { kb: "It's the toy digger! Move the mouse to aim its arm: the ring is where it'll dig", pad: "It's the toy digger! The <b>right stick</b> aims its arm: the ring is where it'll dig", done: c => c.aim > 0.4 },
      { kb: `Drive up to the fence (${k('W')}), put the ring in the pool and hold the <b>left mouse button</b> to scoop. A red ring is out of reach`, pad: 'Drive up to the fence, put the ring in the pool and hold <b>RT</b> to scoop. A red ring is out of reach', done: c => c.bucket > 0.6 },
      { kb: 'Aim outside the fence and press the <b>right mouse button</b> to dump it', pad: 'Aim outside the fence and press <b>LT</b> to dump it', done: c => c.dumps > 0 },
      { kb: `Dig the pool deep, then ${k('G')}`, pad: 'Dig the pool deep, then <b>L3</b>', done: c => c.tests > 0 },
    ],
  },
  // the army's moat: the digger's arm can hide what it's digging, so a reminder you can look from another side
  armymoat: {
    steps: [{ kb: `${k('Z')} ${k('X')} turn the camera (or drag with the mouse wheel held down) if the digger's in your way`, pad: "The d-pad turns the camera (◀ ▶) if the digger's in your way", done: c => c.camera, after: 12 }],
  },
  // the T-rex pit: the same digger lesson, for anyone who skipped The Deep End
  trexpit: {
    unless: 'deepend',
    steps: [
      { kb: "It's the toy digger! Move the mouse to aim its arm: the ring is where it'll dig", pad: "It's the toy digger! The <b>right stick</b> aims its arm: the ring is where it'll dig", done: c => c.aim > 0.4 },
      { kb: 'Put the ring on the chalk line and hold the <b>left mouse button</b> to scoop. A red ring is out of reach', pad: 'Put the ring on the chalk line and hold <b>RT</b> to scoop. A red ring is out of reach', done: c => c.bucket > 0.6 },
      { kb: 'Aim off the line and press the <b>right mouse button</b> to dump it', pad: 'Aim off the line and press <b>LT</b> to dump it', done: c => c.dumps > 0 },
      { kb: `Dig the hole big and deep, then ${k('G')}`, pad: 'Dig the hole big and deep, then <b>L3</b>', done: c => c.tests > 0 },
    ],
  },
};
