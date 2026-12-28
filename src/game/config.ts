// Strikeline Arena – shared configuration, weapons and settings
export type Team = 0 | 1;

export const TEAM_NAMES = ['AZURE', 'EMBER'];
export const TEAM_HEX = [0x2f8cff, 0xff6a2a];
export const TEAM_CSS = ['#3ea0ff', '#ff7a3a'];

export interface WeaponDef {
  id: number;
  name: string;
  cls: string;
  slot: 0 | 1; // 0 primary, 1 secondary
  dmg: number;
  rpm: number;
  mag: number;
  mags: number; // spare magazines
  reload: number; // seconds
  auto: boolean;
  pellets: number;
  hip: number; // spread radians
  ads: number;
  recoilP: number; // pitch kick per shot (rad)
  recoilY: number;
  zoom: number; // fov divisor when aiming
  range: number;
  falloff: number; // distance where damage starts dropping
  head: number; // headshot multiplier
  moveMul: number;
  len: number; // model length
  sound: number; // pitch id
  desc: string;
}

export const WEAPONS: WeaponDef[] = [
  { id: 0, name: 'VX-7 Carbine', cls: 'Assault Rifle', slot: 0, dmg: 26, rpm: 640, mag: 30, mags: 5, reload: 2.1, auto: true, pellets: 1, hip: 0.03, ads: 0.006, recoilP: 0.0085, recoilY: 0.0035, zoom: 1.6, range: 90, falloff: 35, head: 2, moveMul: 1, len: 0.62, sound: 1, desc: 'Balanced all-rounder. Stable and accurate.' },
  { id: 1, name: 'Rattler', cls: 'SMG', slot: 0, dmg: 19, rpm: 900, mag: 35, mags: 5, reload: 1.7, auto: true, pellets: 1, hip: 0.036, ads: 0.012, recoilP: 0.0055, recoilY: 0.0035, zoom: 1.4, range: 55, falloff: 18, head: 1.8, moveMul: 1.08, len: 0.45, sound: 2, desc: 'Fast fire rate, great up close and while moving.' },
  { id: 2, name: 'Bulldog', cls: 'Shotgun', slot: 0, dmg: 13, rpm: 78, mag: 6, mags: 6, reload: 2.6, auto: false, pellets: 9, hip: 0.06, ads: 0.045, recoilP: 0.035, recoilY: 0.006, zoom: 1.25, range: 28, falloff: 9, head: 1.5, moveMul: 1.0, len: 0.6, sound: 3, desc: 'Devastating in close quarters. Pump action.' },
  { id: 3, name: 'Longbow', cls: 'Sniper', slot: 0, dmg: 92, rpm: 52, mag: 5, mags: 5, reload: 2.8, auto: false, pellets: 1, hip: 0.09, ads: 0.0005, recoilP: 0.045, recoilY: 0.004, zoom: 4.2, range: 200, falloff: 200, head: 2, moveMul: 0.88, len: 0.95, sound: 4, desc: 'One-shot headshots at any range. 4x scope.' },
  { id: 4, name: 'Hornet', cls: 'Marksman', slot: 0, dmg: 47, rpm: 230, mag: 10, mags: 6, reload: 2.4, auto: false, pellets: 1, hip: 0.045, ads: 0.003, recoilP: 0.017, recoilY: 0.004, zoom: 2.6, range: 140, falloff: 70, head: 2, moveMul: 0.95, len: 0.75, sound: 5, desc: 'Semi-auto precision. 2.5x scope.' },
  { id: 5, name: 'Titan', cls: 'LMG', slot: 0, dmg: 22, rpm: 600, mag: 60, mags: 3, reload: 4.2, auto: true, pellets: 1, hip: 0.042, ads: 0.012, recoilP: 0.0075, recoilY: 0.0045, zoom: 1.5, range: 90, falloff: 35, head: 1.9, moveMul: 0.9, len: 0.72, sound: 1, desc: '60 round drum. Suppress and dominate.' },
  { id: 6, name: 'P9', cls: 'Pistol', slot: 1, dmg: 25, rpm: 420, mag: 12, mags: 6, reload: 1.3, auto: false, pellets: 1, hip: 0.03, ads: 0.008, recoilP: 0.012, recoilY: 0.003, zoom: 1.3, range: 55, falloff: 22, head: 2, moveMul: 1.05, len: 0.28, sound: 6, desc: 'Reliable sidearm.' },
  { id: 7, name: 'Stinger', cls: 'Machine Pistol', slot: 1, dmg: 14, rpm: 1000, mag: 22, mags: 5, reload: 1.5, auto: true, pellets: 1, hip: 0.04, ads: 0.016, recoilP: 0.005, recoilY: 0.004, zoom: 1.2, range: 35, falloff: 12, head: 1.6, moveMul: 1.08, len: 0.3, sound: 2, desc: 'Full-auto sidearm for close fights.' },
];

export const PRIMARIES = WEAPONS.filter((w) => w.slot === 0).map((w) => w.id);
export const SECONDARIES = WEAPONS.filter((w) => w.slot === 1).map((w) => w.id);

export const PLAYER = {
  maxHp: 100,
  radius: 0.34,
  height: 1.75,
  crouchHeight: 1.15,
  eye: 1.62,
  crouchEye: 1.05,
  walk: 4.6,
  sprint: 6.7,
  crouchSpeed: 2.5,
  jump: 7.8,
  gravity: 23,
  step: 0.56,
  respawn: 3.2,
  protect: 3,
  regenDelay: 6,
  regenRate: 14,
  grenades: 2,
};

export interface MatchConfig {
  map: number;
  killLimit: number;
  timeLimit: number; // seconds
  teamSize: number;
  difficulty: number; // 0 easy 1 normal 2 hard
  fillBots: boolean;
}

export const DEFAULT_MATCH: MatchConfig = {
  map: 0,
  killLimit: 40,
  timeLimit: 600,
  teamSize: 4,
  difficulty: 1,
  fillBots: true,
};

export type GyroMode = 'off' | 'always' | 'scope';

export interface Settings {
  name: string;
  sens: number;
  adsSens: number;
  gyroMode: GyroMode;
  gyroSens: number;
  gyroAdsSens: number;
  gyroInvertX: boolean;
  gyroInvertY: boolean;
  fpsCap: number;
  quality: number; // 0 low .. 3 ultra
  dynRes: boolean;
  fov: number;
  volume: number;
  haptics: boolean;
  hudScale: number;
  hudOpacity: number;
  adsToggle: boolean;
  showFps: boolean;
  loadout: [number, number];
}

export const DEFAULT_SETTINGS: Settings = {
  name: 'Player' + Math.floor(100 + Math.random() * 900),
  sens: 1,
  adsSens: 0.7,
  gyroMode: 'scope',
  gyroSens: 1,
  gyroAdsSens: 1,
  gyroInvertX: false,
  gyroInvertY: false,
  fpsCap: 60,
  quality: 1,
  dynRes: true,
  fov: 80,
  volume: 0.7,
  haptics: true,
  hudScale: 1,
  hudOpacity: 0.85,
  adsToggle: true,
  showFps: false,
  loadout: [0, 6],
};

const KEY = 'strikeline_settings_v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

// quality -> render scale (relative to CSS pixels)
export const QUALITY_SCALE = [0.6, 0.8, 1.0, 1.4];
export const QUALITY_NAMES = ['Battery', 'Balanced', 'High', 'Ultra'];

export interface RosterEntry {
  id: number;
  name: string;
  team: Team;
  bot: boolean;
}
