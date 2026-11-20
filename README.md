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
| Restart / menu | R / Esc | Y / Start |

## How the sand works
- Heightfield sand that slumps past its angle of repose (`src/terrain.ts`).
- Solid cells (frame, popsicle-stick retaining walls, castles) never pass sand.
- The dozer blade cuts to a height set by the chassis; the cut sand piles in front and resists you.
  Low gear pushes big loads; high gear is fast but weak and spills off the blade edges (`src/dozer.ts`).
- Rocks are rigid and solid to sand. The dozer shoves them (big ones need 1st gear), the excavator lifts small/medium ones (one fills the bucket), the truck hauls them and tips them out (`src/rocks.ts`).
- Sand landing on a parked machine raises the BURIED meter. Full = swamped.

## Dev tools
- `node tools/plans.mjs && npx tsx tools/bal.ts <jobId> [plan.json] [v]` — balance harness: runs a scripted strategy for any job and crew (`tools/plans/`). Pars are set to about 1.2× the bot's time.
- `npx tsx tools/exauto.ts <level> '<plan json>'` — headless excavator dig/dump autopilot.
- `node tools/play.mjs <level> '<steps>'` — scripted keyboard/mouse play in headless Edge with screenshots.
- `npx tsx tools/auto.ts <level> '<waypoints json>' v` — headless autopilot used for balancing.
- `node tools/view.mjs <level> <name>` — renders the autopilot's final state to `tools/shots/` (needs the dev server running and Edge installed).
