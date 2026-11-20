import * as THREE from 'three';
import type { TierId } from '../themes';
import { dozerModel } from './dozer';
import { excavatorModel } from './excavator';
import { skidModel } from './skid';
import { truckModel, wagonModel } from './truck';

// Per-tier machine models.
//
// A model is a set of named parts. Each part is mounted on the gameplay pivot of the same name, so the
// game keeps animating pivots (blade height, house swing, arm IK, bed tip...) while the look swaps per tier.
//   body    — everything that rides on the chassis (static). Contains `wheel_*` nodes and usually `stack`.
//   blade   — dozer blade; origin at the bottom of the blade's back face.
//   house   — excavator upper (swings); origin at the slew ring centre. May contain `stack`.
//   boom    — origin at the boom foot pin; the stick pin sits at +z = L1.
//   stick   — origin at the boom tip pin; the bucket pin sits at +z = L2.
//   bucket  — excavator / skid steer bucket; origin at its pin.
//   arms    — skid steer loader arms; origin at the rear pivot pin.
//   bed     — truck / wagon tipper body; origin at the rear hinge, floor runs forward along +z.
// Nodes named `wheel_*` spin about their local x axis; an empty named `stack` marks the exhaust tip.
// Sand loads (`load`) stay gameplay-owned so they always match the bucket/bed volume.
//
// Drop public/models/<kind>_<tier>.glb (tier: sandbox | backyard | jobsite) to override a model.

export type MachineKind = 'dozer' | 'excavator' | 'truck' | 'wagon' | 'skid';
export type PartName = 'body' | 'blade' | 'house' | 'boom' | 'stick' | 'bucket' | 'arms' | 'bed';
export const PART_NAMES: PartName[] = ['body', 'blade', 'house', 'boom', 'stick', 'bucket', 'arms', 'bed'];
export type Parts = Partial<Record<PartName, THREE.Object3D>>;

/** gameplay dimensions the visuals have to line up with */
export interface Dims {
  dozer: { width: number; length: number; bladeW: number };
  excavator: { L1: number; L2: number };
  skid: { bucketW: number };
  truck: { bf0: number; bf1: number; bhw: number; by: number; wallH: number };
  wagon: { bf0: number; bf1: number; bhw: number; by: number; wallH: number };
}

export type Tier = 'toy' | 'compact' | 'heavy';
export const TIER_STYLE: Record<TierId, Tier> = { Sandbox: 'toy', Backyard: 'compact', 'Job Site': 'heavy' };
export const tierSlug = (t: TierId) => t.toLowerCase().replace(/\s+/g, '');

export function buildModel<K extends MachineKind>(kind: K, tier: TierId, dims: Dims[K]): Parts {
  const s = TIER_STYLE[tier];
  let parts: Parts;
  switch (kind) {
    case 'dozer': parts = dozerModel(s, dims as Dims['dozer']); break;
    case 'excavator': parts = excavatorModel(s, dims as Dims['excavator']); break;
    case 'skid': parts = skidModel(s, dims as Dims['skid']); break;
    case 'truck': parts = truckModel(s, dims as Dims['truck']); break;
    default: parts = wagonModel(s, dims as Dims['wagon']);
  }
  for (const [n, o] of Object.entries(parts)) { if (o) { o.name ||= n; shadows(o); } }
  return parts;
}

function shadows(o: THREE.Object3D) {
  o.traverse(c => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
}

// ---- optional Blender overrides -------------------------------------------------------------

const glbCache = new Map<string, Promise<Parts | null>>();

/** public/models/<kind>_<tier>.glb split into parts, or null if there isn't one */
export function loadGlbParts(kind: MachineKind, tier: TierId): Promise<Parts | null> {
  const file = `${kind}_${tierSlug(tier)}.glb`;
  let p = glbCache.get(file);
  if (!p) { p = fetchGlb(file); glbCache.set(file, p); }
  return p;
}

async function fetchGlb(file: string): Promise<Parts | null> {
  let buf: ArrayBuffer;
  try {
    const r = await fetch(new URL(`models/${file}`, document.baseURI));
    if (!r.ok) return null;
    buf = await r.arrayBuffer();
  } catch { return null; }
  // the dev server answers missing files with index.html: only accept real binary glTF
  if (buf.byteLength < 12 || new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== 'glTF') return null;
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  try {
    const gltf = await new GLTFLoader().parseAsync(buf, '');
    console.info(`[models] using ${file}`);
    return splitGlb(gltf.scene);
  } catch (e) {
    console.warn(`[models] ${file} failed to load, using the built-in model`, e);
    return null;
  }
}

/** pull the named part nodes out of a glTF scene; everything left over rides on the body */
export function splitGlb(scene: THREE.Object3D): Parts {
  const parts: Parts = {};
  const found: [PartName, THREE.Object3D][] = [];
  for (const n of PART_NAMES) { const o = n === 'body' ? null : scene.getObjectByName(n); if (o) found.push([n, o]); }
  for (const [n, o] of found) {
    o.removeFromParent();
    // the game owns pivot placement: a part's origin is its pin, wherever it sat in the file
    o.position.set(0, 0, 0); o.quaternion.identity();
    parts[n] = o;
  }
  const body = scene.getObjectByName('body');
  parts.body = body && body.parent === scene && scene.children.length === 1 ? body : scene;
  for (const o of Object.values(parts)) if (o) shadows(o);
  return parts;
}
