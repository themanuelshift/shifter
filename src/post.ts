import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// Post-processing that nudges the low-poly world towards "real": filmic tone mapping, a gentle per-tier grade,
// ground-contact ambient occlusion (GTAO from the scene's own depth, no extra scene pass), highlight-only bloom,
// a soft vignette and, for the Sandbox, a tilt-shift depth blur that makes the toys read as a miniature.
//
// Quality:  high   = everything (MSAA scene target, half-res AO, bloom, tilt-shift, grade)
//           medium = no AO, scene target capped at 1.5x pixel ratio
//           low    = plain renderer.render straight to the screen (tone mapping still on, so colours match)

export type Quality = 'high' | 'medium' | 'low';
export const QUALITIES: Quality[] = ['high', 'medium', 'low'];

export interface Grade {
  exposure: number;
  contrast: number;
  saturation: number;
  shadows: number;      // sRGB tint multiplied into the darks
  highlights: number;   // ... and into the lights
  vignette: number;
  bloom: number; bloomThreshold: number;
  ao: number; aoRadius: number;
  tilt: number;         // 0..1 strength of the depth blur (0 = off)
}

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

const shader = (frag: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

// 4 bilinear taps = a 4x4 box when halving twice; also used for the 2x steps
const DOWN = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThr; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1., -1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1., -1.)).rgb
         + texture2D(tSrc, vUv + uTexel * vec2(-1., 1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1., 1.)).rgb;
  c *= .25;
  if (uThr > 0.) { float l = max(c.r, max(c.g, c.b)); c *= max(l - uThr, 0.) / max(l, 1e-4); }
  gl_FragColor = vec4(min(c, vec3(64.)), 1.);
}`;

// 9-tap gaussian as 5 linear samples
const BLUR = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * .2270270270;
  c += (texture2D(tSrc, vUv + uDir * 1.3846153846).rgb + texture2D(tSrc, vUv - uDir * 1.3846153846).rgb) * .3162162162;
  c += (texture2D(tSrc, vUv + uDir * 3.2307692308).rgb + texture2D(tSrc, vUv - uDir * 3.2307692308).rgb) * .0702702703;
  gl_FragColor = vec4(c, 1.);
}`;

const FINAL = /* glsl */`
#include <packing>
uniform sampler2D tScene, tDepth, tAO, tBlur, tBloom;
uniform float uNear, uFar, uAO, uAOFar, uBloom, uBloomThr, uTilt, uFocus, uFocusRange, uFocusRamp;
uniform float uContrast, uSat, uVignette, uAspect;
uniform vec3 uShadowTint, uHighTint;
varying vec2 vUv;
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  vec3 col = texture2D(tScene, vUv).rgb;
  float z = -perspectiveDepthToViewZ(texture2D(tDepth, vUv).r, uNear, uFar);
  if (uTilt > 0.) {
    float coc = smoothstep(uFocusRange, uFocusRange + uFocusRamp, abs(z - uFocus)) * uTilt;
    col = mix(col, texture2D(tBlur, vUv).rgb, coc);
  }
  #ifdef USE_AO
    float ao = texture2D(tAO, vUv).r;
    col *= mix(1., ao, uAO * (1. - smoothstep(uAOFar * .5, uAOFar, z)));
  #endif
  vec3 b = texture2D(tBloom, vUv).rgb;
  vec3 qb = texture2D(tBlur, vUv).rgb; float ql = max(qb.r, max(qb.g, qb.b));
  b += qb * max(ql - uBloomThr, 0.) / max(ql, 1e-4) * .6;
  col += b * uBloom;
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 c = gl_FragColor.rgb;
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = mix(vec3(l), c, uSat);
  c = (c - .5) * uContrast + .5;
  c *= mix(uShadowTint, uHighTint, smoothstep(.05, .8, l));
  vec2 q = (vUv - .5) * vec2(uAspect, 1.);
  c *= 1. - uVignette * smoothstep(.45, 1.15, length(q) * 1.25);
  c += (hash(gl_FragCoord.xy) - .5) / 255.;
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`;

export class Post {
  quality: Quality = 'high';
  grade: Grade = { exposure: 1, contrast: 1, saturation: 1, shadows: 0xffffff, highlights: 0xffffff, vignette: 0.2, bloom: 0.2, bloomThreshold: 3, ao: 0.8, aoRadius: 0.5, tilt: 0 };
  /** focus for the tilt-shift: distance from the camera to keep sharp, sharp band half-width, ramp to full blur */
  focus = { dist: 10, range: 2, ramp: 8 };
  private sceneRT!: THREE.WebGLRenderTarget;
  private q!: THREE.WebGLRenderTarget; private q2!: THREE.WebGLRenderTarget;
  private b!: THREE.WebGLRenderTarget; private b2!: THREE.WebGLRenderTarget;
  private gtao: GTAOPass | null = null;
  private quad = new FullScreenQuad();
  private down = shader(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: 0 } });
  private blur = shader(BLUR, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
  private final: THREE.ShaderMaterial;
  private w = 1; private h = 1;
  private size = new THREE.Vector2();

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    const u = (v: unknown) => ({ value: v });
    this.final = shader(FINAL, {
      tScene: u(null), tDepth: u(null), tAO: u(null), tBlur: u(null), tBloom: u(null),
      uNear: u(0.1), uFar: u(100), uAO: u(0.8), uAOFar: u(40), uBloom: u(0.2), uBloomThr: u(3), uTilt: u(0), uFocus: u(10), uFocusRange: u(2), uFocusRamp: u(8),
      uContrast: u(1), uSat: u(1), uVignette: u(0.2), uAspect: u(1), uShadowTint: u(new THREE.Color()), uHighTint: u(new THREE.Color()),
    });
    this.final.toneMapped = true;  // the final pass to the screen picks up renderer.toneMapping + sRGB output
    this.allocate();
  }

  private rt(w: number, h: number, msaa = 0, depth = false) {
    const t = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, samples: msaa, depthBuffer: depth });
    if (depth) t.depthTexture = new THREE.DepthTexture(Math.max(1, w), Math.max(1, h));
    return t;
  }

  private allocate() {
    for (const t of [this.sceneRT, this.q, this.q2, this.b, this.b2]) t?.dispose();
    this.gtao?.dispose(); this.gtao = null;
    if (this.quality === 'low') return;
    this.renderer.getDrawingBufferSize(this.size);
    // medium caps the internal resolution: retina laptops are where post costs the most
    const pr = this.renderer.getPixelRatio(), cap = this.quality === 'medium' ? Math.min(1, 1.5 / pr) : 1;
    const w = this.w = Math.round(this.size.x * cap), h = this.h = Math.round(this.size.y * cap);
    const samples = Math.min(this.quality === 'high' ? 4 : 2, this.renderer.capabilities.maxSamples);
    this.sceneRT = this.rt(w, h, samples, true);
    this.q = this.rt(w >> 2, h >> 2); this.q2 = this.rt(w >> 2, h >> 2);
    this.b = this.rt(w >> 3, h >> 3); this.b2 = this.rt(w >> 3, h >> 3);
    if (this.quality === 'high') {
      this.gtao = new GTAOPass(this.scene, this.camera, w >> 1, h >> 1, { depthTexture: this.sceneRT.depthTexture! });
      this.gtao.updateGtaoMaterial({ radius: this.grade.aoRadius, distanceExponent: 1.4, thickness: 1.5, scale: 1.2, samples: 8 });
      this.gtao.updatePdMaterial({ samples: 6, rings: 2, radius: 6, lumaPhi: 10, depthPhi: 2, normalPhi: 3 });
      this.gtao.output = GTAOPass.OUTPUT.Off;
    }
    const f = this.final;
    f.uniforms.tScene.value = this.sceneRT.texture; f.uniforms.tDepth.value = this.sceneRT.depthTexture;
    f.uniforms.tBlur.value = this.q.texture; f.uniforms.tBloom.value = this.b.texture;
    f.uniforms.tAO.value = this.gtao ? this.gtao.gtaoMap : null;
    const useAO = !!this.gtao;
    if (('USE_AO' in f.defines) !== useAO) { if (useAO) f.defines.USE_AO = ''; else delete f.defines.USE_AO; f.needsUpdate = true; }
  }

  setQuality(q: Quality) { if (q !== this.quality) { this.quality = q; this.allocate(); } }
  setSize() { this.allocate(); }
  setGrade(g: Partial<Grade>) {
    Object.assign(this.grade, g);
    this.gtao?.updateGtaoMaterial({ radius: this.grade.aoRadius });
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.renderer.setRenderTarget(target);
    this.quad.material = mat;
    this.quad.render(this.renderer);
  }
  private blurInto(src: THREE.WebGLRenderTarget, tmp: THREE.WebGLRenderTarget, spread: number) {
    const u = this.blur.uniforms;
    u.tSrc.value = src.texture; u.uDir.value.set(spread / src.width, 0); this.pass(this.blur, tmp);
    u.tSrc.value = tmp.texture; u.uDir.value.set(0, spread / src.height); this.pass(this.blur, src);
  }

  render() {
    const r = this.renderer, g = this.grade;
    r.toneMappingExposure = g.exposure;
    if (this.quality === 'low') { r.setRenderTarget(null); r.render(this.scene, this.camera); return; }
    r.setRenderTarget(this.sceneRT);
    r.render(this.scene, this.camera);
    const autoClear = r.autoClear; r.autoClear = false;
    if (this.gtao && g.ao > 0) this.gtao.render(r, this.sceneRT, this.sceneRT, 0, false);
    // quarter-res blurred copy (tilt-shift + wide bloom), eighth-res thresholded bloom
    const d = this.down.uniforms;
    d.tSrc.value = this.sceneRT.texture; d.uTexel.value.set(1 / this.w, 1 / this.h); d.uThr.value = 0; this.pass(this.down, this.q);
    this.blurInto(this.q, this.q2, 1.6);
    if (g.tilt > 0) this.blurInto(this.q, this.q2, 2.4);   // wide blur only where tilt-shift needs it
    d.tSrc.value = this.q.texture; d.uTexel.value.set(1 / this.q.width, 1 / this.q.height); d.uThr.value = g.bloomThreshold; this.pass(this.down, this.b);
    this.blurInto(this.b, this.b2, 1.5);
    const f = this.final.uniforms, cam = this.camera;
    f.uNear.value = cam.near; f.uFar.value = cam.far; f.uAspect.value = this.w / this.h;
    f.uAO.value = g.ao; f.uAOFar.value = Math.min(60, cam.far * 0.5);
    f.uBloom.value = g.bloom; f.uBloomThr.value = g.bloomThreshold;
    f.uTilt.value = g.tilt; f.uFocus.value = this.focus.dist; f.uFocusRange.value = this.focus.range; f.uFocusRamp.value = this.focus.ramp;
    f.uContrast.value = g.contrast; f.uSat.value = g.saturation; f.uVignette.value = g.vignette;
    f.uShadowTint.value.set(g.shadows).convertLinearToSRGB(); f.uHighTint.value.set(g.highlights).convertLinearToSRGB();
    this.pass(this.final, null);
    r.autoClear = autoClear;
  }
}
