import * as THREE from 'three';
import { bx, rbx, cyl, rod, prism, track, wheel, marker, cabEye, ram, part, mat, pm, seat, joystick, monitor } from './kit';
import type { Parts, Dims, Tier } from './index';

// Arms pivot at body (0, 0.9, -0.12) on towers behind the cab; the bucket pin is at arms-local (0, -0.754, 0.609).
const PIN: [number, number] = [0.609, -0.754];
const PIVOT: [number, number] = [-0.12, 0.9];

/** loader arm side profile [z, y] from the rear pivot to the bucket pin: runs forward then drops */
function armProfile(t: number): [number, number][] {
  return [[-0.06, t * 0.7], [0.42, -0.1 + t * 0.6], [PIN[0] + t * 0.5, PIN[1] + 0.06], [PIN[0] - t * 0.4, PIN[1] - t * 0.5], [0.36, -0.1 - t * 0.6], [-0.06, -t * 0.7]];
}

/** lift-arm towers rising behind the cab to the arm pivot */
function towers(p: THREE.Object3D, m: THREE.Material, w: number) {
  const [z, y] = PIVOT;
  for (const s of [1, -1]) prism(p, [[z - 0.14, 0.3], [z - 0.06, y + 0.05], [z + 0.05, y + 0.05], [z + 0.06, 0.3]], w, m, s * 0.235);
  cyl(p, 0.035, 0.62, mat.steel, 0, y, z, 'x', 8);
}

/** bucket shell [z, y] around its pin; holds the load box (y -0.09..0.03, z 0..0.16) */
function bucketShell(teeth: boolean): [number, number][] {
  return [[-0.04, 0.12], [-0.04, -0.09], [0.0, -0.12], [teeth ? 0.22 : 0.2, -0.12], [0.2, -0.095], [0.0, -0.095], [-0.015, -0.07], [-0.015, 0.12]];
}

function bucket(p: THREE.Object3D, w: number, m: THREE.Material, side: THREE.Material, teeth: boolean) {
  prism(p, bucketShell(teeth), w, m);
  for (const s of [1, -1]) prism(p, [[-0.04, 0.12], [-0.04, -0.1], [0.0, -0.12], [0.2, -0.12], [0.09, 0.05]], 0.02, side, s * w / 2);
  if (teeth) for (let i = 0; i < 5; i++) bx(p, 0.03, 0.02, 0.05, mat.steel, (i - 2) * w / 5.2, -0.11, 0.23);
}

export function skidModel(tier: Tier, d: Dims['skid']): Parts {
  const body = part('body'), arms = part('arms'), bkt = part('bucket');
  const W = d.bucketW;

  if (tier === 'toy') {
    // toy loader: huge wheels, rounded tub body, bubble cab, red arms
    let n = 0;
    for (const z of [0.2, -0.22]) for (const x of [0.31, -0.31]) wheel(body, `wheel_${n++}`, 0.15, 0.14, pm.black, pm.toyYellow, x, 0.15, z, { hubR: 0.6 });
    rbx(body, 0.46, 0.24, 0.72, 0.08, mat.yellow, 0, 0.29, -0.03);
    rbx(body, 0.4, 0.3, 0.34, 0.09, pm.toyGlass, 0, 0.54, 0.0);
    rbx(body, 0.46, 0.07, 0.42, 0.035, pm.red, 0, 0.72, -0.02);
    rbx(body, 0.48, 0.2, 0.14, 0.06, pm.red, 0, 0.33, -0.42);                   // engine hump
    for (const s of [1, -1]) { bx(body, 0.005, 0.06, 0.36, pm.white, s * 0.231, 0.3, -0.05); bx(body, 0.006, 0.025, 0.36, pm.blue, s * 0.232, 0.3, -0.05); }
    cyl(body, 0.035, 0.14, pm.red, 0.14, 0.48, -0.37, 'y', 8);
    cyl(body, 0.05, 0.03, pm.black, 0.14, 0.56, -0.37, 'y', 8);
    marker(body, 'stack', 0.14, 0.58, -0.37);
    cabEye(body, 0, 0.58, 0.02, 0, 0.24, 1.3);
    for (const s of [1, -1]) prism(arms, armProfile(0.09), 0.06, pm.red, s * 0.27);
    rbx(arms, 0.6, 0.06, 0.06, 0.025, pm.red, 0, -0.42, 0.5);
    towers(body, pm.red, 0.07);
    bucket(bkt, W + 0.02, mat.yellow, mat.yellow, false);
    return { body, arms, bucket: bkt };
  }

  if (tier === 'compact') {
    // skid steer: four lugged tyres, cage front and side screens, rear engine door, lift rams
    let n = 0;
    for (const z of [0.2, -0.22]) for (const x of [0.3, -0.3]) wheel(body, `wheel_${n++}`, 0.13, 0.12, pm.rubber, mat.steel, x, 0.13, z, { tread: true });
    bx(body, 0.44, 0.2, 0.74, mat.yellow, 0, 0.27, -0.03);                      // main frame
    bx(body, 0.48, 0.03, 0.62, mat.dark, 0, 0.17, -0.02);                       // fender skirts
    bx(body, 0.4, 0.04, 0.38, mat.dark, 0, 0.39, 0.0);                          // cab floor
    for (const x of [0.19, -0.19]) for (const z of [0.17, -0.18]) bx(body, 0.03, 0.32, 0.03, mat.dark, x, 0.55, z);
    bx(body, 0.44, 0.04, 0.42, mat.yellow, 0, 0.72, -0.01);                     // roof
    for (let i = -2; i <= 2; i++) bx(body, 0.012, 0.3, 0.012, mat.dark, i * 0.07, 0.55, 0.175);   // front cage bars
    for (const s of [1, -1]) {
      for (let i = 0; i < 3; i++) bx(body, 0.01, 0.3, 0.012, mat.dark, s * 0.195, 0.55, 0.08 - i * 0.1); // side screens
      bx(body, 0.01, 0.012, 0.32, mat.dark, s * 0.195, 0.5, -0.01);
      ram(body, [s * 0.32, 0.36, -0.3], marker(arms, 'ram_pin', s * 0.32, -0.08, 0.3), 0.022, 0.42);   // lift ram
      ram(arms, [s * 0.2, -0.16, 0.4], marker(bkt, 'ram_pin', s * 0.2, 0.1, -0.04), 0.016, 0.26);       // tilt ram
    }
    seat(body, 0, 0.43, -0.08);
    joystick(body, 0.1, 0.5, 0.1, 'drive', 'turn');                              // left: drive and steer
    joystick(body, -0.1, 0.5, 0.1, 'lift', 'tilt');                              // right: arms (pull to lift) and bucket
    bx(body, 0.44, 0.24, 0.16, mat.yellow, 0, 0.36, -0.44);                     // engine
    bx(body, 0.34, 0.16, 0.01, mat.dark, 0, 0.36, -0.525);                       // rear door
    for (let i = 0; i < 3; i++) bx(body, 0.3, 0.01, 0.012, mat.steel, 0, 0.32 + i * 0.04, -0.53);
    for (const x of [0.18, -0.18]) bx(body, 0.05, 0.04, 0.01, pm.tail, x, 0.43, -0.53);
    for (const x of [0.15, -0.15]) bx(body, 0.05, 0.03, 0.02, pm.lamp, x, 0.7, 0.2);
    cyl(body, 0.02, 0.12, mat.dark, 0.14, 0.53, -0.4, 'y', 6);
    marker(body, 'stack', 0.14, 0.6, -0.4);
    cabEye(body, 0, 0.6, 0.0, 0, 0.24, 1.3);
    for (const s of [1, -1]) prism(arms, armProfile(0.07), 0.05, mat.yellow, s * 0.27);
    bx(arms, 0.56, 0.05, 0.05, mat.yellow, 0, -0.42, 0.5);
    towers(body, mat.yellow, 0.05);
    bucket(bkt, W, mat.dark, mat.dark, false);
    bx(bkt, W, 0.02, 0.04, mat.steel, 0, -0.11, 0.2);
    return { body, arms, bucket: bkt };
  }

  // big skid steer / compact track loader: rubber tracks, glass door cab, beacon, toothed bucket
  for (const s of [1, -1]) {
    track(body, 0.82, 0.2, 0.15, pm.rubber, s * 0.29, -0.01, 3);
    for (const z of [-0.3, 0.28]) cyl(body, 0.075, 0.16, mat.steel, s * 0.29, 0.1, z, 'x', 8);
    for (const z of [-0.1, 0.08]) cyl(body, 0.035, 0.16, mat.steel, s * 0.29, 0.04, z, 'x', 8);
    bx(body, 0.04, 0.07, 0.5, mat.dark, s * 0.29, 0.1, -0.01);
    ram(body, [s * 0.32, 0.38, -0.3], marker(arms, 'ram_pin', s * 0.32, -0.08, 0.3), 0.026, 0.42);    // lift ram
    bx(body, 0.06, 0.02, 0.08, mat.steel, s * 0.25, 0.22, 0.2);                       // step
  }
  bx(body, 0.44, 0.24, 0.76, mat.yellow, 0, 0.32, -0.04);
  bx(body, 0.4, 0.04, 0.38, mat.dark, 0, 0.45, 0.0);
  bx(body, 0.38, 0.3, 0.34, mat.glass, 0, 0.6, -0.01);                            // cab glass
  for (const x of [0.2, -0.2]) for (const z of [0.17, -0.19]) bx(body, 0.035, 0.32, 0.035, mat.dark, x, 0.6, z);
  bx(body, 0.38, 0.02, 0.012, mat.dark, 0, 0.56, 0.17);                            // door frame
  bx(body, 0.012, 0.3, 0.012, mat.dark, 0.0, 0.6, 0.175);
  bx(body, 0.46, 0.05, 0.44, mat.yellow, 0, 0.78, -0.01);                          // roof
  cyl(body, 0.035, 0.045, pm.beacon, -0.12, 0.825, -0.12, 'y', 8);
  for (const x of [0.15, -0.15]) bx(body, 0.06, 0.035, 0.02, pm.lamp, x, 0.76, 0.22);
  bx(body, 0.46, 0.28, 0.18, mat.yellow, 0, 0.4, -0.45);                           // engine
  bx(body, 0.36, 0.2, 0.01, mat.dark, 0, 0.4, -0.545);
  for (let i = 0; i < 4; i++) bx(body, 0.32, 0.01, 0.012, mat.steel, 0, 0.33 + i * 0.045, -0.55);
  for (const x of [0.19, -0.19]) bx(body, 0.05, 0.05, 0.01, pm.tail, x, 0.5, -0.55);
  cyl(body, 0.022, 0.14, mat.dark, 0.14, 0.6, -0.42, 'y', 6);
  marker(body, 'stack', 0.14, 0.68, -0.42);
  cabEye(body, 0, 0.64, 0.0, 0, 0.24, 1.3);
  seat(body, 0, 0.49, -0.08);
  joystick(body, 0.1, 0.55, 0.1, 'drive', 'turn', 0.7);
  joystick(body, -0.1, 0.55, 0.1, 'lift', 'tilt', 0.7);
  monitor(body, 0.15, 0.66, 0.15, -0.5, 0.7);
  for (const s of [1, -1]) {
    prism(arms, armProfile(0.085), 0.055, mat.yellow, s * 0.27);
    ram(arms, [s * 0.2, -0.16, 0.4], marker(bkt, 'ram_pin', s * 0.2, 0.1, -0.04), 0.018, 0.26);       // tilt ram
  }
  bx(arms, 0.58, 0.06, 0.06, mat.yellow, 0, -0.42, 0.5);
  towers(body, mat.yellow, 0.06);
  bucket(bkt, W, mat.yellow, mat.yellow, true);
  return { body, arms, bucket: bkt };
}
