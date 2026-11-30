// Dev-only lineup of the toy action figures (src/people.ts Figure) on a patch of sand: http://localhost:5181/tools/figures.html
// Every civ / tint / look the scenes use, at their real heights, a row per bunch of scenes, with the scenes' own hats.
// ?moves=1 (every move, frozen part way, one figure each; &who=N all lineup figure N)  ?move=cheer&t=0.5 (everyone doing one move, frozen at t)
// ?anim=1 (live: everyone runs through the moves)  ?only=N (close-up of lineup figure N)  ?game=1 (the game's camera)
// ?row=N (one row, closer)  ?front=1 (look from the front, lower down)  ?dist=6 ?yaw=0 (camera)  ?tags=0 (no name tags)
import * as THREE from 'three';
import { Sky } from '../src/sky';
import { Figure, type Clip, type Look } from '../src/people';
import { plastic } from '../src/toys/props';

const q = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.95;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const sun = new THREE.DirectionalLight(0xfff1d6, 3.0);
sun.position.set(-8, 9, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 });
scene.add(sun, new THREE.HemisphereLight(0xdff2ff, 0x8a6a3a, 0.55));
const sky = new Sky(); sky.set({ zenith: 0x4f95d6, horizon: 0xcfe2e8, cloud: 0.55 }, sun.color); scene.add(sky.mesh);
scene.background = new THREE.Color(0xcfe2e8);
scene.environment = sky.env(renderer, 'Sandbox', new THREE.Color(0x6fae4f).multiplyScalar(1.4)); scene.environmentIntensity = 0.55;
const Y = 0.4;
const sand = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xeccf95, roughness: 0.95 }));
sand.position.y = Y; sand.receiveShadow = true; scene.add(sand);

// the scenes' own hats: Pirate Pete's tricorn (climb.ts), Captain Sandbeard's (float.ts), the party hats (stomp.ts)
function peteHat() {
  const hat = new THREE.Group(), black = plastic(0x1c1c22, 0.7);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.014, 3), black); brim.rotation.y = Math.PI / 2; hat.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.05, 12), black); crown.position.y = 0.03; hat.add(crown);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), plastic(0xf6f2e6, 0.5)); skull.position.set(0, 0.03, 0.048); hat.add(skull);
  const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.051, 0.012, 12), plastic(0xd8342c, 0.5)); ribbon.position.y = 0.012; hat.add(ribbon);
  return hat;
}
function sandbeardHat() {
  const g = new THREE.Group(), ink = plastic(0x1d1d24, 0.7), gold = plastic(0xf2c14e, 0.3, 0.35);
  const felt = new THREE.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.7, side: THREE.DoubleSide });
  const m = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => { const o = new THREE.Mesh(geo, mat); o.position.y = y; g.add(o); };
  m(new THREE.CylinderGeometry(0.033, 0.024, 0.02, 3, 1, true), felt, 0.009); m(new THREE.CylinderGeometry(0.0335, 0.0335, 0.003, 3, 1, true), gold, 0.019);
  m(new THREE.CylinderGeometry(0.025, 0.025, 0.003, 3), ink, 0); m(new THREE.SphereGeometry(0.017, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), ink, 0.001);
  return g;
}
/** put a hat on the head the way the scenes do: up from the 'head' object (in the figure's own units), then attach */
function wearHat(f: Figure, hat: THREE.Object3D, up: number) {
  const head = f.root.getObjectByName('head')!;
  f.root.updateWorldMatrix(true, true);
  const at = f.root.worldToLocal(head.getWorldPosition(new THREE.Vector3()));
  f.root.add(hat); hat.position.set(at.x, at.y + up, at.z); hat.rotation.set(-0.08, 0, 0);
  head.attach(hat);
}

type Who = [string, number, number, number, Look?, string?];
const ROWS: [string, Who[]][] = [
  ['Captain Sandy and the pirates', [['Sandy (climb)', 2, 0.55, 0x2e7d32], ['Pete (climb)', 5, 0.55, 0x2a2a30, undefined, 'pete'], ['Sandbeard (float)', 2, 0.22 * 1.35, 0x2a2a33, undefined, 'beard'],
    ['Sandy (lava)', 2, 0.58, 0x2e7d32], ['Sandy (jet, race, truck)', 2, 0.4, 0x2e7d32]]],
  ['the dolls', [['pool', 3, 0.45, 0xff7ac6], ['pool', 4, 0.45, 0xf2b417], ['pool', 5, 0.45, 0x47c4ff], ['tide', 4, 0.48, 0xff7ac6], ['tide', 5, 0.48, 0xb07cff], ['tide', 6, 0.48, 0x47c4ff],
    ['hydrant', 3, 0.45, 0xd8342c, 'firefighter'], ['hydrant', 4, 0.45, 0xf2b417, 'firefighter'], ['lava pal', 4, 0.5, 0xe0413a], ['lava pal', 6, 0.5, 0x3b7dd8]]],
  ['party, fans, removals', [['party', 3, 0.42, 0xff7ac6, undefined, 'party:0x47c4ff'], ['party', 4, 0.42, 0xf2b417, undefined, 'party:0xff7ac6'], ['party', 5, 0.42, 0x47c4ff, undefined, 'party:0x5cb85c'],
    ['land doll', 3, 0.4, 0xff7ac6], ['jet doll', 3, 0.45, 0xff7ac6], ['jet doll', 4, 0.45, 0xf2b417], ['delivery', 3, 0.18, 0xff7ab8], ['delivery', 4, 0.18, 0x7ac8ff]]],
  ['soldiers (siege) and the Toy Shelf', [...[1, 2, 3, 4, 5, 6].map(c => ['soldier', c, 0.42, 0x4b6b3a] as Who),
    ['shelf doll', 5, 0.4, 0xf08ab5], ['shelf Ace', 3, 0.4, 0xff8a1f, 'pilot'], ['shelf removal man', 4, 0.4, 0x8a5a32, 'mover'], ['shelf soldier', 1, 0.4, 0x4a6b2f], ['shelf firefighter', 6, 0.4, 0xd8342c, 'firefighter']]],
];
const MOVES: [Clip, number][] = [['cheer', 0.38], ['facepalm', 1.2], ['point', 0.9], ['headshake', 0.34], ['clap', 0.3], ['fistpump', 0.3], ['wave', 0.42],
  ['thumbsup', 1], ['armsfolded', 1], ['hips', 1], ['phone', 1], ['watch', 1.6], ['lookl', 0.9], ['lookr', 0.9], ['sip', 1], ['think', 1.5], ['walk', 0.17], ['run', 0.115], ['idle', 1.6]];

const figs: { f: Figure; name: string }[] = [];
// laid out across the view (x: along the row, z: rows further back), everyone turned to face the camera
const place = (w: Who, x: number, z: number) => {
  const [name, civ, h, tint, look, extra] = w, f = new Figure(civ, h, tint, look);
  f.root.position.set((x + z) * Math.SQRT1_2, Y, (z - x) * Math.SQRT1_2); f.root.rotation.y = Math.PI / 4; scene.add(f.root);
  if (extra === 'pete') wearHat(f, peteHat(), 0.045);
  if (extra === 'beard') wearHat(f, sandbeardHat(), 0.16 * h / 1.85);
  if (extra?.startsWith('party:')) {
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.11, 10), plastic(+extra.slice(6), 0.4)); hat.position.y = 0.46; hat.castShadow = true; f.root.add(hat);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), plastic(0xffffff, 0.5)); pom.position.y = 0.52; f.root.add(pom);
  }
  f.root.traverse(o => { o.castShadow = true; });
  figs.push({ f, name });
  return f;
};
const run = (f: Figure, m: Clip, t: number) => { f.play(m); for (let s = 0; s < t; s += 1 / 60) f.update(1 / 60); };

const focus = new THREE.Vector3(0, Y + 0.25, 0);
let dist = 7.6;
if (q.get('moves') === '1') {
  // one figure per move, frozen part way through
  const all = ROWS.flatMap(r => r[1]), pick = q.get('who');
  const who = (pick !== null ? [all[+pick]] : all.filter(w => w[2] > 0.35).filter((_, i) => i % 3 === 0)).map(w => [w[0], w[1], 0.5, w[3], w[4], w[5]] as Who);
  MOVES.forEach(([m, t], i) => { const f = place(who[i % who.length], -2.4 + (i % 10) * 0.54, -0.45 + Math.floor(i / 10) * 0.9); figs[i].name = m; run(f, m, t); });
  focus.set(0, Y + 0.25, 0.0); dist = 5.2;
} else {
  const one = q.get('row');
  ROWS.forEach(([, row], r) => { if (one === null || +one === r) row.forEach((w, i) => place(w, -(row.length - 1) * 0.3 + i * 0.6, one === null ? -1.7 + r * 1.1 : 0)); });
  if (one !== null) { dist = 1.6 + ROWS[+one][1].length * 0.5; focus.y = Y + 0.2; }
  const m = q.get('move') as Clip | null;
  if (m) for (const { f } of figs) run(f, m, +(q.get('t') ?? 0.5));
}
const only = q.get('only');
if (only !== null) {
  const f = figs[+only].f, b = new THREE.Box3().setFromObject(f.root);
  b.getCenter(focus); dist = Math.max(0.9, b.getSize(new THREE.Vector3()).y * 3.2);
  figs.forEach((o, i) => { o.f.root.visible = i === +only; });
}
if (q.get('game') === '1') dist = 9.75;
dist = +(q.get('dist') ?? dist);
document.getElementById('ui')!.textContent = q.get('moves') === '1' ? 'toy figures: every move' : 'toy figures: everyone the scenes use' + (q.get('move') ? ` (${q.get('move')} at ${q.get('t') ?? 0.5}s)` : '');

const cam = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.02, 200);
const dir = (q.get('front') === '1' ? new THREE.Vector3(1.2, 1.6, 5) : new THREE.Vector3(4.8, 7.0, 4.8)).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), +(q.get('yaw') ?? 0));
cam.position.copy(focus).addScaledVector(dir, dist); cam.lookAt(focus);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });
// name tags under their feet
const tags = q.get('tags') !== '0' && only === null ? figs.map(({ name }) => { const d = document.createElement('div'); d.className = 'tag'; d.textContent = name; document.body.appendChild(d); return d; }) : [];
const v = new THREE.Vector3();
const anim = q.get('anim') === '1';
let frames = 0, s = 0;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta()); s += dt;
  if (anim) figs.forEach(({ f }, i) => {
    const k = Math.floor((s + i * 0.7) / 2.4), was = Math.floor((s - dt + i * 0.7) / 2.4);
    if (k !== was || frames === 0) f.play(MOVES[(k + i) % MOVES.length][0]);
    f.update(dt);
  });
  else figs.forEach(({ f }) => f.update(0));   // (frozen: a figure nobody updates would play its move out by itself)
  tags.forEach((d, i) => {
    v.copy(figs[i].f.root.position).project(cam);
    d.style.left = `${(v.x + 1) / 2 * innerWidth}px`; d.style.top = `${(1 - v.y) / 2 * innerHeight + 4}px`;
  });
  renderer.render(scene, cam);
  if (++frames === 3) (window as any).__ready = true;
});
