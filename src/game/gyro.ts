/**
 * Gyroscope aiming for Arena Zero.
 *
 * We integrate `rotationRate` instead of absolute device orientation: there is
 * no magnetic drift, no initial "jump" and it works while the player holds the
 * phone in either landscape direction. Screen rotation tells us which device
 * axis currently points at the sky, so tilt-to-aim stays intuitive after a
 * rotate. The sign conventions are intentionally centralised here so the
 * sensitivity/invert sliders behave identically on every device.
 */

export type GyroStatus = "off" | "waiting" | "active" | "unsupported" | "denied" | "error";

export interface GyroResult {
  ok: boolean;
  status: GyroStatus;
  message?: string;
}

interface DeviceMotionStatic {
  requestPermission?: () => Promise<"granted" | "denied">;
}

const DEG = Math.PI / 180;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function screenAngle(): number {
  let a = 0;
  try {
    if (typeof screen !== "undefined" && screen.orientation && typeof screen.orientation.angle === "number") {
      a = screen.orientation.angle;
    } else {
      const legacy = (window as unknown as { orientation?: number }).orientation;
      if (typeof legacy === "number") a = legacy;
    }
  } catch {
    a = 0;
  }
  const norm = ((Math.round(a / 90) * 90) % 360 + 360) % 360;
  return norm;
}

class GyroController {
  status: GyroStatus = "off";
  private listening = false;
  private permissionGranted = false;
  private hasSignal = false;
  private signalAt = 0;
  private lastStamp = 0;
  private pendingYawRight = 0;
  private pendingPitchUp = 0;
  sensitivity = 1.25;
  invertY = false;

  get supported(): boolean {
    return typeof window !== "undefined" && "DeviceMotionEvent" in window;
  }

  /** True while the listener is attached. */
  get listeningNow(): boolean {
    return this.listening;
  }

  /** A live, recent sensor reading is arriving. */
  get live(): boolean {
    return this.listening && this.hasSignal && performance.now() - this.signalAt < 1600;
  }

  private attach(): void {
    if (this.listening || !this.supported) return;
    window.addEventListener("devicemotion", this.onMotion, { passive: true });
    this.listening = true;
    this.lastStamp = performance.now();
  }

  /** Attach at boot on platforms that do not require a permission prompt. */
  enableOnBoot(): void {
    if (!this.supported) {
      this.status = "unsupported";
      return;
    }
    const DME = (window as unknown as { DeviceMotionEvent?: DeviceMotionStatic }).DeviceMotionEvent;
    const needsPrompt = typeof DME?.requestPermission === "function";
    if (!needsPrompt) {
      this.permissionGranted = true;
      this.attach();
      if (this.status === "off") this.status = "waiting";
    } else {
      // iOS: wait for an explicit gesture handled by enable().
      this.status = "waiting";
    }
  }

  /**
   * Request permission when required (must be called from a user gesture) and
   * start listening. Resolves ok even if the device has no sensor data yet;
   * use `live`/status to detect that case.
   */
  async enable(): Promise<GyroResult> {
    if (!this.supported) {
      this.status = "unsupported";
      return { ok: false, status: "unsupported", message: "This device does not expose motion sensors in this browser." };
    }
    const DME = (window as unknown as { DeviceMotionEvent?: DeviceMotionStatic }).DeviceMotionEvent;
    if (typeof DME?.requestPermission === "function" && !this.permissionGranted) {
      try {
        const answer = await DME.requestPermission();
        if (answer !== "granted") {
          this.status = "denied";
          return { ok: false, status: "denied", message: "Motion access was denied. Enable it in browser/app settings." };
        }
        this.permissionGranted = true;
      } catch {
        this.status = "denied";
        return { ok: false, status: "denied", message: "Motion permission was dismissed. Tap the toggle again." };
      }
    } else {
      this.permissionGranted = true;
    }
    this.attach();
    this.status = this.live ? "active" : "waiting";
    return { ok: true, status: this.status, message: this.live ? undefined : "Gyro is on. Waiting for sensor data…" };
  }

  disable(): void {
    if (this.listening) window.removeEventListener("devicemotion", this.onMotion);
    this.listening = false;
    this.hasSignal = false;
    this.pendingYawRight = 0;
    this.pendingPitchUp = 0;
    this.status = this.supported ? "off" : "unsupported";
  }

  /** Drop any accumulated delta, e.g. after a pause or while respawning. */
  reset(): void {
    this.pendingYawRight = 0;
    this.pendingPitchUp = 0;
    this.lastStamp = performance.now();
  }

  setTuning(sensitivity: number, invertY: boolean): void {
    this.sensitivity = clamp(sensitivity, 0.2, 3.2);
    this.invertY = invertY;
  }

  /** Pull accumulated aim delta in radians. Positive yawRight = aim right. */
  consume(): { yawRight: number; pitchUp: number } {
    const out = { yawRight: this.pendingYawRight, pitchUp: this.pendingPitchUp };
    this.pendingYawRight = 0;
    this.pendingPitchUp = 0;
    return out;
  }

  /** Short human-readable state for settings UI. */
  describe(): string {
    switch (this.status) {
      case "off":
        return "Off";
      case "waiting":
        return this.listening ? "On — waiting for sensor data" : "On — tap to grant motion access";
      case "active":
        return "Active — sensor data streaming";
      case "unsupported":
        return "Not available on this device";
      case "denied":
        return "Motion permission denied";
      default:
        return "Motion sensor error";
    }
  }

  private onMotion = (event: DeviceMotionEvent): void => {
    const rate = event.rotationRate;
    if (!rate) return;
    const beta = rate.beta ?? 0; // device X axis, deg/s
    const gamma = rate.gamma ?? 0; // device Y axis, deg/s
    const now = performance.now();
    let dt = (now - this.lastStamp) / 1000;
    this.lastStamp = now;
    if (!(dt > 0.0005) || dt > 0.08) {
      const interval = typeof event.interval === "number" && event.interval > 0 ? event.interval / 1000 : 0.016;
      dt = clamp(interval, 0.004, 0.05);
    }
    dt = clamp(dt, 0.004, 0.05);

    const angle = screenAngle();
    let yawRightDeg = 0; // rotation toward the player's right
    let pitchUpDeg = 0; // rotation of the muzzle upward
    switch (angle) {
      case 90:
        yawRightDeg = beta;
        pitchUpDeg = gamma;
        break;
      case 180:
        yawRightDeg = -gamma;
        pitchUpDeg = beta;
        break;
      case 270:
        yawRightDeg = -beta;
        pitchUpDeg = -gamma;
        break;
      default:
        yawRightDeg = gamma;
        pitchUpDeg = -beta;
    }

    const k = this.sensitivity * DEG * dt;
    this.pendingYawRight = clamp(this.pendingYawRight + yawRightDeg * k, -0.7, 0.7);
    const pitchSign = this.invertY ? -1 : 1;
    this.pendingPitchUp = clamp(this.pendingPitchUp + pitchUpDeg * k * pitchSign, -0.45, 0.45);

    this.hasSignal = true;
    this.signalAt = now;
    this.status = "active";
  };
}

/** One shared controller so permission granted in the menu also serves matches. */
export const gyro = new GyroController();
