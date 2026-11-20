import * as THREE from 'three';
import { Person } from './people';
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
    // the homeowner keeping an eye on the job, the kid running about, the neighbour by the far fence
    g.add(new Person({ civ: 2, heightM: 1.75, spots: [[7.4, 1.4], [7.8, -1.6], [7.3, 3.9]], fidgets: ['hips', 'sip', 'armsfolded', 'watch', 'think', 'idle'], wander: 0.35 },
      U, person(1.75 * U, 0x4a7fc1, 0x3b3b45)).root);
    g.add(new Person({ civ: 3, heightM: 1.15, spots: [[7.6, 2.4], [8.4, 0.2], [7.1, 4.8], [8.8, -2.6], [6.9, -4.6]], fidgets: ['idle', 'lookl', 'lookr', 'wave', 'cheer'], runs: true, wander: 0.7 },
      U, person(1.1 * U, 0xe0413a, 0x2a4fa8)).root);
    g.add(new Person({ civ: 4, heightM: 1.8, spots: [[-8.4, -6.6], [-6.8, -7.6]], fidgets: ['phone', 'lookl', 'wave', 'idle', 'watch'], wander: 0.25 },
      U, person(1.8 * U, 0x3fa0a0, 0x5b4a3a)).root);
  } else {
    // hi-vis crew by the site office, one holding a survey staff
    const crew: [number, [number, number][], ('armsfolded' | 'think' | 'phone' | 'point' | 'watch' | 'hips' | 'idle' | 'thumbsup')[], number][] = [
      [1, [[8.9, -2.8], [8.3, 0.8], [9.4, -5.2]], ['armsfolded', 'think', 'point', 'idle'], 0.45],
      [5, [[9.6, -2.2], [8.5, 3.2], [7.9, -6.4]], ['phone', 'watch', 'hips', 'idle'], 0.4],
      [6, [[9.9, -3.4], [10.2, 1.6]], ['hips', 'think', 'thumbsup', 'armsfolded'], 0.3],
    ];
    for (const [n, spots, fidgets, wander] of crew)
      g.add(new Person({ civ: n, heightM: 1.8, spots, fidgets, wander, site: true }, U, person(1.8 * U, 0xd8f02a, 0x2f3540, 0xd9a882, 0xf4f4f4)).root);
    const staff = new THREE.Group();
    const sh = 2.0 * U / 8; // a 2 m staff in 25 cm bands
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.03, sh, 0.03), M(i % 2 ? 0xe0413a : 0xf4f4f4, 0.5)); seg.position.y = sh / 2 + i * sh; staff.add(seg);
    }
    staff.position.set(9.18, 0, -2.8); g.add(staff);
  }
  return g;
}
