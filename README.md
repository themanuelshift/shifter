# SHIFTER

A tiny earthmoving puzzler for **GitHub Game Off 2026** (theme: **SHIFT**) by The Manuel Shift.

You start as a kid in a sandbox with a toy bulldozer. Shift sand to finish jobs, don't get swamped, earn
**veterancy** and **Hi-Vis Patches**, and unlock bigger machines.

## Play
```sh
npm install
npm run dev     # http://localhost:5181
npm run build   # static build in dist/ (upload to itch as HTML5)
```

## Controls (keyboard+mouse or gamepad, twin-stick style)
| Action | Keyboard / mouse | Gamepad |
|---|---|---|
| Drive forward / back | W / S | Left stick (screen relative) |
| Turn | A / D | (stick direction) |
| Blade down — cut | Space / LMB | RT / A |
| Blade up — carry over / climb | Shift / RMB | LT / B |
| Blade float (no button) — grade flat | — | — |
| Shift gear (push in 1st, run back in 3rd — 3rd stalls under load and can't climb much) | Q / E | LB / RB |
| Excavator: aim arm | Mouse | Right stick |
| Excavator: scoop / dump | LMB / RMB | RT / LT |
| Skid steer: bucket down (push & scoop) / lift, hold to dump | Space, LMB / Shift, RMB | RT / LT |
| Dump truck: tip bed / honk | Shift, RMB / Space | LT / RT |
| Switch machine (multi-machine jobs) | Tab | View / Back |
| Popsicle sticks: build mode (Q/E rotate, click plant / pick up) | F | X (LB/RB rotate, RT plant) |
| Race Day: lay track (Q/E pick a piece, Space lays it, Shift takes one back); race it with W / S | F, then G | X, then L3 (RT go, LT brake) |
| Restart / menu | R / Esc | Y / Start |

## How the sand works
- Heightfield sand that slumps past its angle of repose (`src/terrain.ts`).
- Solid cells (frame, popsicle-stick retaining walls, castles) never pass sand.
- The dozer blade cuts to a height set by the chassis; the cut sand piles in front and resists you.
  Low gear pushes big loads; high gear is fast but weak and spills off the blade edges (`src/dozer.ts`).
- Rocks are rigid and solid to sand. The dozer shoves them (big ones need 1st gear), the excavator lifts small/medium ones (one fills the bucket), the truck hauls them and tips them out (`src/rocks.ts`).
- Sand landing on a parked machine raises the BURIED meter. Full = swamped.

## Race Day (`src/toys/race.ts`)
Chapter 3 of the toy box is a slot-car track. You lay it piece by piece off the start straight, like a train
set (straights, quarter bends, a bridge), and it rests on the sand: join it up into a loop and G races it.
The car keeps to its slot, so a bend has a speed limit (v²/R against grip), and the sand under the track
moves it: a bend banked up on its outside edge takes a lot more, a crest throws the car out of the slot if it
takes off, and a hill steeper than the little motor can manage stops it. Captain Sandy's ghost is his best lap
on a flat table, so beating him means a better track than a flat one (the bonus star).

Four scenes: The Oval, Round the Castle, River Run and the Grand Prix, a figure-eight that crosses over
itself. A bridge that isn't over the river is a flyover: the track runs under the middle of it, and it stands on
two solid abutments that hold the ramp sand back off the road below. Half straights line the crossing up. Each scene is staked
out like a real site: orange-flagged survey stakes and a string line mark a layout that works (laying track
follows them unless you pick another piece), and blue-topped grade stakes stand at the height a ramp has to reach.

## Toy Shelf (`src/shelf.ts`)
Every toy-box scene you clear puts a toy on the shelf (in the menu), and a few more come from stars, from
beating Captain Sandy on every Race Day track and from clearing the whole box: 23 in all. Cars you race with
on Race Day (pick one on the shelf; they all race the same). Figures come and stand on the rim of the sandbox
to watch, and cheer when a scene works. Buildings go up on the lawn round the sandbox.

## Free Play (`src/freeplay.ts`)
The end of the toy box (chapter 4, open once Race Day is cleared, or with Unlock everything): the whole
sandbox with no goal and no clock. The dozer and the toy digger (Tab), and F steps through the build tools:
all the race track you want, 40 popsicle sticks, and every toy off your shelf to set out (Q/E pick one, click
puts it down, right-click picks one up). Lay a loop and G races it against Captain Sandy. The sandbox is saved
(sand, track, sticks, toys and machines) whenever you leave it and every 15 seconds; R twice clears it.

## Sound
Three procedural packs follow the tier (`src/audio.ts`): **kid** (Sandbox — mouth noises), **small** (Backyard — little single-cylinder engines) and **big** (Job Site — diesel, turbo, air horn, reverse alarm). The shipped packs use ElevenLabs-generated recordings in `public/audio/<pack>/` (engine loops are pitch-shifted with the revs); the synth remains as a fallback for anything missing. To swap any sound for your own recording, list it in `public/audio/manifest.json` (e.g. `{"kid": ["horn", "win"]}`) and add `public/audio/kid/horn.mp3`. Events: `engine shift clunk stall plop horn slide win tip place reverse`. `node tools/audio-demo.mjs` renders a 9-second demo of each pack to `media/`.

## People (Synty Sidekick)
The Backyard and Job Site people are Synty **Sidekick Modern Civilians**, assembled from their parts into skinned GLBs by `tools/sidekick/build_animated.py` (Blender, background mode), which also retargets ~20 clips from the Synty Base Locomotion / Idles / Emotes packs onto the Sidekick rig into one shared `sidekick_anims.glb`. `src/people.ts` gives each person a routine (stroll, watch the machine, fidget) and reactions (wave when you come close, cheer when you finish, facepalm when you stall or wreck). The GLBs live in `public/models/people/` and are **gitignored**: Synty's licence doesn't allow redistributing the raw models, so the public repo falls back to simple blocky stand-ins and the itch.io build (made from a local checkout that has the files) ships the real ones.

## Dev tools
- `node tools/plans.mjs && npx tsx tools/bal.ts <jobId> [plan.json] [v]` — balance harness: runs a scripted strategy for any job and crew (`tools/plans/`). Pars are set to about 1.2× the bot's time.
  Plans for race scenes end with `["track", "S"|"L"|"R"|"B"]` ops that lay the pieces; the run prints the track's report (Sandy's lap, the bot's lap, the slowest bend, the lowest crest, the steepest climb). `RACE=flat` drives flat out instead of the bot's line.
- `npx tsx tools/realism.ts [v]` — real-world check: pushes the same stockpile with the real dozer using different techniques (slot dozing, downhill and uphill, long pushes, loading the blade by cutting) and checks the production gain or loss lands in the range real operator guides and production charts give. The guidebook teaches these, so run it after touching the dozer or the sand.
- `npx tsx tools/exauto.ts <level> '<plan json>'` — headless excavator dig/dump autopilot.
- `node tools/play.mjs <level> '<steps>'` — scripted keyboard/mouse play in headless Edge with screenshots.
- `npx tsx tools/auto.ts <level> '<waypoints json>' v` — headless autopilot used for balancing.
- `node tools/view.mjs <level> <name>` — renders the autopilot's final state to `tools/shots/` (needs the dev server running and Edge installed).

## Machine models (per tier) and Blender overrides
Each machine has a procedural low-poly model per tier in `src/models/` (Sandbox = toys, Backyard = compact
rental gear, Job Site = heavy iron). `applyTheme()` calls `machine.setTier(tier)`, which swaps the look and
leaves gameplay alone. Preview them all with the dev server running:
`http://localhost:5181/tools/models.html?tier=Backyard` (add `&kind=excavator` for a close-up, `&tip=1` for a
working pose), or `node tools/models-shot.mjs 5181` for screenshots in `tools/shots/`.

To replace one with your own model, export a binary glTF to **`public/models/<kind>_<tier>.glb`**
(`kind`: `dozer` `excavator` `skid` `truck` `wagon`; `tier`: `sandbox` `backyard` `jobsite`), e.g.
`public/models/excavator_jobsite.glb`. If the file is there it's used; otherwise the built-in model is.
`node tools/glb-test.mjs 5181` round-trips a test file to check the loader.

**Scale and axes:** 1 Blender metre = 1 game unit (a dozer is about 1 m long, 0.7 m wide). Build the machine
standing on the ground at the origin, facing Blender's **−Y** (the Front view looks at its nose). Use the
default glTF export (+Y up). Apply rotation and scale (Ctrl+A) on the named objects.

**Named objects.** Moving parts are found by object name. Each part's **origin must sit on its pivot pin**.
The game places that pivot, so where the part sits in the file doesn't matter; model it in rest pose for
convenience. Everything else in the file is treated as the static `body`.

| Object name | Machines | Origin (pivot) | Game animates |
|---|---|---|---|
| `blade` | dozer | bottom of the blade's back face (game puts it 0.55 forward) | raises / lowers |
| `house` | excavator | slew ring centre (0.2 above ground) | swings (yaw) |
| `boom` | excavator | boom foot pin (house-local 0, 0.22, 0.2); stick pin must be 1.0 forward along the boom | pitches |
| `stick` | excavator | boom-tip pin; bucket pin 0.85 forward along the stick | pitches |
| `bucket` | excavator, skid | bucket pin | curls |
| `arms` | skid | arm pivot on the towers behind the cab (0, 0.9, −0.12); bucket pin at arm-local (0, −0.754, 0.609), which puts the bucket on the dirt at rest and over the dump point at full lift | lifts |
| `bed` | truck, wagon | rear hinge, floor running forward (truck: 0.94 long, ±0.33 wide, hinge 0.31 up at −0.72; wagon: 0.8 long, ±0.27, hinge 0.21 up at −0.42) | tips |
| `wheel_*` (any number, e.g. `wheel_FL`) | any | axle centre, unrotated | spins about its X axis |
| `stack` (an Empty) | any | exhaust tip | smoke / shift puffs come from here |
| `eye`, `eyeLook` (Empties) | all but the wagon | operator's eye, just inside the front cab glass at eye height; and a point ahead and below it to look at | cab view (C / R3) camera |
| `ctl_<channel>`, `ctl_<channel>_z`, `ctl_<channel>_y` | any cab | joystick / lever / wheel pivot | tilts about its X (forward/back), Z (sideways) or spins about Y (steering wheels) with the operator's input. Channels: `drive` `turn` `left` `right` (travel), `swing` `stick` `boom` `bucket` (excavator ISO joysticks), `blade` (dozer), `lift` `tilt` (skid steer), `tip` (dumper) |

Parent `wheel_*`, `stack`, `eye` and `eyeLook` anywhere (usually inside the body; on the excavator, `stack`,
`eye` and `eyeLook` go on the `house` so they swing with the cab). Anchors a file leaves out stay at the
game's defaults. Sand loads in buckets and beds are drawn by the game, so keep the bucket/bed interior roughly
the size above. The built-in excavator and skid steer rams are live: each barrel and rod re-aims every frame between pins on
the two parts it joins (`Ram` in `src/models/kit.ts`). Rams in a GLB file move rigidly with whichever part
they're parented to.

A model can be drawn smaller than its gameplay footprint: `visualScale` (e.g. 0.65) and `visualOriginZ` (the
z it shrinks toward) on the body's userData. In Blender, set them as custom properties on the scene and
export with "Custom Properties" on. The Backyard mini dumper (0.65) and garden cart (0.55) use this so they
read at real size next to people. Their collision footprints and bed catch areas keep the gameplay sizes.
The exported model keeps its own materials (theme recolouring only applies to the built-in
models).
