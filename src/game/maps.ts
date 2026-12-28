// Original arena maps built from boxes. Each map is mirrored on X so both teams get a fair layout.
export type Spec = number[]; // x0,y0,z0,x1,y1,z1,color

export interface MapDef {
  id: number;
  name: string;
  desc: string;
  half: number;
  specs: Spec[];
  spawns: [number[][], number[][]]; // [x,y,z,yaw]
  sky: [number, number];
  fog: number;
  fogNear: number;
  fogFar: number;
  ground: number;
  sun: number;
  tint: string;
}

const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, c: number): Spec => [
  Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), c,
];

type Opening = [number, number, number, number]; // a,b,y0,y1

function wallX(out: Spec[], x0: number, x1: number, z0: number, z1: number, h: number, c: number, ops: Opening[] = []) {
  let cur = x0;
  for (const [a, b, y0, y1] of [...ops].sort((p, q) => p[0] - q[0])) {
    if (a > cur) out.push(box(cur, a, z0, z1, 0, h, c));
    if (y0 > 0) out.push(box(a, b, z0, z1, 0, y0, c));
    if (y1 < h) out.push(box(a, b, z0, z1, y1, h, c));
    cur = b;
  }
  if (cur < x1) out.push(box(cur, x1, z0, z1, 0, h, c));
}

function wallZ(out: Spec[], z0: number, z1: number, x0: number, x1: number, h: number, c: number, ops: Opening[] = []) {
  let cur = z0;
  for (const [a, b, y0, y1] of [...ops].sort((p, q) => p[0] - q[0])) {
    if (a > cur) out.push(box(x0, x1, cur, a, 0, h, c));
    if (y0 > 0) out.push(box(x0, x1, a, b, 0, y0, c));
    if (y1 < h) out.push(box(x0, x1, a, b, y1, h, c));
    cur = b;
  }
  if (cur < z1) out.push(box(x0, x1, cur, z1, 0, h, c));
}

/** stairs that run along Z. step 0 is the foot. */
function stairsZ(out: Spec[], x0: number, x1: number, zs: number, dir: number, n: number, rise: number, run: number, c: number) {
  for (let i = 0; i < n; i++) {
    const a = zs + dir * i * run,
      b = zs + dir * (i + 1) * run;
    out.push(box(x0, x1, a, b, 0, rise * (i + 1), c));
  }
}
function stairsX(out: Spec[], z0: number, z1: number, xs: number, dir: number, n: number, rise: number, run: number, c: number) {
  for (let i = 0; i < n; i++) {
    const a = xs + dir * i * run,
      b = xs + dir * (i + 1) * run;
    out.push(box(a, b, z0, z1, 0, rise * (i + 1), c));
  }
}

const mirrorX = (s: Spec[]): Spec[] => s.map((b) => [-b[3], b[1], b[2], -b[0], b[4], b[5], b[6]]);
const mirrorZ = (s: Spec[]): Spec[] => s.map((b) => [b[0], b[1], -b[5], b[3], b[4], -b[2], b[6]]);

const CONC = 0x9aa0a6,
  DARK = 0x5d6670,
  WOOD = 0x9a7440,
  WOOD2 = 0x84612f,
  RUST = 0xb5482e,
  TEAL = 0x2e7d8c,
  YEL = 0xd6a82e,
  GREEN = 0x4c6b3a,
  PURP = 0x6b4aa0,
  BAG = 0xb7a37a;

function dockyard(): MapDef {
  const S: Spec[] = [];
  // perimeter
  S.push(box(-34, 34, -34, -32, 0, 7, DARK), box(-34, 34, 32, 34, 0, 7, DARK), box(-34, -32, -32, 32, 0, 7, DARK), box(32, 34, -32, 32, 0, 7, DARK));

  // --- central warehouse ---
  const T = 0.6;
  wallX(S, -11, 11, -8, -8 + T, 5, 0x7b8794, [[-1.5, 1.5, 0, 2.2], [-7, -5, 3.0, 4.2], [5, 7, 3.0, 4.2]]);
  wallX(S, -11, 11, 8 - T, 8, 5, 0x7b8794, [[-1.5, 1.5, 0, 3.0], [-7, -5, 1.1, 2.6], [5, 7, 1.1, 2.6]]);
  wallZ(S, -8, 8, -11, -11 + T, 5, 0x7b8794, [[-2, 2, 0, 3.0], [-6, -4, 1.1, 2.6], [4, 6, 1.1, 2.6]]);
  wallZ(S, -8, 8, 11 - T, 11, 5, 0x7b8794, [[-2, 2, 0, 3.0], [-6, -4, 1.1, 2.6], [4, 6, 1.1, 2.6]]);
  S.push(box(-11, 11, -8, 8, 5, 5.4, 0x56606b)); // roof
  // mezzanine catwalk
  S.push(box(-10.4, 10.4, -7.4, -4.6, 2.2, 2.4, 0x6a747e));
  S.push(box(-5.2, -4.8, -5.0, -4.6, 0, 2.2, DARK), box(4.8, 5.2, -5.0, -4.6, 0, 2.2, DARK));
  S.push(box(-7.8, -1, -4.8, -4.6, 2.4, 3.4, CONC), box(1, 7.8, -4.8, -4.6, 2.4, 3.4, CONC));
  stairsZ(S, -9.4, -8.0, -1.3, -1, 6, 0.4, 0.55, 0x8a8f95);
  stairsZ(S, 8.0, 9.4, -1.3, -1, 6, 0.4, 0.55, 0x8a8f95);
  // interior cover
  S.push(box(-0.5, 0.5, -2.6, 2.6, 0, 1.15, CONC));
  S.push(box(-6.2, -5, 1.5, 2.7, 0, 1.2, WOOD), box(-5, -3.8, 2.7, 3.9, 0, 1.2, WOOD2), box(-6.2, -5, 2.7, 3.9, 0, 1.2, WOOD2), box(-6.2, -5, 2.7, 3.9, 1.2, 2.4, WOOD));
  S.push(box(5, 6.2, 1.5, 2.7, 0, 1.2, WOOD), box(3.8, 5, 2.7, 3.9, 0, 1.2, WOOD2), box(5, 6.2, 2.7, 3.9, 0, 1.2, WOOD2), box(5, 6.2, 2.7, 3.9, 1.2, 2.4, WOOD));
  S.push(box(-2.5, 2.5, 5.2, 6.4, 0, 1.2, WOOD2));

  // center outside lanes
  S.push(box(-3, 3, -16, -13.4, 0, 2.6, YEL), box(-3, 3, 13.4, 16, 0, 2.6, YEL));
  S.push(box(-1, 1, -22, -21, 0, 1.0, CONC), box(-1, 1, 21, 22, 0, 1.0, CONC));

  // --- west half (mirrored on X) ---
  const W: Spec[] = [];
  // containers
  W.push(box(-22, -16, -21, -18.4, 0, 2.6, RUST), box(-22, -16, 18.4, 21, 0, 2.6, RUST));
  W.push(box(-20.6, -18, -14, -8, 0, 2.6, TEAL), box(-20.6, -18, 8, 14, 0, 2.6, TEAL));
  W.push(box(-16, -10, -27, -24.4, 0, 2.6, YEL), box(-16, -10, 24.4, 27, 0, 2.6, YEL));
  W.push(box(-27, -21, -28, -25.4, 0, 2.6, GREEN), box(-27, -21, -28, -25.4, 2.6, 5.2, PURP));
  W.push(box(-27, -21, 25.4, 28, 0, 2.6, GREEN), box(-27, -21, 25.4, 28, 2.6, 5.2, PURP));
  W.push(box(-15.5, -12.9, -8.5, -1.5, 0, 2.6, TEAL), box(-15.5, -12.9, 1.5, 8.5, 0, 2.6, RUST));
  // crates
  W.push(box(-24, -22.8, -12, -10.8, 0, 1.2, WOOD), box(-24, -22.8, -10.8, -9.6, 0, 1.2, WOOD2), box(-24, -22.8, -12, -10.8, 1.2, 2.4, WOOD2));
  W.push(box(-24, -22.8, 10.8, 12, 0, 1.2, WOOD), box(-24, -22.8, 9.6, 10.8, 0, 1.2, WOOD2), box(-24, -22.8, 10.8, 12, 1.2, 2.4, WOOD2));
  W.push(box(-14, -12.8, -12, -10.8, 0, 1.2, WOOD), box(-14, -12.8, 10.8, 12, 0, 1.2, WOOD));
  W.push(box(-9.2, -8, -13, -11.8, 0, 1.2, WOOD2), box(-9.2, -8, 11.8, 13, 0, 1.2, WOOD2));
  // barriers
  W.push(box(-26, -23.6, -16, -15.4, 0, 1.0, CONC), box(-26, -23.6, 15.4, 16, 0, 1.0, CONC));
  W.push(box(-9, -6.6, -20, -19.4, 0, 1.0, CONC), box(-9, -6.6, 19.4, 20, 0, 1.0, CONC));
  W.push(box(-19, -18.4, -4.5, -2.2, 0, 1.0, CONC), box(-19, -18.4, 2.2, 4.5, 0, 1.0, CONC));
  // sandbags near spawn
  W.push(box(-25, -24.4, -7, -3, 0, 0.95, BAG), box(-25, -24.4, 3, 7, 0, 0.95, BAG));
  // pillars
  W.push(box(-13, -12.2, -18, -17.2, 0, 4, CONC), box(-13, -12.2, 17.2, 18, 0, 4, CONC));
  // watchtower (NW) + mirrored SW
  const tower: Spec[] = [];
  tower.push(box(-31, -27, -31, -27, 3.0, 3.2, 0x6e5a3a));
  tower.push(box(-31, -30.6, -31, -30.6, 0, 3.0, DARK), box(-27.4, -27, -31, -30.6, 0, 3.0, DARK), box(-31, -30.6, -27.4, -27, 0, 3.0, DARK), box(-27.4, -27, -27.4, -27, 0, 3.0, DARK));
  stairsX(tower, -30, -28.6, -22.2, -1, 8, 0.4, 0.6, 0x8a8f95);
  tower.push(box(-31, -30.8, -31, -27, 3.2, 4.2, WOOD2), box(-31, -27, -31, -30.8, 3.2, 4.2, WOOD2), box(-31, -27, -27.2, -27, 3.2, 4.2, WOOD2));
  tower.push(box(-27.2, -27, -31, -30, 3.2, 4.2, WOOD2), box(-27.2, -27, -28.6, -27.2 + 0.2, 3.2, 4.2, WOOD2));
  W.push(...tower, ...mirrorZ(tower));

  S.push(...W, ...mirrorX(W));

  const sp0: number[][] = [],
    sp1: number[][] = [];
  for (const x of [-30, -28.4]) for (const z of [-12, -9, -6, -3, 0, 3, 6, 9, 12]) {
    if ((x === -28.4) !== (Math.abs(z) % 6 === 3)) continue;
    sp0.push([x, 0, z, -Math.PI / 2]);
    sp1.push([-x, 0, z, Math.PI / 2]);
  }
  return {
    id: 0, name: 'Dockyard', desc: 'Containers, a two-level warehouse and four sniper towers. Balanced for every weapon.',
    half: 32, specs: S, spawns: [sp0, sp1], sky: [0x4a90d9, 0xcfe6f5], fog: 0xcfe6f5, fogNear: 45, fogFar: 110, ground: 0xb8a98a, sun: 0xfff1d6, tint: '#e0a24a',
  };
}

function ruins(): MapDef {
  const S: Spec[] = [];
  const H = 26;
  S.push(box(-28, 28, -28, -26, 0, 6, 0x8c7a58), box(-28, 28, 26, 28, 0, 6, 0x8c7a58), box(-28, -26, -26, 26, 0, 6, 0x8c7a58), box(26, 28, -26, 26, 0, 6, 0x8c7a58));
  const W: Spec[] = [];
  const wall = 0xd2b88a,
    wall2 = 0xbfa573;
  // two-storey ruin houses (NW & SW) with doors facing the center
  const house = (cz: number, flip: number) => {
    const out: Spec[] = [];
    const x0 = -20,
      x1 = -9;
    const z0 = cz - 5.5,
      z1 = cz + 5.5;
    wallX(out, x0, x1, z0, z0 + 0.6, 4, wall, [[-17, -14.5, 0, 2.6], [-12.5, -10.5, 1.1, 2.4]]);
    wallX(out, x0, x1, z1 - 0.6, z1, 4, wall, [[-17, -14.5, 0, 2.6], [-12.5, -10.5, 1.1, 2.4]]);
    wallZ(out, z0, z1, x0, x0 + 0.6, 4, wall2, [[cz - 1.2, cz + 1.2, 0, 2.6]]);
    wallZ(out, z0, z1, x1 - 0.6, x1, 4, wall2, [[cz - 1.3, cz + 1.3, 0, 2.6], [cz - 4.2, cz - 3, 1.1, 2.4], [cz + 3, cz + 4.2, 1.1, 2.4]]);
    // roof deck reachable by stairs
    out.push(box(x0, x1, z0, z1, 3.8, 4.0, 0x7a6a4c));
    if (flip > 0) out.push(box(x0, x1, z0, z0 + 0.3, 4.0, 4.9, wall2));
    else out.push(box(x0, x1, z1 - 0.3, z1, 4.0, 4.9, wall2));
    out.push(box(x0, x0 + 0.3, z0, z1, 4.0, 4.9, wall2));
    const stz = flip > 0 ? z1 : z0 - 1.4;
    stairsX(out, stz, stz + 1.4, -8.4, -1, 10, 0.4, 0.55, 0x8a7a5a);
    // inner cover
    out.push(box(-16, -14.8, cz - 1, cz + 0.2, 0, 1.2, WOOD), box(-13, -12, cz + 1.5, cz + 3, 0, 1.0, wall2));
    return out;
  };
  const h1 = house(-14, -1),
    h2 = house(14, 1);
  // fix: stairs must reach the deck edge (x from -8.4 down to -13.9) -> shift deck connection via a landing
  W.push(...h1, ...h2);
  // center fountain & pillars
  S.push(box(-2.6, 2.6, -2.6, 2.6, 0, 0.9, 0xa8a090), box(-0.5, 0.5, -0.5, 0.5, 0.9, 3.2, 0xa8a090));
  S.push(box(-6, -5.4, -0.3, 0.3, 0, 1.6, wall2), box(5.4, 6, -0.3, 0.3, 0, 1.6, wall2));
  // low walls & columns
  W.push(box(-24, -22, -8, -7.4, 0, 1.2, wall2), box(-24, -22, 7.4, 8, 0, 1.2, wall2));
  W.push(box(-6.5, -5.5, -9, -8, 0, 3.4, wall), box(-6.5, -5.5, 8, 9, 0, 3.4, wall));
  W.push(box(-5, -2, -20, -19.4, 0, 1.2, wall2), box(-5, -2, 19.4, 20, 0, 1.2, wall2));
  W.push(box(-4, -2.8, -23.5, -22.3, 0, 1.2, WOOD), box(-4, -2.8, 22.3, 23.5, 0, 1.2, WOOD));
  W.push(box(-22, -20.8, -4, -2.8, 0, 1.2, WOOD2), box(-22, -20.8, 2.8, 4, 0, 1.2, WOOD2));
  S.push(...W, ...mirrorX(W));
  const sp0: number[][] = [],
    sp1: number[][] = [];
  for (const z of [-9, -6, -3, 0, 3, 6, 9]) {
    sp0.push([-23.5, 0, z, -Math.PI / 2]);
    sp1.push([23.5, 0, z, Math.PI / 2]);
  }
  void H;
  return {
    id: 1, name: 'Sandstone', desc: 'Compact desert ruins with rooftop decks. Fast close-quarters fights.',
    half: 28, specs: S, spawns: [sp0, sp1], sky: [0xd98a4a, 0xf6e3c2], fog: 0xf0d9b0, fogNear: 35, fogFar: 90, ground: 0xd9c49a, sun: 0xffe2b0, tint: '#f0b45a',
  };
}

const cache: MapDef[] = [];
export function getMap(id: number): MapDef {
  if (!cache[id]) cache[id] = id === 1 ? ruins() : dockyard();
  return cache[id];
}
export const MAP_COUNT = 2;
