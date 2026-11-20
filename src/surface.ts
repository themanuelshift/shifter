import * as THREE from 'three';

// Ground detail on top of the existing materials: the sand keeps its per-frame vertex colours (wet/dry, goals, tread
// marks) and its low-poly silhouette; this layer adds world-space grain, blotches, pebbles, softer facets, a bump,
// damp sheen, and for the lawn mowing stripes, worn patches and puddles. All procedural, no textures.

export interface SurfaceParams {
  facet: number;          // 1 = hard flat facets, 0 = smooth normals (needs a normal attribute)
  grainF: number; grainA: number;      // fine speckle frequency (per unit) / colour amplitude
  blotchF: number; blotchA: number;    // big soft patches
  blotchCol: number;                   // colour the patches lean towards
  speckF: number; speckA: number;      // pebbles / crumbs
  speckCol: number;
  bump: number;                        // bump strength from the grain
  slopeA: number;                      // steep faces darken (sand) or redden
  wetY: number; wetRough: number;      // below this height the surface is damp: rougness drops to wetRough
  stripeW: number; stripeA: number;    // mowing stripes (lawn)
  wearW: number; wearA: number; wearCol: number; // worn band just outside the frame
  puddle: number;                      // puddle coverage (job site ground)
  puddleCol: number;
}

export const DEFAULT_SURFACE: SurfaceParams = {
  facet: 1, grainF: 20, grainA: 0, blotchF: 0.3, blotchA: 0, blotchCol: 0xffffff, speckF: 10, speckA: 0, speckCol: 0x000000,
  bump: 0, slopeA: 0, wetY: -1, wetRough: 1, stripeW: 1, stripeA: 0, wearW: 0, wearA: 0, wearCol: 0x000000, puddle: 0, puddleCol: 0x445566,
};

const NOISE = /* glsl */`
varying vec3 vLookWorld;
uniform float uFacet, uGrainF, uGrainA, uBlotchF, uBlotchA, uSpeckF, uSpeckA, uBump, uSlopeA, uWetY, uWetRough;
uniform float uStripeW, uStripeA, uWearW, uWearA, uPuddle, uFrame;
uniform vec3 uBlotchCol, uSpeckCol, uWearCol, uPuddleCol;
float lkHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float lkNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(lkHash(i), lkHash(i + vec2(1, 0)), u.x), mix(lkHash(i + vec2(0, 1)), lkHash(i + vec2(1, 1)), u.x), u.y);
}
float lkFbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * lkNoise(p); p = p * 2.03 + 17.1; a *= .5; } return s / .9375; }
vec3 lkBump(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) {
  vec3 sx = normalize(dFdx(surf_pos)), sy = normalize(dFdy(surf_pos));
  vec3 r1 = cross(sy, surf_norm), r2 = cross(surf_norm, sx);
  float det = dot(sx, r1) * faceDir;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  return normalize(abs(det) * surf_norm - grad);
}
`;

const FRAG = /* glsl */`
{
  vec2 wp = vLookWorld.xz;
  float px = length(fwidth(wp));                     // world units per pixel: fade detail before it aliases
  float grainFade = 1. - smoothstep(.25, .9, px * uGrainF);
  float speckFade = 1. - smoothstep(.3, 1., px * uSpeckF);
  // softer facets: blend the flat face normal with the smooth vertex normal
  vec3 flatN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  normal = normalize(mix(normal, flatN, uFacet));
  float g = lkNoise(wp * uGrainF) * .65 + lkNoise(wp * uGrainF * 2.7 + 3.1) * .35;
  float blotch = lkFbm(wp * uBlotchF);
  float pf = uPuddle > 0. ? lkFbm(wp * .23 + 7.3) : 0.;
  float puddle = uPuddle > 0. ? smoothstep(.74 - uPuddle * .2, .76 - uPuddle * .2, pf) : 0.;
  float mudRim = uPuddle > 0. ? smoothstep(.66 - uPuddle * .2, .74 - uPuddle * .2, pf) : 0.;
  if (uBump > 0.) {
    float hgt = (g - .5) * grainFade * (1. - puddle);
    normal = lkBump(-vViewPosition, normal, vec2(dFdx(hgt), dFdy(hgt)) * uBump, faceDirection);
  }
  vec3 wN = normalize((vec4(normal, 0.) * viewMatrix).xyz);
  vec3 c = diffuseColor.rgb;
  c = mix(c, c * uBlotchCol, uBlotchA * smoothstep(.35, .75, blotch));
  c *= 1. + uGrainA * (g - .5) * grainFade;
  float sp = lkNoise(wp * uSpeckF + 11.7);
  float speck = smoothstep(.72, .8, sp) * uSpeckA * speckFade;
  c = mix(c, uSpeckCol * (.75 + .5 * lkHash(floor(wp * uSpeckF))), speck);
  c *= 1. - uSlopeA * smoothstep(.25, .75, 1. - wN.y);
  if (uStripeA > 0.) {
    float s = sin(wp.x / uStripeW * 3.14159);
    float sf = 1. - smoothstep(.15, .6, px / uStripeW);
    c *= 1. + uStripeA * smoothstep(-.25, .25, s) * sf - uStripeA * .5 * sf;
  }
  if (uWearA > 0.) {
    float d = max(abs(wp.x), abs(wp.y)) - uFrame;      // distance outside the sandbox frame
    float w = (1. - smoothstep(0., uWearW, d + (blotch - .5) * uWearW * 1.2)) * step(0., d + .02);
    c = mix(c, uWearCol * (.85 + .3 * g), uWearA * w);
  }
  float wet = uWetY > -1. ? 1. - smoothstep(uWetY * .3, uWetY, vLookWorld.y) : 0.;
  roughnessFactor = mix(roughnessFactor, uWetRough, wet);
  c *= 1. - .22 * mudRim;
  roughnessFactor = mix(roughnessFactor, .5, mudRim);
  c = mix(c, uPuddleCol, puddle * .8);
  roughnessFactor = mix(roughnessFactor, .06, puddle);
  normal = normalize(mix(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz, puddle));
  diffuseColor.rgb = c;
}
`;

export type SurfaceUniforms = Record<string, { value: any }>;

/** patch a MeshStandardMaterial with the detail layer; returns its uniforms so a tier switch can retune them */
export function patchSurface(mat: THREE.MeshStandardMaterial): SurfaceUniforms {
  const u: SurfaceUniforms = {
    uFacet: { value: 1 }, uGrainF: { value: 20 }, uGrainA: { value: 0 }, uBlotchF: { value: .3 }, uBlotchA: { value: 0 },
    uSpeckF: { value: 10 }, uSpeckA: { value: 0 }, uBump: { value: 0 }, uSlopeA: { value: 0 }, uWetY: { value: -1 }, uWetRough: { value: 1 },
    uStripeW: { value: 1 }, uStripeA: { value: 0 }, uWearW: { value: 0 }, uWearA: { value: 0 }, uPuddle: { value: 0 }, uFrame: { value: 7.35 },
    uBlotchCol: { value: new THREE.Color() }, uSpeckCol: { value: new THREE.Color() }, uWearCol: { value: new THREE.Color() }, uPuddleCol: { value: new THREE.Color() },
  };
  mat.flatShading = false;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLookWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLookWorld = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE)
      .replace('#include <emissivemap_fragment>', FRAG + '\n#include <emissivemap_fragment>');
  };
  mat.customProgramCacheKey = () => 'look-surface';
  mat.needsUpdate = true;
  return u;
}

export function setSurface(u: SurfaceUniforms, p: Partial<SurfaceParams>) {
  const s = { ...DEFAULT_SURFACE, ...p };
  u.uFacet.value = s.facet; u.uGrainF.value = s.grainF; u.uGrainA.value = s.grainA; u.uBlotchF.value = s.blotchF; u.uBlotchA.value = s.blotchA;
  u.uSpeckF.value = s.speckF; u.uSpeckA.value = s.speckA; u.uBump.value = s.bump; u.uSlopeA.value = s.slopeA;
  u.uWetY.value = s.wetY; u.uWetRough.value = s.wetRough; u.uStripeW.value = s.stripeW; u.uStripeA.value = s.stripeA;
  u.uWearW.value = s.wearW; u.uWearA.value = s.wearA; u.uPuddle.value = s.puddle;
  u.uBlotchCol.value.set(s.blotchCol); u.uSpeckCol.value.set(s.speckCol); u.uWearCol.value.set(s.wearCol); u.uPuddleCol.value.set(s.puddleCol);
}

/** smooth vertex normals for a regular grid PlaneGeometry (rotated flat), from its current heights; ~0.2 ms for 128² */
export function gridNormals(geo: THREE.BufferGeometry, n: number, cell: number) {
  const pos = geo.attributes.position.array as Float32Array;
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const out = nrm.array as Float32Array;
  const y = (i: number, j: number) => pos[(Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))) * 3 + 1];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = y(i - 1, j) - y(i + 1, j), dz = y(i, j - 1) - y(i, j + 1);
    const k = (j * n + i) * 3, l = 1 / Math.hypot(dx, 2 * cell, dz);
    out[k] = dx * l; out[k + 1] = 2 * cell * l; out[k + 2] = dz * l;
  }
  nrm.needsUpdate = true;
}
