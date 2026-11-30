# Groundwork reports (shared code the scenes build on)

AGENT A (plumbing):
The plumbing is in: sharedWork items 1, 2, 3, 4, 5 and 7 are done. Every acceptance check passed, and the type check is clean across the whole project, including agent B's new src/toys/props.ts. Nothing was committed, stashed or checked out.

## Acceptance output
- `npx tsc --noEmit -p .`: no errors.
- `npx tsx tools/bal.ts <id>` for the kept scenes, all WIN:
  - `firstpush: building took 27s, then the toy: WIN — Vroom! Right across. stuck=0`
  - `truckjump: 60s WIN — Monster truck JUMP!`
  - `siege: 73s WIN — Every soldier stayed dry!`
  - `poolparty: 26s WIN — Splash! Pool party!`
  - `climb: 123s WIN — He made it to the top! stuck=4`
  - `delivery: 190s WIN — Delivered! The castle gets built.`
  - `derby: 126s WIN — Captain Sandy wins the derby! stuck=3`
  - `deepend: 85s WIN — Splash! Pool party! stuck=1`
  - `veggies: 186s WIN — The tomatoes are watered!`
- Grown-up water jobs:
  - `hose: plan took 48s (water at 50s) -> HELD 40s, meter peaked 0%`
  - `dambreak: plan took 134s (water at 100s) -> HELD 60s, meter peaked 0% stuck=7`
- `npx tsx tools/bal.ts <id> "[]"` for the 10 new ids, none crash:
  - aliens, mechdrop, cannon, lava, trexpit, armymoat, pirate, hightide, jet: `FAIL — NOT BUILT YET`.
  - volcano: `FAIL — HOT FEET! The lava ran into the nest...`. It uses the real PoolToy, so it isn't a stub.
- findWalk against ClimbToy (`WALK=1` flag added to bal.ts):
  - Untouched sandbox: `findWalk: reached=false ... in 14.5 ms`, `ClimbToy: reached=false`.
  - After climb.json: `findWalk: reached=true best=(1.85,0.88,1.25) in 6.7 ms`, `ClimbToy: reached=true end=(1.90,0.88,1.20)`.
- `npx tsx tools/walkcheck.ts`: all ok. Climb untouched is unreachable. Lava with no stones is unreachable, with stepping stones it is reachable using 15 leaps, and with the same stones but no leaping it is stuck. levelFill takes about 0.5 ms.
- Worst-case timing (whole half-box open, goal walled off, leaps on): 6–16 ms.
- `npx vite build`: `✓ built`.
- Headless browser run of the real build: no page errors. The menu shows chapters 1–4, the grown-up button is hidden and the judge bar is there. All 20 toy-box scenes load and run on G. "Next job" goes First Push → Alien Invasion!, Water the Veggies → Volcano!, Jet Runway → Free Play, and there is no VETERANCY line on toy-box results.

## Files
- **New**
  - `src/shape.ts`: GRID, CELL, HALF, frame, mound, kicker, noise. levels.ts re-exports them.
  - `src/scenes/<id>.ts`, one per scene, each `export default` a Level. The 10 kept scenes were moved over unchanged, minus their `chapter` fields. The 10 new ones are placeholders with the spec's spawn, crew, par, sticks and toy defs on flat sand; cannon and armymoat include their castle walls.
  - The eight stub toys in `src/toys/{invade,lava,stomp,land,cannon,tide,float,jet}.ts`.
  - `src/toys/walk.ts`, `src/toys/fill.ts`, `tools/walkcheck.ts`.
- **Edited**
  - `src/levels.ts`: now just the scene imports plus the grown-up jobs. Added `Level.icon?`. The six race/train/moat levels are deleted; train.ts and race.ts stay.
  - `src/chapters.ts`: `Chapter.ids`, `TOY_BOX`, and the four chapters with the design's blurbs.
  - `src/toys/index.ts`, `src/water.ts`, `src/audio.ts`, `src/coach.ts`, `src/shelf.ts`, `src/main.ts` (your playMenu edits are kept), `tools/bal.ts`, `tools/toysim.ts`, `tools/bermtest.ts`, `public/audio/PROMPTS.md`.

## Public API
**src/toys/walk.ts**
```ts
interface WalkRules { maxSlope: number; maxStep: number; maxDrop?: number; leap?: number; leapRise?: number; leapDrop?: number;
  standable?(x: number, z: number, floor: number, solid: boolean): boolean; wall?(x: number, z: number): boolean }
interface WalkPath { reached: boolean; pts: THREE.Vector3[]; leap: boolean[]; best: THREE.Vector3; next?: THREE.Vector3 }
function findWalk(c: ToyCtx, from: [number, number], to: [number, number], near: number, r: WalkRules): WalkPath
class Hopper { constructor(root: THREE.Object3D, hopT = 0.24, fig?: Figure); landed: boolean; leaping: boolean;
  go(p: WalkPath, delay = 0): void; update(dt: number, c: ToyCtx): 'wait' | 'hop' | 'done';
  slip(dt: number, toward: { x: number; z: number }, c?: ToyCtx): boolean; back(): void; readonly progress: number }
class Footprints { constructor(g: THREE.Group, color: number, max = 600); readonly mesh: THREE.InstancedMesh; show(p: WalkPath, every = 2): void; clear(): void }
```

**src/toys/fill.ts**
```ts
function edgeSeeds(t: Terrain, side: 'n' | 's' | 'e' | 'w'): number[]   // cell indexes
function levelFill(c: ToyCtx, seeds: number[], level: number, out?: Uint8Array): Uint8Array
```

**ToyCtx**: gains `sound.say(line)`, `shake(a)` and `machines?(): { x, z }[]`. A `SayLine` union of the 18 lines is exported. `say` also accepts any string; lines it doesn't know play a short "ooh".

**water.ts**: edge sources take `max?`. `Water.tint: 'water' | 'lava'` and `Water.crust` (0..1) follow the design's colours and emissive glow.

## Changes from the design, and why
- **findWalk's grid** sits on the sand's own vertices, two in from the edge. ClimbToy's grid sat exactly half a cell off them, so which vertex a point read came down to float rounding, and narrow stepping stones could vanish. It still agrees with ClimbToy on both checks.
- **Diagonal corner rule**: a side cell blocks a diagonal move only if it's a wall, not standable, or a solid too tall to step onto. Steep sand alone doesn't block, so diagonal climbing still matches ClimbToy.
- **Leaps only start over a gap**: a direction is skipped when the next cell is somewhere you could simply step to. This brought the worst case down from about 40 ms to 6–16 ms. You can still step there and leap from it.
- **Hopper** hops every two grid points, and each leap is its own hop. It also updates its Figure's clips, so a toy must not update that figure again. `go()` doesn't move the root: put it at `pts[0]` first, or it snaps there on the first hop.
- **slip()** is one scramble and slide of about 1.1 s; call it again for a second go.
- **machines() in bal.ts** returns the real crew positions rather than a no-op, so the mechdrop bot is judged as in the game. toysim and bermtest return `[]`.
- **Lava tint**: `reset(null)` resets the tint as designed, `reset(flood)` keeps it, and main.ts also resets it in startLevel. So lava can't leak into a grown-up boss job.
- **Coaching**: added `unless?: string`; trexpit uses `unless: 'deepend'`. The volcano step ticks off when you swap to the digger. Coaching for the removed levels (train, oval, castlerun, riverrun, grandprix) is gone.
- **Shelf**: unlocks are re-pointed as designed and RACES is gone. 'driver' is now Jet Pilot and 'station' is Control Tower with a new tower model; the save ids are unchanged. No removed ids remain anywhere in src or tools; HIGHLIGHTS and the progress.ts save migration didn't need changes.
- **Volcano placeholder** uses the real PoolToy (kind 'pool', `depth: 0`, `icon: '🌋'`) on Hose Attack's sand. armymoat has `icon: '🪖'`. I didn't set icons on the kept scenes (🐉 🎳 🏠 🚒 🏴‍☠️), so the retheme agents should add them.

## Gotchas for the scenario agents
- A new scene means its file in src/scenes, an import plus an entry in `SCENES` in levels.ts, and its id in a chapter in chapters.ts. Only the first matters for the ten existing ids, which are already wired up. Don't set `chapter` by hand. levels.ts throws at load if chapters.ts lists an id with no scene.
- main.ts calls `water.reset(...)` after `toy.setup()`. So set `water.tint` in `start()` after your own reset, and run levelFill in `idle()` or `update()`, not in `setup()`.
- With `depth: 0`, PoolToy wins as long as the nest stays dry. The volcano agent should treat that as the intended "no target" meaning, as the design says.
- The stub toys don't mark any solids; each agent adds its own `solidRect` calls in `setup()`.
- `standable` and `wall` are evaluated once per grid point at the start of `findWalk`, so they can be slow-ish. The leap clearance check looks only at solid cells, not at `wall()`.
- race.ts's casual Free Play win message still mentions Captain Sandy's time. That's in race.ts, which isn't mine.
- The untracked tools/critique/*.ts copies of bal.ts don't pass `say` or `shake`, so they'll crash on any toy that calls them.
- The old plans tools/plans/{train,moat,oval,castlerun,riverrun,grandprix}.json are now dead. Vite still bundles them through autopilot's glob; they're worth deleting when you commit.
- The .gitignore modification in the tree wasn't made by me.

AGENT B (props):
`src/toys/props.ts` is finished. Every prop builds in the browser and in Node, and `npx tsc --noEmit -p .` shows no errors in `props.ts` or the preview files. The only error left is agent A's `say` change in `main.ts`, which was mid-edit. I checked the props visually with headless Edge (d3d11) over several rounds, with close-ups from several angles and with parts posed open or animated. The final overview is `D:\Shifter\tools\shots\props.png`. Note that `tools/shots` is gitignored, so that file won't be committed.

**Rules that apply to every prop:** each one sits with its base at y=0, centred on x=z=0, facing +z, with castShadow on. Parts are named, and the materials for each colour (from `plastic()`) and the geometries are shared between copies. Clone a material before recolouring it.

**Exported API**
- `plastic(color, rough = 0.45, metal = 0)` returns the shared toy-plastic `MeshStandardMaterial`.
- `dollhouse({ w = 1.4, d = 1.2, h = 0.6 } = {})` returns `{ g, roof, door, windows }`.
  - About 1.1 tall including the chimney; walls are h=0.6.
  - Pink walls, white trim and window frames, a raspberry pitched roof with tile rows, a chimney, a front door on +z with a step and a heart.
  - `roof`: a Group holding the gables, slopes and chimney.
  - `door`: hinged on its left edge; `rotation.y = 1.4` opens it inwards.
  - `windows`: 17 panes sharing one glass material per house; the last one is the round attic window.
  - 28 meshes.
- `ufo()` returns `{ g, dome, lights, beam, hatch, pilot }`.
  - Radius 0.55, 0.56 tall, standing on 3 legs, with a purple band on top.
  - `lights`: 8 rim lights, each with its own emissive material so they can blink.
  - `beam`: an additive cone 1 unit long, hidden at first. Set `scale.y` to reach the ground; 0.142 when parked.
  - `hatch`: the ramp on the +z side. `rotation.x` is `UFO_HATCH.shut` (-0.29, the default) or `UFO_HATCH.open` (0.53, ramp on the sand). A green doorway glow shows when it's open.
  - `pilot`: an alien under the glass dome.
  - The `UFO_HATCH` constant is exported. 30 meshes.
- `alien()` returns `{ g, antennae, head, arms }`.
  - About 0.29 tall (0.28 was asked for). Green capsule body, big head, black almond eyes with shine, a smile, a silver belt, teeny legs.
  - `antennae`: joints at the roots; wobble `rotation.z` or `x`.
  - 16 meshes.
- `armyMan(tint: 'green' | 'tan' = 'green', pose: ArmyPose = 'rifle')` returns a Group.
  - `ArmyPose = 'rifle' | 'binoculars' | 'radio' | 'flag' | 'sergeant'`.
  - About 0.29 tall (the radio aerial and flag go to about 0.42). One-colour soldier mid-stride on an oval base.
  - Named children: `base`, `legs`, `torso`, `head`, `armR`, `armL`, plus `rifle`, `binoculars`, `radio` or `flag` depending on the pose.
  - 15 to 18 meshes.
- `pirateShip()` returns `{ g, hull, sail, flag, cannons, chest, deckY }`.
  - 1.16 long with the bowsprit, bow to +z, 0.48 wide including the cannon muzzles, mast about 0.98.
  - `deckY` = 0.14, the deck height above the keel.
  - `sail`: a black sail with skull and crossbones on both sides; `scale.z` billows it.
  - `flag`: the masthead pennant; wave its `rotation.y`.
  - `cannons`: 2 joints, muzzle along their +z, pointing out each side.
  - `chest`: on the foredeck; its child `'lid'` opens with `rotation.x = -1.6` to show gold.
  - 38 meshes.
- `trex(scale = 1, color = 0x5cbf4c)` returns `{ g, body, head, jaw, tail, legs, arms, skin, belly }`.
  - 0.77 tall and 1.26 nose to tail at scale 1. Big boxy head with eyes, brows, nostrils, an overbite of white teeth, lower teeth and a pink tongue.
  - `body` is the scaled inner group, so `g` itself stays at scale 1.
  - `jaw.rotation.x = 0.6` opens it wide.
  - `tail` is the root joint; its child `'tailTip'` can swing a beat behind.
  - `legs` is `[Object3D, Object3D]` (hip joints); `rotation.x` swings them.
  - `arms` are joints.
  - `skin` and `belly` are his own materials, so he can be recoloured (e.g. a triceratops).
  - 30 meshes.
- `levelPost(bandY, color, style: 'stripes' | 'wood' = 'stripes')` returns `Group & { band }`.
  - A red-and-white striped stake (or a wooden jetty post), with a coloured collar between white rings at world height `bandY`.
  - Place it at y=0, the sandbox floor. It's `bandY + 0.3` tall, so it pokes out of the sand.
- `levelSheet(x0, z0, x1, z1, y, mat = pale blue at 0.35 opacity)` returns a Mesh.
  - A flat plane drawn at y + 0.003, with `transparent` on, `depthWrite` off and `renderOrder` 2.
  - Its UVs are laid in world units (one texture tile per 1.6 units).
- `lavaMaterial(opacity = 0.9)` returns `{ mat, tick(dt) }`.
  - A 128px tileable canvas noise texture used as the colour map and the emissive map, each scrolling a different way, with a pulsing glow.
  - With no `document` (Node), it's a plain emissive orange and `tick` does nothing.
- `chalkLine(g, t: Terrain, pts: [number, number][], closed = false)` returns `relay`.
  - The truck's chalk dashes (0.05 × 0.16, every 0.32, carried round corners) as one InstancedMesh added to g, tilted to follow the sand.
  - `relay()` lays them back down on the sand; call it from `idle()` 4 times a second.
  - `relay.mesh` is the InstancedMesh, for recolouring or hiding.

**Files**
- `D:\Shifter\src\toys\props.ts` (new). It only imports three, three's own examples (`BufferGeometryUtils`, `RoundedBoxGeometry`) and the `Terrain` type, so there are no import cycles and no new dependencies.
- `D:\Shifter\tools\props.html` and `D:\Shifter\tools\props-view.ts` (new): the preview page, using the game's sun, sky lighting and camera angle. Open `/tools/props.html` on a vite server.
  - `?only=dollhouse|ufo|alien|army|ship|trex|marks` shows a close-up of one.
  - `?open=1` opens the doors, hatch, jaw and lid, and turns the beam on.
  - `?anim=1` wiggles every moving part; `&t=` poses it at one moment.
  - `&yaw=` and `&dist=` move the camera.
- `D:\Shifter\tools\shots\props.png`: the final screenshot.

I didn't edit any other files. The vite server I started on port 5199 is stopped. The screenshot script (`shot.mjs`) and a Node check are in my temp folder, not the repo.

Also: window.__shifter.levelIndex(id) gives a level's index for startLevel/watch.
