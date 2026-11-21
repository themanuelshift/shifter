import * as THREE from 'three';
import { Marble } from '../marble';
import type { Toy, ToyCtx, ToyStatus } from './index';

export interface MarbleDef { kind: 'marble'; start: [number, number]; cup: [number, number]; cupR: number }

/** Marble run: the marble drops from the kid's hand and has to end up in the toy cup. */
export class MarbleToy implements Toy {
  readonly goal = '🔮 Roll the marble into the cup';
  readonly brief = ['🔮 Get the marble from the top of the mountain into the cup'];
  failMsg = ''; winMsg = '';
  readonly focus = new THREE.Vector3();
  private m: Marble;
  constructor(private d: MarbleDef, private c: ToyCtx) { this.m = new Marble(c.terrain, c.wallTop); }

  setup() {
    // the toy cup, sunk in the sand: solid (sand can't fill it, machines can't drive over it), its floor low,
    // with a little lip: low enough to roll in over, but a marble crossing too fast hits the far side and drops in
    const t = this.c.terrain, [cx, cz] = this.d.cup, R = this.d.cupR, sandTop = t.heightAt(cx + R + 0.2, cz), floor = sandTop - 0.2;
    for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
      const d = Math.hypot(t.wx(i) - cx, t.wz(j) - cz);
      if (d > R + 0.1) continue;
      const k = t.idx(i, j); t.solid[k] = 1; this.c.wallTop[k] = d <= R ? floor : sandTop + 0.05;
    }
  }

  visuals(g: THREE.Group) {
    const t = this.c.terrain, [cx, cz] = this.d.cup, R = this.d.cupR, top = t.heightAt(cx + R + 0.2, cz) + 0.05;
    const red = new THREE.MeshStandardMaterial({ color: 0xe0413a, roughness: 0.45, side: THREE.DoubleSide });
    const cupWall = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.05, R - 0.02, 0.26, 20, 1, true), red);
    cupWall.position.set(cx, top - 0.13, cz);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.06, 0.04, 6, 24), red); rim.rotation.x = Math.PI / 2; rim.position.set(cx, top + 0.01, cz);
    const flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.7, 6), new THREE.MeshStandardMaterial({ color: 0xf4f4f0 }));
    pole.position.y = 0.35; flag.add(pole);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.17), new THREE.MeshStandardMaterial({ color: 0xf2b417, side: THREE.DoubleSide }));
    cloth.position.set(0.13, 0.6, 0); flag.add(cloth);
    flag.position.set(cx + R + 0.06, top, cz);
    for (const o of [cupWall, rim, flag]) { o.traverse(q => { q.castShadow = true; }); g.add(o); }
    g.add(this.m.mesh);
  }

  idle() {
    // waiting in the kid's hand over the start, bobbing a little
    const [x, z] = this.d.start;
    this.m.mesh.visible = true;
    this.m.mesh.position.set(x, this.m.ground(x, z) + this.m.r + 0.35 + Math.sin(performance.now() * 0.004) * 0.03, z);
  }

  start() { this.m.ready({ start: this.d.start, cup: this.d.cup, cupR: this.d.cupR }); this.focus.copy(this.m.p); }

  update(dt: number): ToyStatus {
    const m = this.m;
    m.update(dt, { start: this.d.start, cup: this.d.cup, cupR: this.d.cupR });
    this.focus.copy(m.p);
    this.c.sound.roll(Math.min(400, m.speed() * 120) * (m.airborne ? 0 : 1));
    for (const e of m.events) { this.c.sound.hit(Math.min(0.05, e.energy * 0.004)); if (e.kind === 'land') this.c.fx.dust(e.x, e.y - m.r, e.z, 3, 0.5); }
    m.events.length = 0;
    if (m.outcome === 'cup') { this.c.fx.confetti(m.p.x, m.p.y + 0.3, m.p.z, 120); this.winMsg = 'Plop! Right in the cup.'; return 'win'; }
    if (m.outcome !== 'rolling') { this.failMsg = m.outcome === 'lost' ? 'WHOOPS!<small>It flew right out</small>' : 'UH OH!<small>It stopped short. Shape it some more</small>'; return 'fail'; }
    return 'running';
  }

  stop() { /* back in the hand: idle() puts it there */ }
}
