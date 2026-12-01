import * as THREE from 'three';
import { Terrain } from './terrain';
import { Dozer } from './dozer';
import { Excavator } from './excavator';
import { Truck } from './truck';
import { SkidSteer } from './skid';
import { Tracked } from './machine';
import { Particles } from './fx';
import { Sticks } from './sticks';
import { Rocks } from './rocks';
import { Cockpit } from './cockpit';
import { Water, FloodMeter, type Flood } from './water';
import { Rain } from './rain';
import { makeToy, type Toy, type ToyCtx } from './toys';
import { CHAPTERS, TOY_BOX, chapterOpen, toOpen } from './chapters';
import { COACH, type CoachStep, type CoachCtx } from './coach';
import { PAGES, GROWN_PAGES, pageOf, type PageId } from './guidebook';
import { Autopilot, hasPlan, loadPlan } from './autopilot';
import { stageOf, payFor, fmtMoney, STAGES, UPGRADES, applyUpgrades, extraSticks } from './career';
import { peopleUpdate, peopleEvent } from './people';
import { THEMES, TIER_ORDER, buildDecor, Theme } from './themes';
import { mat, upgrades, world } from './machine';
import { SCALE, buildScaleProps } from './scale';
import { initInput, poll, usingPad, rumble, focused, type Frame } from './input';
import { LEVELS, Level, GRID, CELL, Wall, Rect, GRADE_LIFT, firstNeedFor } from './levels';
import { load, store, award, PATCHES } from './progress';
import { ensureAudio, engine, sfx, setPack, setVehicle, sand, rockHit, grind, waterSound, splash, say, fx as kidFx, loop, soundTick, hush, quiet, duckVoice,
  cueReady, cueInfo, recorded, soundLog, soundStats, audioLoadStats, outputMeter, type SayOpts } from './audio';
import { musicTier, musicUpdate, musicOn, musicRecord, musicNow } from './music';
import { initLook } from './look';
import { RuleBook, Broken, ruleIcon } from './rules';
import { SHELF, has, owned, myCar, myRecord, ShelfDisplay, type ShelfToy } from './shelf';
import { Placer, loadSandbox, storeSandbox, clearSandbox, packHeights, unpackHeights } from './freeplay';
import { Credits } from './credits';

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.prepend(renderer.domElement);
initInput(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fc7e3);
scene.fog = new THREE.Fog(0x8fc7e3, 22, 45);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 100);
const cockpit = new Cockpit();
// the dashboard rides on the camera; this rig turns it back against the operator's head look so it stays put
const cockpitRig = new THREE.Group();
camera.add(cockpitRig);
cockpitRig.add(cockpit.group);
// cab view head look: middle-drag or V + mouse looks around, Z / X glance left / right; let go and it eases back
let headYaw = 0, headPitch = 0;
const headQ = new THREE.Quaternion(), baseQ = new THREE.Quaternion(), headE = new THREE.Euler(0, 0, 0, 'YXZ');
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xdff2ff, 0x8a6a3a, 0.9));
const sun = new THREE.DirectionalLight(0xfff1d6, 3.0);
sun.position.set(-8, 9, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
sun.shadow.bias = -0.0008;
scene.add(sun);

// backyard lawn around the sandbox
const lawn = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x6fae4f, roughness: 1 }));
lawn.rotation.x = -Math.PI / 2; lawn.position.y = -0.02; lawn.receiveShadow = true;
scene.add(lawn);

// ---------- terrain mesh ----------
const terrain = new Terrain(GRID, CELL);
const geo = new THREE.PlaneGeometry(terrain.size, terrain.size, GRID - 1, GRID - 1);
geo.rotateX(-Math.PI / 2);
const colors = new Float32Array(GRID * GRID * 3);
geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
const sandMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
sandMesh.receiveShadow = true; sandMesh.castShadow = true; sandMesh.frustumCulled = false;
scene.add(sandMesh);
/** width of the garden edging / site kerb outside the sandbox (the frame's inner band) */
const EDGE = 0.12;
const look = initLook(renderer, scene, camera, sun, lawn, sandMesh); // post-processing, sky, ground detail, scenery
{
  // the surround has a hole where the work area is, so a raised lawn / site grade never pokes up through the dig
  const H = terrain.size / 2 - 0.25 + EDGE, R = 350;
  const sh = new THREE.Shape([new THREE.Vector2(-R, -R), new THREE.Vector2(R, -R), new THREE.Vector2(R, R), new THREE.Vector2(-R, R)]);
  sh.holes.push(new THREE.Path([new THREE.Vector2(-H, -H), new THREE.Vector2(-H, H), new THREE.Vector2(H, H), new THREE.Vector2(H, -H)]));
  lawn.geometry.dispose();
  (lawn as THREE.Mesh).geometry = new THREE.ShapeGeometry(sh);
}

const levelGroup = new THREE.Group();
scene.add(levelGroup);
// wall tops per cell, so the excavator bucket can ride over walls
const wallTop = new Float32Array(GRID * GRID);
function solidTop(x: number, z: number): number | null {
  const i = Math.round(terrain.gi(x)), j = Math.round(terrain.gi(z));
  if (!terrain.inBounds(i, j)) return 2;
  const k = terrain.idx(i, j);
  return terrain.solid[k] ? wallTop[k] : null;
}
const dozer = new Dozer(terrain);
const truck = new Truck(terrain);
const wagon = new Truck(terrain, 'wagon');
const skid = new SkidSteer(terrain);
const haulers = () => crew.filter((c): c is Truck => c instanceof Truck);
const bedTopAt = (x: number, z: number) => { for (const h of haulers()) { const y = h.bedTop(x, z); if (y !== null) return y; } return null; };
const catchLoad = (x: number, z: number, y: number, vol: number) => { for (const h of haulers()) { const got = h.catchLoad(x, z, y, vol); if (got > 0) return got; } return 0; };
const excavator = new Excavator(terrain, (x, z) => solidTop(x, z) ?? bedTopAt(x, z));
excavator.catcher = catchLoad;
skid.catcher = catchLoad;
scene.add(dozer.mesh, excavator.mesh, truck.mesh, wagon.mesh, skid.mesh);
const ALL: Tracked[] = [dozer, excavator, truck, wagon, skid];
let crew: Tracked[] = [dozer];
for (const mc of ALL) mc.others = () => crew;
let m: Tracked = dozer;
const IDLE = { moveX: 0, moveY: 0, tank: true, throttle: 0, turn: 0, build: false, swap: false, view: false, orbit: 0, cut: false, raise: false,
  gearUp: false, gearDown: false, reset: false, pause: false, confirm: false, start: false, zoom: 0, usingPad: false,
  mouse: { x: 0, y: 0, moved: false }, aimX: 0, aimY: 0, look: { dx: 0, dy: 0, held: false, side: 0 }, test: false };
const byKind = { dozer, excavator, truck, wagon, skid } as const;
function crewHud() {
  $('hudTop').classList.toggle('crewed', crew.length > 1);   // (keeps clear of the machine chips: index.html)
  $('crew').innerHTML = crew.length > 1
    ? crew.map(c => `<span class="chip ${c === m ? 'on' : ''}">${c.icon} ${c.baseName}</span>`).join('') + `<span class="chip key">Tab / View ⇄</span>`
    : '';
}

// excavator aim reticle
const reticle = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 24), new THREE.MeshBasicMaterial({ color: 0x47c4ff, transparent: true, opacity: 0.85, depthTest: false }));
reticle.rotation.x = -Math.PI / 2; reticle.renderOrder = 5;
scene.add(reticle);
const aim = new THREE.Vector3();
const aimOffset = new THREE.Vector2(0, 1.2);
const ray = new THREE.Raycaster();
function surfaceAt(x: number, z: number) { return solidTop(x, z) ?? terrain.heightAt(x, z); }
function mouseGround(nx: number, ny: number, out: THREE.Vector3) {
  ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  if (d.y >= -1e-3) return false;
  const t0 = (2.2 - o.y) / d.y, t1 = (-0.05 - o.y) / d.y;
  const p = new THREE.Vector3();
  const above = (t: number) => { p.copy(o).addScaledVector(d, t); return p.y > surfaceAt(p.x, p.z); };
  let prev = t0;
  for (let i = 1; i <= 120; i++) {
    const t = t0 + (t1 - t0) * (i / 120);
    if (!above(t)) {
      let a = prev, b = t;
      for (let k = 0; k < 12; k++) { const mid = (a + b) / 2; if (above(mid)) a = mid; else b = mid; }
      out.copy(o).addScaledVector(d, b);
      return true;
    }
    prev = t;
  }
  return false;
}

// buried toys
function makeDino() {
  const g = new THREE.Group();
  const green = new THREE.MeshStandardMaterial({ color: 0x4fb35a, flatShading: true, roughness: 0.6 });
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), green); b.position.set(x, y, z); b.rotation.x = rx; b.castShadow = true; g.add(b);
  };
  add(0.16, 0.14, 0.3, 0, 0.16, 0);            // body
  add(0.12, 0.11, 0.17, 0, 0.27, 0.17, -0.3);  // head
  add(0.06, 0.06, 0.26, 0, 0.13, -0.24, 0.35); // tail
  add(0.05, 0.12, 0.06, 0.05, 0.05, 0.02); add(0.05, 0.12, 0.06, -0.05, 0.05, 0.02); // legs
  add(0.03, 0.04, 0.05, 0.07, 0.17, 0.12); add(0.03, 0.04, 0.05, -0.07, 0.17, 0.12); // arms
  return g;
}

// particles land on the water surface when there is water
const fx = new Particles((x, z) => terrain.heightAt(x, z) + (water?.mesh.visible ? water.depthAt(x, z) : 0));
scene.add(fx.mesh, fx.puffs.mesh);
const sticks = new Sticks(terrain, wallTop);
scene.add(sticks.group);
const rocks = new Rocks(terrain, wallTop);
scene.add(rocks.group);
for (const mc of ALL) mc.rocks = rocks;
rocks.obstacles = () => crew;
const water = new Water(terrain, wallTop);
scene.add(water.mesh);
const rain = new Rain();
scene.add(rain.group);
// build-then-test jobs: the toy that tests what you built, and whether it's being tested right now
let toy: Toy | null = null;
let testing = false, tests = 0, testEnd = 0, toyRoll = 0;
// the Toy Shelf's toys, set out round the sandbox in the toy scenes
const shelfShow = new ShelfDisplay(terrain.size / 2, 0.9);
scene.add(shelfShow.group);
// Free Play: toys you set out in the sandbox, the build tool in your hand (F cycles them), and remembering it all
const placer = new Placer(terrain);
scene.add(placer.group);
type FreeTool = 'off' | 'track' | 'sticks' | 'toys';
let freeTool: FreeTool = 'off', freeSaveT = 0, clearArm = 0, skipFreeSave = false;
function saveFree() {
  if (!level?.free || !toy?.track || state === 'credits') return;   // (the credits have borrowed the sand)
  storeSandbox({ h: packHeights(terrain.h), track: toy.track.laidKinds, sticks: sticks.placed.map(p => [p.x, p.z, p.ang]),
    toys: placer.placed.map(p => [p.id, p.x, p.z, p.ang]), crew: crew.map(c => [c.kind, c.pos.x, c.pos.y, c.heading]) });
}
/** put back the sandbox you built last time (the sand, sticks, track and toys; the machines come after) */
function restoreFree() {
  const sb = loadSandbox();
  if (!sb || !unpackHeights(sb.h, terrain.h)) return null;
  for (const k of sb.track) toy?.track?.lay(k as never, true);
  for (const [x, z, ang] of sb.sticks) { sticks.building = true; sticks.ang = ang; sticks.aimAt(x, z, 0, 99, 99); sticks.act(); }
  sticks.building = false;
  for (const [id, x, z, ang] of sb.toys) placer.drop(x, z, id, ang);
  return sb;
}
function setFreeTool(t: FreeTool) {
  freeTool = t;
  const tk = toy?.track;
  if (tk) tk.building = t === 'track';
  sticks.building = t === 'sticks';
  placer.active = t === 'toys';
  sticksHud();
}
window.addEventListener('pagehide', () => saveFree());
document.addEventListener('visibilitychange', () => { if (document.hidden) { saveFree(); hush(); } });
const heard = () => state !== 'menu' && state !== 'credits';
const toyCtx: ToyCtx = {
  terrain, wallTop, water, fx,
  // (a toy still playing on behind the menu or the credits, like the jet's air show, keeps quiet there)
  sound: { hit: e => { if (heard()) rockHit(e); }, roll: r => { toyRoll = r; }, splash: sz => { if (heard()) splash(sz); },
    go: () => { if (heard()) sfx.go(); }, say: (line, o) => { if (heard()) say(line, o); },
    fx: (name, o) => { if (heard()) kidFx(name, o); }, loop: (name, level, rate) => { if (heard()) loop(name, level, rate); } },
  shake: a => { shake = Math.max(shake, a); },
  machines: () => crew.map(c => ({ x: c.pos.x, z: c.pos.y, heading: c.heading })),
};

// ---------- the kid's voice for the game itself (audio.ts: say on the one mouth, kidFx for clicks and dings) ----------
/** a toggle from the keyboard or pad: "tk!" (the old gear-change noise until the click has loaded) */
function uiClick() { if (!kidFx('click') && !cueReady('click')) sfx.shift(); }
/** say a line; if it isn't recorded (or hasn't loaded yet), the old sound in its place */
function sayOr(line: string, o: SayOpts, alt: () => void) { if (!say(line, o) && !cueReady(line)) alt(); }
// every button and link clicks (and the first one wakes the sound up)
document.addEventListener('click', e => {
  if (!(e.target as Element | null)?.closest?.('button, a')) return;
  ensureAudio(); kidFx('click');
}, true);

// the result screen's little show: the cheer, then the stars pop in one at a time with a ding each (low, mid, high;
// the cheer dips under them), then the news, each line waiting for the mouth: "Ooooh! A new toy!", "Ta-daaa!" (a
// chapter's open), "Ooooh!" (a patch). Leaving the screen calls the rest off.
let showSeq = 0;
const STAR_AT = 0.6, STAR_GAP = 0.38;
function later(secs: number, f: () => void) { const s = showSeq; setTimeout(() => { if (s === showSeq) f(); }, secs * 1000); }
const starSlots = () => '<span class="rs" style="display:inline-block">☆</span>'.repeat(3);
/** fill in the earned stars one by one; returns when the last one lands (s) */
function revealStars(st: number) {
  const spans = document.querySelectorAll<HTMLElement>('#resultPanel .rs');
  if (st) later(STAR_AT - 0.1, () => duckVoice(0.4, STAR_GAP * st + 0.2));
  for (let i = 0; i < st; i++) later(STAR_AT + i * STAR_GAP, () => {
    const el = spans[i]; if (!el) return;
    el.textContent = '⭐';
    el.animate?.([{ transform: 'scale(0.3)', opacity: 0.4 }, { transform: 'scale(1.4)', offset: 0.6 }, { transform: 'scale(1)', opacity: 1 }], { duration: 320, easing: 'ease-out' });
    kidFx('ding', { take: i });
  });
  return STAR_AT + st * STAR_GAP;
}
/** a new screen (a job, the menu): the last screen's show and anything still waiting to be said are off */
function newScreen() { showSeq++; hush(); }
/** garden hoses spraying on a boss job: where the nozzle is and which way it points */
const hoseJets: { x: number; y: number; z: number; dx: number; dz: number }[] = [];
// the storm dims the day: the look's lighting for this tier, captured when the tier is applied
const hemiLight = scene.children.find((o): o is THREE.HemisphereLight => (o as THREE.HemisphereLight).isHemisphereLight)!;
let lightBase = { sun: 3, hemi: 0.9, env: 1, exposure: 1, sat: 1, fog: new THREE.Color(), bg: new THREE.Color() };
const STORM_GREY = new THREE.Color(0x8d969e);
// boss jobs: a warning countdown, then the water comes and the defences have to hold
let bossPhase: 'none' | 'warn' | 'flood' = 'none', bossT = 0, worstWet = 0, meter: FloodMeter | null = null;
excavator.rockCatcher = (x, z, y, r) => haulers().some(h => h.catchRock(x, z, y, r));
skid.rockCatcher = excavator.rockCatcher;
let prevCut = false, prevRaise = false;
function sticksHud() {
  const total = sticks.left + sticks.placed.length, tk = toy?.track;
  if (level?.free) {
    const tools: [FreeTool, string][] = [['track', '🏁 track'], ['sticks', `${theme.wallIcon} sticks`], ['toys', '🧸 toys']];
    const now = freeTool === 'track' && tk ? tk.kitHtml() : freeTool === 'sticks' ? `${theme.wallIcon} ${sticks.left} sticks left` : freeTool === 'toys' && placer.current ? `🧸 In your hand: ${placer.current.icon} <b>${placer.current.name}</b>` : 'driving';
    $('sticksHud').innerHTML = `<kbd>F</kbd>/X ${tools.map(([t, n]) => t === freeTool ? `<b>${n}</b>` : `<span style="opacity:.55">${n}</span>`).join(' · ')}<br>${now}`;
    return;
  }
  $('sticksHud').innerHTML = tk ? `${tk.kitHtml()} · <kbd>F</kbd>/X ${tk.building ? 'done' : 'lay track'}`
    : total ? `${theme.wallIcon} ${theme.wallName}: <b>${sticks.left}</b> left · <kbd>F</kbd>/X ${sticks.building ? 'stop building' : 'build'}` : '';
}
// tread marks: per-vertex darkening, wiped wherever the sand moves
const marks = new Float32Array(GRID * GRID);
const prevH = new Float32Array(GRID * GRID);
let shake = 0;

// zone membership per vertex: 0 none, else goal index+1
const zoneOf = new Int8Array(GRID * GRID);
/** puzzle rules (keep-off zones, borrow pits, park-here spots) */
const rules = new RuleBook();

let theme: Theme = THEMES.Sandbox;
let decor = new THREE.Group();
scene.add(decor);
function applyTheme(t: Theme) {
  if (t === theme && decor.children.length) return;
  theme = t;
  (scene.background as THREE.Color).set(t.sky);
  (scene.fog as THREE.Fog).color.set(t.sky); (scene.fog as THREE.Fog).near = t.fogNear; (scene.fog as THREE.Fog).far = t.fogFar;
  (lawn.material as THREE.MeshStandardMaterial).color.set(t.ground);
  sun.color.set(t.sun);
  C_DRY.set(t.dry); C_WET.set(t.wet);
  (wallMats.frame as THREE.MeshStandardMaterial).color.set(t.frame);
  (wallMats.stick as THREE.MeshStandardMaterial).color.set(t.wallStyle === 'popsicle' ? 0xe9c98f : t.wallStyle === 'sleeper' ? 0x7a5a3c : 0xc9c6bd);
  mat.yellow.color.set(t.yellow); mat.yellow.roughness = t.roughness;
  mat.dark.color.set(t.dark); mat.steel.color.set(t.steel);
  for (const mc of ALL) { mc.title = t.names[mc.kind]; mc.realBits.visible = t.realBits; mc.setTier(t.id); }
  fx.dustColor = t.dust; fx.clodColor = t.clod;
  sticks.setStyle(t.wallStyle);
  setPack(t.id === 'Sandbox' ? 'kid' : t.id === 'Backyard' ? 'small' : 'big');
  scene.remove(decor); decor = buildDecor(t.id); decor.add(buildScaleProps(t.id)); scene.add(decor);
  $('scaleLabel').textContent = SCALE[t.id].label;
  $('scaleBar').title = SCALE[t.id].who;
  // ground level outside the work area: a sandbox sits on the lawn; a garden bed or a site dig is in the ground
  const lift = GRADE_LIFT[t.id];
  lawn.position.y = lift - 0.02;
  decor.position.y = lift;
  look.setTier(t, decor);
  for (const c of scene.children) if ((c as THREE.Object3D).userData.scenery) (c as THREE.Object3D).position.y = lift;
  lightBase = { sun: sun.intensity, hemi: hemiLight.intensity, env: scene.environmentIntensity, exposure: look.post.grade.exposure,
    sat: look.post.grade.saturation, fog: (scene.fog as THREE.Fog).color.clone(), bg: (scene.background as THREE.Color).clone() };
}
const C_DRY = new THREE.Color(0xeccf95), C_WET = new THREE.Color(0xa77c4c), C_OK = new THREE.Color(0x7fcf6a), C_TODO = new THREE.Color(0xf0904a);
const tmp = new THREE.Color();

const wetSplash: number[] = [];
function syncTerrain(level: Level | null) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const h = terrain.h;
  for (let k = 0; k < h.length; k++) {
    if (terrain.solid[k]) {
      // under a wall: draw the sand continuous with its neighbours so walls look planted, not trenched
      const i = k % GRID, j = (k / GRID) | 0;
      let sum = 0, n = 0;
      for (const q of [k - 1, k + 1, k - GRID, k + GRID]) {
        if (q < 0 || q >= h.length || terrain.solid[q] || Math.abs((q % GRID) - i) > 1) continue;
        sum += h[q]; n++;
      }
      void j;
      pos.setY(k, n ? Math.min(sum / n, wallTop[k] - 0.02) : Math.min(pos.getY(k), wallTop[k]));
    } else pos.setY(k, h[k]);
    if (marks[k] > 0 && Math.abs(h[k] - prevH[k]) > 0.012) marks[k] *= 0.3;
    // sand dropped or shoved into standing water throws a splash
    if (wetSplash.length < 6 && water.w[k] > 0.015 && h[k] - prevH[k] > 0.008 && Math.random() < 0.3) wetSplash.push(k);
    prevH[k] = h[k];
    const t = Math.min(1, Math.max(0, (h[k] - 0.05) / 0.55));
    tmp.copy(C_WET).lerp(C_DRY, t);
    if (marks[k] > 0.01) tmp.multiplyScalar(1 - 0.3 * marks[k]);
    const z = zoneOf[k];
    if (z && level) {
      const g = level.goals[z - 1];
      const ok = g.type === 'rocks' ? goalProgress[z - 1] >= 0.999 : g.type === 'fill' ? h[k] >= g.target - 0.03 : h[k] <= g.target + 0.03;
      const nearly = !ok && goalProgress[z - 1] > 0.6 && g.type !== 'rocks';
      tmp.lerp(ok ? C_OK : C_TODO, nearly ? 0.55 + 0.35 * Math.sin(performance.now() * 0.008) : 0.45);
    }
    if (level) rules.tint(k, tmp);
    colors[k * 3] = tmp.r; colors[k * 3 + 1] = tmp.g; colors[k * 3 + 2] = tmp.b;
  }
  pos.needsUpdate = true;
  (geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
}

const wallMats: Record<Wall['kind'], THREE.Material> = {
  frame: new THREE.MeshStandardMaterial({ color: 0xb07a45, flatShading: true, roughness: 0.9 }),
  stick: new THREE.MeshStandardMaterial({ color: 0xe9c98f, flatShading: true, roughness: 0.8 }),
  castle: new THREE.MeshStandardMaterial({ color: 0xd9b77a, flatShading: true, roughness: 1 }),
  bucket: new THREE.MeshStandardMaterial({ color: 0xe0413a, flatShading: true, roughness: 0.5 }),
};

function buildLevelVisuals(level: Level) {
  levelGroup.clear();
  hoseJets.length = 0;
  for (const p of level.props ?? []) {
    const d = makeDino(); d.scale.setScalar(1.5); d.position.set(p.x, 0.0, p.z); d.rotation.y = p.heading; levelGroup.add(d);
  }
  for (const w of level.walls) {
    const wx = w.x1 - w.x0, wz = w.z1 - w.z0;
    let m: THREE.Mesh;
    if (w.kind === 'bucket') {
      m = new THREE.Mesh(new THREE.CylinderGeometry(wx / 2, wx / 2.6, w.h, 12, 1, true), wallMats.bucket);
      m.rotation.x = Math.PI; m.position.set((w.x0 + w.x1) / 2, w.h / 2, (w.z0 + w.z1) / 2);
    } else if (w.kind === 'castle') {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(wx, w.h * 0.6, wz), wallMats.castle);
      base.position.y = w.h * 0.3; g.add(base);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, w.h, 7), wallMats.castle);
        tw.position.set(dx * wx / 2.3, w.h / 2, dz * wz / 2.3); g.add(tw);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.25, 7), wallMats.castle);
        cone.position.set(dx * wx / 2.3, w.h + 0.12, dz * wz / 2.3); g.add(cone);
      }
      const keep = new THREE.Mesh(new THREE.BoxGeometry(wx * 0.4, w.h * 1.2, wz * 0.4), wallMats.castle);
      keep.position.y = w.h * 0.6; g.add(keep);
      g.position.set((w.x0 + w.x1) / 2, 0, (w.z0 + w.z1) / 2);
      g.traverse(o => { o.castShadow = o.receiveShadow = true; });
      levelGroup.add(g);
      continue;
    } else if (w.kind === 'frame' && level.tier !== 'Sandbox') {
      // out of the sandbox the perimeter is just a narrow edging strip / kerb flush with the surround
      const E = EDGE, H = terrain.size / 2;
      let { x0, x1, z0, z1 } = w;
      if (x1 - x0 > z1 - z0) { const inner = Math.abs(z0) < Math.abs(z1) ? z0 : z1; z0 = Math.min(inner, inner + Math.sign(inner) * E); z1 = Math.max(inner, inner + Math.sign(inner) * E); x0 = Math.max(x0, -H); x1 = Math.min(x1, H); }
      else { const inner = Math.abs(x0) < Math.abs(x1) ? x0 : x1; x0 = Math.min(inner, inner + Math.sign(inner) * E); x1 = Math.max(inner, inner + Math.sign(inner) * E); z0 = Math.max(z0, -H); z1 = Math.min(z1, H); }
      m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, w.h, z1 - z0), wallMats[w.kind]);
      m.position.set((x0 + x1) / 2, w.h / 2, (z0 + z1) / 2);
    } else {
      m = new THREE.Mesh(new THREE.BoxGeometry(wx, w.h, wz), wallMats[w.kind]);
      m.position.set((w.x0 + w.x1) / 2, w.h / 2, (w.z0 + w.z1) / 2);
    }
    m.castShadow = m.receiveShadow = true;
    levelGroup.add(m);
  }
  levelGroup.add(rules.visuals());
  // goal ghosts: a translucent plane at the target height + outline
  level.goals.forEach(g => {
    const w = g.x1 - g.x0, d = g.z1 - g.z0;
    const col = g.type === 'fill' ? 0x47c4ff : g.type === 'rocks' ? 0xf2b417 : 0xff6a3d;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.set((g.x0 + g.x1) / 2, g.target, (g.z0 + g.z1) / 2);
    levelGroup.add(plane);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.001, d)), new THREE.LineBasicMaterial({ color: col }));
    edges.position.copy(plane.position);
    levelGroup.add(edges);
  });
  if (level.boss) levelGroup.add(floodMarkers(level.boss.flood));
  toy?.visuals(levelGroup);
  // boss jobs: what has to stay dry gets a hazard-taped outline draped on the ground, with posts at the corners
  for (const p of level.boss?.protect ?? []) {
    const pts: THREE.Vector3[] = [];
    const corners: [number, number][] = [[p.x0, p.z0], [p.x1, p.z0], [p.x1, p.z1], [p.x0, p.z1], [p.x0, p.z0]];
    for (let c = 0; c < 4; c++) {
      const [ax, az] = corners[c], [bx, bz] = corners[c + 1];
      const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1));
      for (let q = 0; q < steps; q++) {
        const x = ax + (bx - ax) * q / steps, z = az + (bz - az) * q / steps;
        pts.push(new THREE.Vector3(x, terrain.heightAt(x, z) + 0.03, z));
      }
    }
    pts.push(pts[0].clone());
    const tape = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0xffd21f, dashSize: 0.12, gapSize: 0.08 }));
    tape.computeLineDistances();
    levelGroup.add(tape);
    for (const [x, z] of corners.slice(0, 4)) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 6), new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.6 }));
      post.position.set(x, terrain.heightAt(x, z) + 0.14, z); post.castShadow = true;
      levelGroup.add(post);
    }
  }
}

/** where the water will come from and where it can get away: a hose on the ground, arrows along a flooding
 *  edge, a grate over each drain — so the player can read the flood before it starts */
function floodMarkers(f: Flood) {
  const g = new THREE.Group();
  const H = terrain.size / 2 - 0.25;
  const ground = (x: number, z: number) => terrain.heightAt(x, z);
  const blue = new THREE.MeshStandardMaterial({ color: 0x2f8de0, emissive: 0x0a2a55, roughness: 0.4 });
  for (const s of f.sources) {
    if (s.kind === 'hose') {
      const hose = new THREE.Group();
      const green = new THREE.MeshStandardMaterial({ color: 0x2e9a3c, roughness: 0.5 });
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 8, 24), green);
      coil.rotation.x = Math.PI / 2; coil.position.set(-0.45, 0.06, -0.2); hose.add(coil);
      const coil2 = coil.clone(); coil2.scale.setScalar(0.8); coil2.position.y = 0.13; hose.add(coil2);
      const run = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.5, 8), green);
      run.rotation.z = Math.PI / 2; run.position.set(-0.12, 0.05, 0); hose.add(run);
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.22, 10), new THREE.MeshStandardMaterial({ color: 0xf2b417, roughness: 0.4 }));
      nozzle.rotation.z = -Math.PI / 2; nozzle.position.set(0.2, 0.06, 0); hose.add(nozzle);
      // aim it downhill
      const dx = ground(s.x - 0.3, s.z) - ground(s.x + 0.3, s.z), dz = ground(s.x, s.z - 0.3) - ground(s.x, s.z + 0.3);
      hose.rotation.y = Math.atan2(-dz, dx);
      hose.position.set(s.x, ground(s.x, s.z), s.z);
      const a = hose.rotation.y;
      hoseJets.push({ x: s.x + Math.cos(a) * 0.3, y: ground(s.x, s.z) + 0.07, z: s.z - Math.sin(a) * 0.3, dx: Math.cos(a), dz: -Math.sin(a) });
      hose.traverse(o => { o.castShadow = true; });
      g.add(hose);
    } else if (s.kind === 'edge' || s.kind === 'inflow') {
      // chevrons just inside the edge, pointing in
      const inward = { n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0] }[s.side];
      const a0 = Math.max(s.from, -H), a1 = Math.min(s.to, H), step = s.kind === 'inflow' ? 0.5 : 1.2;
      for (let a = a0 + step / 2; a <= a1; a += step) {
        const x = s.side === 'w' ? -H + 0.3 : s.side === 'e' ? H - 0.3 : a;
        const z = s.side === 'n' ? -H + 0.3 : s.side === 's' ? H - 0.3 : a;
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 3), blue);
        arrow.rotation.order = 'YXZ';
        arrow.rotation.y = Math.atan2(inward[0], inward[1]); arrow.rotation.x = Math.PI / 2;
        arrow.scale.z = 0.25;
        arrow.position.set(x, ground(x, z) + 0.06, z);
        g.add(arrow);
      }
    }
  }
  for (const d of f.drains ?? []) {
    // a grate: dark frame with bars
    const w = d.x1 - d.x0, l = d.z1 - d.z0, cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2;
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.5, metalness: 0.6 });
    const y = ground(cx, cz) + 0.02;
    const n = Math.max(3, Math.round(w / 0.15));
    for (let b = 0; b <= n; b++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, l), steel);
      bar.position.set(d.x0 + w * b / n, y, cz); g.add(bar);
    }
    for (const zz of [d.z0, d.z1]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, 0.05), steel); bar.position.set(cx, y, zz); g.add(bar); }
  }
  return g;
}

// ---------- game state ----------
// brief: the job's briefing card is up and the camera tours the site; nothing runs and the clock hasn't started.
// pause: Esc mid-job; everything holds until Resume. credits: the credits film is on (credits.ts), over the menu or a result.
type State = 'menu' | 'brief' | 'play' | 'pause' | 'result' | 'credits';
let state: State = 'menu';
let level: Level | null = null;
let time = 0;
let swamped = false;
let halfBuried = false;
let resets = 0;
let goalProgress: number[] = [];
let camTarget = new THREE.Vector3();
let zoom = 1;
const save = load();
applyUpgrades(save.upgrades ?? [], upgrades);

const $ = (id: string) => document.getElementById(id)!;

/** Start (or restart) a job. With `brief`, the briefing card comes up first and the clock waits for it
 *  (from the menu and "Next job"); restarts and retries go straight back to work. */
function startLevel(l: Level, brief = false) {
  newScreen();
  if (level?.free && !skipFreeSave) saveFree();
  skipFreeSave = false;
  level = l;
  pilot = null; pilotRun = false; botCounts = false; botBanner();
  terrain.h.fill(0); terrain.solid.fill(0); terrain.block.fill(0);
  l.build(terrain);
  wallTop.fill(0);
  for (const w of l.walls) {
    terrain.markSolidRect(w.x0, w.z0, w.x1, w.z1);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const x = terrain.wx(i), z = terrain.wz(j);
      if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) wallTop[terrain.idx(i, j)] = w.h;
    }
  }
  for (let i = 0; i < 400; i++) if (terrain.relax() < 1e-3) break; // settle the initial shapes
  toyCtx.car = myCar(save);
  toy = l.toy ? makeToy(l.toy, toyCtx) : null;
  toy?.setup();
  testing = false; tests = 0; testEnd = 0;
  sticks.reset(l.exactSticks ? l.sticks ?? 0 : extraSticks(save.upgrades ?? [], l.sticks ?? 0));
  placer.reset(save); placer.group.visible = !!l.free; freeTool = 'off'; clearArm = 0; freeSaveT = 0;
  const sandbox = l.free ? restoreFree() : null;
  rocks.clear();
  for (const [x, z, r] of l.rocks ?? []) rocks.add(x, z, r);
  marks.fill(0); prevH.set(terrain.h); fx.clear(); shake = 0;
  water.tint = 'water'; water.crust = 0;   // the volcano's lava never follows you into the next job
  water.reset(l.boss?.flood ?? null);
  rain.clear();
  world.waterDepth = l.boss ? (x, z) => water.depthAt(x, z) : () => 0;
  bossPhase = l.boss ? 'warn' : 'none'; bossT = l.boss?.warning ?? 0; worstWet = 0;
  meter = l.boss ? new FloodMeter(l.boss.protect, l.boss.tolerance ?? 0.12) : null;
  camYaw = camYawTarget = 0;
  zoneOf.fill(0);
  l.goals.forEach((g, gi) => {
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const x = terrain.wx(i), z = terrain.wz(j), k = terrain.idx(i, j);
      if (!terrain.solid[k] && x >= g.x0 && x <= g.x1 && z >= g.z0 && z <= g.z1) zoneOf[k] = gi + 1;
    }
  });
  rules.start(l.rules, terrain, l.goals, l.tier);
  applyTheme(THEMES[l.tier]);
  musicTier(l.toy ? 'box' : l.tier);   // the toy box plays your record; a grown-up job, its tier's track
  buildLevelVisuals(l);
  shelfShow.show(save, !!l.toy);
  const spec = l.crew ?? [{ kind: l.machine ?? 'dozer', ...l.spawn }];
  crew = spec.map(c => byKind[c.kind]);
  for (const mc of ALL) mc.mesh.visible = crew.includes(mc);
  spec.forEach((c, i) => crew[i].place(c.x, c.z, c.heading));
  for (const [kind, x, z, hd] of sandbox?.crew ?? []) crew.find(c => c.kind === kind)?.place(x, z, hd);
  // one idle tick poses the models where they were placed, and puts the toy at its start (nothing else moves
  // them during the briefing)
  for (const mc of crew) mc.update(1 / 60, IDLE, cam, false, null);
  toy?.idle(0);
  m = crew[0];
  crewHud();
  aimOffset.set(Math.sin(l.spawn.heading) * 1.2, Math.cos(l.spawn.heading) * 1.2);
  aim.set(l.spawn.x + aimOffset.x, 0, l.spawn.z + aimOffset.y);
  $('meterLabel').textContent = m.meterLabel;
  camTarget.set(l.spawn.x, 0, l.spawn.z);
  time = 0; swamped = false; halfBuried = false;
  goalProgress = l.goals.map(() => 0);
  goalBase = l.goals.map((_, gi) => goalError(gi));
  halfCheered.clear();
  $('lvlName').textContent = l.title;
  const goalRows = () => l.goals.map((g, i) => `<div class="goal">${g.type === 'fill' ? '⬆' : g.type === 'rocks' ? '🪨' : '⬇'} ${g.label} <span id="gp${i}"></span><div class="bar"><i id="gb${i}"></i></div></div>`).join('');
  // a toy scene can have goal zones too (the first scene's ditch): they tint and fill a bar, but the toy decides
  // (Free Play's line is short: the machine chips sit just right of this panel at the top)
  if (toy) $('goals').innerHTML = `<div class="goal">${l.free ? '🌟 Build anything you like!' : toy.goal} <span id="mtries" style="opacity:.7"></span></div>${goalRows()}
    <div class="goal"><button class="btn" id="bLetsSee" style="font-size:14px;padding:6px 12px;margin-top:4px;pointer-events:auto">Let's see! <kbd>G</kbd></button></div>`;
  else if (l.boss) $('goals').innerHTML = `<div class="goal" id="bossClock"></div>` + l.boss.protect.map((p, i) =>
    `<div class="goal">🏠 ${p.label} <span id="bp${i}" style="font-weight:800;color:#2a7fd0"></span><div class="bar"><i id="bb${i}" style="background:#47c4ff"></i></div></div>`).join('');
  else $('goals').innerHTML = goalRows() + rules.hudHtml();
  showMsg('');
  sticksHud();
  const ls = document.getElementById('bLetsSee'); if (ls) ls.onclick = () => { wantTest = true; };
  $('menu').classList.remove('show');
  $('result').classList.remove('show');
  $('pause').classList.remove('show');
  tour = brief ? buildTour(l) : [];
  briefT = 0; tourAt = -1; tourSnap = brief;   // (the briefing opens on its first view, not a pan to it)
  coachStart(l);
  if (brief) showBrief(l);
  else { $('brief').classList.remove('show'); state = 'play'; }
  syncTerrain(l);
}

// ---------- coaching (coach.ts): step-by-step tips at the bottom of the screen ----------
let coach: { steps: CoachStep[]; i: number; t: number; ok: number; acc: { fwd: number; back: number; cutT: number; up: boolean; down: boolean;
  camera: boolean; aim: number; dumps: number }; gear: number; full: boolean; shown: string } | null = null;
const freshAcc = () => ({ fwd: 0, back: 0, cutT: 0, up: false, down: false, camera: false, aim: 0, dumps: 0 });

function coachStart(l: Level) {
  const c = COACH[l.id];
  coach = c && (c.always || !save.levels[l.id] && !(c.unless && save.levels[c.unless])) ? { steps: c.steps, i: 0, t: 0, ok: 0, acc: freshAcc(), gear: crew[0].gear, full: false, shown: '' } : null;
  coachDraw();
}

/** count what you've done this frame, tick a step off when it's done, and move on */
function coachTick(dt: number, inp: Frame) {
  const c = coach;
  if (!c || c.i >= c.steps.length) return;
  const a = c.acc;
  if (m.v > 0) a.fwd += m.v * dt; else a.back -= m.v * dt;
  if (m === dozer && inp.cut && dozer.load > 0.2 && m.v > 0.02) a.cutT += dt;
  if (m.gear > c.gear) a.up = true;
  if (m.gear < c.gear) a.down = true;
  c.gear = m.gear;
  if (inp.orbit || inp.zoom) a.camera = true;
  if (m === excavator) {
    // time spent actually moving the mouse or the aim stick (the ring also slides as the camera settles: that's not you)
    if (inp.mouse.moved || Math.hypot(inp.aimX, inp.aimY) > 0.3) a.aim += dt;
    // a bucket that was full and is now empty has been dumped
    if (excavator.meter > 0.5) c.full = true;
    else if (c.full && excavator.meter < 0.05) { a.dumps++; c.full = false; }
  }
  if (c.ok > 0) {
    // ticked off: a beat of green, then the next step
    c.ok -= dt;
    if (c.ok <= 0) { c.i++; c.t = 0; c.acc = freshAcc(); }
    coachDraw();
    return;
  }
  c.t += dt;
  const step = c.steps[c.i];
  const ctx: CoachCtx = { pad: usingPad, m: { kind: m.kind, gear: m.gear, x: m.pos.x, z: m.pos.y },
    fwd: a.fwd, back: a.back, cutT: a.cutT, upshift: a.up, downshift: a.down, camera: a.camera, aim: a.aim, dumps: a.dumps,
    bucket: m === excavator ? excavator.meter : 0, goal: i => Math.min(1, (goalProgress[i] ?? 0) / 0.9), tests,
    building: sticks.building || !!toy?.track?.building, planted: sticks.placed.length,
    track: toy?.track ? { laid: toy.track.laid, closed: toy.track.closed } : null };
  // ("Nice!" only while you build: a step ticking off during a toy run would talk over it)
  if (step.done(ctx) || (step.after !== undefined && c.t > step.after)) { c.ok = 0.7; if (!testing) sayOr('nice', { prio: 6, wait: 1 }, sfx.place); if (step.page) learn(step.page); }
  coachDraw();
}

// ---------- the Dozer Guidebook (guidebook.ts): a page turns up when the game notices you could use it ----------
function learn(id: PageId) {
  const got = save.guide ?? (save.guide = []);
  if (got.includes(id) || pilot) return false;
  got.push(id); store(save);
  const p = pageOf(id);
  toast(`📖 New guidebook page: ${p.title}. ${p.tip}`, 6);
  if (!testing) say('ooh', { prio: 6, wait: 1.5 });   // (the toast is enough during a toy run)
  gw.cool = 20;   // and give it time to sink in before the next one
  return true;
}
const gw = { pushing: false, dist: 0, endT: 0, upT: 0, spreadT: 0, cool: 0 };
function guideTick(dt: number, inp: Frame) {
  // (not while the bot drives, and not on top of a scene's coaching: one voice at a time)
  if (pilot || (coach && coach.i < coach.steps.length)) return;
  if (gw.cool > 0) { gw.cool -= dt; return; }
  for (const c of crew) if (c.tipRisk > 0.8 && !c.rolled) learn('slopes');
  if (m !== dozer) return;
  const fwd = m.v > 0.05;
  if (dozer.hint.startsWith('STALLED') || dozer.hint.includes('lugging')) learn('gears');
  if (inp.cut && fwd && dozer.load > 0.5) learn('cut');
  if (fwd && dozer.pushingRock) learn('rocks');
  gw.upT = fwd && dozer.load > 0.5 && dozer.slope > 0.08 ? gw.upT + dt : 0;          // shoving a full blade uphill
  if (gw.upT > 1.5) learn('downhill');
  gw.spreadT = fwd && inp.raise && dozer.load > 0.3 ? gw.spreadT + dt : 0;          // pushing a load with the blade lifted
  if (gw.spreadT > 1) learn('spread');
  // a push lasts from when a loaded blade starts forward to when it stops: was it long, and did it spill a lot?
  if (fwd && dozer.load > 0.25) {
    if (!gw.pushing) { gw.pushing = true; gw.dist = 0; dozer.carried = dozer.spilled = 0; }
    gw.dist += m.v * dt; gw.endT = 0;
  } else if (gw.pushing && (gw.endT += dt) > 0.4) {
    gw.pushing = false;
    if (gw.dist > 4.5) learn('short');
    else if (gw.dist > 1.5 && dozer.carried > 0.2 && dozer.spilled > dozer.carried * 0.2) learn('slot');
  }
  // a buried service or a lawn you mustn't dig, once its warning starts to climb
  if (rules.level.some(v => v > 0.25) && level?.rules?.some(r => r.type === 'borrow' || (r.type === 'keep' && ['gas', 'water', 'cable', 'lawn'].includes(r.prop ?? '')))) learn('float');
}

/** what a shelf toy does in the game, for its card */
function shelfUse(t: ShelfToy) {
  return { car: 'It drives round your track in Free Play.', figure: 'It comes and watches you play.', build: 'It goes up next to the sandbox.',
    record: 'You can swap records on the Toy Shelf any time.' }[t.kind];
}
/** put a record on: the toy box plays it from now on (and it crossfades in right away if you're in the toy box) */
function pickRecord(id: string) { save.record = id; store(save); musicRecord(myRecord(save)); }

/** the Toy Shelf in the menu: four shelves (cars, figures, buildings, records), the toys you've got and gaps for the
 *  rest. Cars and records are for picking: click one */
function shelfHtml() {
  const got = owned(save).length;
  // the shelves you pick from: [its data- attribute, your pick, your pick's tag, the others' tag]
  const pick: Partial<Record<ShelfToy['kind'], string[]>> = { car: ['car', myCar(save), '🏁 driving', 'pick'], record: ['rec', myRecord(save), '🔊 now playing', '▶ play'] };
  const shelf = (kind: ShelfToy['kind'], head: string, note: string) => `<div class="shelfrow"><div class="shelfhead"><b>${head}</b> ${note}</div><div class="shelfitems">${
    SHELF.filter(t => t.kind === kind).map(t => {
      const p = pick[kind], face = `<span class="ic">${t.icon}</span><span class="nm">${t.name}</span>`;
      if (!has(save, t.id)) return `<div class="stoy locked" title="${t.how}"><span class="ic">❔</span><span class="nm">${t.how}</span></div>`;
      return p ? `<button data-${p[0]}="${t.id}" class="stoy ${t.id === p[1] ? 'picked' : ''}" title="${t.desc}">${face}<span class="tag">${t.id === p[1] ? p[2] : p[3]}</span></button>`
        : `<div class="stoy" title="${t.desc}">${face}</div>`;
    }).join('')}</div></div>`;
  return `<h3>🧸 Toy Shelf <span style="font:800 13px Nunito,sans-serif;opacity:.65">${got} of ${SHELF.length} toys</span></h3>
    <p style="margin:0 0 8px;font-size:13px">Every scene you clear puts a toy on the shelf, and stars win a few more.</p>
    <div class="shelf">
      ${shelf('car', '🏎️ Cars', "they drive round Free Play's track: click to pick one")}
      ${shelf('figure', '🧍 Figures', 'they come and watch from the edge of the sandbox, and you can set them out in Free Play')}
      ${shelf('build', '🏰 Buildings', 'they go up round the sandbox, and you can set them out in Free Play')}
      ${shelf('record', '🎵 Records', 'the toy box music: click one to play it in every scene, in Free Play and here')}
    </div>`;
}

/** the guidebook in the menu: the pages you've found, and blanks for the rest */
function guideHtml() {
  // (the toy box can't turn up the grown-up jobs' pages: they're only in the book with ?grown)
  const pages = PAGES.filter(p => GROWN || !GROWN_PAGES.includes(p.id));
  const got = (save.guide ?? []).filter(id => pages.some(p => p.id === id));
  const page = (id: PageId) => { const p = pageOf(id); return `<div class="card" style="cursor:default"><div class="t">${p.icon} ${p.title}</div>
    <div class="d"><b>${p.tip}</b></div><div class="d">${p.why}</div><div class="d" style="opacity:.7">${p.how}</div></div>`; };
  return `<h3>📖 Dozer Guidebook <span style="font:800 13px Nunito,sans-serif;opacity:.65">${got.length} of ${pages.length} pages found${save.unlockAll ? ' (all shown: everything is unlocked)' : ''}</span></h3>
    <p style="margin:0 0 8px;font-size:13px">Grandpa's old operator's manual. Real dozing tricks, and they work here too: each page turns up when you need it.</p>
    <div class="cards">${pages.map(p => got.includes(p.id) || save.unlockAll ? page(p.id)
      : '<div class="card locked" style="cursor:default"><div class="t">❔ A page still to find</div><div class="d">Keep dozing.</div></div>').join('')}</div>`;
}

function coachDraw() {
  const el = $('coach'), c = coach;
  let html = '';
  if (c && c.i < c.steps.length && !testing && !pilot) {
    const s = c.steps[c.i], n = c.steps.length;
    html = c.ok > 0 ? '<span class="n">&nbsp;</span>✔ Nice!'
      : `<span class="n">${n > 1 ? `${c.i + 1} of ${n}` : 'Tip'}</span>${usingPad && s.pad ? s.pad : s.kb}`;
  }
  if (html === c?.shown && el.innerHTML) return;
  if (c) c.shown = html;
  el.innerHTML = html;
  el.classList.toggle('ok', !!c && c.ok > 0);
}

// ---------- briefing card, camera tour, pause ----------
const CREW_ICON = { dozer: '🚜', excavator: '🦾', truck: '🚚', wagon: '🛒', skid: '🚧' } as const;
const GOAL_ICON = { fill: '⬆', clear: '⬇', rocks: '🪨' } as const;
/** a stop on the briefing's camera tour, and the card lines it lights up */
interface Stop { x: number; z: number; lines: string[] }
let tour: Stop[] = [], briefT = 0, tourAt = -1, tourSnap = false;
const TOUR_HOLD = 2.6;   // seconds the camera rests on each stop

/** what the briefing camera visits: the water's way in and out and what it threatens on a boss, the goals and
 *  rule zones on a job, and finally your own machine */
function buildTour(l: Level): Stop[] {
  const mid = (r: Rect) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
  const H = terrain.size / 2 - 0.8;
  const stops: { x: number; z: number; line: string }[] = [];
  if (l.boss) {
    for (const s of l.boss.flood.sources) {
      if (s.kind === 'hose') stops.push({ x: s.x, z: s.z, line: 'src' });
      else if (s.kind === 'edge' || s.kind === 'inflow') {
        const a = (Math.max(s.from, -H) + Math.min(s.to, H)) / 2;
        stops.push({ x: s.side === 'w' ? -H : s.side === 'e' ? H : a, z: s.side === 'n' ? -H : s.side === 's' ? H : a, line: 'src' });
      }
    }
    l.boss.protect.forEach((p, i) => stops.push({ ...mid(p), line: 'p' + i }));
    for (const d of l.boss.flood.drains ?? []) stops.push({ ...mid(d), line: 'drain' });
  } else l.goals.forEach((g, i) => stops.push({ ...mid(g), line: 'g' + i }));
  // a truck toy with no goals (the dragon jump, the bowling alley): show where it has to get to
  if (!l.boss && !l.goals.length && l.toy?.kind === 'truck') stops.push({ ...mid(l.toy.finish), line: 'g0' });
  (l.rules ?? []).forEach((r, i) => stops.push({ ...mid(r), line: 'r' + i }));
  // nearby stops share one view (and light up all their lines); your machine comes last, so the tour ends
  // where the job starts
  const out: Stop[] = [];
  for (const s of stops) {
    const near = out.find(o => Math.hypot(o.x - s.x, o.z - s.z) < 1.2);
    if (near) near.lines.push(s.line); else if (out.length < 6) out.push({ x: s.x, z: s.z, lines: [s.line] });
  }
  out.push({ x: crew[0].pos.x, z: crew[0].pos.y, lines: ['kit'] });
  // a toy scene's sights (the dollhouse, the dragon, the volcano: levels.ts `see`) come after, in order, with the
  // toy's first line lit; the machine's view takes in the first one too, if it's not too far off
  const see = (l.see ?? []).map(([x, z]) => ({ x: clampBox(x), z: clampBox(z) }));
  const mc = out[out.length - 1];
  if (see.length && Math.hypot(see[0].x - mc.x, see[0].z - mc.z) < 6) { mc.x = (mc.x + see[0].x) / 2; mc.z = (mc.z + see[0].z) / 2; }
  for (const p of see) {
    const prev = out[out.length - 1];
    if (Math.hypot(prev.x - p.x, prev.z - p.z) < 0.6) prev.lines.push('g0'); else out.push({ x: p.x, z: p.z, lines: ['g0'] });
  }
  return out;
}
/** keep a camera's aim on the sandbox (±4.8: a toy that's gone off the table is followed only to the edge) */
const clampBox = (v: number) => Math.max(-4.8, Math.min(4.8, v));

function jobTag(l: Level) {
  if (l.toy) {
    const ch = CHAPTERS.find(c => c.n === (l.chapter ?? 1));
    const n = LEVELS.filter(x => x.toy && (x.chapter ?? 1) === (l.chapter ?? 1)).indexOf(l) + 1;
    return `Chapter ${l.chapter ?? 1}${ch ? ` · ${ch.title}` : ''} · scene ${n}`;
  }
  const stage = l.stage ? stageOf(l.stage) : STAGES[0];
  const n = LEVELS.filter(x => (x.stage ?? 'play') === (l.stage ?? 'play') && !x.boss).indexOf(l) + 1;
  return `${l.tier} · ${stage.title} · ${l.boss ? '<b style="color:#e0402a">⚠ BOSS</b>' : `job ${n}`}`;
}

/** the job, the rules, the kit: shared by the briefing and the pause screen (`live` adds progress) */
function jobLists(l: Level, live: boolean) {
  const pct = (i: number) => live ? `<span class="pct">${$('gp' + i)?.textContent ?? ''}</span>` : '';
  // (a scene whose own lines already say when to press G doesn't need the general one)
  const toyLines = toy && level === l ? toy.brief : [], saysG = toyLines.some(b => /press G\b|<kbd>G<\/kbd>/.test(b));
  const job = l.toy ? [...toyLines.map((b, i) => `<li data-line="g${i}">${b}</li>`), ...(l.free || saysG ? [] : [`<li>Shape the sand, then press <kbd>G</kbd>: <b>Let's see!</b> As many tries as you like.</li>`])]
    : l.boss
    ? [`<li data-line="src">${live ? $('bossClock')?.innerHTML ?? '' : `💧 Water in <b>${fmt(l.boss.warning)}</b>, then hold it back for <b>${fmt(l.boss.hold)}</b>`}</li>`,
       ...l.boss.protect.map((p, i) => `<li data-line="p${i}">🏠 ${p.label}</li>`),
       ...(l.boss.flood.drains?.length ? [`<li data-line="drain">🕳 Where it can drain away</li>`] : [])]
    : l.goals.map((g, i) => `<li data-line="g${i}">${GOAL_ICON[g.type]} ${g.label}${pct(i)}</li>`);
  const rules = (l.rules ?? []).map((r, i) => `<li data-line="r${i}">${ruleIcon(r)} ${r.label}</li>`);
  const walls = l.exactSticks ? l.sticks ?? 0 : extraSticks(save.upgrades ?? [], l.sticks ?? 0);
  const names = THEMES[l.tier].names, wallName = walls === 1 ? THEMES[l.tier].wallName.replace(/s$/, '') : THEMES[l.tier].wallName;
  const kit = (l.crew ?? [{ kind: l.machine ?? 'dozer' }]).map(c => `${CREW_ICON[c.kind]} ${names[c.kind]}`).join(' · ')
    + (l.free ? ` · 🏁 all the track you want · ${THEMES[l.tier].wallIcon} ${walls} ${wallName} · 🧸 your shelf toys (<kbd>F</kbd>)`
      : walls ? ` · ${THEMES[l.tier].wallIcon} ${walls} ${wallName} (<kbd>F</kbd>)` : '');
  const rate = l.free ? 'No stars here: it\'s yours to play with. <kbd>R</kbd> twice clears the sandbox' : l.boss ? 'Rated on how dry you keep it' : l.toy?.kind === 'race' ? `⭐ beat Captain Sandy · ⭐ by ${fmt(l.par)} · ⭐ beat him by a mile` : l.toy ? `⭐ it works · ⭐ by ${fmt(l.par)} · ⭐ in two tries or fewer` : `⭐⭐⭐ under ${fmt(l.par * 0.6)} · ⭐⭐ under ${fmt(l.par)}`;
  return `<h4>${l.boss ? 'The water' : l.free ? 'The sandbox' : l.toy ? 'Your mission' : 'The job'}</h4><ul>${job.join('')}</ul>
    ${rules.length ? `<h4>House rules</h4><ul class="rules">${rules.join('')}</ul>` : ''}
    <ul class="kit"><li data-line="kit">${kit}</li></ul>
    <div class="keys">${rate}</div>`;
}

function showBrief(l: Level) {
  state = 'brief';
  const pad = usingPad;
  $('briefPanel').innerHTML = `
    <div class="tag">${jobTag(l)}</div>
    <h2>${l.title}</h2>
    <p class="blurb">${l.blurb}</p>
    ${jobLists(l, false)}
    ${coach ? '<div class="keys" style="opacity:1">💡 Tips at the bottom of the screen walk you through it, one step at a time.</div>' : ''}
    <div class="keys">${controlsHint(crew[0], pad)}${crew.length > 1 ? ` · ${pad ? 'View' : 'Tab'} switch machine` : ''}<br>${pad ? '<b>Ⓐ or Start to begin</b>' : '<kbd>Space</kbd> / <kbd>Enter</kbd> to begin · <kbd>Esc</kbd> back to the menu'}</div>
    <div class="btns"><button class="btn" id="bStart">Start ▶</button>${hasPlan(l.id) ? '<button class="btn ghost" id="bWatch">🤖 Watch the bot</button>' : ''}<button class="btn ghost" id="bBriefMenu">Menu</button></div>`;
  $('brief').classList.add('show');
  $('bStart').onclick = beginJob;
  $('bBriefMenu').onclick = openMenu;
  const w = document.getElementById('bWatch'); if (w) w.onclick = () => watchBot(l);
}

function beginJob() {
  if (state !== 'brief') return;
  $('brief').classList.remove('show');
  (document.activeElement as HTMLElement | null)?.blur?.();
  ensureAudio();
  state = 'play';
  showMsg('GO!', 0.8);
  say('readygo', { prio: 6 });
}

function pauseJob() {
  if (!level || state !== 'play') return;
  state = 'pause';
  hush();   // (lines waiting for the mouth don't wait through the pause menu)
  const l = level, pad = usingPad;
  $('pausePanel').innerHTML = `
    <div class="tag">Paused · ${jobTag(l)}</div>
    <h2>${l.title}</h2>
    <p class="blurb">${l.blurb}</p>
    ${jobLists(l, true)}
    <div class="btns"><button class="btn" id="bResume">Resume ▶</button><button class="btn ghost" id="bRestart">Restart</button><button class="btn ghost" id="bPauseMenu">Menu</button></div>
    <div class="keys">${pad ? 'Start or Ⓐ to resume · Y restart' : '<kbd>Esc</kbd> / <kbd>Enter</kbd> to resume · <kbd>R</kbd> restart'}</div>`;
  $('pause').classList.add('show');
  $('bResume').onclick = resumeJob;
  $('bRestart').onclick = () => { resets++; startLevel(l); };
  $('bPauseMenu').onclick = openMenu;
  uiClick();
}

function resumeJob() {
  if (state !== 'pause') return;
  $('pause').classList.remove('show');
  (document.activeElement as HTMLElement | null)?.blur?.();
  state = 'play';
  uiClick();
}

/** a machine's own tip ("Running empty? Shift up…") keeps quiet while a coaching step is up, and the shift-up one
 *  keeps quiet in the toy box's first scenes, until the monster truck's ramp has taught the gears */
function quietHint(h: string) {
  if (coach && coach.i < coach.steps.length && !pilot) return true;
  return /^(Running empty|Long drive)/.test(h) && !!level?.toy && !(save.guide ?? []).includes('gears')
    && TOY_BOX.indexOf(level.id) >= 0 && TOY_BOX.indexOf(level.id) < TOY_BOX.indexOf('truckjump');
}

/** the control line for a machine (bottom right in play, and on the briefing) */
function controlsHint(mc: Tracked, pad: boolean) {
  const ex = mc === excavator, tk = mc === truck || mc === wagon, sk = mc === skid;
  return pad
    ? (ex ? 'L-stick drive · R-stick aim · RT scoop · LT dump · LB/RB shift · Y restart' : sk ? 'L-stick drive · RT bucket down · LT lift (hold to dump) · LB/RB shift' : tk ? 'L-stick drive · LT tip bed · RT honk · LB/RB shift · Y restart' : 'L-stick drive · RT cut · LT lift · LB/RB shift · Y restart')
    : (ex ? 'W/S drive · A/D turn · mouse aim · LMB scoop · RMB dump · Q/E shift · R restart' : sk ? 'W/S drive · A/D turn · Space/LMB bucket down · Shift/RMB lift, hold to dump · Q/E shift' : tk ? 'W/S drive · A/D turn · Shift/RMB tip bed · Space honk · Q/E shift · R restart' : 'W/S drive · A/D turn · Space/LMB cut · Shift/RMB lift · Q/E shift · R restart');
}

const TOL = 0.03; // matches the per-cell green/orange tint
// progress = share of the initial deficit (fill) or excess (clear) that has been fixed
let goalBase: number[] = [];
const halfCheered = new Set<number>();
function goalError(gi: number) {
  const g = level!.goals[gi];
  if (g.type === 'rocks') return rocks.list.filter(r => !r.held && r.x >= g.x0 && r.x <= g.x1 && r.z >= g.z0 && r.z <= g.z1).length;
  let e = 0;
  for (let k = 0; k < zoneOf.length; k++) {
    if (zoneOf[k] !== gi + 1 || terrain.solid[k]) continue;
    const h = terrain.h[k];
    e += g.type === 'fill' ? Math.max(0, g.target - TOL - h) : Math.max(0, h - g.target - TOL);
  }
  return e;
}
function measureGoals() {
  if (!level) return;
  level.goals.forEach((_, gi) => {
    const base = goalBase[gi] || 1e-6;
    const err = goalError(gi);
    // rocks: every last one has to go
    goalProgress[gi] = level!.goals[gi].type === 'rocks' ? (err === 0 ? 1 : 0.9 * (1 - err / base)) : Math.max(0, 1 - err / base);
    // halfway through a goal: the bystanders notice
    if (goalProgress[gi] >= 0.45 && !halfCheered.has(gi)) { halfCheered.add(gi); peopleEvent('progress'); }
    const pct = Math.min(100, Math.floor((goalProgress[gi] / 0.9) * 100));
    $('gb' + gi).style.width = pct + '%';
    $('gp' + gi).textContent = level!.goals[gi].type === 'rocks' ? (err ? `${err} left` : 'clear!') : pct + '%';
  });
}

let msgTimer = 0;
function showMsg(html: string, dur = 0) {
  const m = $('hudMsg');
  m.innerHTML = html;
  m.style.opacity = html ? '1' : '0';
  msgTimer = dur;
}
let toastQ: [string, number][] = [], toastT = 0, toastHold = 0;   // (toasts wait out a toy run and its fail message)
function toast(s: string, dur = 2.5) { toastQ.push([s, dur]); }

function stars(l: Level, t: number) { return t <= l.par * 0.6 ? 3 : t <= l.par ? 2 : 1; }

// ---------- let's see! (the toy tests what you built) ----------
let wantTest = false;
function startTest() {
  if (!toy) return;
  testing = true; tests++; testEnd = 0; toyRoll = 0;
  if (toy.driven) { toy.auto = pilotRun; toy.control?.(false, false); }
  // one rule: a toy with an opening line of its own (Rexy's roar, "Incoming!", the countdown) says it in place of
  // "Let's see!"; the rest get "Let's see!" (and hold their first line till it's said). G answers right away: a line
  // still being said from the build (a coach's "Nice!") stops, and nothing waiting from it gets a turn
  quiet();
  toy.start();
  say('letssee', { prio: 4.5 });
  sticksHud();
  if (!level?.free) $('mtries').textContent = `· try ${tests}`;   // (no tries to count in Free Play)
  if (!toy.driven) showMsg("LET'S SEE!<small>G again or drive to stop it</small>", 1.2);
  letsSeeLabel();
}
function pickUpToy() {
  if (!testing || !toy) return;
  testing = false; testEnd = 0; toyRoll = 0;
  toy.stop();
  // the run's lines still waiting for the mouth are off, and "Back to work!" always answers G (over any toy line)
  hush();
  showMsg('BACK TO WORK', 0.8); sayOr('backtowork', { prio: 7 }, () => sfx.plop(0.4));
  letsSeeLabel();
}
function letsSeeLabel() {
  const b = document.getElementById('bLetsSee');
  if (b) b.innerHTML = testing ? 'Stop <kbd>G</kbd>' : "Let's see! <kbd>G</kbd>";
}
function toyTick(dt: number) {
  if (!toy) return;
  if (!testing) { toy.idle(dt); return; }
  if (testEnd > 0) {
    // the result is in: hold a moment, then everything goes back to the start
    testEnd -= dt;
    if (testEnd <= 0) { testing = false; toy.stop(); letsSeeLabel(); }
    return;
  }
  const r = toy.update(dt);
  if (toy.note) { showMsg(toy.note[0], toy.note[1]); toy.note = null; }
  if (r === 'win' && level?.free) {
    // Free Play: no result screen, just the cheering, then back to building
    // (a race Captain Sandy won: just his pals' little "yay!", not the big cheer)
    showMsg(`🏁 ${toy.winMsg}`, 3.2); if (toy.bonus === false) kidFx('yay', { gain: 0.6 }); else sfx.win(); placer.cheer(); shelfShow.cheer();
    testEnd = 3;
  }
  else if (r === 'win') { testing = false; letsSeeLabel(); win(); }
  else if (r === 'fail') {
    // (long enough to read the hint about what to build differently; it stays up while you get back to work)
    const f = toy.failMsg || 'UH OH!', dur = Math.min(5, 2.2 + f.replace(/<[^>]+>/g, '').length / 40);
    showMsg(f, dur); toastHold = dur;
    sayOr('aww', { prio: 5, wait: 2.2 }, sfx.stall); peopleEvent('stall');   // (waits out a toy line's 2 s hold)
    testEnd = 1.8;
  }
}

// ---------- watch the bot ----------
// The balance-test bot can play any job it has a plan for, driving the real machines, so you can see how it
// got its time. A bot run earns nothing; touching the controls takes over.
let pilot: Autopilot | null = null, pilotRun = false, botCounts = false;
/** `counts`: for automated checks, the bot's clear counts as yours (stars, shelf toys, the result card's news) */
async function watchBot(l: Level, counts = false) {
  const plan = await loadPlan(l.id);
  if (!plan) return;
  $('brief').classList.remove('show');
  (document.activeElement as HTMLElement | null)?.blur?.();
  ensureAudio();
  startLevel(l);
  pilotRun = true; botCounts = counts;
  pilot = new Autopilot(plan, {
    level: l,
    machine: kind => crew.find(c => c.kind === kind),
    active: () => m,
    setActive: mm => { m = mm; lastGear = m.gear; crewHud(); sticks.building = false; sticksHud(); },
    aim, cam, rocks,
    plant: (x, z, ang) => {
      sticks.building = true; sticks.ang = ang; sticks.aimAt(x, z, 0, m.pos.x, m.pos.y);
      const ev = sticks.act(); sticks.building = false;
      if (ev) { rules.rebase(ev.x, ev.z); sfx.place(); shake = Math.max(shake, 0.06); }
      sticksHud();
      return !!ev;
    },
    time: () => time,
    track: kind => { const tk = toy?.track; if (!tk) return false; const ok = tk.lay(kind as never); if (ok) sfx.place(); sticksHud(); return ok; },
  });
  showMsg('🤖 BOT AT THE CONTROLS', 1.5);
  say('beepboop', { prio: 6 });
  botBanner();
}
function stopPilot(why: string) {
  if (!pilot) return;
  pilot = null;
  showMsg(why, 1.6);
  botBanner();
}
let bannerEl: HTMLElement | null = null, bannerText = '';
function botBanner() {
  if (!bannerEl) {
    bannerEl = document.createElement('div');
    bannerEl.style.cssText = 'position:fixed;top:62px;left:50%;transform:translateX(-50%);z-index:4;pointer-events:none;font:800 14px Nunito,system-ui,sans-serif;' +
      'color:#fff6e3;background:rgba(35,28,18,.82);border-radius:10px;padding:7px 14px;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis;display:none';
    document.body.appendChild(bannerEl);
  }
  const t = pilot ? `🤖 BOT PLAYING · ${pilot.caption || '…'} · <span style="opacity:.7">touch the controls to take over</span>` : '';
  if (t !== bannerText) { bannerText = t; bannerEl.innerHTML = t; bannerEl.style.display = t ? '' : 'none'; }
}
function botResult(st: number) {
  if (!level) return;
  const l = level;
  pilot = null; botBanner();
  $('resultPanel').innerHTML = `
    <div class="logo" style="font-size:40px">🤖 THE BOT DID IT</div>
    <div style="font-size:42px;margin:8px 0">${starSlots()}</div>
    <div>${l.boss ? (worstWet < 0.2 ? 'Bone dry.' : worstWet < 0.6 ? 'A bit soggy, but it held.' : 'Only just held.') : l.toy ? `${toy?.winMsg ?? ''} · built in <b>${fmt(time)}</b>, try ${tests}` : `<b>${fmt(time)}</b> · par ${fmt(l.par)} · ⭐⭐⭐ under ${fmt(l.par * 0.6)}`}</div>
    <p style="opacity:.75">${l.toy ? "That was the bot's go. Watching doesn't win stars or toys. Your turn!" : "Watching doesn't earn veterancy or money. Your turn!"}</p>
    <div class="rbtns"><button class="btn" id="bPlayIt">Play it ▶</button><button class="btn" id="bWatchAgain">Watch again</button><button class="btn" id="bMenu">Menu</button></div>`;
  $('result').classList.add('show');
  revealStars(st);
  $('bPlayIt').onclick = () => startLevel(l, true);
  $('bWatchAgain').onclick = () => { $('result').classList.remove('show'); watchBot(l); };
  $('bMenu').onclick = openMenu;
}

function win() {
  if (!level) return;
  state = 'result';
  sfx.win();
  peopleEvent('win');
  if (!level.toy) fx.confetti(m.pos.x, m.groundY + 0.7, m.pos.y, 160);
  rumble(0.3, 0.6, 300);
  // a boss is rated on how dry you kept things, not on the clock
  const st = level.boss ? (worstWet < 0.2 ? 3 : worstWet < 0.6 ? 2 : 1) : level.toy ? 1 + (time <= level.par ? 1 : 0) + ((toy?.starBonus ?? toy?.bonus ?? tests <= 2) ? 1 : 0) : stars(level, time);
  if (pilotRun && !botCounts) { botResult(st); return; }
  const stage = level.stage ? stageOf(level.stage) : null;
  const earned = level.stage ? payFor(level.stage, level.pay ?? 0, st) : 0;
  if (earned) save.cash = (save.cash ?? 0) + earned;
  const prev = save.levels[level.id];
  const firstClear = !prev;
  const xp = (firstClear ? 40 : 10) + (st - (prev?.stars ?? 0) > 0 ? (st - (prev?.stars ?? 0)) * 10 : 0);
  save.xp += xp;
  const hadToys = new Set(owned(save).map(t => t.id));
  const doneNow = (l: Level) => !!save.levels[l.id], wasOpen = CHAPTERS.filter(ch => chapterOpen(ch.n, LEVELS, doneNow, !!save.unlockAll));
  save.levels[level.id] = { stars: Math.max(st, prev?.stars ?? 0), best: Math.min(time, prev?.best ?? 1e9), ...(prev?.bonus || toy?.bonus ? { bonus: true } : {}) };
  const newToys = owned(save).filter(t => !hadToys.has(t.id));
  const opened = level.toy ? CHAPTERS.filter(ch => !wasOpen.includes(ch) && chapterOpen(ch.n, LEVELS, doneNow, !!save.unlockAll)) : [];
  if (level.toy) { if (newToys.length) shelfShow.show(save, true); shelfShow.cheer(); }

  const got: string[] = [];
  const tryAward = (id: string) => { if (award(save, id)) got.push(id); };
  tryAward('first_push');
  if (m.gearsUsed.size === 1 && m.gearsUsed.has(0)) tryAward('low_slow');
  if (m.gearsUsed.size === 3) tryAward('gear_jammer');
  if (level.id === 'dino') tryAward('paleontologist');
  if (level.id === 'court') tryAward('over_wall');
  if (sticks.placed.length) tryAward('engineer');
  if (level.goals.some(g => g.type === 'rocks')) tryAward('rock_mover');
  if (haulers().some(h => h.dumped > 0) && (crew.includes(excavator) || crew.includes(skid))) tryAward('teamwork');
  if (skid.noseDives > 0 && crew.includes(skid)) tryAward('nose_dive');
  if (st === 3) tryAward('three_star');
  store(save);
  // next: the toy box goes in its own order (chapters.ts) and stops at its end; the grown-up jobs go in theirs
  const box = TOY_BOX.indexOf(level.id);
  const next = level.toy ? (box < 0 ? undefined : LEVELS.find(l => l.id === TOY_BOX[box + 1]))
    : LEVELS.slice(LEVELS.indexOf(level) + 1).find(l => !l.toy);
  const nextOpen = next && (next.toy ? chapterOpen(next.chapter ?? 1, LEVELS, l => !!save.levels[l.id], !!save.unlockAll) : save.unlockAll || save.xp >= next.needXp);
  // the credits: the first time every toy-box scene is done they come next (rolling by themselves after a bit, unless
  // you're busy with the card); the air show, the box's finale, offers them (just a button) till then
  const wholeBox = !!level.toy && TOY_BOX.every(id => id === 'freeplay' || save.levels[id]);
  const autoCredits = wholeBox && !creditsSeen(), offerCredits = autoCredits || (level.id === 'jet' && !creditsSeen());
  const rollBtn = offerCredits ? `<button class="btn" id="bRoll">🎬 Roll the credits ▶</button>` : '';
  // (the Hi-Vis patches are the grown-up jobs' thing: the toy box still earns them, it just doesn't show them)
  const patchesShown = level.toy ? [] : got;
  const playRec = (t: ShelfToy, small = false) => t.kind === 'record'
    ? `<button class="btn" data-playrec="${t.id}" style="font-size:${small ? 11 : 13}px;padding:${small ? '2px 7px' : '4px 10px'};margin:${small ? '4px 0 0' : '6px 0 0'}">▶ Play it</button>` : '';
  // one or two new toys get a card each; more (the finale can bring seven) are a row of little tiles, so the buttons
  // still fit on the screen
  const toysHtml = newToys.length > 2
    ? `<div class="newtoys"><b>New on the Toy Shelf!</b><div class="ntiles">${newToys.map(t =>
        `<div class="ntile" title="${t.desc} ${shelfUse(t)}"><span class="ic">${t.icon}</span><span class="nm">${t.name}</span>${playRec(t, true)}</div>`).join('')}</div></div>`
    : newToys.map(t => `<div class="newtoy"><span>${t.icon}</span><div><b>New on the Toy Shelf: ${t.name}</b><br>${t.desc} ${shelfUse(t)}${
        t.kind === 'record' ? `<br>${playRec(t)}` : ''}</div></div>`).join('');
  $('resultPanel').innerHTML = `
    <div class="logo" style="font-size:44px">${level.toy ? 'HOORAY!' : 'JOB DONE!'}</div>
    <div style="font-size:42px;margin:8px 0">${starSlots()}</div>
    <div>${level.boss ? (worstWet < 0.2 ? 'Bone dry!' : worstWet < 0.6 ? 'A bit soggy, but it held.' : 'Only just held!') : level.toy ? `${toy?.winMsg ?? ''} Try ${tests} · <b>${fmt(time)}</b>` : `<b>${fmt(time)}</b> · par ${fmt(level.par)}`}</div>
    ${level.toy ? '' : `<p><span class="xp">+${xp} VETERANCY</span> &nbsp; total ${save.xp}</p>`}
    ${earned && stage?.money ? `<p><span class="xp" style="background:#2f7d32;color:#fff">+${fmtMoney(earned)} ${stage.money.toUpperCase()}</span> &nbsp; bank ${fmtMoney(save.cash ?? 0)}</p>` : ''}
    ${patchesShown.map(id => `<div class="patch" style="display:inline-block;margin:3px">${PATCHES[id].icon} ${PATCHES[id].name}</div>`).join('')}
    ${toysHtml}
    ${opened.map(ch => `<div class="newtoy"><span>${ch.icon}</span><div><b>Chapter ${ch.n} is open: ${ch.title}</b></div></div>`).join('')}
    ${offerCredits ? `<p style="margin:${newToys.length > 2 ? 12 : 18}px 0 0"><b>${autoCredits ? "That's the whole toy box!" : "That's the big finale!"}</b></p>` : ''}
    <div class="rbtns" style="padding-top:${offerCredits ? 8 : 18}px">
      ${rollBtn ? `<div style="margin-bottom:8px">${rollBtn}</div>` : ''}
      ${nextOpen ? `<button class="btn" id="bNext">${level.toy ? 'Next scene ▶' : 'Next job ▶'}</button>` : ''}
      <button class="btn" id="bRetry">Retry</button>
      <button class="btn" id="bMenu">Menu</button>
    </div>`;
  $('result').classList.add('show');
  $('resultPanel').scrollTop = 0;
  const news = [newToys.length ? 'newtoy' : '', opened.length ? 'tada' : '', patchesShown.length ? 'ooh' : ''].filter(Boolean);
  later(revealStars(st), () => news.forEach((n, i) => say(n, { prio: 6, wait: 6 + i * 2 })));
  $('bRetry').onclick = () => startLevel(level!);
  $('bMenu').onclick = openMenu;
  if (nextOpen) $('bNext').onclick = () => startLevel(next, true);
  // a new record's "Play it" (two can turn up at once: only the one you clicked says it's playing)
  const recBtns = document.querySelectorAll<HTMLButtonElement>('#resultPanel [data-playrec]');
  recBtns.forEach(b => b.onclick = () => {
    pickRecord(b.dataset.playrec!);
    recBtns.forEach(o => o.textContent = o === b ? '🔊 Now playing' : '▶ Play it');
  });
  if (offerCredits) {
    // the whole box: a countdown on the button, then they roll (touch anything and it waits for you to press it); back
    // on this card after, with the stars all in and a button to see them again
    const b = $('bRoll'), touch = ['pointerdown', 'wheel', 'keydown'];
    let counting = autoCredits;
    const hold = () => { counting = false; touch.forEach(e => removeEventListener(e, held, true)); };
    const held = () => { if (!counting) return; hold(); if (b.isConnected && b.className === 'btn') b.textContent = '🎬 Roll the credits ▶'; };
    const roll = () => {
      hold();
      if (autoCredits) { (save as CreditsSave).credits = true; store(save); }
      rollCredits(() => {
        document.querySelectorAll<HTMLElement>('#resultPanel .rs').forEach((e, i) => { if (i < st) e.textContent = '⭐'; });
        // (a small one now: Enter on this card is for the other buttons)
        b.className = 'chip'; b.style.margin = '0 4px'; b.textContent = '🎬 Watch the credits again'; b.onclick = () => rollCredits();
      });
    };
    b.onclick = roll;
    if (counting) {
      touch.forEach(e => addEventListener(e, held, true));
      for (let k = 1; k <= CREDITS_IN; k++) later(k, () => {
        if (!counting || state !== 'result') return hold();
        b.textContent = k < CREDITS_IN ? `🎬 Roll the credits ▶ ${CREDITS_IN - k}` : '🎬 Roll the credits ▶'; if (k === CREDITS_IN) roll();
      });
    }
  }
}

// ---------- the credits (credits.ts): a little film in the sandbox, then back where you were ----------
const CREDITS_IN = 12;   // seconds the whole-toy-box card waits before rolling them
type CreditsSave = typeof save & { credits?: boolean };
/** seen the credits roll for the whole toy box (the save's one credits flag) */
const creditsSeen = () => !!(save as CreditsSave).credits;
let credits: Credits | null = null, creditsBack: (() => void) | null = null, creditsSkip = false;
let creditsSnap: { from: State; h: Float32Array; solid: Uint8Array; block: Uint8Array; wall: Float32Array; marks: Float32Array; cam: THREE.Vector3;
  shown: [THREE.Object3D, boolean][]; theme: Theme } | null = null;
/** roll the credits over the menu or a result card: the scene's sand, toys, camera and music are put back after
 *  (`back` runs once the card's up again) */
function rollCredits(back: (() => void) | null = null) {
  if (state === 'credits') return;
  ensureAudio();
  (document.activeElement as HTMLElement | null)?.blur?.();
  newScreen(); toastQ.length = 0; showMsg('');
  const hide = [levelGroup, shelfShow.group, placer.group, sticks.group, rocks.group, water.mesh, rain.group, reticle, fx.mesh, fx.puffs.mesh, ...ALL.map(c => c.mesh)];
  creditsSnap = { from: state === 'result' ? 'result' : 'menu', h: terrain.h.slice(), solid: terrain.solid.slice(), block: terrain.block.slice(), wall: wallTop.slice(),
    marks: marks.slice(), cam: camTarget.clone(), shown: hide.map(o => [o, o.visible]), theme };
  for (const o of hide) o.visible = false;
  marks.fill(0);
  applyTheme(THEMES.Sandbox);
  $('menu').classList.remove('show'); $('result').classList.remove('show');
  creditsBack = back; creditsSkip = false;
  state = 'credits';
  // the Afterburner record, from the top (if it's your record already, step off it a moment so it starts again)
  musicTier('box');
  if (myRecord(save) === 'afterburner') musicRecord('shuffle');
  musicRecord('afterburner');
  (credits ??= new Credits({ scene, camera, terrain, wallTop })).start();
}
/** the credits are over (or skipped): everything back as it was, and the menu or the result card up again */
function endCredits() {
  const s = creditsSnap; if (!s || !credits) return;
  credits.stop();
  terrain.h.set(s.h); terrain.solid.set(s.solid); terrain.block.set(s.block); wallTop.set(s.wall); marks.set(s.marks); prevH.set(terrain.h);
  for (const [o, v] of s.shown) o.visible = v;
  camTarget.copy(s.cam); wetSplash.length = 0;
  applyTheme(s.theme);
  creditsSnap = null; state = s.from;
  musicRecord(myRecord(save));
  if (s.from === 'result') { $('result').classList.add('show'); creditsBack?.(); }
  else openMenu();
  creditsBack = null;
}
// Esc, a click or any key skips them (M and P still do the music and the graphics); a pad's buttons skip in frame()
addEventListener('keydown', e => { if (state === 'credits' && !e.repeat && !['KeyM', 'KeyP'].includes(e.code) && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) creditsSkip = true; });
$('credits').addEventListener('click', () => { if (state === 'credits') creditsSkip = true; });

function lose() {
  if (!level) return;
  state = 'result';
  sfx.clunk();
  if (award(save, 'swamped')) { store(save); if (!level.toy) { toast(`${PATCHES.swamped.icon} Patch: ${PATCHES.swamped.name}`); say('ooh', { prio: 6, wait: 2 }); } }
  $('resultPanel').innerHTML = `
    <div class="logo" style="font-size:44px">SWAMPED!</div>
    <p>The sand came down on top of you. Don't park under a steep pile${m.kind === 'excavator' ? ' or dump on your own tracks' : ''} — back out when the BURIED meter climbs.</p>
    <p><button class="btn" id="bRetry">Retry</button><button class="btn" id="bMenu">Menu</button></p>`;
  $('result').classList.add('show');
  $('bRetry').onclick = () => startLevel(level!);
  $('bMenu').onclick = openMenu;
}

/** a real-machine accident ends the job (toys just get picked back up) */
function crash(reason: string) {
  if (!level || state !== 'play') return;
  state = 'result';
  sfx.stall();
  peopleEvent('wreck');
  shake = Math.max(shake, 0.3); rumble(1, 1, 600);
  if (award(save, 'wrecked')) { store(save); toast(`${PATCHES.wrecked.icon} Patch: ${PATCHES.wrecked.name}`); say('ooh', { prio: 6, wait: 2 }); }
  $('resultPanel').innerHTML = `
    <div class="logo" style="font-size:44px">WRECKED!</div>
    <p>${reason} On a real site that's the end of the shift. Keep off faces steeper than the sand's natural slope, carry loads low, and never dig under a boulder you're standing below.</p>
    <p><button class="btn" id="bRetry">Retry</button><button class="btn" id="bMenu">Menu</button></p>`;
  $('result').classList.add('show');
  $('bRetry').onclick = () => startLevel(level!);
  $('bMenu').onclick = openMenu;
}

/** a puzzle rule broken (rules.ts): the job's off */
function ruleBroken(b: Broken) {
  if (!level || state !== 'play') return;
  state = 'result';
  sfx.clunk(); peopleEvent('wreck');
  shake = Math.max(shake, 0.12); rumble(0.6, 0.6, 300);
  $('resultPanel').innerHTML = `
    <div class="logo" style="font-size:44px">${b.title}</div>
    <p>${b.text}</p>
    <p><button class="btn" id="bRetry">Retry</button><button class="btn" id="bMenu">Menu</button></p>`;
  $('result').classList.add('show');
  $('bRetry').onclick = () => startLevel(level!);
  $('bMenu').onclick = openMenu;
}

/** machines that have gone over: toys get righted by the kid, real ones end the job */
function rollovers() {
  for (const c of crew) {
    if (!c.rolled) continue;
    if (theme.id === 'Sandbox') {
      if (performance.now() - c.rolledAt > 1600) { c.rightItself(); toast('🤚 Oops! Back on its tracks.'); time += 3; say('righted', { prio: 6, wait: 1 }); }
    } else if (performance.now() - c.rolledAt > 900) {
      crash(`The ${c.title.toLowerCase()} rolled over.`);
      return;
    }
  }
}

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const TOY_ICON: Record<string, string> = { marble: '🔮', truck: '🚙', train: '🚂', climb: '🧗', siege: '🎈', pool: '🏊', delivery: '🚚', race: '🏎️',
  invade: '👽', lava: '🔥', stomp: '🦖', land: '🤖', cannon: '💣', tide: '🌊', float: '🏴‍☠️', jet: '✈️' };
const MACHINES = [
  { name: 'Toy Dozer', icon: '🚜', need: 0, note: 'Pushes. Blade cuts & grades.' },
  { name: 'Toy Excavator', icon: '🦾', need: firstNeedFor('excavator'), note: 'Digs deep, lifts over walls. Aim with the mouse / right stick.' },
  { name: 'Toy Dump Truck', icon: '🚚', need: firstNeedFor('truck'), note: 'Hauls what the excavator loads. Lift tips the bed; the action button honks.' },
  { name: 'Skid Steer', icon: '🚧', need: firstNeedFor('skid'), note: 'Pushes, scoops, lifts high to dump over walls. Carry heavy loads low or it noses over.' },
  { name: 'Wagon', icon: '🛒', need: firstNeedFor('wagon'), note: 'Small, quick hauler. Fill it with the skid steer or excavator.' },
];

/** top of the menu: jam judges (or anyone short on time) can open everything, then jump straight to the highlights */
const HIGHLIGHTS: [string, string][] = [['dino', 'first excavator'], ['hose', 'first water boss'], ['garden', 'the backyard'],
  ['clearing', 'real iron'], ['livewires', 'a site puzzle'], ['dambreak', 'the finale']];
/** the toy box's highlights, for the chips under "Every chapter is open" (the developer's picks) */
const TOY_HIGHLIGHTS: [string, string][] = [['lava', 'hop the lava'], ['trexpit', 'the toy digger'], ['volcano', 'both toys at once'], ['jet', 'the big finale']];
/** quick-jump chips to some levels: [level id, a few words about it] */
function jumpChips(list: [string, string][]) {
  return list.map(([id, what]) => {
    const i = LEVELS.findIndex(l => l.id === id);
    return i < 0 ? '' : `<button class="chip" data-go="${i}"><b>${LEVELS[i].title}</b><span>${what}</span></button>`;
  }).join('');
}
function judgeBar() {
  if (!save.unlockAll) return `<div class="judgebar">
      <div><b>Jam judge, or short on time?</b> The career opens up job by job. Skip the climb and open every job, machine and gear upgrade now.</div>
      <button class="btn" id="unlockAll">🔓 Unlock everything</button></div>`;
  const chips = jumpChips(HIGHLIGHTS);
  return `<div class="judgebar open">
      <div><b>Everything's unlocked.</b> Jump to the highlights, or play any job below. <a href="#" id="relockAll">Lock it again</a></div>
      <div class="chips">${chips}</div></div>`;
}

// which menu you're in: the toy box (the game) or the grown-up jobs (the older career mode, put away for now:
// add ?grown to the address to get it back)
let menuMode: 'play' | 'grown' = 'play';
const GROWN = new URLSearchParams(location.search).has('grown');

function playMenu() {
  const done = (l: Level) => !!save.levels[l.id];
  const chapters = CHAPTERS.map(ch => {
    const scenes = LEVELS.map((l, i) => [l, i] as const).filter(([l]) => l.toy && (l.chapter ?? 1) === ch.n);
    if (!scenes.length) return '';
    const open = chapterOpen(ch.n, LEVELS, done, !!save.unlockAll);
    const prev = LEVELS.filter(l => l.toy && (l.chapter ?? 1) === ch.n - 1);
    const need = toOpen(prev) - prev.filter(done).length;
    const cards = scenes.map(([l, i]) => {
      const st = save.levels[l.id]?.stars ?? 0;
      // the very first scene (the coached one) says so until you've cleared it
      const startHere = i === 0 && !save.levels[l.id];
      return `<button class="card ${open ? '' : 'locked'}" data-i="${i}" ${open ? '' : 'disabled'}${startHere ? ' style="border-color:var(--hv);box-shadow:4px 4px 0 var(--hv)"' : ''}>
        <div class="ticons"><span>${l.icon ?? TOY_ICON[l.toy!.kind]}</span><span class="crew">${(l.crew ?? [{ kind: l.machine ?? 'dozer' }]).map(c => CREW_ICON[c.kind]).join('')}</span>${startHere ? '<b class="here">👉 Start here</b>' : ''}</div>
        <div class="t">${open ? '' : '🔒 '}${l.title}</div>
        <div class="d">${l.blurb}</div>
        <div class="s">${l.free ? '🌟 no goal, no clock' : '⭐'.repeat(st) + '☆'.repeat(3 - st)}</div></button>`;
    }).join('');
    return `<div class="tierhead ${open ? '' : 'locked'}"><b>${open ? '' : '🔒 '}Chapter ${ch.n} · ${ch.icon} ${ch.title}</b> — ${open ? ch.blurb : `clear ${need} more in chapter ${ch.n - 1} to open it`}</div>
      <div class="cards">${cards}</div>`;
  }).join('');
  return `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px">
      <div><h1 class="logo">SHIFTER</h1><div class="by">a sandbox full of toy adventures, by theManuelShift · Game Off 2026</div></div>
      <button class="btn ghost" id="bCredits" style="font-size:14px;padding:6px 12px;margin:6px 0 0">🎬 Credits</button>
    </div>
    <p style="margin:6px 0 0">Shape the sandbox with your toy machines, then press <kbd>G</kbd>: <b>Let's see!</b> Your toys play it out, and the sand has to work.</p>
    ${save.unlockAll ? `<div class="judgebar open" style="margin-top:12px"><div><b>Every chapter is open.</b> Jump to the developer's picks, or play any scene below. <a href="#" id="relockAll">Lock them again</a></div>
      <div class="chips">${jumpChips(TOY_HIGHLIGHTS)}</div></div>`
      : `<div class="judgebar" style="margin-top:12px"><div><b>Jam judge, or short on time?</b> Chapters open as you clear the one before. Skip ahead and open them all now.</div>
      <button class="btn" id="unlockAll">🔓 Open every chapter</button></div>`}
    ${chapters}
    ${shelfHtml()}
    ${GROWN ? `<div class="judgebar" style="margin-top:18px"><div><b>When I grow up…</b> The real machines: jobs for the neighbours, apprentice work on a building site, and the floods.</div>
      <button class="btn" id="bGrown">🏗 Grown-up jobs ▶</button></div>` : ''}
    ${guideHtml()}
    <h3>Controls</h3>
    <div class="controls">
      <div><kbd>W</kbd><kbd>S</kbd> forward/back · <kbd>A</kbd><kbd>D</kbd> turn — or left stick · <kbd>Space</kbd>/<kbd>LMB</kbd> cut or scoop · <kbd>Shift</kbd>/<kbd>RMB</kbd> lift or dump</div>
      <div><kbd>G</kbd> / L3 — <b>Let's see!</b> (again to stop) · <kbd>Q</kbd> <kbd>E</kbd> shift gear · <kbd>Tab</kbd> switch machine · <kbd>F</kbd> plant a popsicle stick</div>
      <div><kbd>Z</kbd> <kbd>X</kbd> rotate the camera · <kbd>C</kbd> kid's-eye view · <kbd>R</kbd> restart · <kbd>Esc</kbd> pause · <kbd>M</kbd> music</div>
    </div>`;
}

function openMenu() {
  newScreen();
  state = 'menu';
  toastQ.length = 0;   // tips and pages still queued from the job are in the guidebook now
  $('result').classList.remove('show');
  $('brief').classList.remove('show');
  $('pause').classList.remove('show');
  // the toy box menu plays your record (back on Sandbox Shuffle if it's been locked again); the grown-up menu leaves the music be
  musicRecord(myRecord(save));
  if (menuMode === 'play') musicTier('box');
  const card = (l: Level, i: number) => {
    const locked = !save.unlockAll && save.xp < l.needXp;
    const s = save.levels[l.id]?.stars ?? 0;
    const crewIcons = (l.crew ?? [{ kind: l.machine ?? 'dozer' }]).map(c => ({ dozer: '🚜', excavator: '🦾', truck: '🚚', wagon: '🛒', skid: '🚧' })[c.kind]).join('');
    return `<button class="card ${locked ? 'locked' : ''}" data-i="${i}" ${locked ? 'disabled' : ''}>
      <div class="tier">${l.boss ? '<b style="color:#e0402a">⚠ BOSS</b>' : `job ${LEVELS.filter(x => (x.stage ?? 'play') === (l.stage ?? 'play') && !x.boss).indexOf(l) + 1}`} · ${crewIcons}${l.rocks ? ' 🪨' : ''}${l.sticks ? ' 🪵' : ''}</div>
      <div class="t">${locked ? '🔒 ' : ''}${l.title}</div>
      <div class="d">${locked ? `Needs ${l.needXp} veterancy` : l.blurb}</div>
      <div class="s">${'⭐'.repeat(s)}${'☆'.repeat(3 - s)}</div></button>`;
  };
  // jobs grouped by career stage: playing in the sandbox, chores for pocket money, neighbourhood jobs, apprentice, operator
  const cards = STAGES.map(st => {
    const jobs = LEVELS.map((l, i) => [l, i] as const).filter(([l]) => !l.toy && (l.stage ?? 'play') === st.id);
    if (!jobs.length) return '';
    const open = save.unlockAll || save.xp >= Math.min(...jobs.map(([l]) => l.needXp));
    return `<div class="tierhead ${open ? '' : 'locked'}"><b>${open ? '' : '🔒 '}${st.title}</b> · ${st.tier}${st.money ? ` · paid in ${st.money.toLowerCase()}` : ''} — ${st.blurb}</div>
      <div class="cards">${jobs.map(([l, i]) => card(l, i)).join('')}</div>`;
  }).join('');
  const cash = save.cash ?? 0, owned = save.upgrades ?? [];
  const shop = UPGRADES.map(u => {
    const st = stageOf(u.stage), have = owned.includes(u.id), open = save.unlockAll || save.xp >= st.needXp;
    return `<button class="card ${have || !open ? 'locked' : ''}" data-buy="${u.id}" ${have || !open || cash < u.price ? 'disabled' : ''}>
      <div class="t">${u.icon} ${u.name}</div>
      <div class="d">${open ? u.desc : `🔒 Unlocks at ${st.title}`}</div>
      <div class="s">${have ? '✅ fitted' : fmtMoney(u.price) + (open && cash < u.price ? ' · save up' : '')}</div></button>`;
  }).join('');
  const machineLocked = (need: number) => !save.unlockAll && save.xp < need;
  const machines = MACHINES.map(mc => `<div class="card ${machineLocked(mc.need) || mc.note.includes('soon') ? 'locked' : ''}" style="cursor:default">
      <div class="t">${mc.icon} ${mc.name}</div><div class="d">${machineLocked(mc.need) ? `🔒 ${mc.need} veterancy · ` : ''}${mc.note}</div></div>`).join('');
  const patches = Object.entries(PATCHES).map(([id, p]) =>
    `<span class="patch ${save.patches.includes(id) ? '' : 'off'}" title="${p.desc}">${p.icon} ${p.name}</span>`).join('');
  $('menuPanel').innerHTML = menuMode === 'play' ? playMenu() : `
    <p style="margin:0 0 8px"><button class="btn" id="bPlaytime" style="font-size:14px;padding:6px 12px">◀ Back to the toy box</button></p>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px">
      <div><h1 class="logo">GROWN-UP JOBS</h1><div class="by">when I grow up… the real machines, the career, the floods</div></div>
      <div><div class="xp">VETERANCY ${save.xp}</div>${save.cash ? `<div class="xp" style="background:#2f7d32;color:#fff;margin-top:6px">BANK ${fmtMoney(save.cash)}</div>` : ''}</div>
    </div>
    ${judgeBar()}
    <h3>Jobs</h3>${cards}
    <h3>Garage</h3><div class="cards">${machines}</div>
    <h3>Gear shop</h3><div class="cards">${shop}</div>
    <h3>Hi-Vis Patches</h3><div class="patches">${patches}</div>
    ${guideHtml()}
    <h3>Controls</h3>
    <div class="controls">
      <div><kbd>W</kbd><kbd>S</kbd> forward/back · <kbd>A</kbd><kbd>D</kbd> turn — or left stick (screen relative)</div>
      <div><b>Dozer:</b> <kbd>Space</kbd>/<kbd>LMB</kbd>/RT cut · <kbd>Shift</kbd>/<kbd>RMB</kbd>/LT lift · nothing = grade flat</div>
      <div><b>Excavator:</b> aim with mouse / right stick · <kbd>LMB</kbd>/RT scoop · <kbd>RMB</kbd>/LT dump</div>
      <div><kbd>Q</kbd> <kbd>E</kbd> / LB RB — shift: work in 1st, travel in 3rd. 3rd stalls &amp; digs weak!</div>
      <div><b>Skid steer:</b> <kbd>Space</kbd>/<kbd>LMB</kbd>/RT bucket down (push &amp; scoop) · <kbd>Shift</kbd>/<kbd>RMB</kbd>/LT lift, keep holding to dump</div>
      <div><b>Dump truck:</b> <kbd>Shift</kbd>/<kbd>RMB</kbd>/LT tip the bed · <kbd>Space</kbd>/RT honk · <kbd>Tab</kbd>/View switch machine</div>
      <div><kbd>Z</kbd> <kbd>X</kbd> / middle-drag / d-pad ◀▶ — rotate the camera</div>
      <div><kbd>C</kbd> / R3 — cab view: kid's-eye for toys, operator's seat for real machines</div>
      <div>In cab view: hold <kbd>V</kbd> or the middle button and move the mouse to look around · <kbd>Z</kbd> <kbd>X</kbd> glance left / right (right stick on a pad)</div>
      <div><kbd>F</kbd> / X — popsicle sticks: plant retaining walls (Q/E rotate, click to plant or pick up)</div>
      <div><kbd>R</kbd> / Y — restart · <kbd>Esc</kbd> — menu · wheel — zoom · <kbd>P</kbd> — graphics quality</div>
      <div><kbd>M</kbd> / d-pad ▲ — music on/off</div>
    </div>`;
  document.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach(b => b.onclick = () => {
    const u = UPGRADES.find(x => x.id === b.dataset.buy)!;
    if ((save.cash ?? 0) < u.price || (save.upgrades ?? []).includes(u.id)) return;
    save.cash = (save.cash ?? 0) - u.price; save.upgrades = [...(save.upgrades ?? []), u.id];
    applyUpgrades(save.upgrades, upgrades); store(save);
    sfx.place(); toast(`${u.icon} ${u.name} fitted!`);
    openMenu();
  });
  document.getElementById('bGrown')?.addEventListener('click', () => { menuMode = 'grown'; openMenu(); $('menuPanel').scrollTop = 0; });
  document.getElementById('bPlaytime')?.addEventListener('click', () => { menuMode = 'play'; openMenu(); $('menuPanel').scrollTop = 0; });
  document.getElementById('bCredits')?.addEventListener('click', () => rollCredits());
  document.getElementById('unlockAll')?.addEventListener('click', e => { e.preventDefault(); save.unlockAll = true; store(save); openMenu(); sayOr('tada', { prio: 6 }, sfx.place); });
  document.getElementById('relockAll')?.addEventListener('click', e => { e.preventDefault(); save.unlockAll = false; store(save); openMenu(); });
  document.querySelectorAll<HTMLButtonElement>('#menuPanel [data-car], #menuPanel [data-rec]').forEach(b => {
    b.onclick = () => {
      if (b.dataset.rec) pickRecord(b.dataset.rec); else { save.car = b.dataset.car; store(save); }
      const y = $('menuPanel').scrollTop; openMenu(); $('menuPanel').scrollTop = y;
    };
  });
  document.querySelectorAll<HTMLButtonElement>('#menuPanel [data-go]').forEach(b => {
    b.onclick = () => { ensureAudio(); startLevel(LEVELS[+b.dataset.go!], true); };
  });
  $('menu').classList.add('show');
  document.querySelectorAll<HTMLButtonElement>('#menuPanel .card[data-i]').forEach(b => {
    b.onclick = () => { ensureAudio(); startLevel(LEVELS[+b.dataset.i!], true); };
  });
}

// ---------- juice ----------
const exhaustT = new Map<Tracked, number>();
let tipSoundAt = 0, loadSoundAt = 0, bladeMoved = 0;
function juice(dt: number) {
  for (const mc of crew) juiceFor(mc, dt);
}
function juiceFor(m: Tracked, dt: number) {
  for (const e of m.fx) {
    if (e.type === 'cut' || e.type === 'dig' || e.type === 'dump' || e.type === 'tip') bladeMoved += Math.abs(e.a) * (e.type === 'cut' ? 1 : 400);
    if (e.type === 'cut') {
      if (Math.random() < e.a * 25) fx.clods(e.x, e.y, e.z, 1, e.dx, e.dz, 0.9);
      if (Math.random() < e.a * 12) fx.dust(e.x, e.y, e.z, 1, 0.5);
    } else if (e.type === 'shift') {
      if (e.a > 0) fx.smoke(e.x, e.y, e.z, 1, 3); else fx.smoke(e.x, e.y, e.z, 0, 1);
      shake = Math.max(shake, 0.02); rumble(0.15, 0.3, 80);
    } else if (e.type === 'stall') {
      fx.smoke(e.x, e.y, e.z, 1, 9);
      sfx.stall(); shake = Math.max(shake, 0.14); rumble(1, 0.6, 450);
      peopleEvent('stall');
    } else if (e.type === 'dig') {
      if (Math.random() < e.a * 2500) fx.clods(e.x, e.y + 0.05, e.z, 1, 0, 0, 0.3);
      if (Math.random() < e.a * 1200) fx.dust(e.x, e.y, e.z, 1, 0.4);
    } else if (e.type === 'dump') {
      // into a hauler: the cart's steel tub rings, a truck bed thuds
      if (e.a < 0 && time > loadSoundAt) { sfx.load(crew.includes(wagon) && !crew.includes(truck)); loadSoundAt = time + 0.45; }
      if (Math.random() < 0.7) fx.spawn({ x: e.x + (Math.random() - 0.5) * 0.15, y: e.y - 0.1, z: e.z + (Math.random() - 0.5) * 0.15,
        vx: (Math.random() - 0.5) * 0.3, vy: -0.4, vz: (Math.random() - 0.5) * 0.3, size: 0.03 + Math.random() * 0.03,
        life: 1.2, gravity: 5, drag: 0.2, grow: 0, ground: true, color: 0xd9b57a });
      if (Math.random() < 0.15) { const gy = terrain.heightAt(e.x, e.z); fx.dust(e.x, gy, e.z, 2, 0.6); sfx.plop(0.15); }
    } else if (e.type === 'tip') {
      fx.clods(e.x, e.y, e.z, 1, -e.dx, -e.dz, 0.5);
      if (time > tipSoundAt) { sfx.tip(); tipSoundAt = time + 1.2; }
      if (Math.random() < 0.25) { const gy = terrain.heightAt(e.x, e.z); fx.dust(e.x, gy, e.z, 2, 0.7); sfx.plop(0.2); }
    } else if (e.type === 'roll') {
      if (theme.id !== 'Sandbox' || !kidFx('crash')) { rockHit(0.6); sfx.clunk(); }
      fx.dust(e.x, e.y, e.z, 14, 1.4); shake = Math.max(shake, 0.22); rumble(1, 0.8, 500);
    } else if (e.type === 'horn') {
      sfx.horn();
    }
  }
  m.fx.length = 0;

  // exhaust: steady puffs that thicken with revs and load
  const load = m === dozer ? dozer.load : 0;
  const et = (exhaustT.get(m) ?? 0) + dt * (1.5 + m.rpm * 9 + load * 5);
  exhaustT.set(m, et > 1 ? 0 : et);
  if (et > 1 && m.exhaust) { const p = m.stackWorld(); fx.smoke(p.x, p.y, p.z, load > 1 ? 0.6 : 0); }

  // tracks: kick up a little dust and stamp tread marks into the sand
  const sp = Math.abs(m.v);
  if (sp > 0.02) {
    const s = Math.sin(m.heading), c = Math.cos(m.heading);
    const wheeled = m === truck || m === wagon || m === skid;
    const lanes = m === truck ? [0.36, -0.36] : m === wagon || m === skid ? [0.3, -0.3] : [0.27, -0.27];
    const spots = m === truck ? [0.5, -0.28, -0.58] : m === wagon ? [0.28, -0.3] : m === skid ? [0.2, -0.22] : [-0.42, -0.21, 0, 0.21, 0.42];
    for (const l of lanes) {
      for (const f of spots) for (const dl of wheeled ? [0] : [-0.06, 0.06]) {
        const x = m.pos.x + s * f + c * (l + dl), z = m.pos.y + c * f - s * (l + dl);
        const i = Math.round(terrain.gi(x)), j = Math.round(terrain.gi(z));
        if (terrain.inBounds(i, j)) { const k = terrain.idx(i, j); marks[k] = Math.min(1, marks[k] + dt * 6); }
      }
      if (Math.random() < sp * dt * 9) {
        const f = m.v > 0 ? -0.5 : 0.5;
        const x = m.pos.x + s * f + c * l, z = m.pos.y + c * f - s * l;
        fx.dust(x, terrain.heightAt(x, z), z, 1, 0.25, 0xe8d4a6, 0.035);
      }
    }
  }
  if (load > 1 && Math.random() < dt * 4) rumble(0.25, 0.1, 100);
}

/** stones: thuds, cracks and dust by impact energy; a rock that runs into a machine hurts it */
function rockFx() {
  for (const e of rocks.events) {
    rockHit(e.energy);
    const big = Math.min(1, e.energy * 4);
    if (e.energy > 0.01) {
      fx.dust(e.x, e.y, e.z, 2 + Math.floor(big * 6), 0.5 + big, undefined, 0.05 + big * 0.05);
      shake = Math.max(shake, Math.min(0.2, e.energy * 0.6));
      rumble(Math.min(1, e.energy * 3), 0.3, 120 + big * 200);
    }
    if (e.kind === 'rock' && e.energy > 0.05) fx.clods(e.x, e.y + 0.1, e.z, 3, 0, 0, 0.8);
    if (water.mesh.visible && water.depthAt(e.x, e.z) > 0.02 && e.energy > 0.005) {
      fx.splash(e.x, terrain.heightAt(e.x, e.z) + water.depthAt(e.x, e.z), e.z, 6 + Math.floor(Math.min(1, e.energy * 5) * 14), 0, 0, 1 + Math.min(1, e.energy * 3));
      splash(Math.min(1, e.energy * 4));
    }
    if (e.kind === 'machine') rockStrike(e.energy);
  }
  rocks.events.length = 0;
}
let hurt = 0;
function rockStrike(energy: number) {
  // the job-site rule: getting hit by a rolling boulder is how you get hurt
  hurt += energy;
  shake = Math.max(shake, 0.25);
  if (theme.id === 'Job Site' && energy > 0.15) crash('A boulder rolled into your machine.');
}

function bossTick(dt: number) {
  const b = level!.boss!;
  bossT -= dt;
  if (bossPhase === 'warn') {
    $('bossClock').innerHTML = `💧 Water in <b>${fmt(Math.max(0, bossT))}</b>`;
    if (bossT < 3.5 && Math.floor(bossT) !== Math.floor(bossT + dt)) sfx.horn();
    if (bossT <= 0) {
      bossPhase = 'flood'; bossT = b.hold; water.active = true;
      showMsg('HERE IT COMES!', 2); shake = Math.max(shake, 0.12); rumble(0.6, 0.6, 400); peopleEvent('bump');
    }
    return;
  }
  // the levee giving way: a warning first, then the ground goes
  const sl = water.nextSlump();
  if (sl) {
    const t0 = water.time, t1 = t0 + dt;
    if (t0 < sl.at - 8 && t1 >= sl.at - 8) { showMsg('THE LEVEE IS CRACKING!', 3); rumble(0.4, 0.3, 600); shake = Math.max(shake, 0.06); }
    if (t0 < sl.at && t1 >= sl.at) { showMsg('LEVEE COLLAPSE!', 2.5); shake = Math.max(shake, 0.22); rumble(1, 0.8, 900); peopleEvent('wreck'); sfx.stall(); }
    if (t1 >= sl.at - 8 && t1 < sl.at + sl.dur) {
      // dust and spray off the failing bank
      const x = sl.x0 + Math.random() * (sl.x1 - sl.x0), z = sl.z0 + Math.random() * (sl.z1 - sl.z0);
      if (Math.random() < dt * (t1 < sl.at ? 3 : 12)) fx.dust(x, terrain.heightAt(x, z), z, t1 < sl.at ? 2 : 4, 0.8);
    }
  }
  water.step(dt);
  const failed = meter!.update(dt, water);
  b.protect.forEach((_, i) => {
    const lv = Math.min(1, meter!.levels[i]), bar = $('bb' + i) as HTMLElement;
    bar.style.width = Math.round((1 - lv) * 100) + '%';
    bar.style.background = lv < 0.33 ? '#47c4ff' : lv < 0.66 ? '#f0b040' : '#ff5a3d';
    const sp = $('bp' + i) as HTMLElement;
    sp.textContent = meter!.shares[i] < 0.03 ? '· dry' : lv < 0.5 ? '· getting wet!' : '· FLOODING!';
    sp.style.color = meter!.shares[i] < 0.03 ? '#2a7fd0' : lv < 0.5 ? '#d08a00' : '#e0402a';
  });
  worstWet = meter!.worst;
  $('bossClock').innerHTML = `🌊 Hold for <b>${fmt(Math.max(0, bossT))}</b>`;
  if (failed) flooded();
  else if (bossT <= 0) win();
}

function flooded() {
  if (!level || state !== 'play') return;
  state = 'result';
  sfx.stall(); peopleEvent('wreck');
  $('resultPanel').innerHTML = `
    <div class="logo" style="font-size:44px">FLOODED!</div>
    <p>The water got through. It finds the lowest way past, and water pouring over a sand wall cuts straight through it (watch for muddy water). Bank your walls higher than the flood, close the gaps at the ends, and give it somewhere easier to go: a channel to the drain.</p>
    <p><button class="btn" id="bRetry">Retry</button><button class="btn" id="bMenu">Menu</button></p>`;
  $('result').classList.add('show');
  $('bRetry').onclick = () => startLevel(level!);
  $('bMenu').onclick = openMenu;
}

/** rain, spray, splashes and water sounds; also dims the light while it pours */
let stormLvl = 0;
function waterFx(dt: number) {
  const b = level?.boss, flooding = !!b && water.mesh.visible;
  // rain: drizzles in over the last 15s of the warning, pours during the flood, eases off after
  const rainy = !!b?.flood.sources.some(s => s.kind === 'rain');
  const want = !rainy ? 0 : state === 'play' || state === 'pause' ? (bossPhase === 'flood' ? 1 : bossT < 15 ? 0.6 * (1 - bossT / 15) : 0) : state === 'result' ? 0.25 : 0;
  stormLvl += (want - stormLvl) * Math.min(1, dt * 0.5);
  rain.intensity = stormLvl;
  rain.update(dt, camTarget.x, camTarget.y, camTarget.z,
    (x, z) => terrain.heightAt(x, z) + water.depthAt(x, z), (x, z) => water.depthAt(x, z) > 0.006);
  const s = stormLvl;
  sun.intensity = lightBase.sun * (1 - 0.6 * s);
  hemiLight.intensity = lightBase.hemi * (1 - 0.25 * s);
  scene.environmentIntensity = lightBase.env * (1 - 0.35 * s);
  look.post.grade.exposure = lightBase.exposure * (1 - 0.12 * s);
  look.post.grade.saturation = lightBase.sat * (1 - 0.25 * s);
  (scene.fog as THREE.Fog).color.copy(lightBase.fog).lerp(STORM_GREY, 0.55 * s);
  (scene.background as THREE.Color).copy(lightBase.bg).lerp(STORM_GREY, 0.55 * s);

  let wade = 0;
  if (flooding && water.active) {
    // machines ploughing through water: spray off the tracks and a bow wave
    for (const c of crew) {
      const d = c.wading, sp = Math.abs(c.v);
      if (d < 0.012 || sp < 0.03) continue;
      const amt = Math.min(1, sp * 1.6) * Math.min(1, d / 0.08);
      wade = Math.max(wade, amt);
      if (Math.random() > dt * 40 * amt) continue;
      const fx0 = Math.sin(c.heading), fz0 = Math.cos(c.heading), dir = Math.sign(c.v);
      const y = c.groundY + d;
      for (const side of [-1, 1]) {
        const x = c.pos.x + fx0 * 0.42 * dir + fz0 * 0.3 * side, z = c.pos.y + fz0 * 0.42 * dir - fx0 * 0.3 * side;
        fx.splash(x, y, z, 1 + Math.floor(amt * 3), fz0 * side * 0.6 + fx0 * dir * 0.5, -fx0 * side * 0.6 + fz0 * dir * 0.5, 0.6 + amt * 0.6);
      }
    }
    // hoses spray an arc of water
    for (const j of hoseJets) {
      for (let k = 0; k < 4; k++) fx.spawn({ x: j.x, y: j.y, z: j.z,
        vx: j.dx * (1.8 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.3, vy: 1.3 + Math.random() * 0.4, vz: j.dz * (1.8 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.3,
        size: 0.016 + Math.random() * 0.014, life: 1, gravity: 7, drag: 0.2, grow: 0, ground: true, color: Math.random() < 0.5 ? 0xe2f3ff : 0xa9d6f2 });
    }
    // runoff and the river front: a little white water where it pours in
    const src = water.sourceCells();
    if (src.length) for (let k = 0; k < 2; k++) if (Math.random() < dt * 25) {
      const c = src[Math.floor(Math.random() * src.length)], i = c % GRID, j = (c / GRID) | 0, x = terrain.wx(i), z = terrain.wz(j);
      fx.splash(x, terrain.h[c] + water.w[c], z, 2, 0, 0, 0.6, 0.018);
    }
  }
  // sand dumped or pushed into the water
  for (const k of wetSplash) {
    const i = k % GRID, j = (k / GRID) | 0, x = terrain.wx(i), z = terrain.wz(j);
    fx.splash(x, terrain.h[k] + water.w[k], z, 4, 0, 0, 0.9);
    splash(0.2 + Math.random() * 0.25);   // (always the little "plish": a slump isn't a KER-SPLOOSH)
  }
  wetSplash.length = 0;
  const flow = flooding && water.active ? 1 : 0;
  waterSound(rain.intensity, wade, flow, state === 'play' && focused || state === 'result');
}

// ---------- main loop ----------
const camFwd = new THREE.Vector2(-1, -1).normalize();
const camRight = new THREE.Vector2(-camFwd.y, camFwd.x);
let camYaw = 0, camYawTarget = 0;   // orbit around the machine; 0 = the default south-east view
const cam = { fwd: camFwd, right: camRight };
const gearEls = Array.from($('gearbox').children) as HTMLElement[];
let last = performance.now();
let lastGear = 0, wasBlocked = false, resultSpin = 0, sandRate = 0, wasLeaning = false, tipSayAt = 0, musicWas = musicOn();
let camMode: 'iso' | 'fpv' = 'iso', fpvLive = false;
const fpvPos = new THREE.Vector3(), fpvLook = new THREE.Vector3(), fpvCam = new THREE.Vector3(), fpvAt = new THREE.Vector3();

// idle menu backdrop
startLevel(LEVELS[0]); state = 'menu'; openMenu();

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.033, (now - last) / 1000), realDt = Math.min(0.25, (now - last) / 1000);
  last = now;
  const inp = poll();
  if (inp.moveX || inp.moveY || inp.cut) ensureAudio();

  if (document.body.dataset.state !== state) document.body.dataset.state = state;   // the CSS shows the HUD by state
  if (state === 'play' && level) {
    if (inp.pause) pauseJob();
    else if (inp.reset && level.free && clearArm <= 0) { clearArm = 2.5; showMsg('CLEAR THE SANDBOX?<small>Press R again to flatten everything and start over</small>', 2.5); say('hmm', { prio: 6 }); }
    else if (inp.reset) { if (level.free) { clearSandbox(); skipFreeSave = true; } resets++; startLevel(level); }
    else if (!focused && !usingPad && !pilot) {
      // lost focus: hold everything (timer included) until they click back in
      showMsg('PAUSED<small>Click the game to keep digging</small>', 0.2);
    }
    else {
      time += dt;
      if (clearArm > 0) clearArm -= dt;
      if (level.free && (freeSaveT += dt) > 15) { freeSaveT = 0; saveFree(); }
      if (inp.view) { camMode = camMode === 'iso' ? 'fpv' : 'iso'; uiClick(); }
      if (inp.orbit && camMode !== 'fpv') camYawTarget += inp.orbit;
      // the bot at the controls: any driving input from you takes over, otherwise it drives
      if (pilot && (inp.moveX || inp.moveY || inp.throttle || inp.turn || inp.cut || inp.raise || inp.gearUp || inp.gearDown || inp.swap || inp.build)) stopPilot('YOU HAVE CONTROL');
      const pf = pilot?.step(dt);
      if (pilot && !pf) {
        // a toy scene: the bot's built it, so it presses G and you both watch
        if (toy) { pilot = null; botBanner(); startTest(); } else stopPilot("THE BOT'S PLAN IS DONE");
      }
      if (pf) Object.assign(inp, { moveX: pf.moveX, moveY: pf.moveY, tank: pf.tank, throttle: pf.throttle, turn: pf.turn, cut: pf.cut, raise: pf.raise,
        gearUp: pf.gearUp, gearDown: pf.gearDown, swap: false, build: false });
      if (pilot) botBanner();
      if (camMode === 'fpv' && !inp.tank) {
        // in the seat, screen-relative steering makes no sense: stick up/down = throttle, left/right = turn
        inp.tank = true; inp.throttle = inp.moveY; inp.turn = -inp.moveX;
      }
      if (inp.swap && crew.length > 1) {
        m = crew[(crew.indexOf(m) + 1) % crew.length];
        lastGear = m.gear; sfx.shift(); crewHud();
        sticks.building = false; sticksHud();
      }
      // build mode: Q/E (LB/RB) rotate the ghost stick instead of shifting; click/RT plants; RMB/LT cancels
      const tk = toy?.track;
      if (level.free) {
        // Free Play: F steps through the tools (track, sticks, toys, and back to driving)
        if (freeTool === 'track' && !tk?.building) freeTool = 'off';
        if (freeTool === 'sticks' && !sticks.building) freeTool = 'off';
        if (inp.build && !testing) { setFreeTool(({ off: 'track', track: 'sticks', sticks: 'toys', toys: 'off' } as const)[freeTool]); uiClick(); }
      }
      else if (inp.build && tk) { if (!testing) { tk.building = !tk.building; sticksHud(); uiClick(); } }
      else if (inp.build && sticks.left + sticks.placed.length > 0) { sticks.building = !sticks.building; sticksHud(); uiClick(); }
      const cutEdge = inp.cut && !prevCut, raiseEdge = inp.raise && !prevRaise;
      prevCut = inp.cut; prevRaise = inp.raise;
      if (tk?.building) {
        // laying track: Q/E (LB/RB) pick the piece, Space/click (RT) lays it on the end, Shift/right-click (LT) takes the last one back
        if (inp.gearUp) { tk.cycle(1); uiClick(); sticksHud(); }
        if (inp.gearDown) { tk.cycle(-1); uiClick(); sticksHud(); }
        if (cutEdge) {
          if (tk.lay()) { sfx.place(); shake = Math.max(shake, 0.04); rumble(0.4, 0.2, 100); if (tk.closed) { toast("🏁 The track's joined up! Press G to race it", 3.5); tk.building = false; say('tada', { prio: 6 }); } }
          else { sayOr('nope', { prio: 6 }, sfx.clunk); showMsg(`<small>${tk.says}</small>`, 1.6); }
          sticksHud();
        }
        if (raiseEdge) { if (tk.takeBack()) sfx.plop(0.5); else showMsg(`<small>${tk.says}</small>`, 1.2); sticksHud(); }
        inp.gearUp = inp.gearDown = false; inp.cut = inp.raise = false;
      }
      if (sticks.building) {
        if (inp.gearUp) sticks.ang += Math.PI / 8;
        if (inp.gearDown) sticks.ang -= Math.PI / 8;
        inp.gearUp = inp.gearDown = false;
        if (raiseEdge) { sticks.building = false; sticksHud(); }
        inp.cut = inp.raise = false;
      }
      const toyDrop = placer.active && cutEdge, toyLift = placer.active && raiseEdge;
      if (placer.active) {
        // setting out toys: Q/E (LB/RB) pick one off the shelf, click (RT) puts it down, right-click (LT) picks one up
        if (inp.gearUp) { placer.cycle(1); uiClick(); sticksHud(); }
        if (inp.gearDown) { placer.cycle(-1); uiClick(); sticksHud(); }
        inp.gearUp = inp.gearDown = false; inp.cut = inp.raise = false;
      }
      // aim: mouse ray onto the sand, or right stick around the machine (held still while a toy runs, so the
      // digger's arm doesn't chase the camera over the toy)
      if ((m === excavator || sticks.building || placer.active) && !pilot && !testing) {
        if (usingPad) {
          const mag = Math.hypot(inp.aimX, inp.aimY);
          if (mag > 0.2) {
            const wx = camRight.x * inp.aimX + camFwd.x * inp.aimY, wz = camRight.y * inp.aimX + camFwd.y * inp.aimY;
            const r = 0.6 + Math.min(1, mag) * 1.3;
            aimOffset.set(wx / mag * r, wz / mag * r);
          }
          aim.set(m.pos.x + aimOffset.x, 0, m.pos.y + aimOffset.y);
        } else if (!inp.look.held && mouseGround(inp.mouse.x, inp.mouse.y, aim)) {
          aimOffset.set(aim.x - m.pos.x, aim.z - m.pos.y);
        }
        aim.y = surfaceAt(aim.x, aim.z);
      } else if (pilot) aim.y = surfaceAt(aim.x, aim.z);
      sticks.aimAt(aim.x, aim.z, aim.y, m.pos.x, m.pos.y);
      if (placer.active) {
        placer.ang = Math.atan2(camera.position.x - aim.x, camera.position.z - aim.z);   // toys face you
        placer.aimAt(aim.x, aim.z);
        if (toyDrop) { if (placer.drop(aim.x, aim.z)) { sfx.place(); fx.dust(aim.x, aim.y, aim.z, 5, 0.5); } else sayOr('nope', { prio: 6 }, sfx.clunk); }
        if (toyLift) { if (placer.lift(aim.x, aim.z)) sfx.plop(0.5); else sayOr('nope', { prio: 6 }, sfx.clunk); }
      }
      // (a stick can't go down across the race track)
      const onTrack = sticks.building && cutEdge && sticks.mode === 'place' && !!toy?.track && [-0.6, -0.3, 0, 0.3, 0.6].some(u => toy!.track!.near(aim.x + Math.sin(sticks.ang) * u, aim.z + Math.cos(sticks.ang) * u, 0.35));
      if (onTrack) { sayOr('nope', { prio: 6 }, sfx.clunk); showMsg("<small>That's on the race track</small>", 1.2); }
      if (sticks.building && cutEdge && !onTrack) {
        const ev = sticks.act();
        if (ev) rules.rebase(ev.x, ev.z);
        if (ev?.type === 'place') {
          sfx.place(); shake = Math.max(shake, 0.06); rumble(0.6, 0.3, 150);
          setTimeout(() => {
            for (const s of [-0.5, -0.25, 0, 0.25, 0.5]) {
              const x = ev.x + Math.sin(sticks.ang) * s, z = ev.z + Math.cos(sticks.ang) * s;
              fx.dust(x, terrain.heightAt(x, z), z, 3, 0.7);
            }
          }, 200);
          if (!sticks.left) sticks.building = false;
        } else if (ev?.type === 'pickup') sfx.plop(0.5);
        else sayOr('nope', { prio: 6 }, sfx.clunk);
        sticksHud();
      }
      if (toy && !pilot) {
        // (a toy you drive takes the driving keys during the run, so only G stops it)
        const driving = !toy.driven && (inp.throttle || inp.turn || inp.moveX || inp.moveY || inp.cut || inp.raise);
        if (!testing && (inp.test || wantTest)) startTest();
        // G again (or the button, or just getting back to work) picks the marble up and ends the run early
        else if (testing && testEnd <= 0 && (inp.test || wantTest || driving)) pickUpToy();
      }
      wantTest = false;
      if (testing && toy?.control) toy.control(inp.throttle > 0.3 || inp.moveY > 0.3 || inp.cut, inp.throttle < -0.3 || inp.moveY < -0.3 || inp.raise);
      if (testing) { inp.moveX = inp.moveY = inp.throttle = inp.turn = 0; inp.cut = inp.raise = inp.gearUp = inp.gearDown = false; inp.tank = true; }
      for (const mc of crew) if (mc !== m) mc.update(dt, IDLE, cam, swamped, null);
      m.update(dt, inp, cam, swamped, m === excavator ? aim : null);
      if (toy) toyTick(dt);
      if (m.gear !== lastGear) { sfx.shift(); lastGear = m.gear; }
      if (m.blocked && !wasBlocked) { sfx.clunk(); shake = Math.max(shake, 0.05); rumble(0.5, 0.2, 120); }
      wasBlocked = m.blocked;
      juice(dt);
      let moved = 0;
      rocks.update(dt);
      rockFx();
      rollovers();
      if (crew.includes(dozer)) dozer.markBlade(terrain.block); else terrain.block.fill(0);
      for (let i = 0; i < 3; i++) moved += terrain.relax();
      // sand you can hear: slumping plus whatever the blades and buckets are moving, per second
      sandRate = (moved + bladeMoved) / Math.max(dt, 1e-3) + (testing ? toyRoll : 0);
      bladeMoved = 0;
      measureGoals();
      if (!pilot) coachTick(dt, inp); else coachDraw();   // (the bot at the controls doesn't need tips)
      guideTick(dt, inp);
      const broke = rules.update(crew, rocks.list);
      rules.hud();

      const br = Math.max(...crew.map(c => c.buriedRatio));
      if (br > 0.5) halfBuried = true;
      if (halfBuried && br < 0.05 && award(save, 'dug_out')) { store(save); if (!level.toy) { toast(`${PATCHES.dug_out.icon} Patch: ${PATCHES.dug_out.name}`); say('ooh', { prio: 6, wait: 2 }); } }
      if (broke) ruleBroken(broke);
      else if (br >= 1) { swamped = true; lose(); }
      else if (level.toy) { /* judged by the toy */ }
      else if (level.boss) bossTick(dt);
      else if (goalProgress.every(p => p >= 0.9) && rules.done) win();
    }
  } else if (state === 'play') { /* no level */ }
  else if (state === 'brief') {
    // Space / Enter / A start the job; Esc backs out to the menu (a pad's Start starts it)
    briefT += dt;
    if (inp.confirm || inp.start) beginJob();
    else if (inp.pause) { if (usingPad) beginJob(); else openMenu(); }
  } else if (state === 'pause') {
    if (inp.pause || inp.confirm) resumeJob();
    else if (inp.reset && level && !level.free) { resets++; startLevel(level); }
  } else if (state === 'credits') {
    // the credits: any key, a click or a pad button skips them (after a moment, so the click that rolled them doesn't)
    if ((creditsSkip || inp.pause || inp.confirm || inp.start || inp.test || inp.reset || inp.build || inp.swap || inp.view) && (credits?.t ?? 1) > 0.15) endCredits();
    creditsSkip = false;
  } else {
    // keep sand alive in the background
    terrain.relax();
    // the result card: Enter / Ⓐ is Next (or Retry: never a new record's "Play it"), Esc / Start the menu, R / Y retry
    if (state === 'result') {
      const btn = (id: string) => document.getElementById(id);
      // (a pad's Start goes on, like it starts a job from its briefing)
      const press = inp.confirm || (inp.pause && usingPad) ? btn('bNext') ?? btn('bRetry') ?? document.querySelector<HTMLElement>('#resultPanel .rbtns .btn, #resultPanel .btn')
        : inp.pause ? btn('bMenu') : inp.reset ? btn('bRetry') : null;
      press?.click();
    }
  }

  // HUD
  const g = m.gears[m.gear];
  gearEls.forEach((el, i) => el.classList.toggle('on', i === m.gear));
  ($('loadBar').firstElementChild as HTMLElement).style.width = Math.min(100, m.meter * 100) + '%';
  ($('buryBar').firstElementChild as HTMLElement).style.width = Math.min(100, Math.max(...crew.map(c => c.buriedRatio)) * 100) + '%';
  $('meterLabel').textContent = m.meterLabel;
  reticle.visible = state === 'play' && m === excavator && !sticks.building;
  sticks.update(dt);
  shelfShow.update(dt);
  placer.update(dt);
  rules.animate(dt);
  if (reticle.visible) {
    reticle.position.set(aim.x, aim.y + 0.03, aim.z);
    (reticle.material as THREE.MeshBasicMaterial).color.set(!excavator.inReach ? 0xff6a3d : excavator.meter >= 0.999 ? 0xf2b417 : 0x47c4ff);
  }
  if (level?.boss) {
    // a boss is judged on how dry you keep things: the clock is the countdown
    const lv = meter ? Math.max(0, ...meter.levels) : 0;
    $('hudTimer').innerHTML = `${fmt(Math.max(0, bossT))}<small>${bossPhase === 'warn' ? 'until the water' : lv < 0.2 ? '⭐⭐⭐ bone dry' : lv < 0.6 ? '⭐⭐☆ soggy' : '⭐☆☆ hanging on'}</small>`;
  } else if (level?.toy && testing && toy?.hud) {
    $('hudTimer').innerHTML = toy.hud;
  } else if (level?.free) {
    $('hudTimer').innerHTML = `FREE PLAY<small>build anything · G races your track</small>`;
  } else if (level?.toy) {
    // a toy scene's stars: it works, built by par, in two tries or fewer (the clock only counts the middle one)
    $('hudTimer').innerHTML = `${fmt(time)}<small>${time <= level.par ? `⭐ for building it by ${fmt(level.par)}` : 'take your time'}</small>`;
  } else if (level) {
    const s3 = level.par * 0.6, s2 = level.par;
    const [st, next] = time <= s3 ? ['⭐⭐⭐', s3] : time <= s2 ? ['⭐⭐☆', s2] : ['⭐☆☆', 0];
    $('hudTimer').innerHTML = `${fmt(time)}<small>${st}${next ? ` until ${fmt(next)}` : ''}</small>`;
  }
  $('hudHint').innerHTML = controlsHint(m, usingPad) + `<br>gear ${g.name}: ${g.desc} · ${usingPad ? 'Start' : 'Esc'} pause`
    + (camMode === 'fpv' && state === 'play' ? (usingPad ? (m === excavator ? '' : ' · right stick look') : ' · hold V / middle-drag: look · Z X glance') : '');
  if (testing && toy?.driven) $('hudHint').innerHTML = usingPad ? 'RACING · RT go · LT brake · L3 stop' : 'RACING · <kbd>W</kbd> go · <kbd>S</kbd> brake · <kbd>G</kbd> stop';
  else if (placer.active) $('hudHint').innerHTML = usingPad
    ? 'TOYS · LB/RB pick a toy · RT put it down · LT pick one up · X next tool'
    : 'TOYS · Q/E pick a toy · click: put it down · right-click: pick one up · F next tool';
  else if (toy?.track?.building) $('hudHint').innerHTML = usingPad
    ? 'LAYING TRACK · LB/RB pick a piece · RT lay it · LT take one back · X done'
    : 'LAYING TRACK · Q/E pick a piece · Space or click: lay it · Shift or right-click: take one back · F done';
  else if (sticks.building) $('hudHint').innerHTML = usingPad
    ? 'BUILDING · R-stick aim · RT plant / pick up · LB/RB rotate · LT or X done'
    : 'BUILDING · mouse aim · LMB plant / pick up · Q/E rotate · RMB or F done';
  // (not during a toy run: the machines are parked, and the toy's own lines go there)
  if (state === 'play' && !testing) {
    if (m.hint.startsWith('STALLED')) showMsg('STALLED!<small>' + m.hint.slice(9) + '</small>', 0.2);
    else if (m.rolled) showMsg(theme.id === 'Sandbox' ? 'OOPS!<small>It tipped over</small>' : 'ROLLED!', 0.2);
    else if (m.tipRisk > 0.85 || m.tipLean > 0.1) showMsg('<small>⚠ Tipping! Ease off the slope / lower the load</small>', 0.2);
    else if (m.buriedRatio > 0.45) showMsg('<small>Sand is coming down on you — move!</small>', 0.2);
    else if (m.hint && msgTimer <= 0.25 && !quietHint(m.hint)) showMsg(`<small>${m.hint}</small>`, 0.2);   // (a tip waits for a longer message to finish)
  }
  // a toy machine leaning too far: "whoa-whoa-whoaaa!", once a lean and not more than every 4 s
  const leaning = state === 'play' && !testing && theme.id === 'Sandbox' && !m.rolled && (m.tipRisk > 0.85 || m.tipLean > 0.1);
  if (leaning && !wasLeaning && now > tipSayAt) { say('tipping', { prio: 6 }); tipSayAt = now + 4000; }
  wasLeaning = leaning;
  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) showMsg(''); }
  if (toastHold > 0) toastHold -= dt;
  if (toastQ.length && toastT <= 0 && !testing && toastHold <= 0) { const t = $('toast'), [txt, dur] = toastQ.shift()!; t.textContent = txt; t.style.opacity = '1'; toastT = dur; }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = '0'; }
  sand(state === 'play' ? sandRate : 0, state === 'play' && focused);
  grind(state === 'play' ? rocks.scrape : 0, state === 'play' && focused);
  setVehicle(m === wagon ? 'wagon' : 'engine');
  engine(m.rpm, m === dozer ? dozer.load : m === skid ? skid.load : 0, state === 'play' && focused, m.v < -0.05);
  // (the credits get the whole record: drums and the working-hard layer)
  if (state === 'credits') musicUpdate('play', 0.7, dt);
  else musicUpdate(state === 'play' && focused ? 'play' : 'menu', Math.max(m === dozer ? dozer.load : m === skid ? skid.load : 0, sandRate / 300), dt);
  if (musicOn() !== musicWas) { musicWas = musicOn(); kidFx('click'); }   // (M, the pad's d-pad up or the HUD button)
  soundTick();

  // camera
  // (only on the job: off it, the pad's d-pad up is the music switch)
  if (state === 'play') zoom = Math.min(1.8, Math.max(0.55, zoom + inp.zoom * 0.08));
  const fpv = state === 'play' && camMode === 'fpv';
  // play: follow the machine. result: slow victory orbit around the job site. menu: wide orbit.
  const atWork = state !== 'menu' && level;
  const focus = atWork ? (testing && toy ? toy.focus.clone() : new THREE.Vector3(m.pos.x, m.groundY, m.pos.y)) : new THREE.Vector3(0, 0, 0);
  const toyResult = state === 'result' && !!level?.toy && !!toy;
  if (toyResult) {
    // a toy scene: the payoff is wherever the toy got to (kept on the sandbox: the bowling ball can roll off the table)
    const tf = toy!.focus, x = clampBox(tf.x), z = clampBox(tf.z), gy = terrain.heightAt(x, z);
    focus.set(x, Math.max(gy - 0.5, Math.min(gy + 1.2, tf.y)), z);
  } else if (state === 'result' && level) {
    // look at the first goal, or for a boss at what you were protecting
    const g0 = level.goals[0] ?? level.boss?.protect[0];
    if (g0) focus.set((g0.x0 + g0.x1) / 2, terrain.heightAt((g0.x0 + g0.x1) / 2, (g0.z0 + g0.z1) / 2), (g0.z0 + g0.z1) / 2).lerp(new THREE.Vector3(m.pos.x, m.groundY, m.pos.y), 0.4);
  }
  const offScale = state === 'result' ? (toyResult ? 0.9 : 0.75) : state === 'brief' ? Math.max(zoom, 1.3) : zoom;
  if (toyResult) {
    // the card covers the bottom of the screen: aim short of the toy so it sits up in the space above the card (the
    // top third, or the middle of the gap if the card's tall). The camera's slowly circling, so "short" turns with it
    const top = $('resultPanel').getBoundingClientRect().top / innerHeight;
    const want = Math.max(0.22, Math.min(1 / 3, top / 2));
    const halfH = 9.75 * offScale * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const shift = (0.5 - want) * 2 * halfH / Math.sin(0.8);
    const back = new THREE.Vector3(1, 0, 1).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), resultSpin);
    focus.x += back.x * shift; focus.z += back.z * shift;
  }
  if (state === 'brief' && tour.length) {
    // the briefing tour: rest on each stop in turn and light up its line on the card
    const at = Math.floor(briefT / TOUR_HOLD) % tour.length, s = tour[at];
    focus.set(s.x, terrain.heightAt(s.x, s.z), s.z);
    if (at !== tourAt) {
      tourAt = at;
      document.querySelectorAll('#briefPanel li[data-line]').forEach(li => li.classList.toggle('on', s.lines.includes((li as HTMLElement).dataset.line!)));
    }
    // the card covers the left of the screen (the bottom on a narrow one): aim off the stop so it sits in the
    // middle of what's left
    const halfH = 9.75 * offScale * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    if (innerWidth > 760) {
      const shift = (($('briefPanel').offsetWidth + 24) / innerWidth) * halfH * camera.aspect;
      focus.x -= camRight.x * shift; focus.z -= camRight.y * shift;
    } else {
      // up the screen is away across the ground, foreshortened by the camera's ~46° look-down
      const shift = (($('briefPanel').offsetHeight + 12) / innerHeight) * halfH / Math.sin(0.8);
      focus.x -= camFwd.x * shift; focus.z -= camFwd.y * shift;
    }
  }
  if (state === 'brief' && tourSnap) { camTarget.copy(focus); tourSnap = false; }
  camTarget.lerp(focus, Math.min(1, dt * (state === 'result' ? 1.5 : state === 'brief' ? 1.8 : 4)));
  const off = atWork ? new THREE.Vector3(4.8, 7.0, 4.8).multiplyScalar(offScale) : new THREE.Vector3(9, 10, 9);
  camYaw += (camYawTarget - camYaw) * Math.min(1, dt * 8);
  if (atWork && state === 'play') off.applyAxisAngle(new THREE.Vector3(0, 1, 0), camYaw);
  // screen-relative steering follows the orbit
  camFwd.set(-off.x, -off.z).normalize(); camRight.set(-camFwd.y, camFwd.x);
  if (state === 'result') { resultSpin += dt * 0.25; off.applyAxisAngle(new THREE.Vector3(0, 1, 0), resultSpin); }
  else resultSpin = 0;
  if (state === 'menu') off.applyAxisAngle(new THREE.Vector3(0, 1, 0), now * 0.00005);
  camera.position.copy(camTarget).add(off);
  camera.lookAt(camTarget);
  let wantFov = state === 'credits' && credits ? credits.fov : 38;
  const cabless = theme.id === 'Sandbox' || m.kind === 'wagon';
  cockpit.group.visible = fpv && !cabless;
  if (cockpit.group.visible) cockpit.update(dt, m, inp, theme.id);
  if (fpv) {
    m.mesh.updateMatrixWorld(true);
    if (cabless) {
      // kid's-eye: up behind the toy, looking down over it at the blade, so you can see where the sand's going.
      // The mouse wheel raises and lowers it (and pulls it back as it goes up)
      const yaw = m === excavator ? excavator.houseYaw : m.heading;
      const dx = Math.sin(yaw), dz = Math.cos(yaw);
      // (a little over its right shoulder, so the cab doesn't hide the blade)
      const up = 0.6 + 1.3 * zoom, back = 1.3 + 0.6 * zoom, side = 0.45;
      fpvPos.set(m.pos.x - dx * back + dz * side, m.groundY + up, m.pos.y - dz * back - dx * side);
      fpvLook.set(m.pos.x + dx * 1.4, m.groundY, m.pos.y + dz * 1.4);
      wantFov = 60;
    } else {
      m.eye.getWorldPosition(fpvPos);
      m.eyeLook.getWorldPosition(fpvLook);
      wantFov = theme.id === 'Job Site' ? 74 : 70;
    }
    if (!fpvLive) { fpvCam.copy(fpvPos); fpvAt.copy(fpvLook); fpvLive = true; }
    fpvCam.lerp(fpvPos, Math.min(1, dt * (cabless ? 6 : 25)));
    fpvAt.lerp(fpvLook, Math.min(1, dt * (cabless ? 6 : 25)));
    camera.position.copy(fpvCam);
    camera.lookAt(fpvAt);
    // turn the head: held mouse look, Z/X glances, or a pad's right stick (the excavator uses that stick to aim)
    const padLook = usingPad && m !== excavator && Math.hypot(inp.aimX, inp.aimY) > 0.2;
    if (inp.look.held) { headYaw += inp.look.dx; headPitch += inp.look.dy; }
    else {
      const wantYaw = inp.look.side ? inp.look.side * 1.35 : padLook ? -inp.aimX * 1.6 : 0;
      const wantPitch = padLook ? inp.aimY * 0.55 : 0;
      const k = Math.min(1, dt * (inp.look.side || padLook ? 6 : 4));
      headYaw += (wantYaw - headYaw) * k; headPitch += (wantPitch - headPitch) * k;
    }
    headYaw = Math.max(-2.4, Math.min(2.4, headYaw)); headPitch = Math.max(-0.95, Math.min(0.6, headPitch));
    // turn about true vertical (no roll): rebuild the view from the base look direction's yaw and pitch
    const d = fpvAt.clone().sub(fpvCam).normalize();
    const baseYaw = Math.atan2(-d.x, -d.z), basePitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
    baseQ.setFromEuler(headE.set(basePitch, baseYaw, 0));
    headQ.setFromEuler(headE.set(Math.max(-1.45, Math.min(1.45, basePitch + headPitch)), baseYaw + headYaw, 0));
    camera.quaternion.copy(headQ);
    cockpitRig.quaternion.copy(headQ).invert().multiply(baseQ);
  } else { fpvLive = false; headYaw = headPitch = 0; cockpitRig.quaternion.identity(); }
  if (Math.abs(camera.fov - wantFov) > 0.01) { camera.fov = wantFov; camera.near = fpv ? 0.03 : 0.1; camera.updateProjectionMatrix(); }
  // cab frame overlay: full cab on the job site, open canopy on compact gear
  const cf = $('cabFrame').classList;
  cf.toggle('cab', fpv && !cabless && theme.id === 'Job Site');
  cf.toggle('canopy', fpv && !cabless && theme.id !== 'Job Site');
  // the painted cab frame slides the other way as you turn your head, and fades once you're looking out the side
  const cfe = $('cabFrame');
  cfe.style.transform = fpv && headYaw ? `translateX(${(headYaw / 1.2) * innerWidth * 0.5}px)` : '';
  cfe.style.opacity = fpv ? String(Math.max(0, Math.min(1, 1 - (Math.abs(headYaw) - 0.2) / 0.5))) : '';
  // scale bar: how many pixels is the tier's reference length at the focus point?
  $('scaleBar').style.display = state === 'play' && !fpv ? '' : 'none';
  if (state === 'play' && !fpv) {
    const half = SCALE[theme.id].bar / 2, r = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    const a = camTarget.clone().addScaledVector(r, -half).project(camera), b = camTarget.clone().addScaledVector(r, half).project(camera);
    ($('scaleBar').firstElementChild as HTMLElement).style.width = Math.abs(b.x - a.x) * innerWidth / 2 + 'px';
  }
  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake;
    shake *= Math.exp(-dt * 9);
  }
  if (state === 'credits' && credits) {
    // the credits film runs its own camera and sand, on the real clock to keep time with the music (and when it's over,
    // everything goes back)
    if (credits.update(realDt)) camTarget.copy(credits.focus); else endCredits();
  } else waterFx(dt);
  fx.update(dt);
  peopleUpdate(dt, new THREE.Vector3(m.pos.x, m.groundY, m.pos.y));
  sun.target.position.copy(camTarget); sun.position.copy(camTarget).add(new THREE.Vector3(-8, 9, 3));
  sun.target.updateMatrixWorld();

  syncTerrain(state === 'credits' ? null : level);
  water.sync();
  look.render(dt, camTarget, fpv);
}
requestAnimationFrame(frame);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  look.setSize();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// debug hook for automated play-testing
(window as any).__shifter = { rocks, scene, look, terrain, dozer, excavator, aim, sticks, water,
  bossFwd: (s: number) => { for (let f = 0; f < s * 60 && state === 'play'; f++) bossTick(1 / 60); return { bossPhase, bossT, levels: meter?.levels }; }, machine: () => m, setZoom: (z: number) => { zoom = z; }, startLevel: (i: number, brief = false) => startLevel(LEVELS[i], brief), levelIndex: (id: string) => LEVELS.findIndex(l => l.id === id), toy: () => toy, placer: () => placer, test: () => startTest(), watch: (i: number, counts = false) => watchBot(LEVELS[i], counts), musicNow, openMenu, save, goals: () => goalProgress,
  state: () => state, begin: beginJob, pause: pauseJob, resume: resumeJob, rollCredits: () => rollCredits(), credits: () => credits, skipCredits: () => { creditsSkip = true; },
  soundLog, soundStats, audioLoadStats, sfx: { ...sfx, say, fx: kidFx, loop, splash, hit: rockHit, ready: cueReady, recorded, cues: cueInfo, stats: audioLoadStats, meter: outputMeter } };
