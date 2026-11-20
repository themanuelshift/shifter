import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { TierId } from './themes';

// How big is a game unit in each tier, and props that make that readable at a glance.
export const SCALE: Record<TierId, { metersPerUnit: number; bar: number; label: string; who: string }> = {
  Sandbox: { metersPerUnit: 0.15, bar: 2, label: '30 cm', who: 'toy scale: the dozer is about the size of a shoebox' },
  Backyard: { metersPerUnit: 3, bar: 5 / 3, label: '5 m', who: 'compact gear: about twice the height of a person' },
  'Job Site': { metersPerUnit: 5, bar: 2, label: '10 m', who: 'full size: a crawler dozer is ~5 m long' },
};

const M = (c: number, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: r });

/** a low-poly person `h` units tall */
function person(h: number, shirt: number, pants: number, skin = 0xe0b48f, hat?: number) {
  const g = new THREE.Group();
  const u = h / 1.8; // build at 1.8 "m" then scale
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x * u, y * u, z * u); m.castShadow = true; g.add(m); return m;
  };
  const pm = M(pants), sm = M(shirt), km = M(skin, 0.6);
  add(new THREE.BoxGeometry(0.16 * u, 0.85 * u, 0.18 * u), pm, -0.11, 0.43, 0);
  add(new THREE.BoxGeometry(0.16 * u, 0.85 * u, 0.18 * u), pm, 0.11, 0.43, 0);
  add(new THREE.BoxGeometry(0.46 * u, 0.62 * u, 0.26 * u), sm, 0, 1.17, 0);
  add(new THREE.BoxGeometry(0.12 * u, 0.6 * u, 0.13 * u), sm, -0.3, 1.15, 0);
  add(new THREE.BoxGeometry(0.12 * u, 0.6 * u, 0.13 * u), sm, 0.3, 1.15, 0);
  add(new THREE.IcosahedronGeometry(0.15 * u, 0), km, 0, 1.63, 0);
  if (hat !== undefined) add(new THREE.CylinderGeometry(0.17 * u, 0.19 * u, 0.1 * u, 8), M(hat, 0.4), 0, 1.76, 0);
  return g;
}

// Synty Sidekick civilians (public/models/people/civilian_NN.glb, built from the developer's own licence and kept out
// of the public repo). If a file is there it replaces the blocky stand-in; if not, the stand-in stays.
const loader = new GLTFLoader();
const cache = new Map<number, Promise<THREE.Object3D | null>>();
function civilian(n: number) {
  if (!cache.has(n)) cache.set(n, new Promise(res => loader.load(`models/people/civilian_${String(n).padStart(2, '0')}.glb`,
    g => { g.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); res(g.scene); },
    undefined, () => res(null))));
  return cache.get(n)!;
}

/** hi-vis vest and hard hat over a civilian, sized to a height of h units */
function siteGear(h: number) {
  const g = new THREE.Group(), u = h / 1.8;
  const vest = new THREE.MeshStandardMaterial({ color: 0xe2f53a, roughness: 0.6, emissive: 0x222a00 });
  const strip = new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.25, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * u, 0.19 * u, 0.42 * u, 10, 1, true), vest);
  body.position.y = 1.22 * u; body.scale.z = 0.72; g.add(body);
  for (const y of [1.08, 1.2]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.205 * u, 0.205 * u, 0.035 * u, 10, 1, true), strip); b.position.y = y * u; b.scale.z = 0.73; g.add(b); }
  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.135 * u, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.35 }));
  hat.position.y = 1.72 * u; hat.scale.set(1, 0.8, 1.12); g.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * u, 0.16 * u, 0.012 * u, 12), hat.material); brim.position.set(0, 1.72 * u, 0.025 * u); brim.scale.z = 1.2; g.add(brim);
  g.traverse(o => { o.castShadow = true; });
  return g;
}

/** a person h units tall: the stand-in now, a Sidekick civilian as soon as it has loaded */
function realPerson(h: number, n: number, standIn: THREE.Group, site = false) {
  const g = new THREE.Group();
  g.add(standIn);
  civilian(n).then(src => {
    if (!src) return;
    const c = src.clone(true);
    const box = new THREE.Box3().setFromObject(c);
    c.scale.setScalar(h / Math.max(0.1, box.max.y - box.min.y));
    g.remove(standIn); g.add(c);
    if (site) g.add(siteGear(h));
  });
  return g;
}

/** a toy action figure (blocky minifig) */
function minifig(h: number, body: number) {
  const g = new THREE.Group();
  const add = (w: number, hh: number, d: number, c: number, y: number, x = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * h, hh * h, d * h), M(c, 0.35)); m.position.set(x * h, y * h, 0); m.castShadow = true; g.add(m);
  };
  add(0.18, 0.4, 0.2, 0x2a4fa8, 0.2, -0.1); add(0.18, 0.4, 0.2, 0x2a4fa8, 0.2, 0.1);
  add(0.42, 0.34, 0.22, body, 0.57);
  add(0.24, 0.22, 0.24, 0xf7d23a, 0.86);
  return g;
}

export function buildScaleProps(id: TierId): THREE.Group {
  const g = new THREE.Group();
  const U = 1 / SCALE[id].metersPerUnit;  // units per metre
  if (id === 'Sandbox') {
    // two action figures on the sandbox rim, and a tape measure along the front edge
    const a = minifig(0.04 * U, 0xe0413a); a.position.set(5.6, 0.9, 6.2); a.rotation.y = -0.6; g.add(a);
    const b = minifig(0.04 * U, 0x3fa34d); b.position.set(4.9, 0.9, 6.2); b.rotation.y = 0.4; g.add(b);
    const tape = new THREE.Group();
    const len = 1.5 * U; // 1.5 m of tape
    const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.01, 0.16), M(0xf2c418, 0.5)); strip.position.x = len / 2; tape.add(strip);
    const tick = M(0x1d1d1d, 0.6);
    for (let cm = 0; cm <= 150; cm += 5) {
      const big = cm % 10 === 0;
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.012, big ? 0.12 : 0.06), tick);
      t.position.set(cm / 100 * U, 0.006, big ? -0.02 : -0.05); tape.add(t);
    }
    const caseM = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.55), M(0xf2c418, 0.4)); caseM.position.set(-0.3, 0.2, 0); tape.add(caseM);
    tape.position.set(-5.2, 0.91, 6.22);
    g.add(tape);
  } else if (id === 'Backyard') {
    // the homeowner, mug in hand, supervising from the lawn
    const p = realPerson(1.75 * U, 2, person(1.75 * U, 0x4a7fc1, 0x3b3b45)); // 1.75 m, hands on hips
    p.position.set(7.4, 0, 1.4); p.rotation.y = -1.9; g.add(p);
    const kid = realPerson(1.15 * U, 3, person(1.1 * U, 0xe0413a, 0x2a4fa8)); kid.position.set(7.6, 0, 2.4); kid.rotation.y = -2.1; g.add(kid);
    // the neighbour, waving from by the fence
    const nb = realPerson(1.8 * U, 4, person(1.8 * U, 0x3fa0a0, 0x5b4a3a)); nb.position.set(-8.4, 0, -6.6); nb.rotation.y = 0.8; g.add(nb);
  } else {
    // hi-vis crew by the site office, one holding a survey staff
    for (const [x, z, r, n] of [[8.9, -2.8, -1.4, 1], [9.6, -2.2, -2.0, 5], [9.9, -3.4, -1.7, 6]] as const) {
      const w = realPerson(1.8 * U, n, person(1.8 * U, 0xd8f02a, 0x2f3540, 0xd9a882, 0xf4f4f4), true); w.position.set(x, 0, z); w.rotation.y = r; g.add(w);
    }
    const staff = new THREE.Group();
    const sh = 2.0 * U / 8; // a 2 m staff in 25 cm bands
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.03, sh, 0.03), M(i % 2 ? 0xe0413a : 0xf4f4f4, 0.5)); seg.position.y = sh / 2 + i * sh; staff.add(seg);
    }
    staff.position.set(9.18, 0, -2.8); g.add(staff);
  }
  return g;
}
