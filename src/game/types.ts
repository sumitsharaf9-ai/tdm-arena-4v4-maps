/* Shared types, settings and saved-data helpers for Arena Zero. */

export type Team = 0 | 1;
export type WeaponId = "vulcan" | "ripper" | "longbow" | "breaker" | "p9";
export type GameMode = "tdm" | "split" | "lan";
export type Phase = "countdown" | "playing" | "ended";
export type QualitySetting = "auto" | "low" | "medium" | "high";
export type FpsCapSetting = "auto" | "30" | "45" | "60";
export type BotDifficulty = "rookie" | "regular" | "veteran";
export type TouchSetting = "auto" | "always" | "off";

export interface MatchRules {
  killTarget: number;
  durationSec: number;
  difficulty: BotDifficulty;
}

export interface Settings {
  callsign: string;
  primary: WeaponId;
  p2Primary: WeaponId;
  lookSensitivity: number;
  invertY: boolean;
  gyroEnabled: boolean;
  gyroSensitivity: number;
  gyroInvertY: boolean;
  aimAssist: boolean;
  autoSprint: boolean;
  touchControls: TouchSetting;
  quality: QualitySetting;
  fpsCap: FpsCapSetting;
  showFps: boolean;
  sound: boolean;
  haptics: boolean;
  rules: MatchRules;
}

export const DEFAULT_SETTINGS: Settings = {
  callsign: "PHANTOM",
  primary: "vulcan",
  p2Primary: "ripper",
  lookSensitivity: 1,
  invertY: false,
  gyroEnabled: false,
  gyroSensitivity: 1.25,
  gyroInvertY: false,
  aimAssist: true,
  autoSprint: true,
  touchControls: "auto",
  quality: "auto",
  fpsCap: "auto",
  showFps: false,
  sound: true,
  haptics: true,
  rules: { killTarget: 30, durationSec: 300, difficulty: "regular" },
};

const SETTINGS_KEY = "arena-zero.settings.v1";
const PRIMARIES: WeaponId[] = ["vulcan", "ripper", "longbow", "breaker"];
const QUALITIES: QualitySetting[] = ["auto", "low", "medium", "high"];
const CAPS: FpsCapSetting[] = ["auto", "30", "45", "60"];
const TOUCH: TouchSetting[] = ["auto", "always", "off"];
const DIFFS: BotDifficulty[] = ["rookie", "regular", "veteran"];

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** Load settings defensively so a partial or corrupted save can never break boot. */
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, rules: { ...DEFAULT_SETTINGS.rules } };
    const p = JSON.parse(raw) as Partial<Settings> & { rules?: Partial<MatchRules> };
    const d = DEFAULT_SETTINGS;
    return {
      callsign: (typeof p.callsign === "string" && p.callsign.trim() ? p.callsign.trim() : d.callsign).slice(0, 14).toUpperCase(),
      primary: pick(p.primary, PRIMARIES, d.primary),
      p2Primary: pick(p.p2Primary, PRIMARIES, d.p2Primary),
      lookSensitivity: num(p.lookSensitivity, d.lookSensitivity, 0.3, 2.5),
      invertY: typeof p.invertY === "boolean" ? p.invertY : d.invertY,
      gyroEnabled: typeof p.gyroEnabled === "boolean" ? p.gyroEnabled : d.gyroEnabled,
      gyroSensitivity: num(p.gyroSensitivity, d.gyroSensitivity, 0.3, 3),
      gyroInvertY: typeof p.gyroInvertY === "boolean" ? p.gyroInvertY : d.gyroInvertY,
      aimAssist: typeof p.aimAssist === "boolean" ? p.aimAssist : d.aimAssist,
      autoSprint: typeof p.autoSprint === "boolean" ? p.autoSprint : d.autoSprint,
      touchControls: pick(p.touchControls, TOUCH, d.touchControls),
      quality: pick(p.quality, QUALITIES, d.quality),
      fpsCap: pick(p.fpsCap, CAPS, d.fpsCap),
      showFps: typeof p.showFps === "boolean" ? p.showFps : d.showFps,
      sound: typeof p.sound === "boolean" ? p.sound : d.sound,
      haptics: typeof p.haptics === "boolean" ? p.haptics : d.haptics,
      rules: {
        killTarget: [20, 30, 40].includes(Number(p.rules?.killTarget)) ? Number(p.rules?.killTarget) : d.rules.killTarget,
        durationSec: [180, 300, 480].includes(Number(p.rules?.durationSec)) ? Number(p.rules?.durationSec) : d.rules.durationSec,
        difficulty: pick(p.rules?.difficulty, DIFFS, d.rules.difficulty),
      },
    };
  } catch {
    return { ...DEFAULT_SETTINGS, rules: { ...DEFAULT_SETTINGS.rules } };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* storage can be unavailable in private mode; the game still works in-memory */
  }
}

/* ----------------------------- LAN protocol types ----------------------------- */

export interface LanPeer {
  id: number;
  name: string;
}

export interface LanHandlers {
  onRelay?: (from: number, data: Record<string, unknown>) => void;
  onPeers?: (peers: LanPeer[], hostId: number | null) => void;
  onHostLeft?: () => void;
  onClose?: () => void;
}

/** Structural transport interface used by the engine; implemented by LanClient. */
export interface LanTransport {
  peerId: number;
  hostId: number | null;
  peers: LanPeer[];
  send(data: Record<string, unknown>): void;
  leave(): void;
  setHandlers(handlers: LanHandlers): void;
}

export interface GameConfig {
  mode: GameMode;
  settings: Settings;
  p1Primary: WeaponId;
  p2Primary: WeaponId;
  rules: MatchRules;
  lan?: {
    client: LanTransport;
    peers: LanPeer[];
    myId: number;
    hostId: number | null;
  };
}

/* --------------------------------- HUD types --------------------------------- */

export interface LocalHud {
  index: number;
  id: string;
  name: string;
  team: Team;
  hp: number;
  alive: boolean;
  respawnIn: number;
  killedBy: string;
  ammo: number;
  magSize: number;
  weaponId: WeaponId;
  weaponName: string;
  weaponRole: string;
  weaponSlot: number;
  reloading: boolean;
  reloadProgress: number;
  ads: boolean;
  kills: number;
  deaths: number;
  streak: number;
  spawnShield: number;
}

export interface HudPlayer {
  key: string;
  peerId?: number;
  name: string;
  team: Team;
  kills: number;
  deaths: number;
  local: boolean;
}

export interface HudDot {
  x: number;
  z: number;
  yaw: number;
  team: Team;
  local: boolean;
  alive: boolean;
  visible: boolean;
}

export interface HudData {
  mode: GameMode;
  phase: Phase;
  countdown: number;
  timeLeft: number;
  scores: [number, number];
  target: number;
  locals: LocalHud[];
  players: HudPlayer[];
  dots: HudDot[];
  fps: number;
  resScale: number;
  pointerLocked: boolean;
  gyroActive: boolean;
  myPeerId: number;
  hostId: number | null;
  online: boolean;
}

export type GameEvent =
  | {
      type: "kill";
      killerName: string;
      victimName: string;
      killerTeam: Team;
      victimTeam: Team;
      weaponName: string;
      headshot: boolean;
      local: boolean;
      view: number;
    }
  | { type: "hit"; view: number; headshot: boolean; kill: boolean }
  | { type: "notice"; text: string; tone: "info" | "good" | "warn" };

export interface EngineCallbacks {
  onHud: (hud: HudData) => void;
  onEvent: (event: GameEvent) => void;
  onPointerLockLost?: () => void;
}
