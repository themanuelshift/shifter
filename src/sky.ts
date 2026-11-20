import * as THREE from 'three';

// Gradient sky with a sun glow and soft procedural clouds; its horizon is the fog colour so distant scenery melts into
// it. The same shader, with the ground colour below the horizon, is baked into a PMREM environment map per tier so
// glossy toys, glass, paint and puddles get something to reflect.

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
  gl_Position = p.xyww; gl_Position.z *= .99999;   // pinned to the far plane: behind everything, never clipped
}`;

const FRAG = /* glsl */`
uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunCol, uCloudCol;
uniform float uSunGlow, uCloud, uTime, uGroundMix;
varying vec3 vDir;
float sHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float sNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(sHash(i), sHash(i + vec2(1, 0)), u.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), u.x), u.y); }
float sFbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * sNoise(p); p = p * 2.07 + 13.7; a *= .5; } return s / .96875; }
void main() {
  vec3 d = normalize(vDir); float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0., 1.), .5));
  float s = max(dot(d, uSunDir), 0.);
  col += uSunCol * uSunGlow * (smoothstep(.9994, .9997, s) * 20. + pow(s, 90.) * .6 + pow(s, 7.) * .12);
  if (uCloud > 0. && h > 0.) {
    vec2 p = d.xz / (h + .1) * .8 + vec2(uTime * .004, uTime * .0015);
    float c = sFbm(p * 1.5);
    float cov = smoothstep(.66 - uCloud * .3, .92 - uCloud * .25, c) * smoothstep(.0, .22, h);
    vec3 cc = uCloudCol * (.82 + .35 * pow(s, 3.)) * (1. - .22 * smoothstep(.6, 1., c));
    col = mix(col, cc, cov * .92);
  }
  col = mix(col, mix(uHorizon, uGround, uGroundMix), smoothstep(.03, -.03, h));
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface SkyLook { zenith: number; horizon: number; cloud: number; cloudCol?: number; glow?: number }

export class Sky {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private envCache = new Map<string, THREE.WebGLRenderTarget>();

  constructor() {
    const u = (v: unknown) => ({ value: v });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uZenith: u(new THREE.Color()), uHorizon: u(new THREE.Color()), uGround: u(new THREE.Color()), uSunDir: u(new THREE.Vector3(-8, 9, 3).normalize()),
        uSunCol: u(new THREE.Color(0xfff1d6)), uCloudCol: u(new THREE.Color(0xffffff)), uSunGlow: u(1), uCloud: u(0.5), uTime: u(0), uGroundMix: u(0) },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -1000;
  }

  get horizon() { return this.mat.uniforms.uHorizon.value as THREE.Color; }

  set(l: SkyLook, sun: THREE.Color) {
    const U = this.mat.uniforms;
    U.uZenith.value.set(l.zenith); U.uHorizon.value.set(l.horizon); U.uCloud.value = l.cloud;
    U.uCloudCol.value.set(l.cloudCol ?? 0xffffff); U.uSunGlow.value = l.glow ?? 1; U.uSunCol.value.copy(sun);
  }

  tick(dt: number) { this.mat.uniforms.uTime.value += dt; }

  /** PMREM environment from this sky over a plain ground; cached per key */
  env(renderer: THREE.WebGLRenderer, key: string, ground: THREE.Color): THREE.Texture {
    let rt = this.envCache.get(key);
    if (!rt) {
      const m = this.mat.clone();
      m.uniforms.uGround.value = ground.clone(); m.uniforms.uGroundMix.value = 1; m.uniforms.uSunGlow.value = 0.25;
      const s = new THREE.Scene(); s.add(new THREE.Mesh(this.mesh.geometry, m));
      const pm = new THREE.PMREMGenerator(renderer);
      rt = pm.fromScene(s, 0.02, 0.1, 10);
      pm.dispose(); m.dispose();
      this.envCache.set(key, rt);
    }
    return rt.texture;
  }
}
