import type { BotDifficulty, Team, WeaponId } from "./types";

export interface WeaponStats {
  damage: number;
  fireRate: number;
  accuracy: number;
  mobility: number;
  range: number;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  short: string;
  role: string;
  tagline: string;
  auto: boolean;
  pellets: number;
  damage: number;
  headMult: number;
  rpm: number;
  mag: number;
  reload: number;
  /** Cone half-angle in degrees. */
  spreadHip: number;
  spreadAds: number;
  spreadMove: number;
  spreadAir: number;
  bloomPerShot: number;
  bloomMax: number;
  bloomDecay: number;
  recoilPitch: number;
  recoilYaw: number;
  kickBack: number;
  kickRot: number;
  range: number;
  falloffStart: number;
  falloffEnd: number;
  minDamageMult: number;
  zoom: number;
  moveMult: number;
  adsMoveMult: number;
  accent: number;
  accentCss: string;
  sfx: "rifle" | "smg" | "dmr" | "shotgun" | "pistol";
  stats: WeaponStats;
}

/** Weapon tuning is shared by single-player, split-screen and LAN hit validation. */
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  vulcan: {
    id: "vulcan",
    name: "VK-7 VULCAN",
    short: "VULCAN",
    role: "ASSAULT RIFLE",
    tagline: "The all-rounder. Controllable spray, clean three-round bursts and a 30-round mag.",
    auto: true,
    pellets: 1,
    damage: 25,
    headMult: 1.65,
    rpm: 660,
    mag: 30,
    reload: 2.05,
    spreadHip: 1.15,
    spreadAds: 0.2,
    spreadMove: 1.0,
    spreadAir: 2.2,
    bloomPerShot: 0.14,
    bloomMax: 1.25,
    bloomDecay: 5.5,
    recoilPitch: 0.5,
    recoilYaw: 0.22,
    kickBack: 0.055,
    kickRot: 0.05,
    range: 55,
    falloffStart: 28,
    falloffEnd: 55,
    minDamageMult: 0.62,
    zoom: 0.7,
    moveMult: 1,
    adsMoveMult: 0.7,
    accent: 0xff8a3d,
    accentCss: "#ff8a3d",
    sfx: "rifle",
    stats: { damage: 62, fireRate: 68, accuracy: 76, mobility: 64, range: 72 },
  },
  ripper: {
    id: "ripper",
    name: "RIPPER SMG",
    short: "RIPPER",
    role: "SUBMACHINE GUN",
    tagline: "Fastest fire rate in the yard. Shreds inside 15 metres, falls off at range.",
    auto: true,
    pellets: 1,
    damage: 16,
    headMult: 1.5,
    rpm: 880,
    mag: 32,
    reload: 1.65,
    spreadHip: 1.0,
    spreadAds: 0.42,
    spreadMove: 0.8,
    spreadAir: 1.8,
    bloomPerShot: 0.11,
    bloomMax: 1.3,
    bloomDecay: 6.5,
    recoilPitch: 0.34,
    recoilYaw: 0.2,
    kickBack: 0.04,
    kickRot: 0.045,
    range: 32,
    falloffStart: 11,
    falloffEnd: 30,
    minDamageMult: 0.5,
    zoom: 0.78,
    moveMult: 1.08,
    adsMoveMult: 0.82,
    accent: 0x9ee8ff,
    accentCss: "#9ee8ff",
    sfx: "smg",
    stats: { damage: 42, fireRate: 92, accuracy: 58, mobility: 86, range: 40 },
  },
  longbow: {
    id: "longbow",
    name: "LONGBOW DMR",
    short: "LONGBOW",
    role: "MARKSMAN RIFLE",
    tagline: "Semi-auto precision. Two body shots or one clean head shot ends the fight.",
    auto: false,
    pellets: 1,
    damage: 52,
    headMult: 1.9,
    rpm: 280,
    mag: 10,
    reload: 2.35,
    spreadHip: 2.1,
    spreadAds: 0.04,
    spreadMove: 1.7,
    spreadAir: 2.8,
    bloomPerShot: 0.55,
    bloomMax: 2.4,
    bloomDecay: 4.2,
    recoilPitch: 1.15,
    recoilYaw: 0.28,
    kickBack: 0.085,
    kickRot: 0.085,
    range: 90,
    falloffStart: 62,
    falloffEnd: 90,
    minDamageMult: 0.9,
    zoom: 0.5,
    moveMult: 0.94,
    adsMoveMult: 0.62,
    accent: 0xd7ff3f,
    accentCss: "#d7ff3f",
    sfx: "dmr",
    stats: { damage: 95, fireRate: 32, accuracy: 94, mobility: 50, range: 96 },
  },
  breaker: {
    id: "breaker",
    name: "BREAKER 12",
    short: "BREAKER",
    role: "TACTICAL SHOTGUN",
    tagline: "Eight-pellet pump action. Devastating across a doorway, useless in the open.",
    auto: false,
    pellets: 8,
    damage: 9,
    headMult: 1.25,
    rpm: 82,
    mag: 6,
    reload: 2.6,
    spreadHip: 3.5,
    spreadAds: 2.6,
    spreadMove: 0.5,
    spreadAir: 0.8,
    bloomPerShot: 0,
    bloomMax: 0,
    bloomDecay: 4,
    recoilPitch: 1.8,
    recoilYaw: 0.45,
    kickBack: 0.11,
    kickRot: 0.12,
    range: 18,
    falloffStart: 5.5,
    falloffEnd: 19,
    minDamageMult: 0.28,
    zoom: 0.88,
    moveMult: 1,
    adsMoveMult: 0.84,
    accent: 0xff4d6d,
    accentCss: "#ff4d6d",
    sfx: "shotgun",
    stats: { damage: 90, fireRate: 26, accuracy: 38, mobility: 66, range: 22 },
  },
  p9: {
    id: "p9",
    name: "P9 SIDEARM",
    short: "P9",
    role: "SIDEARM",
    tagline: "Always equipped. Snaps to the enemy when your primary runs dry.",
    auto: false,
    pellets: 1,
    damage: 22,
    headMult: 1.6,
    rpm: 410,
    mag: 12,
    reload: 1.4,
    spreadHip: 0.8,
    spreadAds: 0.26,
    spreadMove: 0.7,
    spreadAir: 1.9,
    bloomPerShot: 0.25,
    bloomMax: 1.4,
    bloomDecay: 5,
    recoilPitch: 0.6,
    recoilYaw: 0.24,
    kickBack: 0.05,
    kickRot: 0.07,
    range: 36,
    falloffStart: 16,
    falloffEnd: 34,
    minDamageMult: 0.55,
    zoom: 0.86,
    moveMult: 1.05,
    adsMoveMult: 0.9,
    accent: 0xcbd5e1,
    accentCss: "#cbd5e1",
    sfx: "pistol",
    stats: { damage: 44, fireRate: 52, accuracy: 64, mobility: 92, range: 38 },
  },
};

export const PRIMARY_IDS: WeaponId[] = ["vulcan", "ripper", "longbow", "breaker"];

export function weaponOf(id: WeaponId): WeaponDef {
  return WEAPONS[id];
}

export function damageAtDistance(def: WeaponDef, distance: number): number {
  if (distance <= def.falloffStart) return def.damage;
  const span = Math.max(0.001, def.falloffEnd - def.falloffStart);
  const t = Math.min(1, (distance - def.falloffStart) / span);
  return def.damage * (1 - t * (1 - def.minDamageMult));
}

export function weaponLabel(id: WeaponId): string {
  return WEAPONS[id]?.name ?? id.toUpperCase();
}

/* ---------------------------------- Teams ---------------------------------- */

export interface TeamMeta {
  name: string;
  short: string;
  css: string;
  dark: string;
  glow: string;
  num: number;
}

export const TEAMS: [TeamMeta, TeamMeta] = [
  { name: "AZURE", short: "AZR", css: "#3fe0d0", dark: "#0c3b3a", glow: "rgba(63,224,208,.35)", num: 0x3fe0d0 },
  { name: "EMBER", short: "EMB", css: "#ff6a3d", dark: "#4a1d10", glow: "rgba(255,106,61,.35)", num: 0xff6a3d },
];

export function teamMeta(team: Team): TeamMeta {
  return TEAMS[team];
}

export const BOT_NAMES: [string[], string[]] = [
  ["ROOK", "MAKO", "VEGA", "ORCA"],
  ["KESTREL", "ION", "BRICK", "NYX"],
];

/* ------------------------------- Bot tuning ------------------------------- */

export interface DifficultyDef {
  id: BotDifficulty;
  label: string;
  blurb: string;
  /** Standard deviation of aim error in degrees. */
  aimError: number;
  reactionSec: number;
  burstMin: number;
  burstMax: number;
  pauseMin: number;
  pauseMax: number;
  damageMult: number;
  thinkSec: number;
  headChance: number;
  sightRange: number;
}

export const DIFFICULTIES: Record<BotDifficulty, DifficultyDef> = {
  rookie: {
    id: "rookie",
    label: "ROOKIE",
    blurb: "Slow to react, wide sprays. Good for learning the yard.",
    aimError: 5.2,
    reactionSec: 0.62,
    burstMin: 2,
    burstMax: 4,
    pauseMin: 0.75,
    pauseMax: 1.3,
    damageMult: 0.72,
    thinkSec: 0.26,
    headChance: 0.05,
    sightRange: 30,
  },
  regular: {
    id: "regular",
    label: "REGULAR",
    blurb: "The standard arena squad. Trades shots and holds angles.",
    aimError: 3.5,
    reactionSec: 0.42,
    burstMin: 3,
    burstMax: 5,
    pauseMin: 0.45,
    pauseMax: 0.9,
    damageMult: 0.9,
    thinkSec: 0.2,
    headChance: 0.12,
    sightRange: 34,
  },
  veteran: {
    id: "veteran",
    label: "VETERAN",
    blurb: "Fast reactions, tighter bursts and a nasty habit of aiming high.",
    aimError: 2.25,
    reactionSec: 0.27,
    burstMin: 4,
    burstMax: 6,
    pauseMin: 0.3,
    pauseMax: 0.6,
    damageMult: 1.05,
    thinkSec: 0.15,
    headChance: 0.22,
    sightRange: 38,
  },
};

/* -------------------------------- UI options ------------------------------- */

export const KILL_TARGET_OPTIONS = [20, 30, 40] as const;
export const DURATION_OPTIONS = [180, 300, 480] as const;
export const LAN_KILL_TARGET_OPTIONS = [15, 25, 40] as const;
export const LAN_DURATION_OPTIONS = [180, 300, 480] as const;
export const LAN_PORT = 8787;

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function durationLabel(seconds: number): string {
  if (seconds % 60 === 0) return `${seconds / 60}:00`;
  return formatTime(seconds);
}
