# SHIFTER

A tiny sandbox toy box for **GitHub Game Off 2026** (theme: **SHIFT**) by theManuelShift.

You're a kid in a sandbox with a toy bulldozer and a toy digger. Every scene is a little make-believe
emergency (aliens marching on the dollhouse, the floor is lava, a T-rex heading for the birthday cake, the
tide coming in, a pirate ship stuck on the sand) and the only thing that can save the day is the sand you
shift. Shape it, press **G** ("Let's see!"), and the toys play it out on what you built. If it works, hooray;
if not, the toys show you why, and you have another go.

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
| Let's see! (the toys play it out; again to stop) | G | L3 |
| Free Play: lay toy track (Q/E pick a piece, Space lays it, Shift takes one back) | F | X |
| Restart / menu | R / Esc | Y / Start |

## How the sand works
- Heightfield sand that slumps past its angle of repose (`src/terrain.ts`).
- Solid cells (frame, popsicle-stick retaining walls, castles) never pass sand.
- The dozer blade cuts to a height set by the chassis; the cut sand piles in front and resists you.
  Low gear pushes big loads; high gear is fast but weak and spills off the blade edges (`src/dozer.ts`).
- Rocks are rigid and solid to sand. The dozer shoves them (big ones need 1st gear), the excavator lifts small/medium ones (one fills the bucket), the truck hauls them and tips them out (`src/rocks.ts`).
- Sand landing on a parked machine raises the BURIED meter. Full = swamped.

## The toy box (`src/scenes/`, `src/toys/`, `src/chapters.ts`)
Each scene is one file in `src/scenes/` and each kind of toy test is one file in `src/toys/` (a `Toy`: it waits
while you build, then plays out and decides win or fail from the sand alone, never from your reflexes).
- **Chapter 1, The Toy Dozer:** First Push, Alien Invasion!, Don't Wake the Dragon!, Mech Drop, Army Attack:
  Cannonball Fort, Sandcastle Siege, Dolls' Pool Party, The Floor Is Lava!
- **Chapter 2, The Toy Digger:** The Deep End, T-Rex Trap, Army Men Can't Swim, Float the Pirate Ship,
  Dollhouse Fire!
- **Chapter 3, Big Adventures:** Volcano!, High Tide at the Dollhouse, Board the Pirate Ship!, Strike! Alien
  Bowling, Dollhouse Moving Day, Jet Runway
- **Chapter 4, Free Play:** the whole sandbox, every tool, and your toys.

Shared toy code: `walk.ts` (an A* walker: aliens, army men and lava-hoppers find their own way over your sand,
or can't), `fill.ts` (water finds its level: moats and tides), `water.ts` (shallow-water sim with erosion, also
drawn as lava), `marble.ts` (cannonballs, bowling), and `props.ts` (the procedural toys: dollhouse, UFO, aliens,
army men, pirate ship, T-rex). Chapters open as you clear the one before; the menu's judge bar opens them all.
The older grown-up career jobs are still in the code (`src/levels.ts`): add `?grown` to the address to see them.

## Credits (`src/credits.ts`)
Clear the whole toy box and the credits roll by themselves: a 70-second film made in the sandbox (Ace's jet flyover, a
kid's-eye monster-truck jump, a splash, Rexy chasing the dolls home, and the toy dozer bowling over a row of
cheering knights) to the Afterburner record, with the names scrolling up the side. The menu's 🎬 Credits button
plays it any time.

## Toy Shelf (`src/shelf.ts`)
Every toy-box scene you clear puts a toy on the shelf (in the menu), and a few more come from stars and from
clearing the whole box. Figures come and stand on the rim of the sandbox to watch, and cheer when a scene
works. Buildings go up on the lawn round the sandbox. Cars drive round the track you lay in Free Play.

## Free Play (`src/freeplay.ts`)
The end of the toy box: the whole sandbox with no goal and no clock. The dozer and the toy digger (Tab), and F
steps through the build tools: a toy car track, 40 popsicle sticks, and every toy off your shelf to set out
(Q/E pick one, click puts it down, right-click picks one up). The sandbox is saved whenever you leave it and
every 15 seconds; R twice clears it.

## Sound
The toy box sounds like a kid playing: every engine "brrrm", beep, splash, crash and character voice is one of the developer's own mouth-noise recordings (159 takes in `public/audio/kid/*.m4a`, pitched up 30% at load). `src/audio.ts` plays them three ways: character lines share one "mouth" with priorities, quick noises overlap with throttles, and beds (the sea, a snoring dragon, a marching army) loop while a toy asks for them. The music is composed in code and synthesized live (`src/music.ts`); there are no music files.

AI-generated sound (ElevenLabs text-to-sound-effects): the kid pack's 6 sand and pebble sounds (`slide`, `plop`, `rock`, `grind`), and the hidden grown-up mode's Backyard, Job Site and wagon packs (`public/audio/{small,big,wagon}/`). `public/audio/PROMPTS.md` lists the cues and how to add takes; `python tools/import-takes.py "<recordings folder>" --since <date>` brings new recordings in with their cue names.

## People (`src/people.ts`)
Everyone in the toy box (Captain Sandy, the dolls, Pirate Pete, Ace the pilot, the soldiers, the figures on the
shelf) is a toy action figure built in code, like the rest of the toys: no models to download and nothing
licensed, so this repo is the whole game. Their moves (cheer, facepalm, wave, clap, point, head-shake, walk...)
are keyframed joint poses, a little stiff on purpose, like a kid moving a toy. `tools/figures.html` (on the dev
server) lines them all up.

The hidden grown-up jobs (`?grown`) were built with Synty Sidekick civilians, which can't be redistributed; they
aren't in the repo or the builds, so those jobs fall back to simple stand-ins.

## Dev tools
- `npx tsx tools/bal.ts <sceneId> [plan.json] [v]` — the bot: plays a scripted plan with the real machines (`tools/plans/<id>.json`), then the toy, and prints WIN or FAIL. Every toy-box scene has a plan that wins and a `-weak` plan that should fail. In the game, any briefing can hand the controls to the same bot (Watch the bot).
- `npx tsx tools/toysim.ts <sceneId> [carve.js]` — runs a scene's toy alone, optionally after reshaping the sand directly.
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
