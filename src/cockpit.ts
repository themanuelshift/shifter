import * as THREE from 'three';
import type { Tracked } from './machine';
import type { Frame } from './input';
import type { TierId } from './themes';

// What you see of the machine from the operator's seat: a dash with live gauges, gear lights and the
// controls your inputs are moving. It rides on the camera, so it never fights the machine models.

const M = (c: number, r = 0.7, metal = 0) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: r, metalness: metal });
const box = (w: number, h: number, d: number, m: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

function gauge(label: number) {
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.022, 20), M(0xf1ede2, 0.5));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.003, 6, 20), M(0x2a2a2c, 0.4, 0.4));
  const red = new THREE.Mesh(new THREE.RingGeometry(0.014, 0.02, 12, 1, -0.6, 0.9), new THREE.MeshBasicMaterial({ color: 0xd9452b }));
  red.position.z = 0.0005;
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.0025, 0.018, 0.001), M(label ? 0xd9452b : 0x1d1d1f));
  needle.geometry.translate(0, 0.008, 0);
  needle.position.z = 0.001;
  g.add(face, rim, red, needle);
  return { g, needle };
}

function stick(m: THREE.Material, knob: THREE.Material) {
  const pivot = new THREE.Group();
  const shaft = box(0.006, 0.06, 0.006, m); shaft.position.y = 0.03; pivot.add(shaft);
  const k = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), knob); k.scale.y = 1.3; k.position.y = 0.064; pivot.add(k);
  const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.012, 8), M(0x161616, 0.9)); boot.position.y = 0.004; pivot.add(boot);
  return pivot;
}

export class Cockpit {
  readonly group = new THREE.Group();
  private dash: THREE.Group;
  private rpmNeedle: THREE.Mesh;
  private loadNeedle: THREE.Mesh;
  private lights: THREE.Mesh[] = [];
  private leftStick: THREE.Group;
  private rightStick: THREE.Group;
  private wheel: THREE.Group;
  private warn: THREE.Mesh;
  private rests: THREE.Mesh[] = [];
  private sway = new THREE.Vector2();

  constructor() {
    const g = this.group;
    // everything sits just in front of the lens, a little below the eye line
    this.dash = new THREE.Group();
    this.dash.position.set(0, -0.084, -0.16);
    this.dash.scale.setScalar(0.62);
    this.dash.rotation.x = -0.35;
    g.add(this.dash);
    const dashMat = M(0x2b2b2f, 0.85);
    const top = box(0.3, 0.012, 0.07, dashMat); this.dash.add(top);
    const face = box(0.3, 0.03, 0.01, dashMat); face.position.set(0, -0.015, 0.035); this.dash.add(face);
    const hood = box(0.13, 0.03, 0.05, dashMat); hood.position.set(0, 0.02, -0.005); this.dash.add(hood);

    const rpm = gauge(0); rpm.g.position.set(-0.03, 0.02, 0.021); rpm.g.rotation.x = -0.2; this.dash.add(rpm.g); this.rpmNeedle = rpm.needle;
    const load = gauge(1); load.g.position.set(0.03, 0.02, 0.021); load.g.rotation.x = -0.2; this.dash.add(load.g); this.loadNeedle = load.needle;

    // gear lamps 1-2-3 and a tilt warning lamp
    for (let i = 0; i < 3; i++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.002), new THREE.MeshBasicMaterial({ color: 0x3a3a1a }));
      l.position.set(-0.017 + i * 0.017, -0.012, 0.041); this.dash.add(l); this.lights.push(l);
    }
    this.warn = new THREE.Mesh(new THREE.CircleGeometry(0.006, 10), new THREE.MeshBasicMaterial({ color: 0x401010 }));
    this.warn.position.set(0.075, -0.012, 0.0405); this.dash.add(this.warn);

    // joysticks on the armrests (diggers, loaders)
    const armMat = M(0x1f1f22, 0.9), stickMat = M(0x3c3c40, 0.5, 0.5), knobL = M(0xd8a01c, 0.5), knobR = M(0xd8a01c, 0.5);
    for (const sx of [-1, 1]) {
      const rest = box(0.05, 0.02, 0.13, armMat); rest.position.set(sx * 0.15, -0.128, -0.09); g.add(rest); this.rests.push(rest);
    }
    this.leftStick = stick(stickMat, knobL); this.leftStick.position.set(-0.15, -0.118, -0.13); g.add(this.leftStick);
    this.rightStick = stick(stickMat, knobR); this.rightStick.position.set(0.15, -0.118, -0.13); g.add(this.rightStick);

    // steering wheel (trucks)
    this.wheel = new THREE.Group();
    const rimMesh = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.006, 6, 24), M(0x1a1a1c, 0.6));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 10), M(0x2a2a2c, 0.5));
    hub.rotation.x = Math.PI / 2;
    for (const a of [0, 2.1, 4.2]) { const sp = box(0.004, 0.055, 0.003, M(0x1a1a1c)); sp.position.set(Math.sin(a) * 0.028, Math.cos(a) * 0.028, 0); sp.rotation.z = -a; this.wheel.add(sp); }
    this.wheel.add(rimMesh, hub);
    this.wheel.position.set(0, -0.1, -0.15);
    this.wheel.scale.setScalar(0.8);
    this.wheel.rotation.x = -0.6;
    g.add(this.wheel);

    g.traverse(o => { o.renderOrder = 10; const mm = (o as THREE.Mesh).material as THREE.Material | undefined; if (mm) { mm.depthTest = true; } });
    g.position.set(0, -0.012, 0);
    g.visible = false;
  }

  update(dt: number, m: Tracked, inp: Frame, tier: TierId) {
    const kind = m.kind;
    // which controls this machine has
    const sticks = kind === 'excavator' || kind === 'skid';
    // the machine models carry their own animated joysticks, levers and wheels in the cab (src/models),
    // so the overlay keeps only the gauges and lamps
    this.leftStick.visible = this.rightStick.visible = this.wheel.visible = false;
    for (const r of this.rests) r.visible = false;
    // dozers use two tall levers: reuse the sticks, stretched
    const lever = kind === 'dozer' ? 1.5 : 1;
    this.leftStick.scale.set(0.7, 0.7 * lever, 0.7); this.rightStick.scale.set(0.7, 0.7 * lever, 0.7);

    const thr = inp.tank ? inp.throttle : inp.moveY, turn = inp.tank ? inp.turn : -inp.moveX;
    if (kind === 'dozer') {
      // track levers: push both to go, split them to turn
      this.leftStick.rotation.x = -0.45 * (thr - turn * 0.6);
      this.rightStick.rotation.x = -0.45 * (thr + turn * 0.6);
      this.leftStick.rotation.z = 0; this.rightStick.rotation.z = (inp.cut ? -0.3 : inp.raise ? 0.3 : 0);
    } else if (sticks) {
      this.leftStick.rotation.x = -0.4 * thr; this.leftStick.rotation.z = 0.4 * turn;
      this.rightStick.rotation.x = inp.cut ? 0.35 : inp.raise ? -0.35 : 0;
      this.rightStick.rotation.z = (inp.mouse.x || inp.aimX) * -0.25;
    }
    this.wheel.rotation.z += (turn * 1.4 - this.wheel.rotation.z) * Math.min(1, dt * 6);

    // gauges and lamps
    const load = 'load' in m ? Math.min(1.7, (m as unknown as { load: number }).load) / 1.7 : m.meter;
    this.rpmNeedle.rotation.z += ((1.2 - m.rpm * 2.4) - this.rpmNeedle.rotation.z) * Math.min(1, dt * 8);
    this.loadNeedle.rotation.z += ((1.2 - Math.min(1, load) * 2.4) - this.loadNeedle.rotation.z) * Math.min(1, dt * 8);
    this.lights.forEach((l, i) => (l.material as THREE.MeshBasicMaterial).color.set(i === m.gear ? 0xf2d23a : 0x3a3a1a));
    const blink = (performance.now() / 180 | 0) % 2 === 0;
    (this.warn.material as THREE.MeshBasicMaterial).color.set((m.tipRisk > 0.85 || m.stall > 0) && blink ? 0xff3b2b : 0x401010);

    // the cab rocks with the engine and the ground
    this.sway.x += ((Math.random() - 0.5) * m.rpm * 0.004 - this.sway.x) * 0.3;
    this.group.position.y = -0.012 + this.sway.x;
    // real iron has a heavier, darker interior; compact gear is open and lighter
    // a full cab has a dash; compact rental gear is just a seat, two sticks and a canopy
    this.dash.visible = tier === 'Job Site';
    // keep the middle of the floor clear so the machine's own levers show: the dash sits low, and on an
    // excavator or truck it moves to the right, clear of the travel levers / steering wheel
    const ex = kind === 'excavator' || kind === 'truck';   // these have something central (levers, wheel)
    this.dash.position.set(ex ? 0.12 : 0, ex ? -0.075 : -0.098, -0.16);
    this.dash.rotation.set(-0.35, ex ? -0.55 : 0, 0);
    this.dash.scale.setScalar(ex ? 0.42 : 0.6);
  }
}
