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
    // the bucket stands upright with a bottom and some sand in it (an open tube showed the lawn through it)
    const bucket = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.8, 1.6, 14, 1, true), M(0xe0413a, 0.5));
    (wall.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    wall.position.y = 0.8; bucket.add(wall);
    const base = new THREE.Mesh(new THREE.CircleGeometry(0.8, 14), red); base.rotation.x = -Math.PI / 2; base.position.y = 0.02; bucket.add(base);
    const sandIn = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.8, 1.1, 14), M(0xe3c48a, 0.95)); sandIn.position.y = 0.58; bucket.add(sandIn);
    const heap = new THREE.Mesh(new THREE.SphereGeometry(0.98, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(0xe3c48a, 0.95));
    heap.scale.y = 0.28; heap.position.y = 1.13; bucket.add(heap);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.06, 6, 20), red); rim.rotation.x = Math.PI / 2; rim.position.y = 1.6; bucket.add(rim);
    bucket.position.set(-8.6, 0, -3.5);
    bucket.traverse(o => { o.castShadow = o.receiveShadow = true; });
    g.add(bucket);
    const spade = new THREE.Group();
    spade.add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 3.2), blue));
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 1.4), blue); head.position.z = 2.2; spade.add(head);
    spade.position.set(4, 0.1, -8.4); spade.rotation.y = 0.9; spade.traverse(o => { o.castShadow = true; });
    g.add(spade);
    add(new THREE.SphereGeometry(0.9, 12, 8), M(0xf2b417, 0.4), 8.8, 0.9, 5.2);
  }
  // Backyard and Job Site props (fences, pots, hose, cones, site cabins, pipes) are built to true scale in scenery.ts
  return g;
}
