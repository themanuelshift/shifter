// Twin-stick style input that works equally on keyboard+mouse and gamepad.
// Left stick / WASD = drive (screen relative). Right stick / mouse = aim (future machines).
// Triggers / mouse buttons / Space+Shift = blade cut / raise. Bumpers / Q,E = gear shift.

export interface Frame {
  moveX: number; moveY: number;   // screen space, y up
  cut: boolean; raise: boolean;
  gearUp: boolean; gearDown: boolean; // edge-triggered
  reset: boolean; pause: boolean; confirm: boolean;
  zoom: number;
  usingPad: boolean;
}

const keys = new Set<string>();
const pressed = new Set<string>();
let mouseL = false, mouseR = false, wheel = 0;
let lastPadButtons: boolean[] = [];
export let usingPad = false;

export function initInput(canvas: HTMLElement) {
  addEventListener('keydown', e => {
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
    usingPad = false;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); mouseL = mouseR = false; });
  canvas.addEventListener('mousedown', e => {
    if (e.button === 0) mouseL = true;
    if (e.button === 2) mouseR = true;
    usingPad = false;
  });
  addEventListener('mouseup', e => {
    if (e.button === 0) mouseL = false;
    if (e.button === 2) mouseR = false;
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
}

const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);

export function poll(): Frame {
  let mx = 0, my = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) my += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) my -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  const f: Frame = {
    moveX: mx, moveY: my,
    cut: keys.has('Space') || mouseL,
    raise: keys.has('ShiftLeft') || keys.has('ShiftRight') || mouseR,
    gearUp: pressed.has('KeyE'),
    gearDown: pressed.has('KeyQ'),
    reset: pressed.has('KeyR'),
    pause: pressed.has('Escape'),
    confirm: pressed.has('Enter'),
    zoom: wheel,
    usingPad,
  };
  pressed.clear();
  wheel = 0;

  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const b = p.buttons.map(x => x.pressed);
    const edge = (i: number) => !!b[i] && !lastPadButtons[i];
    const lx = dz(p.axes[0] ?? 0), ly = dz(p.axes[1] ?? 0);
    if (lx || ly || b.some(Boolean)) usingPad = true;
    if (lx || ly) { f.moveX = lx; f.moveY = -ly; }
    if ((p.buttons[7]?.value ?? 0) > 0.3 || b[0]) f.cut = true;      // RT / A
    if ((p.buttons[6]?.value ?? 0) > 0.3 || b[1]) f.raise = true;    // LT / B
    if (edge(5)) f.gearUp = true;    // RB
    if (edge(4)) f.gearDown = true;  // LB
    if (edge(3)) f.reset = true;     // Y
    if (edge(9)) f.pause = true;     // Start
    if (edge(0)) f.confirm = true;
    const ry = dz(p.axes[3] ?? 0);
    if (ry) f.zoom += ry * 0.15;
    lastPadButtons = b;
    f.usingPad = usingPad;
    break;
  }
  const m = Math.hypot(f.moveX, f.moveY);
  if (m > 1) { f.moveX /= m; f.moveY /= m; }
  return f;
}
