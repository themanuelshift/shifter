import * as THREE from 'three';
import { bx, rbx, cyl, rod, prism, track, wheel, marker, cabEye, ram, part, mat, pm, seat, lever, steeringWheel, monitor } from './kit';
import type { Parts, Dims, Tier } from './index';

/** open-backed tipper body. Bed-local: hinge at origin, floor runs forward to L, walls wallH tall. */
function tipper(p: THREE.Object3D, L: number, HW: number, wallH: number, m: THREE.Material, o: { round?: boolean; flare?: number; head?: number; tail?: boolean } = {}) {
  const t = 0.04, f = o.flare ?? 0;
  const B = o.round ? (w: number, h: number, dd: number, x: number, y: number, z: number) => rbx(p, w, h, dd, 0.018, m, x, y, z)
    : (w: number, h: number, dd: number, x: number, y: number, z: number) => bx(p, w, h, dd, m, x, y, z);
  B(HW * 2 + 0.08, t, L, 0, t / 2, L / 2);                                         // floor
  for (const s of [1, -1]) {
    const w = o.round ? rbx(p, t, wallH + 0.02, L, 0.018, m, 0, 0, 0) : bx(p, t, wallH + 0.02, L, m, 0, 0, 0);
    w.position.set(s * (HW + 0.02 + Math.sin(f) * wallH / 2), wallH / 2 + 0.02, L / 2);
    w.rotation.z = -s * f;
  }
  B(HW * 2 + 0.08 + 2 * Math.sin(f) * wallH, (o.head ?? wallH) + 0.06, t, 0, (o.head ?? wallH) / 2 + 0.05, L);   // headboard
  if (o.tail) B(HW * 2 + 0.08, wallH, t, 0, wallH / 2 + 0.02, 0);                  // tailboard (carts)
}

export function truckModel(tier: Tier, d: Dims['truck']): Parts {
  const body = part('body'), bed = part('bed');
  const L = d.bf1 - d.bf0, HW = d.bhw, H = d.wallH;
  let n = 0;

  if (tier === 'toy') {
    // Tonka-ish: two big axles, chunky rounded cab and hood, chrome grille, red tipper with a big cab guard
    for (const z of [0.48, -0.44]) for (const x of [0.42, -0.42]) wheel(body, `wheel_${n++}`, 0.19, 0.15, pm.black, pm.white, x, 0.19, z, { hubR: 0.5 });
    rbx(body, 0.5, 0.12, 1.4, 0.04, pm.black, 0, 0.22, 0.0);                      // chassis
    rbx(body, 0.98, 0.05, 0.36, 0.02, mat.yellow, 0, 0.4, 0.48);                 // front fenders
    rbx(body, 0.7, 0.2, 0.36, 0.07, mat.yellow, 0, 0.36, 0.56);                   // hood
    rbx(body, 0.66, 0.34, 0.3, 0.08, mat.yellow, 0, 0.5, 0.3);                    // cab
    for (const s of [1, -1]) rbx(body, 0.02, 0.15, 0.2, 0.01, pm.toyGlass, s * 0.33, 0.56, 0.3);
    rbx(body, 0.56, 0.15, 0.02, 0.01, pm.toyGlass, 0, 0.56, 0.455);
    bx(body, 0.42, 0.12, 0.02, pm.chrome, 0, 0.36, 0.745);                        // grille
    for (const x of [0.25, -0.25]) cyl(body, 0.045, 0.03, pm.white, x, 0.38, 0.745, 'z', 10);
    rbx(body, 0.78, 0.08, 0.08, 0.03, pm.black, 0, 0.25, 0.77);                   // bumper
    cyl(body, 0.035, 0.24, pm.chrome, 0.3, 0.58, 0.18, 'y', 8);
    marker(body, 'stack', 0.3, 0.71, 0.18);
    cabEye(body, 0, 0.58, 0.36, 0, 0.3, 1.8);
    tipper(bed, L, HW, H, pm.red, { round: true });
    ram(body, [0, 0.27, -0.12], marker(bed, 'ram_pin', 0, 0, 0.5), 0.03, 0.1, pm.black, pm.chrome);   // chunky hoist
    rbx(bed, HW * 2 + 0.1, 0.05, 0.36, 0.02, pm.red, 0, H + 0.06, L + 0.16);      // big cab guard over the cab
    for (const s of [1, -1]) { bx(bed, 0.005, 0.05, L * 0.6, pm.white, s * (HW + 0.042), H * 0.55, L / 2); }
    return { body, bed };
  }

  if (tier === 'compact') {
    // mini tracked dumper (power barrow): rubber tracks, stand-on operator platform up front, tipping skip behind
    // drawn at 65% inside the gameplay footprint so it reads as ~2.8 m long next to Backyard people (3 m/unit)
    Object.assign(body.userData, { visualScale: 0.65, visualOriginZ: -0.25 });
    for (const s of [1, -1]) {
      track(body, 1.3, 0.2, 0.18, pm.rubber, s * 0.25, -0.1, 3);
      for (const z of [-0.65, 0.45]) cyl(body, 0.075, 0.19, mat.steel, s * 0.25, 0.1, z, 'x', 8);
      for (const z of [-0.35, -0.1, 0.15]) cyl(body, 0.035, 0.19, mat.steel, s * 0.25, 0.04, z, 'x', 8);
      bx(body, 0.05, 0.06, 0.9, mat.dark, s * 0.25, 0.12, -0.1);
    }
    bx(body, 0.44, 0.08, 1.2, mat.dark, 0, 0.24, -0.12);                         // chassis
    bx(body, 0.5, 0.2, 0.3, mat.yellow, 0, 0.38, 0.38);                          // engine box
    bx(body, 0.4, 0.1, 0.01, mat.dark, 0, 0.4, 0.535);                            // engine grille
    bx(body, 0.44, 0.03, 0.18, mat.steel, 0, 0.12, 0.62);                         // standing plate
  for (const x of [0.2, -0.2]) bx(body, 0.03, 0.12, 0.03, mat.dark, x, 0.18, 0.56);
    for (const x of [0.17, -0.17]) rod(body, 0.018, mat.dark, [x, 0.13, 0.71], [x, 0.55, 0.75]);  // control tower (waist height for a stand-on operator)
    rod(body, 0.02, mat.dark, [0.2, 0.55, 0.75], [-0.2, 0.55, 0.75]);
    bx(body, 0.2, 0.06, 0.06, mat.dark, 0, 0.5, 0.75);                            // control box
    lever(body, 0.05, 0.53, 0.75, 'drive', 0.07, pm.red);                         // travel lever
    lever(body, -0.05, 0.53, 0.75, 'tip', 0.07, pm.red);                          // skip tip lever
    ram(body, [0, 0.26, 0.0], marker(bed, 'ram_pin', 0, 0, 0.62), 0.022, 0.12);  // tip ram
    cyl(body, 0.018, 0.12, mat.dark, 0.18, 0.52, 0.3, 'y', 6);
    marker(body, 'stack', 0.18, 0.58, 0.3);
    cabEye(body, 0, 0.66, 0.6, 0, 0.25, 1.8);
    // skip: flared steel hopper, tall front, low tipping lip at the back
    tipper(bed, L, HW, H, mat.yellow, { flare: 0.18, head: H + 0.08 });
    prism(bed, [[0, 0], [-0.1, 0.12], [-0.1, 0.14], [0.02, 0.04]], HW * 2 + 0.06, mat.yellow);
    for (const s of [1, -1]) bx(bed, 0.03, 0.03, L, mat.dark, s * (HW + 0.07), H + 0.02, L / 2);
    return { body, bed };
  }

  // rigid haul truck: offset cab on the upper deck, big radiator, ladder, rear duals, canopy over the cab
  for (const s of [1, -1]) {
    wheel(body, `wheel_${n++}`, 0.18, 0.13, pm.rubber, mat.steel, s * 0.38, 0.18, 0.5, { tread: true });
    for (const x of [0.32, 0.46]) wheel(body, `wheel_${n++}`, 0.18, 0.12, pm.rubber, mat.steel, s * x, 0.18, -0.42, { tread: true });
    bx(body, 0.16, 0.14, 0.02, pm.grime, s * 0.39, 0.1, -0.67);                   // mud flaps
    bx(body, 0.04, 0.04, 0.02, pm.tail, s * 0.2, 0.26, -0.75);
  }
  bx(body, 0.4, 0.12, 1.4, mat.dark, 0, 0.24, -0.02);                            // frame
  rbx(body, 0.86, 0.04, 0.36, 0.015, mat.yellow, 0, 0.33, 0.5);                  // front fenders
  bx(body, 0.4, 0.28, 0.3, mat.yellow, 0, 0.4, 0.55);                           // radiator housing
  bx(body, 0.34, 0.2, 0.012, mat.dark, 0, 0.42, 0.705);                          // radiator grille
  for (let i = 0; i < 4; i++) bx(body, 0.34, 0.01, 0.014, mat.steel, 0, 0.35 + i * 0.045, 0.71);
  bx(body, 0.86, 0.03, 0.28, mat.yellow, 0, 0.56, 0.55);                         // upper deck
  rod(body, 0.01, mat.steel, [0.42, 0.66, 0.69], [-0.42, 0.66, 0.69]);           // deck rail
  for (const x of [0.42, 0.0, -0.42]) rod(body, 0.01, mat.steel, [x, 0.57, 0.69], [x, 0.66, 0.69]);
  rod(body, 0.012, mat.steel, [-0.3, 0.57, 0.62], [-0.38, 0.22, 0.8]);          // ladder
  rod(body, 0.012, mat.steel, [-0.2, 0.57, 0.62], [-0.28, 0.22, 0.8]);
  for (let i = 1; i < 4; i++) { const k = i / 4; rod(body, 0.008, mat.steel, [-0.3 - 0.08 * k, 0.57 - 0.35 * k, 0.62 + 0.18 * k], [-0.2 - 0.08 * k, 0.57 - 0.35 * k, 0.62 + 0.18 * k]); }
  for (const x of [0.12, -0.12]) bx(body, 0.06, 0.04, 0.02, pm.lamp, x, 0.5, 0.71);
  bx(body, 0.86, 0.06, 0.06, mat.dark, 0, 0.26, 0.74);                          // bumper
  bx(body, 0.28, 0.2, 0.24, mat.glass, 0.25, 0.68, 0.52);                        // cab (left)
  for (const x of [0.38, 0.12]) for (const z of [0.63, 0.41]) bx(body, 0.02, 0.2, 0.02, mat.yellow, x, 0.68, z);
  bx(body, 0.3, 0.03, 0.26, mat.yellow, 0.25, 0.795, 0.52);
  cyl(body, 0.03, 0.04, pm.beacon, -0.42, 0.69, 0.69, 'y', 8);                 // beacon on the deck rail post
  bx(body, 0.03, 0.1, 0.05, mat.dark, 0.45, 0.68, 0.66);                         // mirror
  bx(body, 0.2, 0.14, 0.2, mat.yellow, -0.22, 0.64, 0.5);                        // air cleaner / hood
  cyl(body, 0.026, 0.16, mat.dark, -0.3, 0.75, 0.44, 'y', 6);
  marker(body, 'stack', -0.3, 0.84, 0.44);
  cabEye(body, 0.25, 0.72, 0.47, 0.2, 0.35, 1.8);
  seat(body, 0.25, 0.6, 0.44);
  steeringWheel(body, 0.25, 0.645, 0.55, 0.035);
  bx(body, 0.26, 0.04, 0.04, mat.dark, 0.25, 0.62, 0.62);                         // dash
  monitor(body, 0.35, 0.655, 0.615, -0.5, 0.6);
  for (const s of [1, -1]) ram(body, [s * 0.16, 0.22, -0.12], marker(bed, 'ram_pin', s * 0.16, 0, 0.5), 0.032, 0.12);   // hoist rams (telescopic)
  // dump body: heavy plates, ribbed sides, rock-box floor and a canopy over the cab
  tipper(bed, L, HW, H, mat.yellow, { head: H + 0.12 });
  for (const s of [1, -1]) {
    for (let i = 0; i < 4; i++) bx(bed, 0.03, H, 0.035, mat.yellow, s * (HW + 0.055), H / 2 + 0.02, 0.12 + i * (L - 0.2) / 3);
    bx(bed, 0.05, 0.04, L + 0.02, mat.yellow, s * (HW + 0.05), H + 0.03, L / 2);     // top rail
  }
  bx(bed, HW * 2 + 0.16, 0.05, 0.08, mat.dark, 0, -0.01, 0.08);                    // hinge beam
  bx(bed, HW * 2 + 0.12, 0.03, 0.46, mat.yellow, 0, H + 0.29, L + 0.22);           // canopy, clear of the cab roof
  for (const s of [1, -1]) prism(bed, [[L, H + 0.04], [L, H + 0.29], [L + 0.45, H + 0.29], [L + 0.45, H + 0.26]], 0.03, mat.yellow, s * (HW + 0.03));
  return { body, bed };
}

export function wagonModel(tier: Tier, d: Dims['wagon']): Parts {
  const body = part('body'), bed = part('bed');
  const L = d.bf1 - d.bf0, HW = d.bhw, H = d.wallH;
  let n = 0;

  if (tier === 'toy') {
    // little red wagon
    for (const z of [0.28, -0.3]) for (const x of [0.33, -0.33]) wheel(body, `wheel_${n++}`, 0.13, 0.08, pm.black, pm.white, x, 0.13, z, { hubR: 0.45, seg: 14 });
    bx(body, 0.36, 0.04, 0.8, pm.black, 0, 0.17, 0);
    for (const z of [0.28, -0.3]) cyl(body, 0.015, 0.66, mat.steel, 0, 0.13, z, 'x', 6);
    rod(body, 0.018, pm.black, [0, 0.16, 0.4], [0, 0.42, 0.82]);                    // handle
    rbx(body, 0.2, 0.04, 0.04, 0.018, pm.black, 0, 0.43, 0.84);
    marker(body, 'stack', 0, 0.3, 0);
    tipper(bed, L, HW, H, pm.red, { round: true, tail: true });
    for (const s of [1, -1]) bx(bed, 0.004, 0.035, L * 0.8, pm.white, s * (HW + 0.041), H * 0.6, L / 2);
    return { body, bed };
  }

  if (tier === 'compact') {
    // garden cart: green poly tub with a rolled rim, pneumatic tyres, steel frame and T-handle
    // drawn at 55% inside the gameplay footprint: a ~1.3 m tub with knee-high wheels next to Backyard people
    Object.assign(body.userData, { visualScale: 0.55, visualOriginZ: -0.1 });
    for (const z of [0.28, -0.3]) for (const x of [0.34, -0.34]) wheel(body, `wheel_${n++}`, 0.13, 0.1, pm.rubber, pm.hubYellow, x, 0.13, z, { tread: true });
    for (const x of [0.17, -0.17]) bx(body, 0.03, 0.03, 0.86, pm.galv, x, 0.18, 0);
    for (const z of [0.28, -0.3]) cyl(body, 0.015, 0.7, pm.galv, 0, 0.13, z, 'x', 6);
    rod(body, 0.016, pm.galv, [0.08, 0.18, 0.4], [0, 0.38, 0.8]);
    rod(body, 0.016, pm.galv, [-0.08, 0.18, 0.4], [0, 0.38, 0.8]);
    rod(body, 0.02, pm.seat, [0.11, 0.38, 0.8], [-0.11, 0.38, 0.8]);
    marker(body, 'stack', 0, 0.3, 0);
    tipper(bed, L, HW, H, pm.cartGreen, { flare: 0.2, tail: true });
    for (const s of [1, -1]) bx(bed, 0.04, 0.03, L + 0.02, pm.cartRim, s * (HW + 0.055), H + 0.03, L / 2);
    return { body, bed };
  }

  // site wagon: galvanised flatbed trailer with mesh sides, A-frame drawbar and tow eye
  for (const z of [0.28, -0.3]) for (const x of [0.34, -0.34]) wheel(body, `wheel_${n++}`, 0.13, 0.1, pm.rubber, mat.steel, x, 0.13, z, { tread: true });
  for (const x of [0.15, -0.15]) bx(body, 0.04, 0.05, 0.86, mat.dark, x, 0.17, 0);
  for (const z of [0.28, -0.3]) cyl(body, 0.018, 0.68, mat.dark, 0, 0.13, z, 'x', 6);
  rod(body, 0.018, pm.galv, [0.15, 0.17, 0.42], [0, 0.17, 0.78]);
  rod(body, 0.018, pm.galv, [-0.15, 0.17, 0.42], [0, 0.17, 0.78]);
  cyl(body, 0.035, 0.015, pm.galv, 0, 0.17, 0.8, 'y', 10);
  for (const s of [1, -1]) bx(body, 0.03, 0.03, 0.01, pm.reflector, s * 0.25, 0.2, -0.44);
  marker(body, 'stack', 0, 0.3, 0);
  bx(bed, HW * 2 + 0.08, 0.04, L, pm.galv, 0, 0.02, L / 2);                         // deck
  for (const s of [1, -1]) {
    for (const y of [0.05, H + 0.01]) bx(bed, 0.025, 0.025, L, pm.galv, s * (HW + 0.025), y, L / 2);
    for (let i = 0; i <= 8; i++) bx(bed, 0.008, H, 0.008, pm.galv, s * (HW + 0.025), H / 2 + 0.03, i * L / 8);
  }
  for (const z of [0.01, L - 0.01]) {
    for (const y of [0.05, H + 0.01]) bx(bed, HW * 2 + 0.06, 0.025, 0.025, pm.galv, 0, y, z);
    for (let i = 0; i <= 6; i++) bx(bed, 0.008, H, 0.008, pm.galv, (i / 6 - 0.5) * HW * 2, H / 2 + 0.03, z);
  }
  return { body, bed };
}
