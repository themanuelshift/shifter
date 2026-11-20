import * as THREE from 'three';
import { bx, rbx, cyl, rod, prism, track, marker, cabEye, ram, part, mat, pm, hose, line, quickCoupler, seat, console_, joystick, lever, monitor } from './kit';
import type { Parts, Dims, Tier } from './index';

const AX = -0.05;   // the arm runs just right of centre (the cab sits on the left)

/** bent boom from the foot pin (0,0) to the stick pin (L,0), thickness t, hump height k */
function boomProfile(L: number, t: number, k: number): [number, number][] {
  const m = L * 0.45;
  return [[-t * 0.6, -t * 0.5], [m, k - t * 0.5], [L + t * 0.3, -t * 0.4], [L + t * 0.3, t * 0.5], [m, k + t * 0.6], [-t * 0.6, t * 0.6]];
}
/** stick from the boom pin (0,0) to the bucket pin (L,0), with a tail above the pin for the ram */
function stickProfile(L: number, t: number): [number, number][] {
  return [[-0.13, t * 0.6], [-0.1, t * 1.6], [0.05, t * 0.8], [L + t * 0.3, t * 0.4], [L + t * 0.3, -t * 0.5], [0, -t * 0.6]];
}
/** backhoe bucket side plate [z, y] around its pin: the opening and teeth face the cab (-z).
 *  Holds the load box (y -0.12..0, z -0.11..0.07). */
const BUCKET_SIDE: [number, number][] = [[0.1, 0.04], [0.11, -0.07], [0.05, -0.145], [-0.15, -0.15], [-0.07, -0.02], [-0.03, 0.05]];
const BUCKET_SHELL: [number, number][] = [[0.11, 0.04], [0.11, -0.07], [0.05, -0.145], [-0.15, -0.15], [-0.15, -0.12], [0.03, -0.118], [0.08, -0.06], [0.08, 0.04]];

function bucket(p: THREE.Object3D, w: number, shell: THREE.Material, sides: THREE.Material, teeth: THREE.Material | null) {
  prism(p, BUCKET_SHELL, w, shell, AX);
  for (const s of [1, -1]) prism(p, BUCKET_SIDE, 0.02, sides, AX + s * w / 2);
  if (teeth) for (let i = 0; i < 4; i++) bx(p, 0.03, 0.02, 0.05, teeth, AX + (i - 1.5) * w / 4.2, -0.14, -0.17);
}

export function excavatorModel(tier: Tier, d: Dims['excavator']): Parts {
  const body = part('body'), house = part('house'), boom = part('boom'), stick = part('stick'), bkt = part('bucket');
  const { L1, L2 } = d;

  if (tier === 'toy') {
    for (const s of [1, -1]) {
      rbx(body, 0.22, 0.2, 0.98, 0.08, pm.black, s * 0.27, 0.1, 0);
      for (const z of [-0.32, 0, 0.32]) cyl(body, 0.075, 0.03, pm.toyYellow, s * 0.385, 0.1, z, 'x', 10);
    }
    cyl(body, 0.22, 0.06, pm.red, 0, 0.2, 0, 'y', 12);
    rbx(house, 0.6, 0.22, 0.66, 0.07, mat.yellow, 0, 0.12, -0.04);
    rbx(house, 0.62, 0.24, 0.22, 0.08, pm.red, 0, 0.16, -0.37);                 // counterweight
    rbx(house, 0.28, 0.3, 0.3, 0.08, pm.toyGlass, 0.16, 0.38, 0.08);            // bubble cab
    rbx(house, 0.32, 0.07, 0.34, 0.035, pm.red, 0.16, 0.56, 0.08);
    for (const s of [1, -1]) { bx(house, 0.005, 0.06, 0.4, pm.white, s * 0.301, 0.13, -0.05); bx(house, 0.006, 0.025, 0.4, pm.blue, s * 0.302, 0.13, -0.05); }
    cyl(house, 0.04, 0.14, pm.red, -0.2, 0.3, -0.2, 'y', 8);
    cyl(house, 0.055, 0.03, pm.black, -0.2, 0.38, -0.2, 'y', 8);
    marker(house, 'stack', -0.2, 0.4, -0.2);
    cabEye(house, 0.16, 0.45, 0.15, 0.1, 0.18, 1.2);
    prism(boom, boomProfile(L1, 0.15, 0.12), 0.14, mat.yellow, AX);
    for (const z of [0, L1]) cyl(boom, 0.06, 0.18, pm.red, AX, 0, z, 'x', 10);
    prism(stick, stickProfile(L2, 0.11), 0.11, mat.yellow, AX);
    cyl(stick, 0.05, 0.15, pm.red, AX, 0, L2, 'x', 10);
    bucket(bkt, 0.32, pm.red, pm.red, null);
    return { body, house, boom, stick, bucket: bkt };
  }

  if (tier === 'compact') {
    // mini excavator: rubber tracks, backfill blade on the undercarriage, round tail, open canopy
    for (const s of [1, -1]) {
      track(body, 0.92, 0.17, 0.18, pm.rubber, s * 0.27, 0, 3);
      for (const z of [-0.36, 0.36]) cyl(body, 0.06, 0.19, mat.steel, s * 0.27, 0.085, z, 'x', 8);
      bx(body, 0.05, 0.06, 0.56, mat.dark, s * 0.27, 0.1, 0);
    }
    bx(body, 0.36, 0.1, 0.5, mat.dark, 0, 0.16, 0);
    cyl(body, 0.2, 0.05, mat.dark, 0, 0.2, 0, 'y', 12);
    for (const s of [1, -1]) rod(body, 0.025, mat.yellow, [s * 0.14, 0.14, 0.2], [s * 0.2, 0.09, 0.5]);
    prism(body, [[0.58, 0], [0.55, 0.06], [0.56, 0.13], [0.52, 0.13], [0.5, 0.0]], 0.66, mat.yellow);   // backfill blade
    rod(body, 0.018, mat.steel, [0, 0.18, 0.25], [0, 0.11, 0.5]);
    cyl(house, 0.31, 0.16, mat.yellow, 0, 0.1, -0.06, 'y', 14);                  // round tail
    cyl(house, 0.315, 0.07, mat.dark, 0, 0.06, -0.06, 'y', 14);                   // counterweight band
    bx(house, 0.2, 0.1, 0.18, mat.dark, 0, 0.12, 0.25);                          // swing bracket
    seat(house, 0.12, 0.2, -0.04);
    for (const s of [1, -1]) console_(house, 0.12 + s * 0.085, 0.28, 0.08);
    joystick(house, 0.205, 0.28, 0.1, 'stick', 'swing');                          // ISO: left = stick + swing
    joystick(house, 0.035, 0.28, 0.1, 'boom', 'bucket');                          //      right = boom + bucket
    lever(house, 0.145, 0.2, 0.17, 'left', 0.13);                                 // travel levers
    lever(house, 0.095, 0.2, 0.17, 'right', 0.13);
    bx(house, 0.2, 0.01, 0.14, mat.dark, 0.12, 0.185, 0.14);                       // floor plate
    for (const x of [0.26, -0.02]) for (const z of [0.16, -0.18]) bx(house, 0.025, 0.4, 0.025, mat.dark, x, 0.37, z); // canopy posts
    bx(house, 0.34, 0.03, 0.4, mat.yellow, 0.12, 0.58, -0.01);                    // canopy roof
    bx(house, 0.05, 0.03, 0.02, pm.lamp, 0.24, 0.56, 0.2);
    cyl(house, 0.018, 0.12, mat.dark, -0.18, 0.24, -0.24, 'y', 6);
    marker(house, 'stack', -0.18, 0.31, -0.24);
    cabEye(house, 0.12, 0.43, 0.0, 0.1, 0.15, 1.2);
    prism(boom, boomProfile(L1, 0.09, 0.1), 0.08, mat.yellow, AX);
    ram(house, [AX, 0.06, 0.32], marker(boom, 'ram_pin', AX, 0.03, 0.42), 0.022, 0.2);                  // boom ram
    ram(boom, [AX, 0.15, 0.42], marker(stick, 'ram_pin', AX, 0.1, -0.09), 0.018, 0.28);                  // stick ram
    for (const z of [0, L1]) cyl(boom, 0.035, 0.11, mat.steel, AX, 0, z, 'x', 8);
    prism(stick, stickProfile(L2, 0.07), 0.065, mat.yellow, AX);
    ram(stick, [AX, 0.09, 0.05], marker(bkt, 'ram_pin', AX, 0.045, 0.1), 0.016, 0.32);                  // bucket ram
    bucket(bkt, 0.26, mat.dark, mat.dark, mat.steel);
    // hydraulics: steel lines along the boom and stick, flexible hoses that bend across each joint
    for (const s of [1, -1]) {
      const x = AX + s * 0.03, xs = AX + s * 0.04;
      line(boom, [[x, 0.065, 0.12], [x, 0.165, 0.45], [x, 0.085, 0.86]]);
      hose(house, [x, 0.17, 0.2], marker(boom, 'hose_pin', x, 0.065, 0.12), [0, 0.05, -0.03]);
      hose(boom, [x, 0.085, 0.86], marker(stick, 'hose_pin', x, 0.12, -0.02), [0, 0.09, 0.05]);
      line(stick, [[xs, 0.02, 0.05], [xs, 0.0, 0.72]]);
      hose(stick, [xs, 0.0, 0.72], marker(bkt, 'hose_pin', AX + s * 0.070, 0.065, 0.02), [0, 0, 0.06]);
    }
    quickCoupler(bkt, AX, 0.16, mat.dark);
    return { body, house, boom, stick, bucket: bkt };
  }

  // ~20 t excavator: steel-roller undercarriage, full cab, handrails, big counterweight, boom and stick rams
  for (const s of [1, -1]) {
    track(body, 0.96, 0.18, 0.2, pm.rubber, s * 0.27, 0, 2);
    bx(body, 0.08, 0.08, 0.66, mat.yellow, s * 0.27, 0.1, 0);                    // track frame
    for (let z = -0.27; z <= 0.28; z += 0.135) cyl(body, 0.035, 0.04, mat.steel, s * 0.375, 0.045, z, 'x', 8);
    cyl(body, 0.085, 0.21, mat.steel, s * 0.27, 0.09, -0.39, 'x', 9);
    cyl(body, 0.075, 0.21, mat.steel, s * 0.27, 0.09, 0.39, 'x', 9);
  }
  bx(body, 0.38, 0.1, 0.5, mat.dark, 0, 0.16, 0);
  cyl(body, 0.22, 0.05, mat.dark, 0, 0.2, 0, 'y', 14);
  bx(house, 0.62, 0.1, 0.72, mat.dark, 0, 0.05, -0.05);                          // deck
  bx(house, 0.3, 0.16, 0.36, mat.yellow, -0.15, 0.18, -0.12);                     // engine bay
  bx(house, 0.24, 0.12, 0.2, mat.yellow, -0.17, 0.16, 0.15);                      // tank / toolbox
  prism(house, [[-0.5, 0.06], [-0.5, 0.28], [-0.44, 0.33], [-0.28, 0.33], [-0.28, 0.06]], 0.64, mat.yellow); // counterweight
  bx(house, 0.6, 0.02, 0.04, mat.dark, 0, 0.27, -0.502);
  bx(house, 0.26, 0.06, 0.32, mat.dark, 0.17, 0.13, 0.1);                         // cab base
  bx(house, 0.24, 0.3, 0.3, mat.glass, 0.17, 0.31, 0.1);                          // cab glass
  for (const x of [0.29, 0.05]) for (const z of [0.25, -0.05]) bx(house, 0.025, 0.3, 0.025, mat.dark, x, 0.31, z);
  bx(house, 0.27, 0.035, 0.33, mat.yellow, 0.17, 0.475, 0.1);                     // cab roof
  bx(house, 0.05, 0.03, 0.02, pm.lamp, 0.12, 0.45, 0.265);
  cyl(house, 0.035, 0.04, pm.beacon, 0.22, 0.51, 0.02, 'y', 8);
  for (const s of [1, -1]) bx(house, 0.03, 0.06, 0.02, mat.dark, s * 0.3, 0.3, 0.2);   // mirrors
  // right-side handrails on the deck
  rod(house, 0.01, mat.steel, [-0.3, 0.38, 0.2], [-0.3, 0.38, -0.25]);
  for (const z of [0.2, -0.02, -0.25]) rod(house, 0.01, mat.steel, [-0.3, 0.26, z], [-0.3, 0.38, z]);
  cyl(house, 0.024, 0.18, mat.dark, -0.2, 0.33, -0.2, 'y', 6);
  marker(house, 'stack', -0.2, 0.43, -0.2);
  cabEye(house, 0.17, 0.4, 0.08, 0.11, 0.2, 1.2);
  seat(house, 0.17, 0.19, 0.0);
  for (const s of [1, -1]) console_(house, 0.17 + s * 0.075, 0.3, 0.16, 0.8);
  joystick(house, 0.245, 0.3, 0.18, 'stick', 'swing', 0.7);
  joystick(house, 0.095, 0.3, 0.18, 'boom', 'bucket', 0.7);
  lever(house, 0.19, 0.17, 0.22, 'left', 0.12);
  lever(house, 0.15, 0.17, 0.22, 'right', 0.12);
  monitor(house, 0.275, 0.31, 0.235, -0.5, 0.6);
  bx(house, 0.004, 0.09, 0.003, mat.dark, 0.22, 0.25, 0.247, 0, 0, 0.5);             // wiper
  bx(house, 0.18, 0.12, 0.18, mat.dark, AX, 0.08, 0.24);                          // boom foot
  prism(boom, boomProfile(L1, 0.12, 0.13), 0.11, mat.yellow, AX);
  for (const s of [1, -1]) ram(house, [AX + s * 0.075, 0.05, 0.34], marker(boom, 'ram_pin', AX + s * 0.075, 0.05, 0.45), 0.026, 0.22);  // twin boom rams
  ram(boom, [AX, 0.2, 0.42], marker(stick, 'ram_pin', AX, 0.13, -0.1), 0.024, 0.3);                    // stick ram (rides on top)
  cyl(boom, 0.05, 0.17, mat.steel, AX, 0, 0, 'x', 10);
  cyl(boom, 0.05, 0.15, mat.steel, AX, 0, L1, 'x', 10);
  prism(stick, stickProfile(L2, 0.09), 0.085, mat.yellow, AX);
  ram(stick, [AX, 0.11, 0.02], marker(bkt, 'ram_pin', AX, 0.045, 0.1), 0.02, 0.34);                   // bucket ram
  cyl(stick, 0.04, 0.12, mat.steel, AX, 0, L2, 'x', 10);
  for (const s of [1, -1]) rod(bkt, 0.012, mat.dark, [AX + s * 0.05, 0.02, 0.02], [AX + s * 0.05, 0.08, 0.12]);  // H-link
  bucket(bkt, 0.3, mat.yellow, mat.yellow, mat.steel);
  // hydraulics: steel lines along the boom and stick, flexible hoses that bend across each joint
  for (const s of [1, -1]) {
    const x = AX + s * 0.035, xs = AX + s * 0.05;
    line(boom, [[x, 0.085, 0.12], [x, 0.22, 0.45], [x, 0.11, 0.86]]);
    hose(house, [x, 0.15, 0.2], marker(boom, 'hose_pin', x, 0.085, 0.12), [0, 0.06, -0.03]);
    hose(boom, [x, 0.11, 0.86], marker(stick, 'hose_pin', x, 0.12, -0.02), [0, 0.1, 0.06]);
    line(stick, [[xs, 0.03, 0.05], [xs, 0.0, 0.72]]);
    hose(stick, [xs, 0.0, 0.72], marker(bkt, 'hose_pin', AX + s * 0.090, 0.065, 0.02), [0, 0, 0.06]);
  }
  quickCoupler(bkt, AX, 0.2, mat.dark);
  bx(bkt, 0.3, 0.025, 0.04, mat.steel, AX, -0.14, -0.14);
  return { body, house, boom, stick, bucket: bkt };
}
