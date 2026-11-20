import * as THREE from 'three';
import type { Theme, TierId } from './themes';
import { SCALE } from './scale';
import { GRID, CELL } from './levels';
import { Post, Quality, Grade, QUALITIES } from './post';
import { patchSurface, setSurface, gridNormals, SurfaceParams } from './surface';
import { Scenery, wind, pileMat } from './scenery';
import { Sky, SkyLook } from './sky';

// The "look" layer: tone mapping, post-processing, sky, ground detail and the dressed world around the work area.
// main.ts calls initLook once, look.setTier from applyTheme, look.render instead of renderer.render, and look.setSize.
// P cycles graphics quality (Auto → High → Medium → Low); the choice is remembered.

interface TierLook {
  sky: SkyLook;
  fog: [number, number];
  grade: Partial<Grade>;
  tiltCab: number;      // depth blur in the cab / kid's-eye view
  sand: Partial<SurfaceParams>;
  ground: Partial<SurfaceParams>;
  env: number; hemi: number;
}

const LOOKS: Record<TierId, TierLook> = {
  // warm toy afternoon: saturated, warm highlights, tilt-shift miniature
  Sandbox: {
    sky: { zenith: 0x4f95d6, horizon: 0xcfe2e8, cloud: 0.55 },
    fog: [70, 240],
    grade: { exposure: 0.95, contrast: 1.05, saturation: 1.08, shadows: 0xeef0ff, highlights: 0xfff3e2, vignette: 0.38, bloom: 0.22, bloomThreshold: 4, ao: 0.9, aoRadius: 0.55, tilt: 0.9 },
    tiltCab: 0.55,
    sand: { facet: 0.45, grainF: 14, grainA: 0.1, blotchF: 0.35, blotchA: 0.22, blotchCol: 0xfff0d0, speckF: 24, speckA: 0.22, speckCol: 0x8a7050, bump: 0.35, slopeA: 0.08, wetY: 0.22, wetRough: 0.72 },
    ground: { facet: 1, grainF: 2.4, grainA: 0.28, blotchF: 0.05, blotchA: 0.35, blotchCol: 0xe2e07a, stripeW: 3.4, stripeA: 0.07, wearW: 2.8, wearA: 0.75, wearCol: 0xdcc08c, bump: 0.5 },
    env: 0.55, hemi: 0.55,
  },
  // garden: fresh greens, gentle contrast
  Backyard: {
    sky: { zenith: 0x5596d4, horizon: 0xd2e3e8, cloud: 0.45 },
    fog: [28, 150],
    grade: { exposure: 0.95, contrast: 1.05, saturation: 1.04, shadows: 0xeef2ff, highlights: 0xfff7ea, vignette: 0.32, bloom: 0.22, bloomThreshold: 4, ao: 0.85, aoRadius: 0.5, tilt: 0 },
    tiltCab: 0,
    sand: { facet: 0.3, grainF: 30, grainA: 0.14, blotchF: 0.4, blotchA: 0.3, blotchCol: 0x7a5c44, speckF: 38, speckA: 0.3, speckCol: 0x3a2a1e, bump: 0.55, slopeA: 0.12, wetY: 0.2, wetRough: 0.68 },
    ground: { facet: 1, grainF: 7, grainA: 0.2, blotchF: 0.14, blotchA: 0.45, blotchCol: 0xd8d080, stripeW: 0.33, stripeA: 0.08, wearW: 0.9, wearA: 0.65, wearCol: 0x6a5038, bump: 0.3 },
    env: 0.55, hemi: 0.55,
  },
  // dusty, hazy site: desaturated, warm haze, puddles
  'Job Site': {
    sky: { zenith: 0x7da2c2, horizon: 0xd8d4c8, cloud: 0.35, cloudCol: 0xf4f0e8 },
    fog: [10, 175],
    grade: { exposure: 0.92, contrast: 1.08, saturation: 0.88, shadows: 0xf2eee8, highlights: 0xfff1da, vignette: 0.38, bloom: 0.25, bloomThreshold: 4, ao: 0.9, aoRadius: 0.5, tilt: 0 },
    tiltCab: 0,
    sand: { facet: 0.3, grainF: 34, grainA: 0.14, blotchF: 0.3, blotchA: 0.3, blotchCol: 0x9a6a40, speckF: 26, speckA: 0.4, speckCol: 0x8a8580, bump: 0.65, slopeA: 0.15, wetY: 0.2, wetRough: 0.6 },
    ground: { facet: 1, grainF: 38, grainA: 0.2, blotchF: 0.12, blotchA: 0.35, blotchCol: 0xb89a78, speckF: 30, speckA: 0.5, speckCol: 0xb0aca4, puddle: 0.25, puddleCol: 0x6b6a66, wearW: 1.6, wearA: 0.5, wearCol: 0x7a5a3c, bump: 0.6 },
    env: 0.6, hemi: 0.5,
  },
};

type Mode = 'auto' | Quality;
const KEY = 'shifter.gfx';

export function initLook(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera,
  sun: THREE.DirectionalLight, lawn: THREE.Mesh, sand: THREE.Mesh) {
  renderer.toneMapping = THREE.NeutralToneMapping;   // keeps the toy colours; ACES/AgX wash them out
  camera.far = 280; camera.updateProjectionMatrix();
  lawn.geometry.dispose(); lawn.geometry = new THREE.PlaneGeometry(700, 700);
  const sandU = patchSurface(sand.material as THREE.MeshStandardMaterial);
  const groundU = patchSurface(lawn.material as THREE.MeshStandardMaterial);
  const pileU = patchSurface(pileMat);
  const sky = new Sky(); scene.add(sky.mesh);
  const hemi = scene.children.find((o): o is THREE.HemisphereLight => (o as THREE.HemisphereLight).isHemisphereLight);
  const post = new Post(renderer, scene, camera);
  const sceneries = new Map<TierId, Scenery>();
  let scenery: Scenery | null = null, L = LOOKS.Sandbox, tier: TierId = 'Sandbox';

  // ---- quality: auto-detect, auto-downgrade while in auto, P to cycle ----
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const detect = (): Quality =>
    /swiftshader|llvmpipe|software|basic render/i.test(gpu) ? 'low'
    : matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820 ? 'medium' : 'high';
  let mode: Mode = 'auto';
  try { const s = localStorage.getItem(KEY) as Mode | null; if (s && (s === 'auto' || QUALITIES.includes(s as Quality))) mode = s; } catch { /* private mode */ }
  post.setQuality(mode === 'auto' ? detect() : mode);
  const tag = document.createElement('div');
  tag.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:3;pointer-events:none;font:800 13px Nunito,system-ui,sans-serif;color:#fff6e3;background:rgba(35,28,18,.7);border-radius:8px;padding:5px 12px;opacity:0;transition:opacity .3s';
  document.body.appendChild(tag);
  let tagT = 0;
  const NAMES: Record<Quality, string> = { high: 'High: AO, bloom, grading', medium: 'Medium: bloom and grading, no AO', low: 'Low: plain rendering' };
  const say = (s: string) => { tag.textContent = s; tag.style.opacity = '1'; tagT = 2.2; };
  let settle = 0, samples: number[] = [];
  const setMode = (m: Mode) => {
    mode = m;
    try { localStorage.setItem(KEY, m); } catch { /* ignore */ }
    post.setQuality(m === 'auto' ? detect() : m);
    settle = 90; samples = [];
    say(`Graphics ${m === 'auto' ? 'Auto → ' : ''}${NAMES[post.quality]}  ·  P to change`);
  };
  addEventListener('keydown', e => {
    if (e.code !== 'KeyP' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const order: Mode[] = ['auto', 'high', 'medium', 'low'];
    setMode(order[(order.indexOf(mode) + 1) % order.length]);
  });
  let lastT = performance.now();
  function autoTune() {
    const now = performance.now(), ms = now - lastT; lastT = now;
    if (mode !== 'auto' || post.quality === 'low' || document.hidden || ms > 250) return;
    if (settle > 0) { settle--; return; }
    samples.push(ms);
    if (samples.length < 150) return;
    samples.sort((a, b) => a - b);
    const med = samples[samples.length >> 1];
    samples = [];
    // below ~42 fps sustained: step down (medium drops AO and caps resolution, low drops post entirely)
    if (med > 24) { post.setQuality(post.quality === 'high' ? 'medium' : 'low'); settle = 90; say(`Graphics Auto → ${NAMES[post.quality]} (running slow)  ·  P to change`); }
  }

  return {
    post, sky, renderer,
    get quality() { return post.quality; },
    get mode() { return mode; },
    setMode,
    gpu,
    setTier(t: Theme, decor?: THREE.Object3D) {
      tier = t.id; L = LOOKS[t.id];
      if (scenery) scenery.group.visible = false;
      scenery = sceneries.get(t.id) ?? null;
      if (!scenery) { scenery = new Scenery(t.id, t.ground); sceneries.set(t.id, scenery); scene.add(scenery.group); }
      scenery.group.visible = true;
      if (decor) scenery.adoptDecor(decor);
      sky.set(L.sky, sun.color);
      const fog = scene.fog as THREE.Fog;
      fog.color.copy(sky.horizon); fog.near = L.fog[0]; fog.far = L.fog[1];
      (scene.background as THREE.Color).copy(sky.horizon);
      setSurface(sandU, L.sand); setSurface(groundU, L.ground); setSurface(pileU, { ...L.sand, facet: 0, wetY: -1 });
      post.setGrade(L.grade);
      const ground = (lawn.material as THREE.MeshStandardMaterial).color.clone().multiplyScalar(1.4);
      scene.environment = sky.env(renderer, t.id, ground);
      scene.environmentIntensity = L.env;
      if (hemi) hemi.intensity = L.hemi;
      wind.uWind.value = 0.08 / SCALE[t.id].metersPerUnit;
      settle = 60;
    },
    /** call instead of renderer.render: focus = what the camera is looking at, fpv = cab view */
    render(dt: number, focus: THREE.Vector3, fpv: boolean) {
      autoTune();
      if (tagT > 0) { tagT -= dt; if (tagT <= 0) tag.style.opacity = '0'; }
      wind.uTime.value += dt; sky.tick(dt);
      scenery?.update(dt, camera.position, focus, !fpv);
      if ((sandU.uFacet.value as number) < 0.99) gridNormals(sand.geometry, GRID, CELL);
      const d = camera.position.distanceTo(focus);
      if (fpv) { post.grade.tilt = L.tiltCab; post.focus.dist = 4; post.focus.range = 14; post.focus.ramp = 60; }
      else { post.grade.tilt = L.grade.tilt ?? 0; post.focus.dist = d; post.focus.range = d * 0.16; post.focus.ramp = d * 0.85; }
      post.render();
    },
    setSize() { post.setSize(); },
    /** debug: hide the dressed world to measure what it costs */
    showScenery(v: boolean) { if (scenery) scenery.group.visible = v; },
  };
}

export type Look = ReturnType<typeof initLook>;
