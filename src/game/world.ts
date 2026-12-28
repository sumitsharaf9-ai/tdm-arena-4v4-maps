// Lightweight AABB world: collision, raycast, navigation graph. No three.js dependency.
import { PLAYER } from './config';

export interface Box {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  color: number;
  q: number; // query stamp
}

export interface Body {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  h: number;
  onGround: boolean;
}

export interface RayHit {
  t: number;
  nx: number;
  ny: number;
  nz: number;
}

const CELL = 4;

export interface NavNode {
  x: number;
  y: number;
  z: number;
  links: number[];
}

export class World {
  boxes: Box[] = [];
  half: number;
  private gw: number;
  private cells: Box[][] = [];
  private stamp = 1;
  nav: NavNode[] = [];
  private navGrid = new Map<number, number[]>();
  private navStep = 2;
  reachable: number[] = [];

  constructor(specs: number[][], half: number) {
    this.half = half;
    this.gw = Math.ceil((half * 2 + 8) / CELL);
    for (let i = 0; i < this.gw * this.gw; i++) this.cells.push([]);
    for (const s of specs) {
      const b: Box = { x0: s[0], y0: s[1], z0: s[2], x1: s[3], y1: s[4], z1: s[5], color: s[6], q: 0 };
      this.boxes.push(b);
      const c0 = this.cx(b.x0),
        c1 = this.cx(b.x1),
        r0 = this.cx(b.z0),
        r1 = this.cx(b.z1);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.cells[r * this.gw + c].push(b);
    }
  }

  private cx(v: number) {
    const i = Math.floor((v + this.half + 4) / CELL);
    return i < 0 ? 0 : i >= this.gw ? this.gw - 1 : i;
  }

  query(x0: number, z0: number, x1: number, z1: number, out: Box[]) {
    out.length = 0;
    const st = ++this.stamp;
    const c0 = this.cx(x0),
      c1 = this.cx(x1),
      r0 = this.cx(z0),
      r1 = this.cx(z1);
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const cell = this.cells[r * this.gw + c];
        for (let i = 0; i < cell.length; i++) {
          const b = cell[i];
          if (b.q !== st) {
            b.q = st;
            out.push(b);
          }
        }
      }
  }

  private tmp: Box[] = [];

  /** Move a body with collisions. Velocity must already be set. */
  moveBody(b: Body, dt: number) {
    const r = b.r,
      h = b.h;
    const wasGround = b.onGround;
    const lim = this.half - r - 0.05;
    // X
    b.x += b.vx * dt;
    this.resolveH(b, 0, wasGround);
    b.z += b.vz * dt;
    this.resolveH(b, 1, wasGround);
    if (b.x > lim) b.x = lim;
    else if (b.x < -lim) b.x = -lim;
    if (b.z > lim) b.z = lim;
    else if (b.z < -lim) b.z = -lim;
    // vertical
    b.vy -= PLAYER.gravity * dt;
    if (b.vy < -40) b.vy = -40;
    const py = b.y;
    let ny = py + b.vy * dt;
    b.onGround = false;
    this.query(b.x - r, b.z - r, b.x + r, b.z + r, this.tmp);
    const t = this.tmp;
    for (let i = 0; i < t.length; i++) {
      const o = t[i];
      if (b.x + r <= o.x0 + 0.002 || b.x - r >= o.x1 - 0.002 || b.z + r <= o.z0 + 0.002 || b.z - r >= o.z1 - 0.002) continue;
      if (b.vy <= 0) {
        if (py >= o.y1 - 0.03 && ny < o.y1) {
          ny = o.y1;
          b.vy = 0;
          b.onGround = true;
        }
      } else if (py + h <= o.y0 + 0.03 && ny + h > o.y0) {
        ny = o.y0 - h;
        b.vy = 0;
      }
    }
    if (ny <= 0) {
      ny = 0;
      if (b.vy < 0) b.vy = 0;
      b.onGround = true;
    }
    b.y = ny;
  }

  private resolveH(b: Body, axis: number, wasGround: boolean) {
    const r = b.r,
      h = b.h;
    for (let pass = 0; pass < 2; pass++) {
      this.query(b.x - r, b.z - r, b.x + r, b.z + r, this.tmp);
      const t = this.tmp;
      let moved = false;
      for (let i = 0; i < t.length; i++) {
        const o = t[i];
        if (b.x + r <= o.x0 || b.x - r >= o.x1 || b.z + r <= o.z0 || b.z - r >= o.z1) continue;
        if (b.y >= o.y1 - 0.001 || b.y + h <= o.y0 + 0.001) continue;
        if (wasGround && o.y1 - b.y <= PLAYER.step && b.vy <= 0.5) {
          b.y = o.y1;
          moved = true;
          continue;
        }
        if (axis === 0) {
          const a = b.x + r - o.x0,
            c = o.x1 - (b.x - r);
          if (a < c) b.x = o.x0 - r;
          else b.x = o.x1 + r;
          b.vx = 0;
        } else {
          const a = b.z + r - o.z0,
            c = o.z1 - (b.z - r);
          if (a < c) b.z = o.z0 - r;
          else b.z = o.z1 + r;
          b.vz = 0;
        }
        moved = true;
      }
      if (!moved) break;
    }
  }

  /** true when a body of height h fits at this location */
  fits(x: number, y: number, z: number, r: number, h: number) {
    this.query(x - r, z - r, x + r, z + r, this.tmp);
    for (const o of this.tmp) {
      if (x + r <= o.x0 || x - r >= o.x1 || z + r <= o.z0 || z - r >= o.z1) continue;
      if (y >= o.y1 - 0.001 || y + h <= o.y0 + 0.001) continue;
      return false;
    }
    return true;
  }

  /** nearest box intersection along a normalized ray */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, out: RayHit): boolean {
    let best = maxT;
    let found = false;
    const ix = dx !== 0 ? 1 / dx : 1e30,
      iy = dy !== 0 ? 1 / dy : 1e30,
      iz = dz !== 0 ? 1 / dz : 1e30;
    const ex = ox + dx * maxT,
      ez = oz + dz * maxT;
    const minX = Math.min(ox, ex),
      maxX = Math.max(ox, ex),
      minZ = Math.min(oz, ez),
      maxZ = Math.max(oz, ez);
    const bs = this.boxes;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (b.x1 < minX || b.x0 > maxX || b.z1 < minZ || b.z0 > maxZ) continue;
      let t1 = (b.x0 - ox) * ix,
        t2 = (b.x1 - ox) * ix;
      let tn = Math.min(t1, t2),
        tf = Math.max(t1, t2);
      let ax = 0,
        sg = t1 < t2 ? -1 : 1;
      t1 = (b.y0 - oy) * iy;
      t2 = (b.y1 - oy) * iy;
      let a = Math.min(t1, t2);
      let f = Math.max(t1, t2);
      if (a > tn) {
        tn = a;
        ax = 1;
        sg = t1 < t2 ? -1 : 1;
      }
      if (f < tf) tf = f;
      t1 = (b.z0 - oz) * iz;
      t2 = (b.z1 - oz) * iz;
      a = Math.min(t1, t2);
      f = Math.max(t1, t2);
      if (a > tn) {
        tn = a;
        ax = 2;
        sg = t1 < t2 ? -1 : 1;
      }
      if (f < tf) tf = f;
      if (tn > tf || tf < 0 || tn >= best) continue;
      if (tn < 0) continue; // origin inside
      best = tn;
      found = true;
      out.nx = ax === 0 ? sg : 0;
      out.ny = ax === 1 ? sg : 0;
      out.nz = ax === 2 ? sg : 0;
    }
    if (dy < 0) {
      const tg = -oy / dy;
      if (tg > 0 && tg < best) {
        best = tg;
        found = true;
        out.nx = 0;
        out.ny = 1;
        out.nz = 0;
      }
    }
    out.t = best;
    return found;
  }

  lineClear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01) return true;
    return !this.raycast(ax, ay, az, dx / len, dy / len, dz / len, len - 0.05, this.rh);
  }
  private rh: RayHit = { t: 0, nx: 0, ny: 0, nz: 0 };

  // ---------------- NAVIGATION ----------------
  private supportHeight(x: number, z: number, y: number, r: number): number {
    // highest surface under footprint that is reachable by stepping from y
    let s = 0;
    this.query(x - r, z - r, x + r, z + r, this.tmp);
    for (const o of this.tmp) {
      if (x + r <= o.x0 || x - r >= o.x1 || z + r <= o.z0 || z - r >= o.z1) continue;
      if (o.y1 <= y + PLAYER.step && o.y1 > s) s = o.y1;
    }
    return s;
  }

  private canWalk(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(d / 0.3);
    let cy = ay;
    const r = 0.3;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const x = ax + (bx - ax) * f,
        z = az + (bz - az) * f;
      const s = this.supportHeight(x, z, cy, r);
      if (cy - s > 0.62) return false;
      cy = s;
      if (!this.fits(x, cy + 0.02, z, r, PLAYER.height - 0.1)) return false;
    }
    return Math.abs(cy - by) < 0.3;
  }

  buildNav(spawns: number[][]) {
    const step = this.navStep;
    const n = Math.floor((this.half - 1.5) / step);
    this.nav = [];
    this.navGrid.clear();
    const r = 0.32;
    for (let gz = -n; gz <= n; gz++)
      for (let gx = -n; gx <= n; gx++) {
        const x = gx * step,
          z = gz * step;
        this.query(x - r, z - r, x + r, z + r, this.tmp);
        const ys = [0];
        for (const o of this.tmp) {
          if (x + r <= o.x0 || x - r >= o.x1 || z + r <= o.z0 || z - r >= o.z1) continue;
          if (!ys.some((v) => Math.abs(v - o.y1) < 0.1)) ys.push(o.y1);
        }
        const ids: number[] = [];
        for (const y of ys) {
          if (this.fits(x, y + 0.02, z, r + 0.05, PLAYER.height - 0.05)) {
            ids.push(this.nav.length);
            this.nav.push({ x, y, z, links: [] });
          }
        }
        if (ids.length) this.navGrid.set((gz + n) * 1000 + (gx + n), ids);
      }
    const dirs = [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ];
    for (let gz = -n; gz <= n; gz++)
      for (let gx = -n; gx <= n; gx++) {
        const a = this.navGrid.get((gz + n) * 1000 + (gx + n));
        if (!a) continue;
        for (const [dx, dz] of dirs) {
          const bgx = gx + dx,
            bgz = gz + dz;
          if (bgx > n || bgz > n || bgz < -n) continue;
          const bl = this.navGrid.get((bgz + n) * 1000 + (bgx + n));
          if (!bl) continue;
          for (const ia of a)
            for (const ib of bl) {
              const A = this.nav[ia],
                B = this.nav[ib];
              if (Math.abs(A.y - B.y) > 1.3) continue;
              if (this.canWalk(A.x, A.y, A.z, B.x, B.y, B.z) && this.canWalk(B.x, B.y, B.z, A.x, A.y, A.z)) {
                A.links.push(ib);
                B.links.push(ia);
              }
            }
        }
      }
    // reachable set from spawn points
    const seen = new Uint8Array(this.nav.length);
    const stack: number[] = [];
    for (const s of spawns) {
      const id = this.nearestNode(s[0], s[1], s[2]);
      if (id >= 0 && !seen[id]) {
        seen[id] = 1;
        stack.push(id);
      }
    }
    while (stack.length) {
      const c = stack.pop()!;
      for (const l of this.nav[c].links)
        if (!seen[l]) {
          seen[l] = 1;
          stack.push(l);
        }
    }
    this.reachable = [];
    for (let i = 0; i < seen.length; i++) if (seen[i]) this.reachable.push(i);
  }

  nearestNode(x: number, y: number, z: number): number {
    const step = this.navStep;
    const n = Math.floor((this.half - 1.5) / step);
    const gx0 = Math.round(x / step),
      gz0 = Math.round(z / step);
    let best = -1,
      bd = 1e9;
    for (let rad = 0; rad <= 3 && (best < 0 || rad <= 1); rad++) {
      for (let gz = gz0 - rad; gz <= gz0 + rad; gz++)
        for (let gx = gx0 - rad; gx <= gx0 + rad; gx++) {
          if (gx < -n || gx > n || gz < -n || gz > n) continue;
          const ids = this.navGrid.get((gz + n) * 1000 + (gx + n));
          if (!ids) continue;
          for (const id of ids) {
            const nd = this.nav[id];
            const dy = Math.abs(nd.y - y);
            if (dy > 1.6) continue;
            const d = (nd.x - x) ** 2 + (nd.z - z) ** 2 + dy * dy * 4;
            if (d < bd) {
              bd = d;
              best = id;
            }
          }
        }
    }
    return best;
  }

  /** A* on nav graph. returns node ids from start to goal */
  findPath(from: number, to: number): number[] {
    if (from < 0 || to < 0) return [];
    if (from === to) return [from];
    const N = this.nav.length;
    const g = new Float32Array(N).fill(1e9);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const heap: [number, number][] = [];
    const push = (f: number, id: number) => {
      heap.push([f, id]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1,
            r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const T = this.nav[to];
    g[from] = 0;
    push(0, from);
    let iter = 0;
    while (heap.length && iter++ < 6000) {
      const [, c] = pop();
      if (closed[c]) continue;
      closed[c] = 1;
      if (c === to) break;
      const C = this.nav[c];
      for (const l of C.links) {
        if (closed[l]) continue;
        const L = this.nav[l];
        const ng = g[c] + Math.hypot(L.x - C.x, L.z - C.z) + Math.abs(L.y - C.y) * 0.5;
        if (ng < g[l]) {
          g[l] = ng;
          came[l] = c;
          push(ng + Math.hypot(T.x - L.x, T.z - L.z), l);
        }
      }
    }
    if (came[to] < 0) return [];
    const path: number[] = [];
    for (let c = to; c >= 0; c = came[c]) {
      path.push(c);
      if (c === from) break;
    }
    return path.reverse();
  }
}

// ray vs AABB helper used for players. returns t or -1
export function rayAABB(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
): number {
  const ix = dx !== 0 ? 1 / dx : 1e30,
    iy = dy !== 0 ? 1 / dy : 1e30,
    iz = dz !== 0 ? 1 / dz : 1e30;
  let t1 = (x0 - ox) * ix,
    t2 = (x1 - ox) * ix;
  let tn = Math.min(t1, t2),
    tf = Math.max(t1, t2);
  t1 = (y0 - oy) * iy;
  t2 = (y1 - oy) * iy;
  tn = Math.max(tn, Math.min(t1, t2));
  tf = Math.min(tf, Math.max(t1, t2));
  t1 = (z0 - oz) * iz;
  t2 = (z1 - oz) * iz;
  tn = Math.max(tn, Math.min(t1, t2));
  tf = Math.min(tf, Math.max(t1, t2));
  if (tn > tf || tf < 0) return -1;
  return tn < 0 ? 0 : tn;
}
