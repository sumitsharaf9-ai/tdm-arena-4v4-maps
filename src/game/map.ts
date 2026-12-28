import type { Team } from "./types";

/** The playable yard is a 60 x 36 metre rectangle inside a walled arena. */
export const ARENA = {
  playX: 29.9,
  playZ: 17.9,
  wallX: 31.2,
  wallZ: 19.2,
  wallH: 5.2,
  eye: 1.62,
  fogNear: 46,
  fogFar: 150,
} as const;

export type ObstacleKind = "bunker" | "container" | "crate" | "barrier";

export interface Obstacle {
  x: number;
  z: number;
  hx: number;
  hz: number;
  h: number;
  kind: ObstacleKind;
  color: number;
  accent?: number;
}

/** Cover sitting on the mid line. */
const CENTER: Obstacle[] = [
  { x: 0, z: 0, hx: 2.8, hz: 2.4, h: 2.75, kind: "bunker", color: 0x3b4a52, accent: 0xffa24a },
  { x: 0, z: -5.7, hx: 3.6, hz: 0.38, h: 1.15, kind: "barrier", color: 0xb7a586 },
  { x: 0, z: 5.7, hx: 3.6, hz: 0.38, h: 1.15, kind: "barrier", color: 0xb7a586 },
  { x: 0, z: 13.2, hx: 1.0, hz: 1.0, h: 2.0, kind: "crate", color: 0x7c6744, accent: 0xffa24a },
  { x: 0, z: -13.2, hx: 1.0, hz: 1.0, h: 2.0, kind: "crate", color: 0x7c6744, accent: 0xffa24a },
];

/**
 * One half of the rotationally symmetric yard. Every piece below is mirrored
 * through the centre so both squads get identical cover and sightlines.
 */
const HALF: Obstacle[] = [
  { x: -10.8, z: -8.2, hx: 3.2, hz: 1.25, h: 2.75, kind: "container", color: 0x2b7580, accent: 0x5ad3d6 },
  { x: -10.8, z: 7.8, hx: 2.8, hz: 1.25, h: 2.45, kind: "container", color: 0x9d4e2a, accent: 0xf3a05a },
  { x: -4.8, z: -11.6, hx: 2.2, hz: 1.1, h: 2.35, kind: "container", color: 0x3c5a62, accent: 0x80ced6 },
  { x: -4.8, z: 12.0, hx: 2.2, hz: 1.1, h: 2.55, kind: "container", color: 0x76392a, accent: 0xef8a53 },
  { x: -17.2, z: -4.2, hx: 0.4, hz: 2.8, h: 1.2, kind: "barrier", color: 0xb7a586 },
  { x: -17.2, z: 4.6, hx: 2.8, hz: 0.4, h: 1.15, kind: "barrier", color: 0xb7a586 },
  { x: -13.2, z: -4.6, hx: 1.5, hz: 0.35, h: 1.15, kind: "barrier", color: 0xb7a586 },
  { x: -20.8, z: 10.6, hx: 1.05, hz: 1.05, h: 2.3, kind: "crate", color: 0x8b6a44, accent: 0xffa24a },
  { x: -20.8, z: -9.6, hx: 1.3, hz: 1.3, h: 1.35, kind: "crate", color: 0x8b6a44, accent: 0xffa24a },
  { x: -14.6, z: 14.0, hx: 1.15, hz: 1.15, h: 2.2, kind: "crate", color: 0x8b6a44, accent: 0xffa24a },
  { x: -14.6, z: -14.2, hx: 1.3, hz: 1.3, h: 1.3, kind: "crate", color: 0x8b6a44, accent: 0xffa24a },
  { x: -8.4, z: 2.8, hx: 0.9, hz: 0.9, h: 1.8, kind: "crate", color: 0x7c6744, accent: 0xffa24a },
  { x: -21.8, z: -2.6, hx: 1.6, hz: 2.2, h: 2.9, kind: "bunker", color: 0x3b4a52, accent: 0xffa24a },
  { x: -22.6, z: 0.0, hx: 0.45, hz: 2.0, h: 1.25, kind: "barrier", color: 0xb7a586 },
  { x: -22.6, z: 8.2, hx: 1.5, hz: 0.4, h: 1.1, kind: "barrier", color: 0xb7a586 },
];

export const OBSTACLES: Obstacle[] = [
  ...CENTER,
  ...HALF.flatMap((o) => [o, { ...o, x: -o.x, z: -o.z }]),
];

/** Tall cover that completely blocks line of sight for bot perception. */
export const LOS_BLOCKERS: Obstacle[] = OBSTACLES.filter((o) => o.h >= 1.3);

export interface SpawnPoint {
  x: number;
  z: number;
  yaw: number;
}

const HALF_PI = Math.PI / 2;

export const SPAWNS: [SpawnPoint[], SpawnPoint[]] = [
  [
    { x: -26.6, z: -7.2, yaw: -HALF_PI },
    { x: -27.0, z: -3.8, yaw: -HALF_PI },
    { x: -27.0, z: 3.8, yaw: -HALF_PI },
    { x: -26.6, z: 7.2, yaw: -HALF_PI },
  ],
  [
    { x: 26.6, z: 7.2, yaw: HALF_PI },
    { x: 27.0, z: 3.8, yaw: HALF_PI },
    { x: 27.0, z: -3.8, yaw: HALF_PI },
    { x: 26.6, z: -7.2, yaw: HALF_PI },
  ],
];

/** Open positions used by bots to flow between lanes. */
export const WAYPOINTS: [number, number][] = [
  [-23, -9.4],
  [-23, 9.4],
  [-19.2, 0],
  [-13.5, 0],
  [-12.2, -3.9],
  [-12.4, 3.4],
  [-7.6, -3.9],
  [-7.6, 3.4],
  [-2.6, -7.0],
  [-2.6, 7.0],
  [-1.6, -9.6],
  [-1.6, 9.6],
  [1.6, -9.6],
  [1.6, 9.6],
  [2.6, 7.0],
  [2.6, -7.0],
  [7.6, -3.4],
  [7.6, 3.9],
  [12.4, -3.4],
  [12.2, 3.9],
  [13.5, 0],
  [19.2, 0],
  [23, 9.4],
  [23, -9.4],
  [6.6, 14.4],
  [6.6, -14.4],
  [-6.6, -14.4],
  [-6.6, 14.4],
  [-2.2, 0],
  [2.2, 0],
];

const TEAM_SIDE: [number, number] = [-1, 1];

export function teamSide(team: Team): number {
  return TEAM_SIDE[team];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Push a circle out of cover and back inside the yard. Two passes keep corners
 * from tunnelling when a player slides along stacked boxes.
 */
export function collideCircle(px: number, pz: number, r: number): { x: number; z: number } {
  let x = clamp(px, -ARENA.playX, ARENA.playX);
  let z = clamp(pz, -ARENA.playZ, ARENA.playZ);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < OBSTACLES.length; i++) {
      const o = OBSTACLES[i];
      const nx = clamp(x, o.x - o.hx, o.x + o.hx);
      const nz = clamp(z, o.z - o.hz, o.z + o.hz);
      const dx = x - nx;
      const dz = z - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-7) {
        const d = Math.sqrt(d2);
        const push = (r - d) / d;
        x += dx * push;
        z += dz * push;
      } else {
        // Centre is inside the box: exit through the nearest face.
        const left = x - (o.x - o.hx);
        const right = o.x + o.hx - x;
        const top = z - (o.z - o.hz);
        const bottom = o.z + o.hz - z;
        const m = Math.min(left, right, top, bottom);
        if (m === left) x = o.x - o.hx - r;
        else if (m === right) x = o.x + o.hx + r;
        else if (m === top) z = o.z - o.hz - r;
        else z = o.z + o.hz + r;
      }
    }
    x = clamp(x, -ARENA.playX, ARENA.playX);
    z = clamp(z, -ARENA.playZ, ARENA.playZ);
  }
  return { x, z };
}

/** 2D slab test: does the segment touch an axis-aligned box? */
function segmentHitsBox(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  o: Obstacle,
): boolean {
  const dx = x2 - x1;
  const dz = z2 - z1;
  let tmin = 0;
  let tmax = 1;
  const minX = o.x - o.hx;
  const maxX = o.x + o.hx;
  const minZ = o.z - o.hz;
  const maxZ = o.z + o.hz;
  if (Math.abs(dx) < 1e-8) {
    if (x1 < minX || x1 > maxX) return false;
  } else {
    let t1 = (minX - x1) / dx;
    let t2 = (maxX - x1) / dx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  if (Math.abs(dz) < 1e-8) {
    if (z1 < minZ || z1 > maxZ) return false;
  } else {
    let t1 = (minZ - z1) / dz;
    let t2 = (maxZ - z1) / dz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  return true;
}

/** Line-of-sight test used by bots for target acquisition. Low walls do not block. */
export function hasLineOfSight(x1: number, z1: number, x2: number, z2: number): boolean {
  for (let i = 0; i < LOS_BLOCKERS.length; i++) {
    if (segmentHitsBox(x1, z1, x2, z2, LOS_BLOCKERS[i])) return false;
  }
  return true;
}

/** First cover hit along a ray in the XZ plane (used for bot probes). */
export function blockedByCover(x1: number, z1: number, x2: number, z2: number): boolean {
  for (let i = 0; i < OBSTACLES.length; i++) {
    if (segmentHitsBox(x1, z1, x2, z2, OBSTACLES[i])) return true;
  }
  return false;
}
