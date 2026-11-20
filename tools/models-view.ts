// Dev-only lineup of the per-tier machine models: http://localhost:5181/tools/models.html?tier=Backyard
// ?tier=Sandbox|Backyard|Job%20Site  ?kind=dozer (close-up of one)  ?tip=1 (raise bed / arms / boom)  ?spin=1
import * as THREE from 'three';
import { Terrain } from '../src/terrain';
import { Dozer } from '../src/dozer';
import { Excavator } from '../src/excavator';
import { Truck } from '../src/truck';
import { SkidSteer } from '../src/skid';
import { mat } from '../src/machine';
import { THEMES, TierId } from '../src/themes';
import { SCALE } from '../src/scale';

const q = new URLSearchParams(location.search);
const tier = (q.get('tier') ?? 'Sandbox') as TierId;
const only = q.get('kind');
const tip = q.get('tip') === '1';
const th = THEMES[tier];
mat.yellow.color.set(th.yellow); mat.yellow.roughness = th.roughness; mat.dark.color.set(th.dark); mat.steel.color.set(th.steel);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(th.sky);
scene.add(new THREE.HemisphereLight(0xdfefff, 0x8a7a5a, 1.3));
const sun = new THREE.DirectionalLight(th.sun, 3);
sun.position.set(5, 9, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: th.dry, flatShading: true }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const terrain = new Terrain(8, 0.5);
const all = { dozer: new Dozer(terrain), excavator: new Excavator(terrain, () => null), skid: new SkidSteer(terrain), truck: new Truck(terrain), wagon: new Truck(terrain, 'wagon') };
const show = Object.entries(all).filter(([k]) => !only || k === only);
show.forEach(([, m], i) => {
  m.setTier(tier);
  m.mesh.position.set((i - (show.length - 1) / 2) * 1.7, 0, 0);
  m.mesh.rotation.y = +(q.get('yaw') ?? 0.6);
  scene.add(m.mesh);
  if (q.get('person') === '1') {
    // a 1.75 m person at this tier's scale, standing beside the machine
    const h = 1.75 / SCALE[tier].metersPerUnit, pm = new THREE.MeshStandardMaterial({ color: 0x4a7fc1, flatShading: true });
    const p = new THREE.Group();
    const legs = new THREE.Mesh(new THREE.BoxGeometry(h * 0.22, h * 0.47, h * 0.12), new THREE.MeshStandardMaterial({ color: 0x3b3b45, flatShading: true })); legs.position.y = h * 0.235;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(h * 0.28, h * 0.36, h * 0.14), pm); torso.position.y = h * 0.65;
    const head = new THREE.Mesh(new THREE.BoxGeometry(h * 0.14, h * 0.15, h * 0.14), new THREE.MeshStandardMaterial({ color: 0xe0b48f, flatShading: true })); head.position.y = h * 0.92;
    p.add(legs, torso, head); p.traverse(o => { o.castShadow = true; });
    p.position.set(m.mesh.position.x - 0.7, 0, 0.35); scene.add(p);
  }
  const a = m as any;
  if (m instanceof Excavator) {
    a.house.rotation.y = tip ? 0.5 : 0;
    a.boomPivot.rotation.x = tip ? -0.75 : -0.45; a.stickPivot.rotation.x = tip ? 0.9 : 1.55; a.bucketPivot.rotation.x = -(a.boomPivot.rotation.x + a.stickPivot.rotation.x) + (tip ? 0.75 : 0.2);   // gameplay: carry curl 0.75, dig 0.2
  }
  if (m instanceof SkidSteer) { a.arms.rotation.x = tip ? -1.05 : 0.094; a.bucketG.rotation.x = -a.arms.rotation.x - (tip ? -0.9 : 0.36) + 0.1; }
  if (m instanceof Truck && tip) a.bed.rotation.x = -0.8;
  if (m instanceof SkidSteer && tip) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.15, 8), new THREE.MeshBasicMaterial({ color: 0xff0044 })); c.position.set(0, 0.08, 0.96); m.mesh.add(c); }
  if (m instanceof Dozer && tip) a.bladeMesh.position.y = 0.2;
  if (!tip && a.load3d) a.load3d.visible = false;
});
document.getElementById('ui')!.textContent = `${tier}: ${show.map(([, m]) => th.names[m.kind]).join(' · ')}`;

const cam = new THREE.PerspectiveCamera(only ? 30 : 32, innerWidth / innerHeight, 0.1, 100);
const dist = +(q.get('dist') ?? (only ? 3.0 : 6.4));
const spin = q.get('spin') === '1';
let t = 0;
const m0 = show[0][1];
const fpv = q.get('fpv') === '1' && show.length === 1 ? show[0][1] as any : null;
renderer.setAnimationLoop(() => {
  t += 0.01;
  if (fpv) {
    // cab view with the controls waving through their range
    const ph = +(q.get('ph') ?? 1.2);
    for (const [i, ch] of ['drive', 'turn', 'left', 'right', 'swing', 'stick', 'boom', 'bucket', 'blade', 'lift', 'tilt', 'tip'].entries()) fpv.setCtl(ch, Math.sin(ph + i * 1.7));
    fpv.applyControls(1);
    m0.mesh.updateMatrixWorld(true);
    const e = fpv.eye.getWorldPosition(new THREE.Vector3()), l = fpv.eyeLook.getWorldPosition(new THREE.Vector3());
    cam.fov = 72; cam.near = 0.02; cam.updateProjectionMatrix();
    cam.position.copy(e); cam.lookAt(l);
    renderer.render(scene, cam);
    return;
  }
  const a = spin ? t : 0.0;
  cam.position.set(Math.sin(a) * dist * 0.8, dist * 0.62, Math.cos(a) * dist);
  const lk = (q.get('look') ?? '').split(',').map(Number);
  if (lk.length === 3) { cam.position.add(new THREE.Vector3(...lk)); cam.lookAt(lk[0], lk[1], lk[2]); } else cam.lookAt(0, only ? 0.3 : 0.35, 0);
  renderer.render(scene, cam);
});
(window as any).__ready = true;

// GLB override smoke test: builds a deliberately odd dozer (purple blade) laid out as a Blender export would be
(window as any).__exportTest = async () => {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const root = new THREE.Scene();
  const mk = (w: number, h: number, d: number, c: number, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c })); o.position.set(x, y, z); return o; };
  const body = mk(0.6, 0.3, 0.9, 0x44aa66, 0, 0.25, 0); body.name = 'body'; root.add(body);
  const stack = new THREE.Object3D(); stack.name = 'stack'; stack.position.set(0.15, 0.3, 0.2); body.add(stack);
  const blade = new THREE.Group(); blade.name = 'blade'; blade.position.set(0, 0, 0.55); root.add(blade);   // file position is ignored
  blade.add(mk(0.86, 0.22, 0.06, 0x8844ff, 0, 0.11, 0));
  const buf = await new GLTFExporter().parseAsync(root, { binary: true }) as ArrayBuffer;
  let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s);
};
