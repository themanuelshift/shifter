import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Terrain } from '../terrain';

// The shared toys that more than one scene plays with: the pink dollhouse, the flying saucer and its little green
// aliens, plastic army men, the pirate ship, Rexy the T-rex, and the bits for marking things on the sand (level
// posts, see-through level sheets, lava, chalk lines). They're chunky plastic toys made of simple shapes. Each one
// stands with its base at y = 0, centred on x = z = 0, facing +z, casting shadows, with its moving parts named so a
// scene can wiggle them. Shapes and plastic colours are shared between copies: clone a material before you change it.

const geos = new Map<string, THREE.BufferGeometry>();
/** one geometry per shape, shared by every copy of a prop */
function shared<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geos.get(key); if (!g) geos.set(key, g = make()); return g as T;
}
const mats = new Map<string, THREE.MeshStandardMaterial>();
/** toy plastic, one per colour (shared: clone it before you change it) */
export function plastic(color: number, rough = 0.45, metal = 0) {
  const k = `${color}/${rough}/${metal}`;
  let m = mats.get(k); if (!m) mats.set(k, m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })); return m;
}
/** a little light (its own material, so each one can blink on its own) */
const lamp = (color: number, i = 1) => new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.35), emissive: color, emissiveIntensity: i, roughness: 0.3 });

/** add a mesh to a parent at a spot, casting and catching shadows */
function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, name = '') {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; m.name = name; parent.add(m); return m;
}
/** an empty joint to hang parts on, so they turn about the right spot */
function joint(parent: THREE.Object3D, x = 0, y = 0, z = 0, name = '') {
  const o = new THREE.Group(); o.position.set(x, y, z); o.name = name; parent.add(o); return o;
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = v(0, 1, 0);
/** a round rod from a to b */
function rod(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, seg = 6) {
  const m = add(parent, shared(`rod${seg}`, () => new THREE.CylinderGeometry(1, 1, 1, seg)), mat);
  m.position.addVectors(a, b).multiplyScalar(0.5); m.scale.set(r, a.distanceTo(b), r);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize()); return m;
}
/** a fresh geometry moved into place, for baking lots of little bits into one mesh */
function bake(geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return geo.applyMatrix4(new THREE.Matrix4().compose(v(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), v(sx, sy, sz)));
}
const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

// ---------------------------------------------------------------------------------------------------------------
// THE DOLLHOUSE

export interface Dollhouse {
  g: THREE.Group;
  /** the roof, gables and chimney, all in one: lift it off, or wobble it */
  roof: THREE.Group;
  /** hinged on its left edge: door.rotation.y = 1.4 swings it open (inwards) */
  door: THREE.Group;
  /** the glass panes (one material per house, so you can light them all up); the last one is the round attic window */
  windows: THREE.Mesh[];
}

/** The pink dollhouse: w along x, d along z, walls h tall, about 1.0 to the ridge. White trim, a pitched raspberry
 *  roof with a chimney, the front door on +z, and windows all round. */
export function dollhouse({ w = 1.4, d = 1.2, h = 0.6 } = {}): Dollhouse {
  const g = new THREE.Group(); g.name = 'dollhouse';
  const pink = plastic(0xffb2d2, 0.5), white = plastic(0xfffaf3, 0.4), rose = plastic(0xd9437e, 0.42);
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fdcff, roughness: 0.12, metalness: 0.1, emissive: 0x15304a });
  add(g, box(w, h, d), pink, 0, h / 2, 0, 'walls');
  // the white trim, baked into one mesh: plinth, the band between the floors, eaves, corner boards, frames, sills
  const trim: THREE.BufferGeometry[] = [];
  const T = (sx: number, sy: number, sz: number, x: number, y: number, z: number, ry = 0, rz = 0) => { trim.push(bake(box(sx, sy, sz), x, y, z, 0, ry, rz)); };
  T(w + 0.06, 0.06, d + 0.06, 0, 0.03, 0);
  T(w + 0.03, 0.035, d + 0.03, 0, h * 0.5, 0);
  T(w + 0.05, 0.04, d + 0.05, 0, h - 0.02, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) T(0.05, h, 0.05, sx * w / 2, h / 2, sz * d / 2);
  const windows: THREE.Mesh[] = [];
  const pane = shared('dhPane', () => box(0.12, 0.13, 0.02));
  // a window on a wall: ry turns to face that wall (0 = the front), u runs along it
  const win = (ry: number, u: number, y: number) => {
    const hd = Math.abs(Math.sin(ry)) > 0.5 ? w / 2 : d / 2, c = Math.cos(ry), s = Math.sin(ry);
    const P = (off: number): [number, number] => [u * c + (hd + off) * s, -u * s + (hd + off) * c];
    const [px, pz] = P(0.011);
    const m = add(g, pane, glass, px, y, pz, 'window'); m.rotation.y = ry; windows.push(m);
    let [x, z] = P(0.004); T(0.18, 0.19, 0.012, x, y, z, ry);
    [x, z] = P(0.02); T(0.012, 0.13, 0.012, x, y, z, ry); T(0.12, 0.012, 0.012, x, y, z, ry);
    [x, z] = P(0.024); T(0.22, 0.022, 0.05, x, y - 0.105, z, ry);
  };
  const lo = h * 0.3, hi = h * 0.72;
  for (const u of [-w * 0.3, w * 0.3]) { win(0, u, lo); win(0, u, hi); win(Math.PI, u, lo); win(Math.PI, u, hi); }
  for (const u of [-d * 0.25, d * 0.25]) for (const ry of [Math.PI / 2, -Math.PI / 2]) { win(ry, u, lo); win(ry, u, hi); }
  // the front door, its frame and step, and a heart over it
  const dh = h * 0.5 - 0.075, dw = 0.2;
  const door = joint(g, -dw / 2, 0.06, d / 2 + 0.008, 'door');
  add(door, box(dw, dh, 0.025), plastic(0x9b6fe0, 0.45), dw / 2, dh / 2, 0, 'doorPanel');
  add(door, shared('dhKnob', () => new THREE.SphereGeometry(0.016, 8, 6)), plastic(0xffd54a, 0.3, 0.3), dw - 0.035, dh * 0.45, 0.02);
  for (const s of [-1, 1]) T(0.03, dh, 0.03, s * (dw / 2 + 0.015), 0.06 + dh / 2, d / 2 + 0.01);
  T(dw + 0.14, 0.045, 0.12, 0, 0.022, d / 2 + 0.06);
  const heart = new THREE.Shape();
  heart.moveTo(0, -0.045); heart.bezierCurveTo(-0.02, -0.02, -0.06, 0, -0.045, 0.03); heart.bezierCurveTo(-0.035, 0.05, -0.005, 0.05, 0, 0.025);
  heart.bezierCurveTo(0.005, 0.05, 0.035, 0.05, 0.045, 0.03); heart.bezierCurveTo(0.06, 0, 0.02, -0.02, 0, -0.045);
  add(g, shared('dhHeart', () => new THREE.ExtrudeGeometry(heart, { depth: 0.015, bevelEnabled: false })), rose, 0, hi, d / 2 + 0.002, 'heart');
  // the roof: a pink gable prism under two raspberry slopes, white barge boards and ridge, and a chimney
  const roof = joint(g, 0, h, 0, 'roof');
  const r = w * 0.3, ov = 0.07, a = Math.atan2(r, w / 2), span = w / 2 + ov, L = span / Math.cos(a), th = 0.05, len = d + 0.16;
  const tri = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, r)]);
  add(roof, new THREE.ExtrudeGeometry(tri, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2), pink, 0, 0, 0, 'gables');
  const rt: THREE.BufferGeometry[] = [], tiles: THREE.BufferGeometry[] = [];
  const surf = (x: number) => r - Math.abs(x) * Math.tan(a) + th / Math.cos(a);   // the top of the slopes
  for (const s of [-1, 1]) {
    const cx = s * span / 2 + s * Math.sin(a) * th / 2, cy = r - span / 2 * Math.tan(a) + Math.cos(a) * th / 2;
    add(roof, box(L, th, len), rose, cx, cy, 0, 'slope').rotation.z = -s * a;
    for (const fz of [-1, 1]) rt.push(bake(box(L + 0.01, th + 0.014, 0.03), cx, cy, fz * (len / 2 + 0.012), 0, 0, -s * a));
    // rows of tiles, so it reads as a roof from up above
    for (let k = 1; k < 5; k++) {
      const lx = L * (k / 5 - 0.5), up = th / 2 + 0.005;
      tiles.push(bake(box(0.024, 0.014, len - 0.02), cx + lx * Math.cos(a) + up * s * Math.sin(a), cy - lx * s * Math.sin(a) + up * Math.cos(a), 0, 0, 0, -s * a));
    }
  }
  add(roof, merge(tiles), plastic(0xb92f6c, 0.45), 0, 0, 0, 'tiles');
  rt.push(bake(box(0.06, 0.06, len + 0.05), 0, surf(0) - 0.012, 0, 0, 0, Math.PI / 4));
  const cx = w * 0.26, cz = -d * 0.2, ctop = surf(cx) + 0.22;
  add(roof, box(0.13, ctop - surf(cx) + 0.14, 0.13), pink, cx, (ctop + surf(cx) - 0.14) / 2, cz, 'chimney');
  rt.push(bake(box(0.17, 0.04, 0.17), cx, ctop + 0.02, cz));
  rt.push(bake(new THREE.TorusGeometry(0.065, 0.016, 6, 18), 0, r * 0.4, d / 2 + 0.008));
  const attic = add(roof, shared('dhAttic', () => new THREE.CylinderGeometry(0.056, 0.056, 0.02, 18).rotateX(Math.PI / 2)), glass, 0, r * 0.4, d / 2 + 0.006, 'window');
  windows.push(attic);
  add(roof, merge(rt), white, 0, 0, 0, 'roofTrim');
  add(g, merge(trim), white, 0, 0, 0, 'trim');
  return { g, roof, door, windows };
}

// ---------------------------------------------------------------------------------------------------------------
// THE FLYING SAUCER AND THE LITTLE GREEN ALIENS

const ALIEN = 0x86dc4a;
/** an alien's big green head with its black eyes and a little smile, centred at y on p */
function alienHead(p: THREE.Object3D, y: number) {
  add(p, shared('alHead', () => new THREE.SphereGeometry(0.07, 16, 12).scale(1.18, 0.95, 1)), plastic(ALIEN, 0.42), 0, y, 0, 'skull');
  for (const s of [-1, 1]) {
    const e = add(p, shared('alEye', () => new THREE.SphereGeometry(0.027, 12, 8).scale(0.85, 1.25, 0.55)), plastic(0x101216, 0.1), s * 0.034, y + 0.002, 0.057, 'eye');
    e.rotation.set(0, s * 0.4, s * 0.5);
    add(p, shared('alGlint', () => new THREE.SphereGeometry(0.0075, 6, 4)), plastic(0xffffff, 0.2), s * 0.04, y + 0.016, 0.07);
  }
  add(p, shared('alSmile', () => new THREE.TorusGeometry(0.014, 0.0035, 4, 10, Math.PI).rotateZ(Math.PI)), plastic(0x2a6a1c, 0.5), 0, y - 0.03, 0.062);
}

export interface Ufo {
  g: THREE.Group;
  dome: THREE.Mesh;
  /** 8 rim lights, each with its own material: set emissiveIntensity to blink them */
  lights: THREE.Mesh[];
  /** a cone of light hanging 1 unit below the saucer's belly (hidden): show it, and scale.y it to reach the ground (0.145 when parked) */
  beam: THREE.Mesh;
  /** the ramp, hinged under the belly on the +z side: rotation.x = UFO_HATCH.shut (the default) or UFO_HATCH.open (on the sand) */
  hatch: THREE.Group;
  /** the little alien driving it, under the dome */
  pilot: THREE.Group;
}
export const UFO_HATCH = { shut: -0.29, open: 0.53 };

/** A silver flying saucer, radius 0.55 (about 0.56 tall), parked on three legs, with a glass dome, blinking rim
 *  lights, a hatch ramp at the front (+z) and a tractor beam. */
export function ufo(): Ufo {
  const g = new THREE.Group(); g.name = 'ufo';
  const silver = plastic(0xe8edf2, 0.28, 0.55), steel = plastic(0x9aa3ae, 0.35, 0.5);
  add(g, shared('ufoBody', () => new THREE.LatheGeometry([[0, 0.145], [0.2, 0.15], [0.32, 0.185], [0.46, 0.235], [0.55, 0.27], [0.53, 0.295], [0.42, 0.318], [0.3, 0.34], [0, 0.345]].map(([x, y]) => new THREE.Vector2(x, y)), 36)), silver, 0, 0, 0, 'saucer');
  add(g, shared('ufoRim', () => new THREE.TorusGeometry(0.545, 0.024, 8, 48).rotateX(Math.PI / 2)), steel, 0, 0.272, 0, 'rim');
  add(g, shared('ufoBand', () => new THREE.TorusGeometry(0.4, 0.016, 6, 40).rotateX(Math.PI / 2)), lamp(0x8f6bff, 0.5), 0, 0.322, 0, 'band');
  const lights: THREE.Mesh[] = [], cols = [0xff4040, 0xffd23a, 0x44ff6e, 0x40b4ff];
  for (let k = 0; k < 8; k++) {
    const an = (k + 0.5) / 8 * Math.PI * 2;
    const l = add(g, shared('ufoLight', () => new THREE.SphereGeometry(0.044, 10, 8)), lamp(cols[k % 4]), Math.sin(an) * 0.565, 0.282, Math.cos(an) * 0.565, 'light');
    l.castShadow = false; lights.push(l);
  }
  const dome = add(g, shared('ufoDome', () => new THREE.SphereGeometry(0.22, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)),
    new THREE.MeshStandardMaterial({ color: 0xaaeeff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.42, depthWrite: false, emissive: 0x0c3444 }), 0, 0.34, 0, 'dome');
  dome.castShadow = false; dome.renderOrder = 1;
  add(g, shared('ufoCollar', () => new THREE.TorusGeometry(0.222, 0.02, 6, 32).rotateX(Math.PI / 2)), steel, 0, 0.343, 0);
  const pilot = joint(g, 0, 0.36, 0.02, 'pilot');
  add(pilot, shared('alBody', () => new THREE.CapsuleGeometry(0.042, 0.05, 4, 12)), plastic(ALIEN, 0.42), 0, 0.0, 0);
  alienHead(pilot, 0.09);
  // the belly light, the beam it shines, and the legs
  add(g, shared('ufoBelly', () => new THREE.CylinderGeometry(0.19, 0.19, 0.012, 28)), lamp(0x7dffd0, 1.2), 0, 0.142, 0, 'belly').castShadow = false;
  const beam = add(g, shared('ufoBeam', () => new THREE.CylinderGeometry(0.17, 0.5, 1, 32, 1, true).translate(0, -0.5, 0)),
    new THREE.MeshBasicMaterial({ color: 0x9dffc0, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 0, 0.142, 0, 'beam');
  beam.scale.y = 0.142; beam.castShadow = beam.receiveShadow = false; beam.visible = false;
  for (const an of [Math.PI, Math.PI / 3, -Math.PI / 3]) {
    const sx = Math.sin(an), sz = Math.cos(an);
    rod(g, v(sx * 0.22, 0.17, sz * 0.22), v(sx * 0.4, 0.02, sz * 0.4), 0.016, steel, 8);
    add(g, shared('ufoFoot', () => new THREE.CylinderGeometry(0.045, 0.055, 0.025, 12)), steel, sx * 0.4, 0.0125, sz * 0.4);
  }
  // the hatch ramp, with the doorway's green glow tucked in above it (you only see that once the ramp's down)
  const hatch = joint(g, 0, 0.152, 0.2, 'hatch'); hatch.rotation.x = UFO_HATCH.shut;
  add(hatch, shared('ufoRamp', () => box(0.17, 0.012, 0.3)), steel, 0, -0.008, 0.15, 'ramp');
  const glowJ = joint(g, 0, 0.152, 0.2); glowJ.rotation.x = UFO_HATCH.shut;
  add(glowJ, shared('ufoDoor', () => box(0.15, 0.004, 0.27)), lamp(0x9dffc0, 1.6), 0, 0, 0.15).castShadow = false;
  return { g, dome, lights, beam, hatch, pilot };
}

export interface Alien {
  g: THREE.Group;
  /** two springy antennae on top of the head (joints at their roots: wobble rotation.z / rotation.x) */
  antennae: THREE.Object3D[];
  /** the head (a joint at its middle): tilt it, bob it */
  head: THREE.Group;
  /** the little arms (joints at the shoulders) */
  arms: THREE.Object3D[];
}

/** A little green alien, 0.28 tall: teeny legs, a capsule body, a big head with two black eyes, springy antennae. */
export function alien(): Alien {
  const g = new THREE.Group(); g.name = 'alien';
  const green = plastic(ALIEN, 0.42), silver = plastic(0xd4dae2, 0.25, 0.7);
  for (const s of [-1, 1]) add(g, shared('alLeg', () => new THREE.CapsuleGeometry(0.015, 0.025, 3, 8)), green, s * 0.024, 0.027, 0);
  add(g, shared('alBody', () => new THREE.CapsuleGeometry(0.042, 0.05, 4, 12)), green, 0, 0.1, 0, 'body');
  add(g, shared('alBelt', () => new THREE.TorusGeometry(0.041, 0.008, 6, 16).rotateX(Math.PI / 2)), silver, 0, 0.082, 0);
  const arms = [-1, 1].map(s => {
    const sh = joint(g, s * 0.04, 0.135, 0, 'arm'); sh.rotation.z = s * 0.55;
    add(sh, shared('alArm', () => new THREE.CapsuleGeometry(0.011, 0.035, 3, 6).translate(0, -0.025, 0)), green);
    return sh;
  });
  const head = joint(g, 0, 0.19, 0, 'head');
  alienHead(head, 0);
  const antennae = [-1, 1].map(s => {
    const a = joint(head, s * 0.028, 0.055, 0, 'antenna'); a.rotation.z = -s * 0.35;
    add(a, shared('alStalk', () => new THREE.CylinderGeometry(0.0045, 0.0045, 0.032, 5).translate(0, 0.016, 0)), green);
    add(a, shared('alBall', () => new THREE.SphereGeometry(0.0125, 8, 6)), plastic(0xffe14a, 0.35), 0, 0.034, 0, 'ball');
    return a;
  });
  return { g, antennae, head, arms };
}

// ---------------------------------------------------------------------------------------------------------------
// PLASTIC ARMY MEN

export type ArmyPose = 'rifle' | 'binoculars' | 'radio' | 'flag' | 'sergeant';
const ARMY = { green: 0x5a9a34, tan: 0xcfa96a };
// each pose: [shoulder x, shoulder z, elbow x, elbow z] for the right arm (at -x) and the left (at +x)
const POSES: Record<ArmyPose, [number[], number[]]> = {
  rifle: [[-1.05, -0.35, -1.25, 0], [-1.35, 0.25, -0.35, 0]],
  binoculars: [[-0.75, -0.45, -1.95, 0], [-0.75, 0.45, -1.95, 0]],
  radio: [[-0.25, -0.75, -2.1, 0], [-0.15, 0.12, -0.3, 0]],
  flag: [[-0.55, -0.2, -0.95, 0], [-0.2, 0.15, -0.5, 0]],
  sergeant: [[-2.75, -0.15, -0.15, 0], [0.05, 0.75, 0, -1.6]],
};

/** A classic one-colour plastic soldier on a little oval base, 0.3 tall, facing +z mid-stride. The bits are named
 *  (base, legs, torso, head, armR, armL), so you can wobble him over when he's knocked down. */
export function armyMan(tint: 'green' | 'tan' = 'green', pose: ArmyPose = 'rifle'): THREE.Group {
  const g = new THREE.Group(); g.name = 'armyMan';
  const m = plastic(ARMY[tint], 0.5);
  add(g, shared('amBase', () => new THREE.CylinderGeometry(0.062, 0.066, 0.014, 14).scale(1, 1, 0.78)), m, 0, 0.007, 0, 'base');
  for (const s of [-1, 1]) {
    const hip = joint(g, s * 0.02, 0.138, 0, 'legs'); hip.rotation.x = s * 0.24;
    add(hip, shared('amLeg', () => box(0.03, 0.128, 0.038)), m, 0, -0.06, 0);
    add(hip, shared('amBoot', () => box(0.032, 0.022, 0.05)), m, 0, -0.115, 0.007);
  }
  add(g, shared('amTorso', () => new RoundedBoxGeometry(0.078, 0.1, 0.05, 2, 0.012)), m, 0, 0.184, 0, 'torso');
  add(g, shared('amBelt', () => box(0.082, 0.014, 0.054)), m, 0, 0.142, 0);
  add(g, shared('amPack', () => new RoundedBoxGeometry(0.056, 0.058, 0.026, 2, 0.008)), m, 0, 0.19, -0.034);
  const head = joint(g, 0, 0.254, 0, 'head');
  add(head, shared('amHead', () => new THREE.SphereGeometry(0.024, 10, 8)), m);
  add(head, shared('amHelmet', () => new THREE.SphereGeometry(0.031, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1.08)), m, 0, 0.006, 0);
  add(head, shared('amBrim', () => new THREE.CylinderGeometry(0.036, 0.036, 0.005, 14).scale(1, 1, 1.1)), m, 0, 0.004, 0.002);
  const arms = POSES[pose].map(([ax, az, ex, ez], i) => {
    const s = i ? 1 : -1, sh = joint(g, s * 0.049, 0.222, 0, i ? 'armL' : 'armR');
    sh.rotation.set(ax, 0, az);
    add(sh, shared('amUpper', () => box(0.022, 0.064, 0.024)), m, 0, -0.03, 0);
    const el = joint(sh, 0, -0.06, 0); el.rotation.set(ex, 0, ez);
    add(el, shared('amFore', () => box(0.021, 0.058, 0.022)), m, 0, -0.027, 0);
    return el;
  });
  const [handR] = arms;
  if (pose === 'rifle') {
    // aiming down the barrel, stock in his shoulder
    add(g, merge([bake(box(0.014, 0.026, 0.07), 0, -0.006, 0), bake(box(0.011, 0.013, 0.14), 0, 0.004, 0.1), bake(box(0.008, 0.026, 0.012), 0, -0.016, 0.035)]), m, -0.03, 0.228, 0.03, 'rifle');
    head.rotation.set(0.15, 0, -0.12);
  } else if (pose === 'binoculars') {
    add(head, merge([-1, 1].map(s => bake(new THREE.CylinderGeometry(0.011, 0.012, 0.035, 8), s * 0.012, 0, 0, Math.PI / 2))), m, 0, 0.004, 0.04, 'binoculars');
    head.rotation.x = -0.15;
  } else if (pose === 'radio') {
    add(g, shared('amRadio', () => new RoundedBoxGeometry(0.06, 0.072, 0.034, 2, 0.008)), m, 0, 0.2, -0.05, 'radio');
    rod(g, v(0.022, 0.22, -0.058), v(0.03, 0.42, -0.075), 0.0028, m, 4);
    add(handR, shared('amPhone', () => box(0.012, 0.042, 0.016)), m, 0, -0.06, 0.004);
    head.rotation.z = -0.15;
  } else if (pose === 'flag') {
    // a flag on a pole, gripped in front of him
    const pole = joint(handR, 0, -0.058, 0); pole.rotation.set(-(POSES.flag[0][0] + POSES.flag[0][2]), 0, 0.2);
    rod(pole, v(0, -0.1, 0), v(0, 0.24, 0), 0.0045, m, 5);
    add(pole, shared('amFlag', () => box(0.11, 0.07, 0.004).translate(0.055, 0, 0)), m, 0.004, 0.2, 0, 'flag');
  } else {
    // the sergeant: arm up, "CHARGE!"
    head.rotation.x = -0.25;
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------
// THE PIRATE SHIP

export interface PirateShip {
  g: THREE.Group;
  hull: THREE.Mesh;
  /** the black sail with its skull and crossbones (a joint on the mast): scale.z billows it */
  sail: THREE.Group;
  /** the little black pennant at the masthead, hoisted on its left edge: wave rotation.y */
  flag: THREE.Mesh;
  /** two cannons on deck, pointing out over each side (their +z is the muzzle): recoil them, swivel them */
  cannons: THREE.Object3D[];
  /** the treasure chest on the foredeck: its child 'lid' opens with rotation.x = -1.6 */
  chest: THREE.Group;
  /** the deck's height above the keel (where people stand, where a climber has to get to) */
  deckY: number;
}

/** Captain Sandbeard's toy pirate ship, 1.1 long (bow toward +z, 0.4 wide, the mast about 1 tall): a tapered brown
 *  hull with a gold stripe, a stern castle, a mast with a black skull sail, two cannons and a treasure chest. */
export function pirateShip(): PirateShip {
  const g = new THREE.Group(); g.name = 'pirateShip';
  const Z0 = -0.45, Z1 = 0.5, deckY = 0.14;
  // the hull's shape along its length (u = 0 at the stern, 1 at the bow): half-width, gunwale height, keel height
  const hw = (u: number) => 0.2 * (u < 0.45 ? 0.76 + 0.24 * Math.sin(u / 0.45 * Math.PI / 2) : Math.pow(Math.cos((u - 0.45) / 0.55 * Math.PI / 2), 0.75));
  const top = (u: number) => 0.235 + 0.08 * Math.pow(1 - 2 * u, 2) * (u < 0.5 ? 1 : 0.75);
  const keel = (u: number) => u > 0.62 ? Math.pow((u - 0.62) / 0.38, 2) * 0.13 : 0.016 * Math.max(0, 1 - u / 0.15);
  const section = (u: number) => {
    const w = hw(u), t = top(u), k = keel(u), mid = k + (t - k) * 0.5;
    return [[-w, t], [-0.985 * w, t - 0.032], [-0.93 * w, mid], [-0.6 * w, k + 0.035], [0, k], [0.6 * w, k + 0.035], [0.93 * w, mid], [0.985 * w, t - 0.032], [w, t]];
  };
  const band = [0xf2c14e, 0x7d4426, 0x7d4426, 0x4f2716, 0x4f2716, 0x7d4426, 0x7d4426, 0xf2c14e].map(c => new THREE.Color(c));
  const pos: number[] = [], col: number[] = [], N = 14;
  const tri = (a: number[], b: number[], c: number[], cl: THREE.Color) => { pos.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) col.push(cl.r, cl.g, cl.b); };
  for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N, s0 = section(u0), s1 = section(u1), z0 = Z0 + (Z1 - Z0) * u0, z1 = Z0 + (Z1 - Z0) * u1;
    for (let j = 0; j < s0.length - 1; j++) {
      const a = [s0[j][0], s0[j][1], z0], b = [s0[j + 1][0], s0[j + 1][1], z0], c = [s1[j + 1][0], s1[j + 1][1], z1], d = [s1[j][0], s1[j][1], z1];
      tri(a, b, c, band[j]); tri(a, c, d, band[j]);
    }
  }
  // the flat stern (the transom), fanned from its middle
  const s0 = section(0), mid = [0, (top(0) + keel(0)) / 2, Z0], brown = new THREE.Color(0x7d4426);
  for (let j = 0; j < s0.length; j++) { const a = s0[j], b = s0[(j + 1) % s0.length]; tri(mid, [b[0], b[1], Z0], [a[0], a[1], Z0], brown); }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  hg.computeVertexNormals();
  const hull = add(g, hg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), 0, 0, 0, 'hull');
  // the deck, the shape of the hull from above
  const outline: THREE.Vector2[] = [];
  for (let i = 0; i <= 20; i++) { const u = i / 20; outline.push(new THREE.Vector2(hw(u) * 0.95, -(Z0 + (Z1 - Z0) * u))); }
  for (let i = 20; i >= 0; i--) { const u = i / 20; outline.push(new THREE.Vector2(-hw(u) * 0.95, -(Z0 + (Z1 - Z0) * u))); }
  const deckM = plastic(0xb0703c, 0.75);
  add(g, new THREE.ShapeGeometry(new THREE.Shape(outline)).rotateX(-Math.PI / 2), deckM, 0, deckY, 0, 'deck');
  const wood = plastic(0x7a4a26, 0.7), dark = plastic(0x5a3418, 0.7), gold = plastic(0xf2c14e, 0.3, 0.35), ink = plastic(0x1c1c22, 0.8);
  // planks, and gun ports down each side
  const planks: THREE.BufferGeometry[] = [], ports: THREE.BufferGeometry[] = [];
  for (const x of [-0.12, -0.06, 0, 0.06, 0.12]) {
    let u = 0.22; while (u < 1 && hw(u) * 0.9 > Math.abs(x) + 0.012) u += 0.01;
    const za = Z0 + 0.21, zb = Z0 + (Z1 - Z0) * u;
    if (zb > za) planks.push(bake(box(0.006, 0.003, zb - za), x, deckY + 0.0015, (za + zb) / 2));
  }
  add(g, merge(planks), dark);
  for (const u of [0.3, 0.45, 0.61]) for (const sx of [-1, 1]) ports.push(bake(box(0.008, 0.038, 0.042), sx * (hw(u) * 0.967 + 0.003), deckY + 0.05, Z0 + (Z1 - Z0) * u));
  // the stern castle: a door onto the deck, lit windows in the stern, and a lantern
  add(g, box(0.27, 0.2, 0.2), plastic(0x7d4426, 0.6), 0, deckY + 0.1, Z0 + 0.105, 'castle');
  add(g, box(0.26, 0.008, 0.19), deckM, 0, deckY + 0.204, Z0 + 0.105);
  add(g, box(0.28, 0.022, 0.21), gold, 0, deckY + 0.185, Z0 + 0.105);
  ports.push(bake(box(0.06, 0.1, 0.006), 0, deckY + 0.05, Z0 + 0.207));
  add(g, merge(ports), ink, 0, 0, 0, 'ports');
  add(g, merge([-0.08, 0, 0.08].map(x => bake(box(0.045, 0.045, 0.01), x, 0.24, Z0 - 0.004))), lamp(0xffd56a, 0.9), 0, 0, 0, 'windows');
  rod(g, v(0, deckY + 0.2, Z0 + 0.03), v(0, deckY + 0.27, Z0 + 0.03), 0.006, ink, 4);
  add(g, shared('shipLamp', () => new THREE.SphereGeometry(0.025, 10, 8)), lamp(0xffc94a, 1.2), 0, deckY + 0.28, Z0 + 0.03, 'lantern');
  // mast, crow's nest, yards, bowsprit and rigging
  const mz = 0.02;
  rod(g, v(0, deckY, mz), v(0, 0.98, mz), 0.017, wood, 8);
  add(g, shared('shipNest', () => new THREE.CylinderGeometry(0.048, 0.036, 0.04, 12)), wood, 0, 0.87, mz);
  for (const [y, hw2] of [[0.8, 0.21], [0.42, 0.24]]) rod(g, v(-hw2, y, mz + 0.022), v(hw2, y, mz + 0.022), 0.009, wood, 6);
  rod(g, v(0, 0.27, Z1 - 0.03), v(0, 0.36, Z1 + 0.2), 0.012, wood, 6);
  rod(g, v(0, 0.96, mz), v(0, 0.35, Z1 + 0.18), 0.003, ink, 4);
  rod(g, v(0, 0.96, mz), v(0, deckY + 0.2, Z0 + 0.06), 0.003, ink, 4);
  // the sail: black, bellied out toward the bow, with a skull and crossbones on both sides
  const SW = 0.4, SH = 0.36, belly = 0.05;
  const sailZ = (x: number, y: number) => belly * Math.cos(x / SW * Math.PI) * Math.cos(y / SH * Math.PI);
  const sail = joint(g, 0, 0.61, mz + 0.03, 'sail');
  const sg = new THREE.PlaneGeometry(SW, SH, 8, 6), sp = sg.attributes.position as THREE.BufferAttribute;
  for (let k = 0; k < sp.count; k++) { const x = sp.getX(k), y = sp.getY(k); sp.setXYZ(k, x * (1 - y / SH * 0.16), y, sailZ(x, y)); }
  sg.computeVertexNormals();
  add(sail, sg, new THREE.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.85, side: THREE.DoubleSide }), 0, 0, 0, 'cloth');
  const decal = (parts: THREE.BufferGeometry[], lift: number, back: boolean) => {
    const d = merge(parts); if (back) d.rotateY(Math.PI);
    const p = d.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) p.setZ(k, sailZ(p.getX(k), p.getY(k)) + (back ? -lift : lift));
    d.computeVertexNormals(); return d;
  };
  const bones = () => [-0.6, 0.6].flatMap(rz => [bake(new THREE.PlaneGeometry(0.17, 0.022), 0, -0.012, 0, 0, 0, rz),
    ...[-1, 1].flatMap(e => [-1, 1].map(f => bake(new THREE.CircleGeometry(0.013, 8), e * 0.075 * Math.cos(rz) + f * 0.012 * Math.sin(rz), -0.012 + e * 0.075 * Math.sin(rz) - f * 0.012 * Math.cos(rz), 0)))]);
  const skull = () => [bake(new THREE.CircleGeometry(0.052, 16), 0, 0.03, 0), bake(new THREE.PlaneGeometry(0.052, 0.034), 0, -0.012, 0)];
  const face = () => [...[-1, 1].map(s => bake(new THREE.CircleGeometry(0.015, 10), s * 0.021, 0.032, 0)), bake(new THREE.CircleGeometry(0.008, 3), 0, 0.012, 0, 0, 0, -Math.PI / 2)];
  const bone = plastic(0xf6f2e6, 0.5);
  for (const back of [false, true]) {
    add(sail, decal(bones(), 0.003, back), bone);
    add(sail, decal(skull(), 0.005, back), bone);
    add(sail, decal(face(), 0.007, back), ink);
  }
  const flag = add(g, shared('shipFlag', () => new THREE.PlaneGeometry(0.15, 0.095, 4, 1).translate(0.075, 0, 0)), new THREE.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.85, side: THREE.DoubleSide }), 0, 0.93, mz, 'flag');
  flag.rotation.y = Math.PI / 2 + 0.25;
  for (const sz of [-1, 1]) add(flag, shared('shipFlagSkull', () => new THREE.CircleGeometry(0.02, 10)), bone, 0.08, 0.005, sz * 0.002).rotation.y = sz < 0 ? Math.PI : 0;
  // two cannons, one each side
  const cannons = [-1, 1].map(s => {
    const c = joint(g, s * 0.11, deckY, 0.13, 'cannon'); c.rotation.y = s * Math.PI / 2;
    add(c, shared('cnCart', () => box(0.06, 0.03, 0.07)), wood, 0, 0.022, 0);
    add(c, shared('cnWheels', () => merge([-1, 1].flatMap(a => [-1, 1].map(b => bake(new THREE.CylinderGeometry(0.017, 0.017, 0.012, 10), a * 0.035, 0.017, b * 0.022, 0, 0, Math.PI / 2))))), dark);
    const barrel = add(c, shared('cnBarrel', () => merge([bake(new THREE.CylinderGeometry(0.017, 0.024, 0.13, 10), 0, 0, 0.03, Math.PI / 2),
      bake(new THREE.TorusGeometry(0.019, 0.006, 6, 12), 0, 0, 0.093), bake(new THREE.SphereGeometry(0.022, 8, 6), 0, 0, -0.035)])), plastic(0x2a2c30, 0.35, 0.5), 0, 0.05, 0, 'barrel');
    barrel.rotation.x = -0.12;
    return c;
  });
  // the treasure chest: gold bands, a lock, and gold coins under the lid
  const chest = joint(g, 0, deckY, 0.3, 'chest'); chest.rotation.y = 0.25;
  const chestWood = plastic(0x8b5a2b, 0.6);
  add(chest, shared('chBox', () => box(0.11, 0.06, 0.075)), chestWood, 0, 0.03, 0);
  add(chest, shared('chBands', () => merge([...[-1, 1].map(s => bake(box(0.012, 0.062, 0.079), s * 0.036, 0.031, 0)), bake(box(0.022, 0.026, 0.008), 0, 0.048, 0.039)])), gold);
  add(chest, shared('chCoins', () => new THREE.SphereGeometry(0.045, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.1, 0.4, 0.7)), gold, 0, 0.06, 0);
  const lid = joint(chest, 0, 0.06, -0.0375, 'lid');
  add(lid, shared('chLid', () => new THREE.CylinderGeometry(0.0375, 0.0375, 0.11, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2)), chestWood, 0, 0, 0.0375);
  add(lid, shared('chLidBands', () => merge([-1, 1].map(s => bake(new THREE.CylinderGeometry(0.039, 0.039, 0.012, 12, 1, false, 0, Math.PI), s * 0.036, 0, 0, 0, 0, Math.PI / 2)))), gold, 0, 0, 0.0375);
  return { g, hull, sail, flag, cannons, chest, deckY };
}

// ---------------------------------------------------------------------------------------------------------------
// REXY THE T-REX

export interface Trex {
  g: THREE.Group;
  /** the whole dinosaur under g, scaled (so g itself stays at scale 1) */
  body: THREE.Group;
  /** the head on its neck joint: rotation.x nods it (positive looks down), rotation.y turns it */
  head: THREE.Group;
  /** the lower jaw, hinged at the back of the mouth: rotation.x = 0.6 opens wide */
  jaw: THREE.Group;
  /** the tail, at its root (rotation.y swings it); its child 'tailTip' can swing a beat behind */
  tail: THREE.Group;
  /** hip joints: rotation.x swings a leg (negative steps forward) */
  legs: [THREE.Object3D, THREE.Object3D];
  /** the tiny arms, shoulder joints */
  arms: THREE.Object3D[];
  /** his own materials, so he can be recoloured (a triceratops, a baby) */
  skin: THREE.MeshStandardMaterial;
  belly: THREE.MeshStandardMaterial;
}

/** Rexy, a big toy T-rex about 0.75 tall at scale 1 (1.2 from nose to tail), facing +z: a chunky green body with
 *  spots, a big head with white teeth and a jaw that opens, tiny arms, a swinging tail and stomping legs. */
export function trex(scale = 1, color = 0x5cbf4c): Trex {
  const g = new THREE.Group(); g.name = 'trex';
  const b = joint(g, 0, 0, 0, 'rex'); b.scale.setScalar(scale);
  const skin = new THREE.MeshStandardMaterial({ color, roughness: 0.5 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xeaf2a4, roughness: 0.55 });
  const spot = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.6), roughness: 0.5 });
  const tooth = plastic(0xfffbea, 0.35), ink = plastic(0x15151a, 0.15), white = plastic(0xffffff, 0.3), pink = plastic(0xe0607a, 0.5);
  const ball = (r: number, sx: number, sy: number, sz: number) => shared(`rexBall${r}/${sx}/${sy}/${sz}`, () => new THREE.SphereGeometry(r, 18, 14).scale(sx, sy, sz));
  const body = add(b, ball(0.2, 0.88, 0.85, 1.3), skin, 0, 0.42, -0.01, 'torso'); body.rotation.x = -0.3;
  add(b, ball(0.16, 0.8, 0.85, 1.15), belly, 0, 0.4, 0.075).rotation.x = -0.45;
  add(b, ball(0.13, 0.95, 1.05, 1), skin, 0, 0.55, 0.15);
  // raised spots along his back
  body.updateMatrix();
  add(b, merge([[0, 1, 0.1], [0.5, 0.8, 0.35], [-0.55, 0.75, -0.15], [0.4, 0.8, -0.55], [-0.35, 0.85, 0.5], [0.65, 0.55, -0.15], [-0.6, 0.55, -0.6], [0, 0.85, -0.6]]
    .map(([x, y, z]) => {
      // a flat disc lying on the egg-shaped body: out along d, turned to face along the body's surface there
      const d = v(x, y, z).normalize(), S = v(0.88, 0.85, 1.3), p = d.clone().multiply(S).multiplyScalar(0.2).applyMatrix4(body.matrix);
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().divide(S).normalize().applyQuaternion(body.quaternion)));
      return bake(new THREE.SphereGeometry(0.036, 10, 6), p.x, p.y, p.z, e.x, e.y, e.z, 1, 0.3, 1);
    })), spot, 0, 0, 0, 'spots');
  const legs = [-1, 1].map(s => {
    const hip = joint(b, s * 0.12, 0.36, -0.03, 'leg');
    add(hip, ball(0.1, 0.72, 1.1, 1.15), skin, 0, -0.04, 0.01);
    rod(hip, v(0, -0.12, 0.02), v(0, -0.3, -0.03), 0.042, skin, 10);
    add(hip, shared('rexFoot', () => new RoundedBoxGeometry(0.1, 0.05, 0.15, 2, 0.02)), skin, 0, -0.335, 0.03, 'foot');
    add(hip, shared('rexToes', () => merge([-0.032, 0, 0.032].map(x => bake(new THREE.ConeGeometry(0.013, 0.036, 6), x, -0.343, 0.115, Math.PI / 2)))), tooth);
    return hip;
  }) as THREE.Object3D[] as [THREE.Object3D, THREE.Object3D];
  const arms = [-1, 1].map(s => {
    const sh = joint(b, s * 0.1, 0.5, 0.2, 'arm'); sh.rotation.set(-0.7, 0, s * 0.25);
    add(sh, shared('rexArm', () => new THREE.CapsuleGeometry(0.022, 0.06, 3, 8).translate(0, -0.045, 0)), skin);
    add(sh, shared('rexClaws', () => merge([-1, 1].map(x => bake(new THREE.ConeGeometry(0.008, 0.026, 5), x * 0.01, -0.1, 0.004, Math.PI)))), tooth);
    return sh;
  });
  // the head: a chunky skull and snout, big eyes, a toothy grin
  const head = joint(b, 0, 0.6, 0.2, 'head');
  add(head, shared('rexSkull', () => new RoundedBoxGeometry(0.22, 0.17, 0.22, 3, 0.05)), skin, 0, 0.07, 0.06, 'skull');
  add(head, shared('rexSnout', () => new RoundedBoxGeometry(0.18, 0.09, 0.2, 3, 0.035)), skin, 0, 0.05, 0.22, 'snout');
  add(head, shared('rexPalate', () => box(0.15, 0.008, 0.2)), pink, 0, 0.004, 0.21);
  for (const s of [-1, 1]) {
    add(head, shared('rexEye', () => new THREE.SphereGeometry(0.035, 12, 10)), white, s * 0.09, 0.115, 0.1);
    add(head, shared('rexPupil', () => new THREE.SphereGeometry(0.019, 10, 8)), ink, s * 0.108, 0.122, 0.119);
  }
  add(head, merge([-1, 1].flatMap(s => [bake(new THREE.SphereGeometry(0.03, 8, 6), s * 0.086, 0.153, 0.098, 0, 0, -s * 0.28, 1.3, 0.38, 0.85), bake(new THREE.SphereGeometry(0.009, 6, 4), s * 0.035, 0.093, 0.318)])), spot);
  const teeth = (x: number, y: number, z0: number, z1: number, n: number, down: boolean, r: number, h: number) => [-1, 1].flatMap(s => Array.from({ length: n }, (_, k) =>
    bake(new THREE.ConeGeometry(r, h, 5), s * x, y, z0 + (z1 - z0) * (n > 1 ? k / (n - 1) : 0), down ? Math.PI : 0)));
  add(head, shared('rexTeethTop', () => merge([...teeth(0.08, -0.012, 0.14, 0.3, 6, true, 0.014, 0.038), ...teeth(0.03, -0.01, 0.315, 0.315, 1, true, 0.012, 0.032)])), tooth, 0, 0, 0, 'teeth');
  const jaw = joint(head, 0, 0, 0.05, 'jaw');
  add(jaw, shared('rexJaw', () => new RoundedBoxGeometry(0.15, 0.055, 0.27, 2, 0.022)), skin, 0, -0.03, 0.13);
  add(jaw, shared('rexTeethLow', () => merge(teeth(0.058, 0.008, 0.1, 0.25, 5, false, 0.012, 0.032))), tooth);
  add(jaw, shared('rexTongue', () => new THREE.SphereGeometry(0.05, 10, 6).scale(1, 0.22, 1.5)), pink, 0, -0.002, 0.11);
  // the tail, in two parts so the tip can lag behind
  const tail = joint(b, 0, 0.46, -0.1, 'tail'); tail.rotation.x = 0.03;
  add(tail, shared('rexTail', () => new THREE.CylinderGeometry(0.066, 0.115, 0.32, 12).rotateX(-Math.PI / 2).translate(0, 0, -0.16)), skin);
  const tip = joint(tail, 0, 0, -0.31, 'tailTip');
  add(tip, shared('rexTip', () => new THREE.ConeGeometry(0.068, 0.32, 12).rotateX(-Math.PI / 2).translate(0, 0, -0.16)), skin);
  return { g, body: b, head, jaw, tail, legs, arms, skin, belly };
}

// ---------------------------------------------------------------------------------------------------------------
// MARKING THE SAND: level posts, level sheets, lava and chalk lines

/** A striped stake with a coloured band at world height bandY (a tide line, the lava line). Stand it at y = 0, the
 *  floor of the sandbox: it's tall enough to poke out of the sand, so the band stays at bandY however much sand is
 *  round it. 'wood' makes it a plain wooden jetty post instead of red and white stripes. The band is named 'band'. */
export function levelPost(bandY: number, color: number, style: 'stripes' | 'wood' = 'stripes'): THREE.Group & { band: THREE.Mesh } {
  const g = new THREE.Group(); g.name = 'levelPost';
  const top = bandY + 0.3, wood = style === 'wood', r = wood ? 0.03 : 0.022, white = plastic(0xfafaf6, 0.4);
  add(g, new THREE.CylinderGeometry(r, r, top, wood ? 8 : 10).translate(0, top / 2, 0), wood ? plastic(0x8d5a32, 0.85) : white, 0, 0, 0, 'post');
  if (!wood) {
    const rings: THREE.BufferGeometry[] = [];
    for (let y = 0.05; y < top - 0.02; y += 0.1) if (Math.abs(y + 0.025 - bandY) > 0.075) rings.push(bake(new THREE.CylinderGeometry(r + 0.0015, r + 0.0015, 0.05, 10), 0, y + 0.025, 0));
    if (rings.length) add(g, merge(rings), plastic(0xe53935, 0.4), 0, 0, 0, 'stripes');
    add(g, shared('postCap', () => new THREE.SphereGeometry(0.026, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), plastic(0xe53935, 0.4), 0, top, 0);
  }
  const band = add(g, new THREE.CylinderGeometry(r + 0.02, r + 0.02, 0.05, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.35, emissive: color, emissiveIntensity: 0.25 }), 0, bandY, 0, 'band');
  add(g, merge([-1, 1].map(s => bake(new THREE.CylinderGeometry(r + 0.021, r + 0.021, 0.012, 16), 0, bandY + s * 0.031, 0))), white);
  return Object.assign(g, { band });
}

const TILE = 1.6;   // a level sheet's texture repeats every TILE units, whatever its size

/** A see-through flat sheet over a rectangle at height y (drawn at y + 0.003 so it doesn't flicker against level
 *  sand), with depthWrite off, so any sand poking up through it shows. Its texture (if mat has one) is laid by the
 *  world unit. Pass lavaMaterial().mat for lava; the default is pale blue water. */
export function levelSheet(x0: number, z0: number, x1: number, z1: number, y: number,
  mat: THREE.Material = new THREE.MeshStandardMaterial({ color: 0x4aa3ff, roughness: 0.15, transparent: true, opacity: 0.35 })): THREE.Mesh {
  const w = x1 - x0, d = z1 - z0, geo = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (x0 + uv.getX(k) * w) / TILE, (z0 + uv.getY(k) * d) / TILE);
  mat.transparent = true; mat.depthWrite = false;
  const m = new THREE.Mesh(geo, mat); m.name = 'levelSheet';
  m.position.set((x0 + x1) / 2, y + 0.003, (z0 + z1) / 2); m.renderOrder = 2; m.receiveShadow = true;
  return m;
}

export interface Lava {
  /** emissive orange with a crusty, glowing noise map */
  mat: THREE.MeshStandardMaterial;
  /** call every frame: the lava creeps and glows */
  tick(dt: number): void;
}
let lavaTex: THREE.CanvasTexture | null = null;
/** a small tileable noise picture: dark crust with glowing orange and yellow veins */
function lavaCanvas() {
  const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const cx = cv.getContext('2d')!, img = cx.createImageData(N, N);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const octs = [4, 8, 16, 32].map(n => ({ n, v: Float32Array.from({ length: n * n }, rnd) }));
  const sm = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0, amp = 0.5, tot = 0;
    for (const o of octs) {
      const fx = x / N * o.n, fy = y / N * o.n, i = Math.floor(fx), j = Math.floor(fy), tx = sm(fx - i), ty = sm(fy - j);
      const at = (a: number, b: number) => o.v[((b + o.n) % o.n) * o.n + ((a + o.n) % o.n)];
      s += amp * ((at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - ty) + (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * ty);
      tot += amp; amp *= 0.5;
    }
    const n = s / tot, vein = Math.pow(Math.max(0, 1 - Math.abs(n - 0.5) * 7), 1.5), heat = Math.min(1, 0.25 * n + 0.85 * vein);
    // crust (dark red-brown) to orange to yellow-white hot
    const r = heat < 0.5 ? 0.32 + heat * 1.36 : 1, gg = heat < 0.5 ? 0.06 + heat * 0.6 : 0.36 + (heat - 0.5) * 1.1, bb = heat < 0.7 ? 0.02 : (heat - 0.7) * 1.2;
    const k = (y * N + x) * 4;
    img.data[k] = r * 255; img.data[k + 1] = gg * 255; img.data[k + 2] = bb * 255; img.data[k + 3] = 255;
  }
  cx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Glowing lava for a level sheet (or anything): opacity 0.9 by default, set mat.opacity for a faint shimmer.
 *  With no page (the headless bot), it's a plain glowing orange and tick does nothing. */
export function lavaMaterial(opacity = 0.9): Lava {
  const mat = new THREE.MeshStandardMaterial({ color: 0xff6a1a, emissive: 0xff4a00, emissiveIntensity: 0.8, roughness: 0.55, transparent: opacity < 1, opacity });
  if (typeof document === 'undefined') return { mat, tick: () => {} };
  lavaTex ??= lavaCanvas();
  // two copies of the same picture creeping different ways: the colour and the glow
  const map = lavaTex.clone(), glowMap = lavaTex.clone(); map.needsUpdate = glowMap.needsUpdate = true;
  glowMap.repeat.set(0.7, 0.7);
  mat.color.set(0xffffff); mat.map = map; mat.emissive.set(0xff7a30); mat.emissiveMap = glowMap; mat.emissiveIntensity = 0.85;
  let t = Math.random() * 10;
  return {
    mat,
    tick(dt: number) {
      t += dt;
      map.offset.set(t * 0.03, t * 0.017); glowMap.offset.set(-t * 0.021, t * 0.026);
      mat.emissiveIntensity = 0.8 + 0.15 * Math.sin(t * 2.3);
    },
  };
}

let chalkMat: THREE.MeshBasicMaterial | null = null;
/** TruckToy's chalk dashes along a line of points on the sand (every 0.32, carried round the corners; closed joins
 *  the last point back to the first). Returns relay(): call it from idle() 4 times a second, and the dashes sit back
 *  down on the sand as you dig and push it about. relay.mesh is the one instanced mesh, to recolour or hide. */
export function chalkLine(g: THREE.Object3D, t: Terrain, pts: [number, number][], closed = false): (() => void) & { mesh: THREE.InstancedMesh } {
  const at: [number, number, number][] = [];
  let carry = 0.16;
  for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    let s = carry;
    for (; s < L; s += 0.32) at.push([ax + (bx - ax) * s / L, az + (bz - az) * s / L, Math.atan2(bx - ax, bz - az)]);
    carry = s - L;
  }
  chalkMat ??= new THREE.MeshBasicMaterial({ color: 0xfffbf0, transparent: true, opacity: 0.8 });
  const mesh = new THREE.InstancedMesh(shared('chalk', () => box(0.05, 0.006, 0.16)), chalkMat, Math.max(1, at.length));
  mesh.name = 'chalk'; mesh.count = at.length;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const relay = () => {
    at.forEach(([x, z, an], i) => {
      // lie along the sand: tip each dash to the slope under it
      const dx = Math.sin(an) * 0.08, dz = Math.cos(an) * 0.08, h0 = t.heightAt(x - dx, z - dz), h1 = t.heightAt(x + dx, z + dz);
      e.set(-Math.atan2(h1 - h0, 0.16), an, 0, 'YXZ');
      mesh.setMatrixAt(i, m.compose(p.set(x, (h0 + h1) / 2 + 0.006, z), q.setFromEuler(e), one));
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
  };
  relay(); g.add(mesh);
  return Object.assign(relay, { mesh });
}
