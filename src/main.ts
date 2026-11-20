import * as THREE from 'three';
import { Terrain } from './terrain';
import { Dozer, GEARS } from './dozer';
import { initInput, poll, usingPad } from './input';
import { LEVELS, Level, GRID, CELL, Wall } from './levels';
import { load, store, award, PATCHES } from './progress';
import { ensureAudio, engine, sfx } from './audio';

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
initInput(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fc7e3);
scene.fog = new THREE.Fog(0x8fc7e3, 22, 45);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 100);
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

const levelGroup = new THREE.Group();
scene.add(levelGroup);
const dozer = new Dozer(terrain);
scene.add(dozer.mesh);

// zone membership per vertex: 0 none, else goal index+1
const zoneOf = new Int8Array(GRID * GRID);

const C_DRY = new THREE.Color(0xeccf95), C_WET = new THREE.Color(0xa77c4c), C_OK = new THREE.Color(0x7fcf6a), C_TODO = new THREE.Color(0xf0904a);
const tmp = new THREE.Color();

function syncTerrain(level: Level | null) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const h = terrain.h;
  for (let k = 0; k < h.length; k++) {
    pos.setY(k, terrain.solid[k] ? 0.02 : h[k]);
    const t = Math.min(1, Math.max(0, (h[k] - 0.05) / 0.55));
    tmp.copy(C_WET).lerp(C_DRY, t);
    const z = zoneOf[k];
    if (z && level) {
      const g = level.goals[z - 1];
      const ok = g.type === 'fill' ? h[k] >= g.target - 0.03 : h[k] <= g.target + 0.03;
      tmp.lerp(ok ? C_OK : C_TODO, 0.45);
    }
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
    } else {
      m = new THREE.Mesh(new THREE.BoxGeometry(wx, w.h, wz), wallMats[w.kind]);
      m.position.set((w.x0 + w.x1) / 2, w.h / 2, (w.z0 + w.z1) / 2);
    }
    m.castShadow = m.receiveShadow = true;
    levelGroup.add(m);
  }
  // goal ghosts: a translucent plane at the target height + outline
  level.goals.forEach(g => {
    const w = g.x1 - g.x0, d = g.z1 - g.z0;
    const col = g.type === 'fill' ? 0x47c4ff : 0xff6a3d;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.set((g.x0 + g.x1) / 2, g.target, (g.z0 + g.z1) / 2);
    levelGroup.add(plane);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.001, d)), new THREE.LineBasicMaterial({ color: col }));
    edges.position.copy(plane.position);
    levelGroup.add(edges);
  });
}

// ---------- game state ----------
type State = 'menu' | 'play' | 'result';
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

const $ = (id: string) => document.getElementById(id)!;

function startLevel(l: Level) {
  level = l;
  terrain.h.fill(0); terrain.solid.fill(0); terrain.block.fill(0);
  l.build(terrain);
  for (const w of l.walls) terrain.markSolidRect(w.x0, w.z0, w.x1, w.z1);
  for (let i = 0; i < 400; i++) if (terrain.relax() < 1e-3) break; // settle the initial shapes
  zoneOf.fill(0);
  l.goals.forEach((g, gi) => {
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const x = terrain.wx(i), z = terrain.wz(j), k = terrain.idx(i, j);
      if (!terrain.solid[k] && x >= g.x0 && x <= g.x1 && z >= g.z0 && z <= g.z1) zoneOf[k] = gi + 1;
    }
  });
  buildLevelVisuals(l);
  dozer.place(l.spawn.x, l.spawn.z, l.spawn.heading);
  camTarget.set(l.spawn.x, 0, l.spawn.z);
  time = 0; swamped = false; halfBuried = false;
  goalProgress = l.goals.map(() => 0);
  goalBase = l.goals.map((_, gi) => goalError(gi));
  $('lvlName').textContent = l.title;
  $('goals').innerHTML = l.goals.map((g, i) => `<div class="goal">${g.type === 'fill' ? '⬆' : '⬇'} ${g.label} <span id="gp${i}"></span><div class="bar"><i id="gb${i}"></i></div></div>`).join('');
  showMsg('');
  state = 'play';
  $('menu').classList.remove('show');
  $('result').classList.remove('show');
  syncTerrain(l);
}

// progress = share of the initial deficit (fill) or excess (clear) that has been fixed
let goalBase: number[] = [];
function goalError(gi: number) {
  const g = level!.goals[gi];
  let e = 0;
  for (let k = 0; k < zoneOf.length; k++) {
    if (zoneOf[k] !== gi + 1) continue;
    const h = terrain.h[k];
    e += g.type === 'fill' ? Math.max(0, g.target - h) : Math.max(0, h - g.target);
  }
  return e;
}
function measureGoals() {
  if (!level) return;
  level.goals.forEach((_, gi) => {
    const base = goalBase[gi] || 1e-6;
    goalProgress[gi] = Math.max(0, 1 - goalError(gi) / base);
    const pct = Math.min(100, Math.floor((goalProgress[gi] / 0.9) * 100));
    $('gb' + gi).style.width = pct + '%';
    $('gp' + gi).textContent = pct + '%';
  });
}

let msgTimer = 0;
function showMsg(html: string, dur = 0) {
  const m = $('hudMsg');
  m.innerHTML = html;
  m.style.opacity = html ? '1' : '0';
  msgTimer = dur;
}
let toastQ: string[] = [], toastT = 0;
function toast(s: string) { toastQ.push(s); }

function stars(l: Level, t: number) { return t <= l.par * 0.6 ? 3 : t <= l.par ? 2 : 1; }

function win() {
  if (!level) return;
  state = 'result';
  sfx.win();
  const st = stars(level, time);
  const prev = save.levels[level.id];
  const firstClear = !prev;
  const xp = (firstClear ? 40 : 10) + (st - (prev?.stars ?? 0) > 0 ? (st - (prev?.stars ?? 0)) * 10 : 0);
  save.xp += xp;
  save.levels[level.id] = { stars: Math.max(st, prev?.stars ?? 0), best: Math.min(time, prev?.best ?? 1e9) };
  const got: string[] = [];
  const tryAward = (id: string) => { if (award(save, id)) got.push(id); };
  tryAward('first_push');
  if (dozer.gearsUsed.size === 1 && dozer.gearsUsed.has(0)) tryAward('low_slow');
  if (dozer.gearsUsed.size === 3) tryAward('gear_jammer');
  if (st === 3) tryAward('three_star');
  store(save);
  const idx = LEVELS.indexOf(level);
  const next = LEVELS[idx + 1];
  const nextOpen = next && save.xp >= next.needXp;
  $('resultPanel').innerHTML = `
    <div class="logo" style="font-size:44px">JOB DONE!</div>
    <div style="font-size:42px;margin:8px 0">${'⭐'.repeat(st)}${'☆'.repeat(3 - st)}</div>
    <div><b>${fmt(time)}</b> · par ${fmt(level.par)}</div>
    <p><span class="xp">+${xp} VETERANCY</span> &nbsp; total ${save.xp}</p>
    ${got.map(id => `<div class="patch" style="display:inline-block;margin:3px">${PATCHES[id].icon} ${PATCHES[id].name}</div>`).join('')}
    <p style="margin-top:18px">
      ${nextOpen ? `<button class="btn" id="bNext">Next job ▶</button>` : ''}
      <button class="btn" id="bRetry">Retry</button>
      <button class="btn" id="bMenu">Menu</button>
    </p>`;
  $('result').classList.add('show');
  $('bRetry').onclick = () => startLevel(level!);
  $('bMenu').onclick = openMenu;
  if (nextOpen) $('bNext').onclick = () => startLevel(next);
}

function lose() {
  if (!level) return;
  state = 'result';
  sfx.clunk();
  if (award(save, 'swamped')) { store(save); toast(`${PATCHES.swamped.icon} Patch: ${PATCHES.swamped.name}`); }
  $('resultPanel').innerHTML = `
    <div class="logo" style="font-size:44px">SWAMPED!</div>
    <p>The sand came down on top of you. Don't park under a steep pile — shift down and back out when the BURIED meter climbs.</p>
    <p><button class="btn" id="bRetry">Retry</button><button class="btn" id="bMenu">Menu</button></p>`;
  $('result').classList.add('show');
  $('bRetry').onclick = () => startLevel(level!);
  $('bMenu').onclick = openMenu;
}

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const MACHINES = [
  { name: 'Toy Dozer', icon: '🚜', need: 0, note: 'Pushes. Blade cuts & grades.' },
  { name: 'Toy Dump Truck', icon: '🚚', need: 150, note: 'Hauls a load across the box. Coming soon.' },
  { name: 'Toy Excavator', icon: '🦾', need: 300, note: 'Digs deep, dumps high. Coming soon.' },
];

function openMenu() {
  state = 'menu';
  $('result').classList.remove('show');
  const cards = LEVELS.map((l, i) => {
    const locked = save.xp < l.needXp;
    const s = save.levels[l.id]?.stars ?? 0;
    return `<button class="card ${locked ? 'locked' : ''}" data-i="${i}" ${locked ? 'disabled' : ''}>
      <div class="tier">${l.tier} · job ${i + 1}</div>
      <div class="t">${locked ? '🔒 ' : ''}${l.title}</div>
      <div class="d">${locked ? `Needs ${l.needXp} veterancy` : l.blurb}</div>
      <div class="s">${'⭐'.repeat(s)}${'☆'.repeat(3 - s)}</div></button>`;
  }).join('');
  const machines = MACHINES.map(m => `<div class="card ${save.xp < m.need || m.need > 0 ? 'locked' : ''}" style="cursor:default">
      <div class="t">${m.icon} ${m.name}</div><div class="d">${save.xp < m.need ? `🔒 ${m.need} veterancy · ` : ''}${m.note}</div></div>`).join('');
  const patches = Object.entries(PATCHES).map(([id, p]) =>
    `<span class="patch ${save.patches.includes(id) ? '' : 'off'}" title="${p.desc}">${p.icon} ${p.name}</span>`).join('');
  $('menuPanel').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px">
      <div><h1 class="logo">SHIFTER</h1><div class="by">a tiny earthmoving puzzler by The Manuel Shift · Game Off 2026</div></div>
      <div class="xp">VETERANCY ${save.xp}</div>
    </div>
    <h3>Jobs</h3><div class="cards">${cards}</div>
    <h3>Garage</h3><div class="cards">${machines}</div>
    <h3>Hi-Vis Patches</h3><div class="patches">${patches}</div>
    <h3>Controls</h3>
    <div class="controls">
      <div><kbd>W</kbd><kbd>S</kbd> forward/back · <kbd>A</kbd><kbd>D</kbd> turn — or left stick (screen relative)</div>
      <div><kbd>Space</kbd> / <kbd>LMB</kbd> / RT — blade down: cut</div>
      <div><kbd>Shift</kbd> / <kbd>RMB</kbd> / LT — blade up: carry over</div>
      <div>(no button) — blade floats: grades flat</div>
      <div><kbd>Q</kbd> <kbd>E</kbd> / LB RB — shift: push in 1st, run back in 3rd. 3rd stalls under load!</div>
      <div><kbd>R</kbd> / Y — restart · <kbd>Esc</kbd> — menu · wheel — zoom</div>
    </div>`;
  $('menu').classList.add('show');
  document.querySelectorAll<HTMLButtonElement>('#menuPanel .card[data-i]').forEach(b => {
    b.onclick = () => { ensureAudio(); startLevel(LEVELS[+b.dataset.i!]); };
  });
}

// ---------- main loop ----------
const camFwd = new THREE.Vector2(-1, -1).normalize();
const camRight = new THREE.Vector2(-camFwd.y, camFwd.x);
const gearEls = Array.from($('gearbox').children) as HTMLElement[];
let last = performance.now();
let lastGear = 0, slideAcc = 0, wasBlocked = false;

// idle menu backdrop
startLevel(LEVELS[0]); state = 'menu'; openMenu();

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  const inp = poll();
  if (inp.moveX || inp.moveY || inp.cut) ensureAudio();

  if (state === 'play' && level) {
    if (inp.pause) { openMenu(); }
    else if (inp.reset) { resets++; startLevel(level); }
    else {
      time += dt;
      dozer.update(dt, inp, camFwd, camRight, swamped);
      if (dozer.gear !== lastGear) { sfx.shift(); lastGear = dozer.gear; }
      if (dozer.blocked && !wasBlocked) sfx.clunk();
      wasBlocked = dozer.blocked;
      let moved = 0;
      dozer.markBlade(terrain.block);
      for (let i = 0; i < 3; i++) moved += terrain.relax();
      slideAcc += moved;
      if (slideAcc > 0.6) { sfx.slide(slideAcc); slideAcc = 0; }
      measureGoals();

      const br = dozer.buriedRatio;
      if (br > 0.5) halfBuried = true;
      if (halfBuried && br < 0.05 && award(save, 'dug_out')) { store(save); toast(`${PATCHES.dug_out.icon} Patch: ${PATCHES.dug_out.name}`); }
      if (br >= 1) { swamped = true; lose(); }
      else if (goalProgress.every(p => p >= 0.9)) win();
    }
  } else if (state === 'play') { /* no level */ }
  else {
    // keep sand alive in the background
    terrain.relax();
    if (state === 'result' && inp.confirm) (document.querySelector('#resultPanel .btn') as HTMLElement | null)?.click();
  }

  // HUD
  const g = GEARS[dozer.gear];
  gearEls.forEach((el, i) => el.classList.toggle('on', i === dozer.gear));
  ($('loadBar').firstElementChild as HTMLElement).style.width = Math.min(100, dozer.load / 1.7 * 100) + '%';
  ($('buryBar').firstElementChild as HTMLElement).style.width = Math.min(100, dozer.buriedRatio * 100) + '%';
  if (level) {
    const s3 = level.par * 0.6, s2 = level.par;
    const [st, next] = time <= s3 ? ['⭐⭐⭐', s3] : time <= s2 ? ['⭐⭐☆', s2] : ['⭐☆☆', 0];
    $('hudTimer').innerHTML = `${fmt(time)}<small>${st}${next ? ` until ${fmt(next)}` : ''}</small>`;
  }
  $('hudHint').innerHTML = (usingPad
    ? 'L-stick drive · RT cut · LT lift · LB/RB shift · Y restart'
    : 'W/S drive · A/D turn · Space/LMB cut · Shift/RMB lift · Q/E shift · R restart')
    + `<br>gear ${g.name}: ${['big torque, slow', 'balanced', 'fast, weak, spills'][dozer.gear]}`;
  if (state === 'play') {
    if (dozer.stall > 0) showMsg('STALLED!<small>Too much load for that gear — shift down (Q / LB)</small>', 0.2);
    else if (dozer.load > 1.1 && dozer.gear > 0) showMsg('<small>Engine is lugging — shift down! (Q / LB)</small>', 0.2);
    else if (dozer.emptyRun > 2.5) showMsg('<small>Running empty? Shift up for speed (E / RB)</small>', 0.2);
    else if (dozer.buriedRatio > 0.45) showMsg('<small>Sand is coming down on you — move!</small>', 0.2);
  }
  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) showMsg(''); }
  if (toastQ.length && toastT <= 0) { const t = $('toast'); t.textContent = toastQ.shift()!; t.style.opacity = '1'; toastT = 2.5; }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = '0'; }
  engine(dozer.rpm, dozer.load, state === 'play');

  // camera
  zoom = Math.min(1.8, Math.max(0.55, zoom + inp.zoom * 0.08));
  const focus = state === 'play' ? new THREE.Vector3(dozer.pos.x, dozer.groundY, dozer.pos.y) : new THREE.Vector3(0, 0, 0);
  camTarget.lerp(focus, Math.min(1, dt * 4));
  const off = state === 'play' ? new THREE.Vector3(4.8, 7.0, 4.8).multiplyScalar(zoom) : new THREE.Vector3(9, 10, 9);
  if (state !== 'play') off.applyAxisAngle(new THREE.Vector3(0, 1, 0), now * 0.00005);
  camera.position.copy(camTarget).add(off);
  camera.lookAt(camTarget);
  sun.target.position.copy(camTarget); sun.position.copy(camTarget).add(new THREE.Vector3(-8, 9, 3));
  sun.target.updateMatrixWorld();

  syncTerrain(level);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// debug hook for automated play-testing
(window as any).__shifter = { terrain, dozer, setZoom: (z: number) => { zoom = z; }, startLevel: (i: number) => startLevel(LEVELS[i]), save, goals: () => goalProgress };
