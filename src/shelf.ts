import * as THREE from 'three';
import type { Save } from './progress';
import { LEVELS } from './levels';
import { Figure, type Look } from './people';

// The Toy Shelf: the toys you collect by clearing the toy box. Every scene you clear puts one more on the shelf,
// and a few more turn up for stars. Cars drive round the track you lay in Free Play; figures come and watch from
// the edge of the sandbox; buildings go up round it; records are the toy box's music (music.ts plays them by id).
// (Ids are what's in your save: a toy can be renamed, but keep its id.)

export type ShelfKind = 'car' | 'figure' | 'build' | 'record';
export interface ShelfToy {
  id: string; kind: ShelfKind; name: string; icon: string; desc: string;
  /** how you get it, for the shelf's empty spaces */
  how: string;
  got: (s: Save) => boolean;
}

const title = (id: string) => LEVELS.find(l => l.id === id)?.title ?? id;
const start = { how: 'In the box from the start', got: () => true };
const clear = (id: string) => ({ how: `Clear ${title(id)}`, got: (s: Save) => !!s.levels[id] });
const three = (id: string) => ({ how: `⭐⭐⭐ on ${title(id)}`, got: (s: Save) => (s.levels[id]?.stars ?? 0) >= 3 });
// every scene you can clear (Free Play has no goal, so it never counts as cleared)
const everyScene = { how: 'Clear every scene in the toy box', got: (s: Save) => LEVELS.filter(l => l.toy && !l.free).every(l => !!s.levels[l.id]) };
const chapterStars = (n: number) => ({
  how: `⭐⭐⭐ on every chapter ${n} scene`,
  got: (s: Save) => LEVELS.filter(l => l.toy && (l.chapter ?? 1) === n).every(l => (s.levels[l.id]?.stars ?? 0) >= 3),
});
export const SHELF: ShelfToy[] = [
  // cars: they drive round the track you lay in Free Play (they all go the same: it's your track and your driving)
  { id: 'racer', kind: 'car', icon: '🏎️', name: 'Red Racer', desc: "Captain Sandy's old slot car. Quick, red, a bit scratched.", ...start },
  // (First Push's car is the red monster truck, so it's that scene's prize; the knight's hatchback is the dragon's)
  { id: 'monster', kind: 'car', icon: '🛻', name: 'Monster Truck', desc: "Your very first push got it right across little brother's ditch. Next stop: a sleeping dragon. Shhh.", ...clear('firstpush') },
  { id: 'hatch', kind: 'car', icon: '🚙', name: 'Blue Hatchback', desc: "The knight's little battery car. He drove it to the far riverbank to watch the big jump.", ...clear('truckjump') },
  { id: 'soapbox', kind: 'car', icon: '📦', name: 'Soapbox Racer', desc: 'A crate, four pram wheels and a lot of nerve. Won it off the bowling aliens.', ...clear('derby') },
  { id: 'police', kind: 'car', icon: '🚓', name: 'Police Car', desc: 'Lights flashing, sirens on: the aliens have landed!', ...clear('aliens') },
  { id: 'taxi', kind: 'car', icon: '🚕', name: 'Taxi', desc: 'Got the princess home from the fort. Keep the change.', ...clear('cannon') },
  { id: 'fire', kind: 'car', icon: '🚒', name: 'Fire Engine', desc: 'Ladder on top, for the dollhouse fire.', ...clear('veggies') },
  { id: 'gold', kind: 'car', icon: '🏆', name: 'Golden Racer', desc: 'For three stars on every Big Adventure.', ...chapterStars(3) },
  // figures: they come and watch
  { id: 'sandy', kind: 'figure', icon: '🧑‍✈️', name: 'Captain Sandy', desc: 'Climber, pirate, lava-hopper. Your best toy.', ...start },
  { id: 'doll', kind: 'figure', icon: '👸', name: 'Tea-party Doll', desc: 'Still a bit damp from the pool party.', ...clear('poolparty') },
  { id: 'driver', kind: 'figure', icon: '👩‍✈️', name: 'Jet Pilot', desc: 'Ace herself, straight from the air show.', ...clear('jet') },
  { id: 'courier', kind: 'figure', icon: '🧑‍🔧', name: 'Removal Man', desc: 'Moved a whole dollhouse up the hill without dropping the piano.', ...clear('delivery') },
  { id: 'duck', kind: 'figure', icon: '🦆', name: 'Rubber Duck', desc: 'Lives in the deep end now.', ...clear('deepend') },
  { id: 'soldier', kind: 'figure', icon: '💂', name: 'Toy Soldier', desc: 'Held the fort when the cannonballs came rolling.', ...clear('cannon') },
  { id: 'gardener', kind: 'figure', icon: '🧑‍🌾', name: 'Firefighter', desc: 'Put out the dollhouse fire. Mostly by pointing.', ...clear('veggies') },
  { id: 'dino', kind: 'figure', icon: '🦖', name: 'Toy T-rex', desc: 'The rarest toy in the box.', ...chapterStars(1) },
  // buildings: they go up round the sandbox
  { id: 'castle', kind: 'build', icon: '🏰', name: 'Sandcastle', desc: 'The fort from the siege, with real towers.', ...clear('siege') },
  { id: 'flag', kind: 'build', icon: '🚩', name: "Captain's Flag", desc: "Captain Sandy planted it on the pirate ship's deck.", ...clear('climb') },
  { id: 'garage', kind: 'build', icon: '🏠', name: 'Toy Garage', desc: 'Where the soapbox racer sleeps, now the aliens have the bowling alley.', ...three('derby') },
  { id: 'station', kind: 'build', icon: '🗼', name: 'Control Tower', desc: 'Clear for take-off on runway one!', ...three('jet') },
  { id: 'windmill', kind: 'build', icon: '🌬️', name: 'Windmill', desc: 'Turns when the wind blows over the sandbox.', ...chapterStars(2) },
  { id: 'stand', kind: 'build', icon: '🏟️', name: 'Grandstand', desc: 'Seats for everyone who came to watch the air show.', ...clear('jet') },
  { id: 'rocket', kind: 'build', icon: '🚀', name: 'Toy Rocket', desc: 'For clearing the whole toy box. To the moon!', ...everyScene },
  // records: the toy box's music. Pick one and it plays in every scene, in Free Play and in the menu
  { id: 'shuffle', kind: 'record', icon: '🎵', name: 'Sandbox Shuffle', desc: 'The toy box tune: glockenspiel, toy piano and a kazoo when you dig hard.', ...start },
  { id: 'afterburner', kind: 'record', icon: '📼', name: 'Afterburner', desc: 'Jet-plane rock with great big drums, for flying really fast. Neeeoww!', ...clear('jet') },
  { id: 'lavametal', kind: 'record', icon: '💿', name: 'Lava Metal', desc: 'Loud, hot, crunchy guitars, straight out of the volcano.', ...clear('volcano') },
  { id: 'mechsmash', kind: 'record', icon: '📀', name: 'Mech Smash', desc: 'Fast, bouncy and very noisy, for stomping about.', ...clear('mechdrop') },
  { id: 'dragonnap', kind: 'record', icon: '🎸', name: 'Dragon Nap', desc: 'Grungy guitar rock. Will it wake the dragon? Shhh.', ...clear('truckjump') },
  { id: 'boxgold', kind: 'record', icon: '🎹', name: 'Toy Box Gold', desc: 'Shiny keyboards and a big pop beat, for clearing the whole toy box.', ...everyScene },
];

export const has = (s: Save, id: string) => !!s.unlockAll || !!SHELF.find(t => t.id === id)?.got(s);
export const owned = (s: Save) => SHELF.filter(t => has(s, t.id));
/** the car you race with: your pick, if it's yours */
export const myCar = (s: Save) => s.car && has(s, s.car) ? s.car : 'racer';
/** the record the toy box plays: your pick, if it's yours */
export const myRecord = (s: Save) => s.record && has(s, s.record) ? s.record : 'shuffle';

// ---------- the models (slot-car scale: a car is 0.3 long, a figure 0.4 tall) ----------
const mat = (color: number, rough = 0.45, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
function box(g: THREE.Group, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b;
}
function wheels(g: THREE.Group, r: number, w: number, x: number, z: number, out: THREE.Mesh[]) {
  const black = mat(0x1d1d1f, 0.8);
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 12), black);
    m.rotation.z = Math.PI / 2; m.position.set(sx * x, r, sz * z); g.add(m); out.push(m);
  }
}

/** a slot car for the Free Play track (front is +z). `wheels` gets its wheels, to spin them */
export function carModel(id: string, spin: THREE.Mesh[] = []): THREE.Group {
  const g = new THREE.Group();
  const lowRacer = (body: number, stripe: number, metal = 0) => {
    const b = mat(body, 0.35, metal);
    box(g, b, 0.15, 0.05, 0.3, 0, 0.05, 0); box(g, b, 0.13, 0.03, 0.08, 0, 0.04, 0.18);
    box(g, mat(0x1d2a3a, 0.2), 0.07, 0.04, 0.09, 0, 0.09, -0.01);
    box(g, mat(stripe, 0.35, metal), 0.03, 0.052, 0.31, 0, 0.051, 0);
    box(g, b, 0.17, 0.012, 0.05, 0, 0.11, -0.14);
    wheels(g, 0.035, 0.03, 0.085, 0.1, spin);
  };
  const saloon = (body: number, roof: number) => {
    const b = mat(body, 0.4);
    box(g, b, 0.15, 0.06, 0.3, 0, 0.06, 0);
    box(g, mat(roof, 0.4), 0.13, 0.05, 0.14, 0, 0.115, -0.02);
    box(g, mat(0x2b3f55, 0.1), 0.122, 0.035, 0.145, 0, 0.115, -0.02);
    wheels(g, 0.034, 0.03, 0.08, 0.095, spin);
  };
  switch (id) {
    case 'hatch': {
      const b = mat(0x2f6fd8, 0.4);
      box(g, b, 0.15, 0.07, 0.28, 0, 0.065, 0); box(g, b, 0.14, 0.07, 0.16, 0, 0.13, -0.04);
      box(g, mat(0x2b3f55, 0.1), 0.142, 0.05, 0.12, 0, 0.13, -0.02);
      wheels(g, 0.036, 0.03, 0.08, 0.09, spin);
      break;
    }
    case 'monster': {
      const r = mat(0xd8342c, 0.35);
      box(g, r, 0.13, 0.06, 0.24, 0, 0.12, 0); box(g, r, 0.11, 0.05, 0.1, 0, 0.17, -0.03);
      box(g, mat(0xd9dde0, 0.2, 0.6), 0.14, 0.02, 0.02, 0, 0.1, 0.13);
      wheels(g, 0.06, 0.05, 0.1, 0.09, spin);
      break;
    }
    case 'soapbox': {
      const wood = mat(0xc08a52, 0.85);
      box(g, wood, 0.13, 0.05, 0.26, 0, 0.07, -0.01);
      for (const z of [-0.08, 0.02, 0.1]) box(g, mat(0x5a3b22, 0.9), 0.135, 0.008, 0.015, 0, 0.07, z);
      const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.07, 0.09, 4), mat(0xd8342c, 0.4));
      nose.rotation.set(Math.PI / 2, Math.PI / 4, 0); nose.position.set(0, 0.07, 0.165); g.add(nose);
      wheels(g, 0.04, 0.015, 0.085, 0.09, spin);
      break;
    }
    case 'police': {
      saloon(0xf4f4f0, 0xf4f4f0);
      box(g, mat(0x1d1d1f, 0.4), 0.152, 0.03, 0.12, 0, 0.055, 0.02);
      box(g, new THREE.MeshStandardMaterial({ color: 0x2a6bff, emissive: 0x2a6bff, emissiveIntensity: 1.5 }), 0.04, 0.02, 0.03, -0.025, 0.15, -0.02);
      box(g, new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff2a2a, emissiveIntensity: 1.5 }), 0.04, 0.02, 0.03, 0.025, 0.15, -0.02);
      break;
    }
    case 'taxi': {
      saloon(0xffc515, 0xffc515);
      box(g, mat(0x1d1d1f, 0.4), 0.152, 0.015, 0.3, 0, 0.065, 0);
      box(g, mat(0xfff6e3, 0.4), 0.06, 0.03, 0.03, 0, 0.155, -0.02);
      break;
    }
    case 'fire': {
      const r = mat(0xd8342c, 0.35);
      box(g, r, 0.15, 0.07, 0.32, 0, 0.07, 0); box(g, r, 0.14, 0.06, 0.08, 0, 0.13, 0.11);
      box(g, mat(0x2b3f55, 0.1), 0.142, 0.03, 0.06, 0, 0.14, 0.12);
      const white = mat(0xf4f4f0, 0.4);
      for (const x of [-0.035, 0.035]) box(g, white, 0.012, 0.012, 0.22, x, 0.12, -0.05);
      for (let z = -0.14; z <= 0.05; z += 0.045) box(g, white, 0.07, 0.008, 0.008, 0, 0.12, z);
      wheels(g, 0.036, 0.03, 0.08, 0.11, spin);
      break;
    }
    case 'gold': lowRacer(0xe8b923, 0x1d1d1f, 0.7); break;
    default: lowRacer(0xd8342c, 0xffffff);
  }
  g.traverse(o => { o.castShadow = true; });
  return g;
}

/** a figure that comes to watch: a person (with their own pose and moves), or a duck, or a dinosaur */
export function figureModel(id: string): { root: THREE.Object3D; fig: Figure | null } {
  const people: Record<string, [number, number, Look?]> = {
    sandy: [2, 0x2e7d32], doll: [5, 0xf08ab5], driver: [3, 0xff8a1f, 'pilot'], courier: [4, 0x8a5a32, 'mover'], soldier: [1, 0x4a6b2f], gardener: [6, 0xd8342c, 'firefighter'],
  };
  if (people[id]) { const [civ, tint, look] = people[id]; const f = new Figure(civ, 0.4, tint, look); return { root: f.root, fig: f }; }
  const g = new THREE.Group();
  if (id === 'duck') {
    const y = mat(0xffd21f, 0.4);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), y); body.scale.set(1, 0.75, 1.3); body.position.y = 0.075; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), y); head.position.set(0, 0.17, 0.08); g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.06, 8), mat(0xff7a1a, 0.4)); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.165, 0.16); g.add(beak);
  } else {
    // a toy T-rex
    const green = new THREE.MeshStandardMaterial({ color: 0x4fb35a, flatShading: true, roughness: 0.6 });
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => { box(g, green, w, h, d, x, y, z).rotation.x = rx; };
    add(0.16, 0.14, 0.3, 0, 0.16, 0); add(0.12, 0.11, 0.17, 0, 0.27, 0.17, -0.3); add(0.06, 0.06, 0.26, 0, 0.13, -0.24, 0.35);
    add(0.05, 0.12, 0.06, 0.05, 0.05, 0.02); add(0.05, 0.12, 0.06, -0.05, 0.05, 0.02);
    add(0.03, 0.04, 0.05, 0.07, 0.17, 0.12); add(0.03, 0.04, 0.05, -0.07, 0.17, 0.12);
    g.scale.setScalar(1.4);
  }
  g.traverse(o => { o.castShadow = true; });
  return { root: g, fig: null };
}

/** a building for round the sandbox (on the lawn, about a metre of toy across). `spin` gets anything that turns */
export function buildModel(id: string, spin: THREE.Object3D[] = []): THREE.Group {
  const g = new THREE.Group();
  const sand = new THREE.MeshStandardMaterial({ color: 0xd9b77a, flatShading: true, roughness: 1 });
  switch (id) {
    case 'castle': {
      box(g, sand, 0.9, 0.45, 0.9, 0, 0.225, 0);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.75, 7), sand); tw.position.set(dx * 0.42, 0.375, dz * 0.42); g.add(tw);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.25, 7), mat(0xd8342c, 0.6)); cone.position.set(dx * 0.42, 0.87, dz * 0.42); g.add(cone);
      }
      box(g, sand, 0.36, 0.85, 0.36, 0, 0.425, 0);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 5), mat(0xf4f4f0)); pole.position.set(0, 1.0, 0); g.add(pole);
      box(g, mat(0x2f6fd8, 0.6), 0.005, 0.08, 0.13, 0, 1.1, 0.07);
      break;
    }
    case 'flag': {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.3, 6), mat(0xf4f4f0)); pole.position.y = 0.65; g.add(pole);
      const flag = box(g, mat(0xd8342c, 0.6), 0.008, 0.26, 0.4, 0, 1.15, 0.21);
      spin.push(flag);
      const mound = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.2, 9), sand); mound.position.y = 0.1; g.add(mound);
      break;
    }
    case 'garage': {
      const cream = mat(0xf4e4c1, 0.7), red = mat(0xd8342c, 0.45);
      box(g, cream, 0.7, 0.45, 0.6, 0, 0.225, 0);
      const tri = new THREE.Shape([new THREE.Vector2(-0.38, 0), new THREE.Vector2(0.38, 0), new THREE.Vector2(0, 0.25)]);
      const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.66, bevelEnabled: false }), red); roof.position.set(0, 0.45, -0.33); g.add(roof);
      box(g, mat(0x5a3b22, 0.8), 0.46, 0.34, 0.01, 0, 0.17, 0.305);
      for (let y = 0.04; y < 0.34; y += 0.06) box(g, mat(0x3f2a18, 0.8), 0.46, 0.008, 0.012, 0, y, 0.307);
      break;
    }
    case 'station': {
      // the air show's control tower (it was the train station: same id, so old saves keep it)
      const white = mat(0xf4f4f0, 0.6), red = mat(0xd8342c, 0.5);
      box(g, mat(0x9a9a96, 0.9), 0.5, 0.08, 0.5, 0, 0.04, 0);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.85, 10), white); col.position.y = 0.5; g.add(col);
      for (const y of [0.3, 0.6]) { const band = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.118, 0.05, 10), red); band.position.y = y; g.add(band); }
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.2, 8), mat(0x2b9fd8, 0.1, 0.3)); cab.position.y = 1.02; g.add(cab);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.04, 8), white); roof.position.y = 1.14; g.add(roof);
      // the radar on top goes round
      const radar = new THREE.Group(); radar.position.y = 1.2; radar.userData.spinY = true; g.add(radar);
      box(radar, red, 0.2, 0.05, 0.02, 0, 0.04, 0.03);
      spin.push(radar);
      break;
    }
    case 'windmill': {
      const white = mat(0xf4f4f0, 0.6);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.9, 8), white); tower.position.y = 0.45; g.add(tower);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.25, 8), mat(0xd8342c, 0.6)); cap.position.y = 1.02; g.add(cap);
      const hub = new THREE.Group(); hub.position.set(0, 0.85, 0.22); g.add(hub);
      for (let k = 0; k < 4; k++) {
        const arm = new THREE.Group(); arm.rotation.z = k * Math.PI / 2; hub.add(arm);
        box(arm as THREE.Group, mat(0x8a5a32, 0.8), 0.025, 0.5, 0.02, 0, 0.25, 0);
        box(arm as THREE.Group, white, 0.1, 0.34, 0.01, 0.06, 0.3, 0);
      }
      spin.push(hub);
      break;
    }
    case 'stand': {
      // a grandstand: three tiers of seats under a striped roof
      const grey = mat(0xb9b6ae, 0.9), seat = [mat(0xd8342c, 0.5), mat(0x2f6fd8, 0.5), mat(0xffc515, 0.5)];
      for (let k = 0; k < 3; k++) { box(g, grey, 1.0, 0.12 + k * 0.14, 0.18, 0, (0.12 + k * 0.14) / 2, 0.18 - k * 0.18); box(g, seat[k], 0.96, 0.04, 0.08, 0, 0.14 + k * 0.14, 0.2 - k * 0.18); }
      for (const x of [-0.48, 0.48]) box(g, grey, 0.04, 0.75, 0.04, x, 0.375, -0.2);
      for (let k = 0; k < 5; k++) box(g, k % 2 ? mat(0xf4f4f0, 0.6) : mat(0xd8342c, 0.6), 0.2, 0.03, 0.6, -0.4 + k * 0.2, 0.76, 0.0);
      break;
    }
    default: {
      // the rocket
      const white = mat(0xf4f4f0, 0.4), red = mat(0xd8342c, 0.4);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.8, 14), white); body.position.y = 0.5; g.add(body);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 14), red); nose.position.y = 1.05; g.add(nose);
      const win = new THREE.Mesh(new THREE.CircleGeometry(0.05, 14), mat(0x2b9fd8, 0.1)); win.position.set(0, 0.7, 0.135); g.add(win);
      for (let k = 0; k < 3; k++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.24, 0.16), red);
        const a = k * Math.PI * 2 / 3; fin.position.set(Math.sin(a) * 0.17, 0.2, Math.cos(a) * 0.17); fin.rotation.y = a; g.add(fin);
      }
    }
  }
  g.traverse(o => { o.castShadow = true; o.receiveShadow = true; });
  return g;
}

/** Everything you've collected, set out round the sandbox: the figures stand along the far rim of the frame,
 *  looking in, and the buildings sit on the lawn behind them. They cheer when a toy scene works. */
export class ShelfDisplay {
  readonly group = new THREE.Group();
  private figs: Figure[] = [];
  private spin: THREE.Object3D[] = [];
  private t = 0;

  /** half the sandbox (the inside edge of the frame), and the frame's top */
  constructor(private half: number, private rim: number) {}

  show(s: Save, on: boolean) {
    this.group.clear(); this.figs = []; this.spin = [];
    if (!on) return;
    const H = this.half;
    // figures along the far rim, facing in (the camera looks from +x +z)
    owned(s).filter(t => t.kind === 'figure' && t.id !== 'sandy').forEach((t, i) => {
      const { root, fig } = figureModel(t.id);
      root.position.set(-H + 1.3 + i * 1.35, this.rim, -H - 0.3);
      root.rotation.y = i % 2 ? 0.25 : -0.2;
      this.group.add(root);
      if (fig) this.figs.push(fig);
    });
    // buildings on the lawn behind the far corners and sides
    const spots: [number, number, number][] = [[-H - 1.4, -H - 1.4, 0.8], [H - 1.5, -H - 1.5, -0.2], [-H - 1.5, H - 1.8, 1.4], [0.6, -H - 1.7, 0], [-H - 1.6, 0.4, 1.57], [H + 1.5, -H + 1.6, -1.2], [-3.0, -H - 1.6, 0.15]];
    owned(s).filter(t => t.kind === 'build').forEach((t, i) => {
      const [x, z, r] = spots[i % spots.length];
      const b = buildModel(t.id, this.spin); b.position.set(x, 0, z); b.rotation.y = r; this.group.add(b);
    });
  }

  cheer() { for (const f of this.figs) f.play(Math.random() < 0.5 ? 'cheer' : 'clap'); }
  rest() { for (const f of this.figs) f.pose(); }
  update(dt: number) {
    this.t += dt;
    for (const f of this.figs) f.update(dt);
    for (const s of this.spin) { if (s.userData.spinY) s.rotation.y += dt * 1.5; else if (s.type === 'Group') s.rotation.z += dt * 1.2; else s.rotation.y = Math.sin(this.t * 3) * 0.2; }
  }
}
