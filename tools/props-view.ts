// Dev-only lineup of the shared toy props (src/toys/props.ts) on a patch of sand: http://localhost:5199/tools/props.html
// ?only=dollhouse|ufo|alien|army|ship|trex|marks (close-up of one)  ?open=1 (doors, hatch, jaw, lid open, beam on)
// ?anim=1 (wiggle every moving part)  ?dist=9 ?yaw=0 (camera)  ?t=1.2 (the moment to pose the wiggle at)
import * as THREE from 'three';
import { Terrain } from '../src/terrain';
import { Sky } from '../src/sky';
import * as P from '../src/toys/props';

const q = new URLSearchParams(location.search);
const only = q.get('only'), open = q.get('open') === '1', anim = q.get('anim') === '1';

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

// the sand: a 12.8-wide heightfield, flat at 0.4 with a few lumps in the lava pit so they poke through the sheet
const t = new Terrain(129, 0.1);
const lump = (x: number, z: number, cx: number, cz: number, r: number, h: number) => h * Math.max(0, 1 - ((x - cx) ** 2 + (z - cz) ** 2) / (r * r)) ** 2;
t.shape((x, z) => 0.4 + 0.015 * Math.sin(x * 3.1) * Math.cos(z * 2.7) + lump(x, z, 2.2, 1.4, 0.4, 0.22) + lump(x, z, 2.95, 1.85, 0.3, 0.18) - lump(x, z, -0.6, 1.9, 0.5, 0.08));
const sg = new THREE.PlaneGeometry(t.size, t.size, t.n - 1, t.n - 1).rotateX(-Math.PI / 2);
const sp = sg.attributes.position as THREE.BufferAttribute;
for (let k = 0; k < sp.count; k++) sp.setY(k, t.heightAt(sp.getX(k), sp.getZ(k)));
sg.computeVertexNormals();
const sand = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0xeccf95, roughness: 0.95 }));
sand.receiveShadow = true; scene.add(sand);

const on = (o: THREE.Object3D, x: number, z: number, ry = 0) => { o.position.set(x, t.heightAt(x, z), z); o.rotation.y = ry; return o; };
const groups: Record<string, THREE.Group> = {};
const add = (name: string, ...objs: THREE.Object3D[]) => { const g = groups[name] = new THREE.Group(); g.add(...objs); scene.add(g); return g; };

const house = P.dollhouse(); add('dollhouse', on(house.g, -2.7, -1.5, 0.15));
const saucer = P.ufo(); const aliens = [0, 1, 2, 3].map(() => P.alien());
add('ufo', on(saucer.g, -0.3, -1.9, 0.5));
add('alien', ...aliens.map((a, i) => on(a.g, 0.45 + i * 0.3, -1.15 + (i % 2) * 0.12, 0.4 - i * 0.25)));
const ship = P.pirateShip(); add('ship', on(ship.g, 2.5, -1.5, 0.35));
const rex = P.trex(); add('trex', on(rex.g, -2.6, 1.1, -0.8));
const poses: P.ArmyPose[] = ['rifle', 'binoculars', 'radio', 'flag', 'sergeant'];
add('army', ...(['tan', 'green'] as const).flatMap((tint, r) => poses.map((p, i) => on(P.armyMan(tint, p), -1.45 + i * 0.32, 0.15 + r * 0.45, r ? Math.PI * 0.85 : 0.1))));
const lava = P.lavaMaterial(0.85);
const marks = add('marks', P.levelSheet(1.6, 0.9, 3.5, 2.3, 0.5, lava.mat), P.levelPost(0.58, 0x2196f3), P.levelPost(0.62, 0xff7a1a, 'wood'));
marks.children[1].position.set(0.9, 0, 0.35); marks.children[2].position.set(1.25, 0, 0.5);
const chalk = [P.chalkLine(marks, t, Array.from({ length: 16 }, (_, k) => [-0.6 + Math.cos(k / 16 * Math.PI * 2) * 0.6, 1.9 + Math.sin(k / 16 * Math.PI * 2) * 0.5] as [number, number]), true),
  P.chalkLine(marks, t, [[-2.0, 2.3], [0.6, 2.3], [1.2, 1.4]])];
chalk.forEach(r => r());

// close-up of one: centre it at the origin
let focus = new THREE.Vector3(0.2, 0.4, 0.25), dist = 9.3;
if (only) {
  for (const [k, g] of Object.entries(groups)) g.visible = k === only || (only === 'ufo' && k === 'alien');
  const b = new THREE.Box3().setFromObject(groups[only]);
  b.getCenter(focus); dist = Math.max(1.6, b.getSize(new THREE.Vector3()).length() * 1.6);
}
dist = +(q.get('dist') ?? dist);
document.getElementById('ui')!.textContent = only ? `props: ${only}` : 'props: dollhouse · ufo · aliens · army men · pirate ship · T-rex · level posts · lava sheet · chalk';

if (open) {
  house.door.rotation.y = 1.3; saucer.hatch.rotation.x = P.UFO_HATCH.open; saucer.beam.visible = true;
  rex.jaw.rotation.x = 0.6; ship.chest.getObjectByName('lid')!.rotation.x = -1.6;
}
const pose = (s: number) => {
  rex.jaw.rotation.x = 0.3 + 0.3 * Math.sin(s * 3);
  rex.legs[0].rotation.x = 0.45 * Math.sin(s * 4); rex.legs[1].rotation.x = -0.45 * Math.sin(s * 4);
  rex.tail.rotation.y = 0.3 * Math.sin(s * 2); rex.tail.getObjectByName('tailTip')!.rotation.y = 0.35 * Math.sin(s * 2 - 0.8);
  rex.arms.forEach((a, i) => { a.rotation.x = -0.7 + 0.4 * Math.sin(s * 6 + i); });
  rex.head.rotation.x = 0.15 * Math.sin(s * 2.4);
  saucer.lights.forEach((l, i) => { (l.material as THREE.MeshStandardMaterial).emissiveIntensity = (Math.floor(s * 6) + i) % 4 === 0 ? 2.5 : 0.6; });
  saucer.hatch.rotation.x = THREE.MathUtils.lerp(P.UFO_HATCH.shut, P.UFO_HATCH.open, 0.5 + 0.5 * Math.sin(s));
  aliens.forEach((a, i) => { a.antennae.forEach((n, j) => { n.rotation.z = (j ? -1 : 1) * -0.35 + 0.3 * Math.sin(s * 9 + i + j); }); a.g.position.y = t.heightAt(a.g.position.x, a.g.position.z) + Math.abs(Math.sin(s * 5 + i)) * 0.06; });
  house.door.rotation.y = 0.7 + 0.7 * Math.sin(s * 1.5);
  ship.sail.scale.z = 1 + 0.3 * Math.sin(s * 2); ship.flag.rotation.y = Math.PI / 2 + 0.3 * Math.sin(s * 5);
  ship.cannons.forEach((c, i) => { c.rotation.y = (i ? 1 : -1) * Math.PI / 2 + 0.3 * Math.sin(s * 1.3); });
  ship.chest.getObjectByName('lid')!.rotation.x = -0.8 - 0.8 * Math.sin(s);
};
if (q.get('t')) pose(+q.get('t')!);

const cam = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.05, 200);
const dir = new THREE.Vector3(4.8, 7.0, 4.8).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), +(q.get('yaw') ?? 0));
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });
let frames = 0, s = 0;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta()); s += dt;
  if (anim) pose(s);
  lava.tick(dt);
  cam.position.copy(focus).addScaledVector(dir, dist); cam.lookAt(focus);
  renderer.render(scene, cam);
  if (++frames === 3) (window as any).__ready = true;
});
