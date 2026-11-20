import { bx, rbx, cyl, rod, prism, track, marker, cabEye, ram, part, mat, pm, seat, console_, joystick, monitor } from './kit';
import type { Parts, Dims, Tier } from './index';

/** concave moldboard profile [z, y]: cutting edge forward at the bottom, top curls forward */
function moldboard(H: number, t = 0.05): [number, number][] {
  return [[0.06, 0], [0.015, H * 0.25], [0.0, H * 0.55], [0.02, H * 0.85], [0.06, H], [0.06 - t, H + 0.01], [-0.03, H * 0.6], [-0.035, 0.02], [-0.02, 0]];
}

export function dozerModel(tier: Tier, d: Dims['dozer']): Parts {
  const body = part('body'), blade = part('blade');
  const W = d.bladeW;
  const tx = d.width / 2 - 0.1;

  if (tier === 'toy') {
    // chunky plastic: rounded tracks with big wheel discs, open seat under a bubble cab, oversized red blade
    for (const s of [1, -1]) {
      rbx(body, 0.22, 0.2, 0.98, 0.08, pm.black, s * tx, 0.1, -0.03);
      for (const z of [-0.32, 0, 0.3]) cyl(body, 0.075, 0.03, pm.toyYellow, s * (tx + 0.11), 0.1, z, 'x', 10);
      ram(body, [s * 0.31, 0.17, 0.15], marker(blade, 'arm_pin', s * 0.31, 0.1, -0.03), 0.035, 1, pm.red, pm.red);   // push arms follow the blade
      bx(body, 0.004, 0.07, 0.34, pm.white, s * 0.241, 0.28, -0.1);              // sticker stripe
      bx(body, 0.005, 0.03, 0.34, pm.red, s * 0.242, 0.28, -0.1);
    }
    rbx(body, 0.48, 0.22, 0.8, 0.07, mat.yellow, 0, 0.28, -0.05);
    rbx(body, 0.4, 0.12, 0.3, 0.05, mat.yellow, 0, 0.42, 0.17);                  // hood bump
    rbx(body, 0.4, 0.28, 0.34, 0.08, pm.toyGlass, 0, 0.52, -0.2);                // bubble cab
    rbx(body, 0.46, 0.07, 0.42, 0.035, pm.red, 0, 0.68, -0.2);                   // roof
    cyl(body, 0.04, 0.16, pm.red, 0.15, 0.52, 0.22, 'y', 8);                     // stack
    cyl(body, 0.055, 0.03, pm.black, 0.15, 0.61, 0.22, 'y', 8);
    marker(body, 'stack', 0.15, 0.63, 0.22);
    cabEye(body, 0, 0.55, -0.08, 0, 0.25, 1.3);
    for (const x of [0.12, -0.12]) {                                              // big googly headlights
      cyl(body, 0.04, 0.02, pm.white, x, 0.44, 0.32, 'z', 10);
      cyl(body, 0.018, 0.022, pm.black, x, 0.44, 0.322, 'z', 8);
    }
    prism(blade, moldboard(0.27, 0.07), W + 0.04, pm.red);
    for (const s of [1, -1]) rbx(blade, 0.07, 0.2, 0.06, 0.03, pm.red, s * 0.3, 0.12, -0.05);
    bx(blade, W + 0.04, 0.035, 0.05, pm.black, 0, 0.012, 0.045);
    return { body, blade };
  }

  if (tier === 'compact') {
    // compact dozer: rubber tracks, small enclosed cab, C-frame push arms, tilt ram
    for (const s of [1, -1]) {
      track(body, 0.92, 0.18, 0.2, pm.rubber, s * tx, -0.03, 3);
      for (const z of [-0.36, 0.3]) cyl(body, 0.065, 0.21, mat.steel, s * tx, 0.09, z, 'x', 8);
      bx(body, 0.06, 0.07, 0.5, mat.dark, s * tx, 0.11, -0.03);                  // track frame
      ram(body, [s * 0.31, 0.15, 0.13], marker(blade, 'arm_pin', s * 0.31, 0.08, -0.02), 0.026, 1, mat.yellow, mat.yellow);   // push arm
    }
    bx(body, 0.46, 0.12, 0.82, mat.dark, 0, 0.22, -0.04);                        // chassis
    bx(body, 0.42, 0.17, 0.36, mat.yellow, 0, 0.36, 0.2);                        // engine hood
    bx(body, 0.3, 0.12, 0.01, mat.dark, 0, 0.35, 0.385);                         // grille
    bx(body, 0.5, 0.2, 0.26, mat.yellow, 0, 0.36, -0.33);                        // rear body
    bx(body, 0.42, 0.27, 0.34, mat.glass, 0, 0.5, -0.17);                        // cab glass
    for (const x of [0.2, -0.2]) for (const z of [-0.01, -0.33]) bx(body, 0.03, 0.29, 0.03, mat.dark, x, 0.5, z);
    bx(body, 0.48, 0.04, 0.4, mat.yellow, 0, 0.65, -0.17);                       // roof
    for (const x of [0.13, -0.13]) bx(body, 0.05, 0.03, 0.02, pm.lamp, x, 0.63, 0.04);
    cyl(body, 0.022, 0.14, mat.dark, 0.14, 0.5, 0.26, 'y', 6);
    marker(body, 'stack', 0.14, 0.58, 0.26);
    cabEye(body, 0, 0.58, -0.14, 0, 0.32, 1.4);
    seat(body, 0, 0.4, -0.22);
    for (const s of [1, -1]) console_(body, s * 0.085, 0.47, -0.06);
    joystick(body, 0.085, 0.47, -0.06, 'drive', 'turn');                          // left: travel and steer
    joystick(body, -0.085, 0.47, -0.06, 'blade', null);                           // right: blade (forward lowers)
    ram(body, [0.12, 0.3, 0.38], marker(blade, 'ram_pin', 0.2, 0.15, -0.03), 0.02, 0.1);              // tilt ram
    prism(blade, moldboard(0.22), W, mat.yellow);
    bx(blade, W, 0.03, 0.05, mat.steel, 0, 0.012, 0.04);
    for (const s of [1, -1]) bx(blade, 0.02, 0.21, 0.07, mat.yellow, s * (W / 2 - 0.01), 0.11, 0.02);
    return { body, blade };
  }

  // crawler dozer: high-drive tracks, long hood, ROPS cab, lift rams, ripper, handrails, beacon
  for (const s of [1, -1]) {
    prism(body, [[0.42, 0], [0.47, 0.04], [0.49, 0.09], [0.45, 0.15], [-0.18, 0.17], [-0.33, 0.33], [-0.44, 0.31], [-0.49, 0.2], [-0.42, 0]], 0.2, pm.rubber, s * tx, 0, -0.03);
    for (let z = -0.3; z <= 0.31; z += 0.12) cyl(body, 0.035, 0.05, mat.steel, s * (tx + 0.08), 0.045, z, 'x', 8);
    cyl(body, 0.09, 0.21, mat.steel, s * tx, 0.25, -0.41, 'x', 8);                // drive sprocket
    cyl(body, 0.07, 0.21, mat.steel, s * tx, 0.09, 0.38, 'x', 8);                 // front idler
    bx(body, 0.06, 0.08, 0.6, mat.yellow, s * tx, 0.11, 0.02);                    // track frame
    ram(body, [s * 0.32, 0.15, 0.12], marker(blade, 'arm_pin', s * 0.32, 0.08, -0.02), 0.03, 1, mat.yellow, mat.yellow);   // push arm
    ram(body, [s * 0.17, 0.46, 0.3], marker(blade, 'ram_pin', s * 0.17, 0.2, -0.04), 0.028, 0.14);    // blade lift ram
    cyl(body, 0.035, 0.08, mat.dark, s * 0.17, 0.45, 0.29, 'x', 8);
    rod(body, 0.012, mat.steel, [s * 0.215, 0.47, 0.38], [s * 0.215, 0.47, 0.0]); // hood handrail
    rod(body, 0.012, mat.steel, [s * 0.215, 0.42, 0.38], [s * 0.215, 0.47, 0.38]);
    bx(body, 0.06, 0.02, 0.1, mat.steel, s * 0.25, 0.25, -0.02);                  // step
  }
  bx(body, 0.44, 0.14, 0.88, mat.dark, 0, 0.22, -0.05);                         // mainframe
  prism(body, [[0.4, 0.27], [0.4, 0.43], [0.36, 0.46], [-0.02, 0.46], [-0.02, 0.27]], 0.4, mat.yellow); // hood
  bx(body, 0.34, 0.15, 0.012, mat.dark, 0, 0.36, 0.405);                        // radiator grille
  for (let i = 0; i < 4; i++) bx(body, 0.34, 0.01, 0.015, mat.steel, 0, 0.3 + i * 0.04, 0.41);
  bx(body, 0.5, 0.22, 0.22, mat.yellow, 0, 0.36, -0.41);                        // fuel tank / rear
  bx(body, 0.42, 0.26, 0.32, mat.glass, 0, 0.6, -0.2);                           // cab glass
  for (const x of [0.21, -0.21]) for (const z of [-0.03, -0.37]) bx(body, 0.04, 0.34, 0.04, mat.yellow, x, 0.62, z); // ROPS posts
  bx(body, 0.52, 0.05, 0.44, mat.yellow, 0, 0.8, -0.2);                          // canopy
  bx(body, 0.44, 0.07, 0.36, mat.yellow, 0, 0.44, -0.2);                         // cab floor/base
  for (const x of [0.15, -0.15]) bx(body, 0.06, 0.035, 0.02, pm.lamp, x, 0.78, 0.03);
  cyl(body, 0.04, 0.05, pm.beacon, 0.12, 0.85, -0.3, 'y', 8);
  cyl(body, 0.026, 0.2, mat.dark, 0.12, 0.55, 0.24, 'y', 6);                     // stack
  bx(body, 0.06, 0.012, 0.06, mat.dark, 0.12, 0.66, 0.24, 0.3);                  // rain cap
  marker(body, 'stack', 0.12, 0.67, 0.24);
  cabEye(body, 0, 0.66, -0.17, 0, 0.25, 1.3);
  seat(body, 0, 0.49, -0.25);
  for (const s of [1, -1]) console_(body, s * 0.09, 0.56, -0.08, 0.8);
  joystick(body, 0.09, 0.56, -0.08, 'drive', 'turn', 0.7);
  joystick(body, -0.09, 0.56, -0.08, 'blade', null, 0.7);
  monitor(body, 0.16, 0.6, -0.06, -0.4, 0.7);
  bx(body, 0.006, 0.16, 0.004, mat.dark, 0.05, 0.6, -0.043, 0, 0, 0.5);             // wiper
  cyl(body, 0.045, 0.1, mat.dark, -0.12, 0.51, 0.22, 'y', 8);                    // precleaner
  // ripper
  bx(body, 0.38, 0.06, 0.08, mat.dark, 0, 0.3, -0.54);
  for (const x of [0.15, -0.15]) rod(body, 0.02, mat.steel, [x, 0.38, -0.5], [x * 0.6, 0.28, -0.6]);
  bx(body, 0.34, 0.06, 0.08, mat.yellow, 0, 0.26, -0.62);
  prism(body, [[-0.6, 0.28], [-0.66, 0.28], [-0.7, 0.05], [-0.66, 0.0], [-0.62, 0.06]], 0.05, mat.dark);
  bx(body, 0.05, 0.03, 0.06, mat.steel, 0, 0.015, -0.66);
  // blade
  prism(blade, moldboard(0.26, 0.04), W, mat.yellow);
  for (let i = -1; i <= 1; i++) bx(blade, 0.03, 0.2, 0.03, mat.yellow, i * 0.25, 0.12, -0.045);
  bx(blade, W, 0.035, 0.05, mat.steel, 0, 0.012, 0.045);
  for (const s of [1, -1]) {
    prism(blade, [[0.08, 0], [0.08, 0.2], [0.0, 0.27], [-0.03, 0.27], [-0.03, 0]], 0.02, mat.dark, s * (W / 2 + 0.01));
  }
  return { body, blade };
}
