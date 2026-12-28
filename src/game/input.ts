// Unified input: touch (written by the TouchControls component), keyboard/mouse and gyroscope.
class InputState {
  moveX = 0;
  moveY = 0; // +1 = forward
  lookDX = 0; // accumulated pixels
  lookDY = 0;
  gyroYaw = 0; // accumulated radians (positive = turn left)
  gyroPitch = 0; // accumulated radians (positive = look up)
  fireTouch = 0; // number of fire buttons held
  fireKey = false;
  adsHeld = false; // for hold-style
  adsToggleQ = false;
  jumpQ = false;
  crouchQ = false;
  reloadQ = false;
  grenadeQ = false;
  switchQ = false;
  board = false;
  sprintKey = false;
  keys = new Set<string>();
  pointerLocked = false;

  get firing() {
    return this.fireTouch > 0 || this.fireKey;
  }

  reset() {
    this.moveX = this.moveY = 0;
    this.lookDX = this.lookDY = 0;
    this.gyroYaw = this.gyroPitch = 0;
    this.fireTouch = 0;
    this.fireKey = false;
    this.adsHeld = false;
    this.adsToggleQ = this.jumpQ = this.crouchQ = this.reloadQ = this.grenadeQ = this.switchQ = false;
    this.board = false;
    this.keys.clear();
  }

  keyMove() {
    let x = 0,
      y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    return { x, y };
  }
}

export const input = new InputState();

// ---------- keyboard + mouse (desktop testing) ----------
let kbBound = false;
export function bindDesktop(canvas: HTMLElement) {
  if (kbBound) return () => {};
  kbBound = true;
  const kd = (e: KeyboardEvent) => {
    if (e.repeat) return;
    input.keys.add(e.code);
    switch (e.code) {
      case 'Space': input.jumpQ = true; break;
      case 'KeyC': case 'ControlLeft': input.crouchQ = true; break;
      case 'KeyR': input.reloadQ = true; break;
      case 'KeyG': input.grenadeQ = true; break;
      case 'KeyQ': case 'Digit1': case 'Digit2': input.switchQ = true; break;
      case 'Tab': input.board = true; e.preventDefault(); break;
      case 'ShiftLeft': input.sprintKey = true; break;
    }
  };
  const ku = (e: KeyboardEvent) => {
    input.keys.delete(e.code);
    if (e.code === 'Tab') input.board = false;
    if (e.code === 'ShiftLeft') input.sprintKey = false;
  };
  const mm = (e: MouseEvent) => {
    if (document.pointerLockElement === canvas) {
      input.lookDX += e.movementX;
      input.lookDY += e.movementY;
    }
  };
  const md = (e: MouseEvent) => {
    if (document.pointerLockElement !== canvas) return;
    if (e.button === 0) input.fireKey = true;
    if (e.button === 2) input.adsToggleQ = true;
  };
  const mu = (e: MouseEvent) => {
    if (e.button === 0) input.fireKey = false;
  };
  const cm = (e: Event) => e.preventDefault();
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  window.addEventListener('mousemove', mm);
  window.addEventListener('mousedown', md);
  window.addEventListener('mouseup', mu);
  window.addEventListener('contextmenu', cm);
  const click = () => {
    if (!('ontouchstart' in window) && document.pointerLockElement !== canvas) {
      try {
        void (canvas as HTMLElement).requestPointerLock?.();
      } catch {
        /* ignore */
      }
    }
  };
  canvas.addEventListener('click', click);
  return () => {
    kbBound = false;
    window.removeEventListener('keydown', kd);
    window.removeEventListener('keyup', ku);
    window.removeEventListener('mousemove', mm);
    window.removeEventListener('mousedown', md);
    window.removeEventListener('mouseup', mu);
    window.removeEventListener('contextmenu', cm);
    canvas.removeEventListener('click', click);
  };
}

// ---------- gyroscope ----------
let gyroOn = false;
let lastT = 0;
export let gyroAvailable = false;

function screenAngle(): number {
  const so = (screen as unknown as { orientation?: { angle: number } }).orientation;
  if (so && typeof so.angle === 'number') return so.angle;
  const wo = (window as unknown as { orientation?: number }).orientation;
  return typeof wo === 'number' ? (wo + 360) % 360 : 90;
}

function onMotion(e: DeviceMotionEvent) {
  const r = e.rotationRate;
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (!r || r.alpha === null || dt <= 0) return;
  gyroAvailable = true;
  const b = r.beta || 0,
    g = r.gamma || 0;
  const ang = screenAngle();
  let yawLeft: number, pitchUp: number;
  if (ang === 90) {
    yawLeft = b;
    pitchUp = -g;
  } else if (ang === 270 || ang === -90) {
    yawLeft = -b;
    pitchUp = g;
  } else if (ang === 180) {
    yawLeft = -g;
    pitchUp = -b;
  } else {
    yawLeft = g;
    pitchUp = b;
  }
  const k = Math.PI / 180;
  input.gyroYaw += yawLeft * k * dt;
  input.gyroPitch += pitchUp * k * dt;
}

export async function startGyro(): Promise<boolean> {
  if (gyroOn) return true;
  try {
    const DM = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof DM.requestPermission === 'function') {
      const res = await DM.requestPermission();
      if (res !== 'granted') return false;
    }
  } catch {
    return false;
  }
  lastT = performance.now();
  window.addEventListener('devicemotion', onMotion);
  gyroOn = true;
  return true;
}

export function stopGyro() {
  if (!gyroOn) return;
  window.removeEventListener('devicemotion', onMotion);
  gyroOn = false;
}
