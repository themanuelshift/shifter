// Twin-stick style input that works equally on keyboard+mouse and gamepad.
// Keyboard: W/S throttle, A/D turn (tank). Gamepad left stick: screen-relative. Right stick / mouse = aim (excavator arm).
// Triggers / mouse buttons / Space+Shift = blade cut / raise. Bumpers / Q,E = gear shift.

export interface Frame {
  moveX: number; moveY: number;   // screen space, y up (gamepad: screen-relative steering)
  tank: boolean; throttle: number; turn: number; // keyboard: W/S throttle, A/D turn
  build: boolean; // toggle stick-placing mode (edge)
  swap: boolean;  // switch to the next machine on the job (edge)
  view: boolean;  // toggle first-person / cab camera (edge)
  orbit: number;  // camera yaw change this frame (radians)
  cut: boolean; raise: boolean;
  gearUp: boolean; gearDown: boolean; // edge-triggered
  reset: boolean; pause: boolean; confirm: boolean;
  /** G: "let's see!" — run the test on a build-then-test job */
  test: boolean;
  /** Space pressed this frame (starts a job from its briefing; Enter / A are `confirm`) */
  start: boolean;
  zoom: number;
  usingPad: boolean;
  /** mouse position in NDC (-1..1), and whether it moved this frame */
  mouse: { x: number; y: number; moved: boolean };
  /** cab view head look: mouse movement (radians) while the middle button or V is held, and Z/X glance (-1/0/1) */
  look: { dx: number; dy: number; held: boolean; side: number };
  /** gamepad right stick, screen space y up */
  aimX: number; aimY: number;
}

const keys = new Set<string>();
const pressed = new Map<string, number>();
const took = (c: string) => { const n = pressed.get(c) ?? 0; if (n > 1) pressed.set(c, n - 1); else pressed.delete(c); return n > 0; };
let mouseL = false, mouseR = false, wheel = 0;
let mx = 0, my = 0, mMoved = false;
let mouseM = false, orbitAcc = 0, lookDx = 0, lookDy = 0;
let lastPadButtons: boolean[] = [];
export let usingPad = false;

export function initInput(canvas: HTMLElement) {
  addEventListener('keydown', e => {
    if (!keys.has(e.code)) pressed.set(e.code, (pressed.get(e.code) ?? 0) + 1);
    keys.add(e.code);
    usingPad = false;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  // focus can leave without a keyup ever arriving (alt-tab, clicking another panel) — drop everything held
  const release = () => { keys.clear(); pressed.clear(); mouseL = mouseR = mouseM = false; };
  addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  addEventListener('pagehide', release);
  canvas.addEventListener('mousedown', e => {
    if (e.button === 1) { mouseM = true; e.preventDefault(); }
    if (e.button === 0) mouseL = true;
    if (e.button === 2) mouseR = true;
    usingPad = false;
  });
  addEventListener('mouseup', e => {
    if (e.button === 1) mouseM = false;
    if (e.button === 0) mouseL = false;
    if (e.button === 2) mouseR = false;
  });
  addEventListener('mousemove', e => {
    mx = (e.clientX / innerWidth) * 2 - 1; my = -(e.clientY / innerHeight) * 2 + 1; mMoved = true; usingPad = false;
    if (mouseM) orbitAcc -= e.movementX * 0.008;
    if (mouseM || keys.has('KeyV')) { lookDx -= e.movementX * 0.005; lookDy -= e.movementY * 0.005; }
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
}

const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);

export let focused = true;
export function poll(): Frame {
  // belt and braces: some hosts move focus without firing blur on us
  const f0 = document.hasFocus();
  if (!f0 && focused) { keys.clear(); pressed.clear(); mouseL = mouseR = false; }
  focused = f0;
  let thr = 0, turn = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) thr += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) thr -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) turn -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) turn += 1;
  const f: Frame = {
    moveX: 0, moveY: 0, tank: true, throttle: thr, turn,
    cut: keys.has('Space') || mouseL,
    raise: keys.has('ShiftLeft') || keys.has('ShiftRight') || mouseR,
    gearUp: took('KeyE'),
    gearDown: took('KeyQ'),
    reset: took('KeyR'),
    build: took('KeyF'),
    swap: took('Tab'),
    view: took('KeyC'),
    orbit: (took('KeyZ') ? Math.PI / 4 : 0) - (took('KeyX') ? Math.PI / 4 : 0) + orbitAcc,
    pause: took('Escape'),
    confirm: took('Enter'),
    start: took('Space'),
    test: took('KeyG'),
    zoom: wheel,
    usingPad,
    mouse: { x: mx, y: my, moved: mMoved },
    aimX: 0, aimY: 0,
    look: { dx: lookDx, dy: lookDy, held: mouseM || keys.has('KeyV'), side: (keys.has('KeyZ') ? 1 : 0) - (keys.has('KeyX') ? 1 : 0) },
  };
  lookDx = lookDy = 0;
  mMoved = false;
  orbitAcc = 0;
  for (const c of [...pressed.keys()]) if (!['KeyE', 'KeyQ', 'KeyR', 'KeyF', 'Tab', 'KeyC', 'KeyZ', 'KeyX', 'Escape', 'Enter', 'Space', 'KeyG'].includes(c)) pressed.delete(c);
  wheel = 0;

  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const b = p.buttons.map(x => x.pressed);
    const edge = (i: number) => !!b[i] && !lastPadButtons[i];
    const lx = dz(p.axes[0] ?? 0), ly = dz(p.axes[1] ?? 0);
    if (lx || ly || b.some(Boolean)) usingPad = true;
    if (lx || ly) { f.moveX = lx; f.moveY = -ly; f.tank = false; }
    if ((p.buttons[7]?.value ?? 0) > 0.3 || b[0]) f.cut = true;      // RT / A
    if ((p.buttons[6]?.value ?? 0) > 0.3 || b[1]) f.raise = true;    // LT / B
    if (edge(5)) f.gearUp = true;    // RB
    if (edge(4)) f.gearDown = true;  // LB
    if (edge(3)) f.reset = true;     // Y
    if (edge(2)) f.build = true;     // X
    if (edge(8)) f.swap = true;      // Back / View
    if (edge(11)) f.view = true;     // R3
    if (edge(10)) f.test = true;     // L3: let's see!
    if (edge(14)) f.orbit += Math.PI / 4; // d-pad left
    if (edge(15)) f.orbit -= Math.PI / 4; // d-pad right
    if (edge(9)) f.pause = true;     // Start
    if (edge(0)) f.confirm = true;
    f.aimX = dz(p.axes[2] ?? 0); f.aimY = -dz(p.axes[3] ?? 0);
    if (b[12]) f.zoom -= 0.15;   // d-pad up/down zoom
    if (b[13]) f.zoom += 0.15;
    lastPadButtons = b;
    f.usingPad = usingPad;
    break;
  }
  const m = Math.hypot(f.moveX, f.moveY);
  if (m > 1) { f.moveX /= m; f.moveY /= m; }
  return f;
}

/** controller rumble (no-op on keyboard / unsupported browsers) */
export function rumble(strong: number, weak: number, ms: number) {
  if (!usingPad || !navigator.getGamepads) return;
  for (const p of navigator.getGamepads()) {
    const a = (p as any)?.vibrationActuator;
    if (a?.playEffect) { a.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); return; }
  }
}
