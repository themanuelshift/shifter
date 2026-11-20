import * as THREE from 'three';

// Tiers escalate the presentation, not the sand rules: toys in a sandbox → RC kit in the backyard → real iron on a job site.

export type TierId = 'Sandbox' | 'Backyard' | 'Job Site';

export interface Theme {
  id: TierId;
  blurb: string;
  sky: number; fogNear: number; fogFar: number;
  ground: number;              // outside the work area
  dry: number; wet: number;    // diggable material, high → low
  frame: number;               // perimeter wall colour
  wallName: string;            // what the player plants
  wallIcon: string;
  wallStyle: 'popsicle' | 'sleeper' | 'barrier';
  names: Record<'dozer' | 'excavator' | 'truck' | 'wagon' | 'skid', string>;
  yellow: number; dark: number; steel: number; roughness: number;
  dust: number; clod: number;
  engine: number;              // pitch multiplier: toys whine, real diesels rumble
  realBits: boolean;           // hydraulic rams, beacons, handrails on the machines
  sun: number;
}

export const THEMES: Record<TierId, Theme> = {
  Sandbox: {
    id: 'Sandbox', blurb: 'Plastic machines, a wooden sandbox, popsicle-stick walls.',
    sky: 0x8fc7e3, fogNear: 22, fogFar: 45, ground: 0x6fae4f,
    dry: 0xeccf95, wet: 0xa77c4c, frame: 0xb07a45,
    wallName: 'popsicle sticks', wallIcon: '🪵', wallStyle: 'popsicle', names: { dozer: 'Toy Dozer', excavator: 'Toy Excavator', truck: 'Toy Dump Truck', wagon: 'Toy Wagon', skid: 'Toy Skid Steer' },
    yellow: 0xf2b417, dark: 0x2b2b2e, steel: 0x8a8f96, roughness: 0.55,
    dust: 0xf3e3bf, clod: 0xd9b57a, engine: 1.45, realBits: false, sun: 0xfff1d6,
  },
  Backyard: {
    id: 'Backyard', blurb: 'Compact gear a homeowner rents: skid steer, mini excavator, garden wagon. Real dirt, real rocks.',
    sky: 0xa6d2ea, fogNear: 22, fogFar: 48, ground: 0x4f9440,
    dry: 0x9c7752, wet: 0x5a4130, frame: 0x9b4f3a,
    wallName: 'garden sleepers', wallIcon: '🪵', wallStyle: 'sleeper', names: { dozer: 'Compact Dozer', excavator: 'Mini Excavator', truck: 'Mini Dumper', wagon: 'Garden Wagon', skid: 'Skid Steer' },
    yellow: 0xff8a1e, dark: 0x232325, steel: 0x9aa0a6, roughness: 0.5,
    dust: 0xb8a07e, clod: 0x7d5f40, engine: 1.15, realBits: false, sun: 0xffe7c4,
  },
  'Job Site': {
    id: 'Job Site', blurb: 'Full-size iron. Clay, gravel, boulders and concrete barriers.',
    sky: 0xc4d3db, fogNear: 20, fogFar: 42, ground: 0x8f8b84,
    dry: 0xc48a52, wet: 0x7a4c2a, frame: 0xb5b2aa,
    wallName: 'concrete barriers', wallIcon: '🧱', wallStyle: 'barrier', names: { dozer: 'Crawler Dozer', excavator: 'Excavator', truck: 'Dump Truck', wagon: 'Site Wagon', skid: 'Big Skid Steer' },
    yellow: 0xd9a21b, dark: 0x34322f, steel: 0x777b80, roughness: 0.85,
    dust: 0xd8bd98, clod: 0xa8703f, engine: 0.78, realBits: true, sun: 0xfff4e0,
  },
};

export const TIER_ORDER: TierId[] = ['Sandbox', 'Backyard', 'Job Site'];

/** scenery outside the work area that sells the scale */
export function buildDecor(id: TierId): THREE.Group {
  const g = new THREE.Group();
  const M = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: r });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; g.add(m); return m;
  };
  if (id === 'Sandbox') {
    // a giant (to the toys) bucket and spade lying on the lawn
    const red = M(0xe0413a, 0.5), blue = M(0x3b7dd8, 0.5);
    const b = add(new THREE.CylinderGeometry(1.1, 0.8, 1.6, 14, 1, true), red, -8.6, 0.8, -3.5);
    b.rotation.z = 0.15;
    add(new THREE.TorusGeometry(1.1, 0.06, 6, 20), red, -8.6, 1.6, -3.5).rotation.x = Math.PI / 2;
    const spade = new THREE.Group();
    spade.add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 3.2), blue));
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 1.4), blue); head.position.z = 2.2; spade.add(head);
    spade.position.set(4, 0.1, -8.4); spade.rotation.y = 0.9; spade.traverse(o => { o.castShadow = true; });
    g.add(spade);
    add(new THREE.SphereGeometry(0.9, 12, 8), M(0xf2b417, 0.4), 8.8, 0.9, 5.2);
  } else if (id === 'Backyard') {
    // picket fence, flower pots, a coiled hose
    const white = M(0xf4f1e8, 0.7);
    for (let i = -12; i <= 12; i++) {
      add(new THREE.BoxGeometry(0.35, 2.2, 0.12), white, i * 0.9, 1.1, -11);
    }
    add(new THREE.BoxGeometry(22, 0.2, 0.1), white, 0, 1.6, -10.9);
    add(new THREE.BoxGeometry(22, 0.2, 0.1), white, 0, 0.7, -10.9);
    const terra = M(0xc8643c, 0.8), leaf = M(0x3f8f3a, 0.9), flower = M(0xff6fa8, 0.6);
    for (const [x, z, s] of [[-8.6, 2, 1], [-8.8, 4.4, 0.8], [8.5, -3, 1.1]]) {
      add(new THREE.CylinderGeometry(0.7 * s, 0.5 * s, 1.1 * s, 10), terra, x, 0.55 * s, z);
      add(new THREE.IcosahedronGeometry(0.75 * s, 0), leaf, x, 1.4 * s, z);
      add(new THREE.IcosahedronGeometry(0.25 * s, 0), flower, x + 0.3, 1.9 * s, z + 0.2);
    }
    add(new THREE.TorusGeometry(0.9, 0.12, 6, 18), M(0x2f9a4f, 0.5), 7.8, 0.12, 6.5).rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(0.65, 0.12, 6, 18), M(0x2f9a4f, 0.5), 7.8, 0.3, 6.5).rotation.x = Math.PI / 2;
  } else {
    // chain-link fence, cones, a site office and a pipe stack
    const post = M(0x9aa0a6, 0.4), mesh = new THREE.MeshStandardMaterial({ color: 0xb8bec4, transparent: true, opacity: 0.35, roughness: 0.6, side: THREE.DoubleSide });
    for (let i = -6; i <= 6; i++) {
      add(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), post, i * 1.6, 0.8, -9.4);
      add(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), post, -9.4, 0.8, i * 1.6);
    }
    const p1 = add(new THREE.PlaneGeometry(19.2, 1.5), mesh, 0, 0.8, -9.4); p1.castShadow = false;
    const p2 = add(new THREE.PlaneGeometry(19.2, 1.5), mesh, -9.4, 0.8, 0, Math.PI / 2); p2.castShadow = false;
    const orange = M(0xff6a1a, 0.5), white = M(0xf4f4f4, 0.5);
    for (const [x, z] of [[7.4, -2], [7.4, 0], [7.4, 2], [-7.2, 7.2], [-6, 7.6]]) {
      add(new THREE.ConeGeometry(0.22, 0.7, 8), orange, x, 0.35, z);
      add(new THREE.CylinderGeometry(0.12, 0.15, 0.1, 8), white, x, 0.42, z);
    }
    add(new THREE.BoxGeometry(4, 2.4, 2.2), M(0xe8e4d8, 0.7), 10.5, 1.2, -4.5);
    add(new THREE.BoxGeometry(1.6, 0.7, 0.05), M(0x9fd3e6, 0.2), 10.5, 1.5, -3.38);
    const pipe = M(0x6d7177, 0.5);
    for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.35, 0.35, 4, 10), pipe, 9 + i * 0.72, 0.35, 5.5, 0).rotation.x = Math.PI / 2;
    for (let i = 0; i < 2; i++) add(new THREE.CylinderGeometry(0.35, 0.35, 4, 10), pipe, 9.36 + i * 0.72, 0.97, 5.5).rotation.x = Math.PI / 2;
  }
  return g;
}
