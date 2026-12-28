// Bot AI: nav-graph pathing, target acquisition with reaction time, strafing and imperfect aim.
import type { Game, Player } from './engine';
import { WEAPONS } from './config';

export interface BotBrain {
  path: number[];
  pi: number;
  repathAt: number;
  target: Player | null;
  visible: boolean;
  seenAt: number;
  lastPos: [number, number, number] | null;
  reactUntil: number;
  burstEnd: number;
  pauseEnd: number;
  strafe: number;
  strafeUntil: number;
  thinkAt: number;
  stuckT: number;
  lx: number;
  lz: number;
  checkAt: number;
  hurtBy: Player | null;
  diff: number;
  goalWait: number;
}

const SKILL = [
  { react: 0.8, turn: 3.0, err: 0.08, burst: [0.25, 0.55], pause: [0.7, 1.3], sight: 38, speed: 4.1 },
  { react: 0.48, turn: 5.2, err: 0.048, burst: [0.5, 1.0], pause: [0.35, 0.85], sight: 50, speed: 4.7 },
  { react: 0.24, turn: 8.5, err: 0.027, burst: [0.8, 1.6], pause: [0.15, 0.5], sight: 65, speed: 5.3 },
];

const PREF: Record<string, number> = { SMG: 10, Shotgun: 6, 'Assault Rifle': 18, LMG: 20, Marksman: 32, Sniper: 44, Pistol: 12, 'Machine Pistol': 9 };

export function newBrain(diff: number): BotBrain {
  return {
    path: [], pi: 0, repathAt: 0, target: null, visible: false, seenAt: -99, lastPos: null, reactUntil: 0,
    burstEnd: 0, pauseEnd: 0, strafe: 1, strafeUntil: 0, thinkAt: Math.random() * 0.3, stuckT: 0, lx: 0, lz: 0,
    checkAt: 0, hurtBy: null, diff: Math.max(0, Math.min(2, diff)), goalWait: 0,
  };
}

const TWO_PI = Math.PI * 2;
function angDiff(a: number, b: number) {
  let d = (b - a) % TWO_PI;
  if (d > Math.PI) d -= TWO_PI;
  else if (d < -Math.PI) d += TWO_PI;
  return d;
}
const rnd = (r: number[]) => r[0] + Math.random() * (r[1] - r[0]);

function think(g: Game, p: Player, b: BotBrain) {
  const D = SKILL[b.diff];
  const now = g.t;
  const ey = p.y + 1.55;
  let best: Player | null = null,
    bd = 1e9;
  for (const q of g.players) {
    if (!q.alive || q.team === p.team || now < q.protectUntil) continue;
    const dx = q.x - p.x,
      dz = q.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > D.sight) continue;
    const ang = Math.abs(angDiff(p.yaw, Math.atan2(-dx, -dz)));
    const heard = now - q.lastShotAt < 1.2 && d < 40;
    if (ang > 1.15 && d > 7 && !heard) continue;
    if (!g.world.lineClear(p.x, ey, p.z, q.x, q.y + 1.2, q.z)) continue;
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  if (best) {
    if (b.target !== best) {
      b.target = best;
      b.reactUntil = now + D.react * (0.7 + Math.random() * 0.6);
    }
    b.visible = true;
    b.seenAt = now;
    b.lastPos = [best.x, best.y, best.z];
  } else {
    b.visible = false;
    if (b.hurtBy && b.hurtBy.alive && now - p.lastDmg < 1.2 && b.hurtBy.team !== p.team) {
      b.lastPos = [b.hurtBy.x, b.hurtBy.y, b.hurtBy.z];
      b.seenAt = now - 1;
      b.target = b.hurtBy;
      b.reactUntil = now + D.react;
    }
  }

  // goal selection
  const w = WEAPONS[p.weps[p.cur].id];
  const pref = PREF[w.cls] ?? 16;
  let goal: [number, number, number] | null = null;
  if (b.visible && b.target) {
    const d = Math.hypot(b.target.x - p.x, b.target.z - p.z);
    if (d > pref * 1.4 && b.path.length - b.pi < 2) goal = [b.target.x, b.target.y, b.target.z];
  } else if (b.lastPos && now - b.seenAt < 5) {
    goal = b.lastPos;
  } else if (b.path.length === 0 || b.pi >= b.path.length) {
    b.target = null;
    const nav = g.world.reachable;
    if (Math.random() < 0.6) {
      const foes = g.players.filter((q) => q.alive && q.team !== p.team);
      if (foes.length) {
        const f = foes[Math.floor(Math.random() * foes.length)];
        goal = [f.x + (Math.random() - 0.5) * 10, f.y, f.z + (Math.random() - 0.5) * 10];
      }
    }
    if (!goal && nav.length) {
      const n = g.world.nav[nav[Math.floor(Math.random() * nav.length)]];
      goal = [n.x, n.y, n.z];
    }
  }
  if (goal && now >= b.repathAt) {
    const s = g.world.nearestNode(p.x, p.y, p.z);
    const e = g.world.nearestNode(goal[0], goal[1], goal[2]);
    b.path = g.world.findPath(s, e);
    b.pi = b.path.length > 1 ? 1 : 0;
    b.repathAt = now + (b.visible ? 1.4 : 2.2);
  }
}

export function botThink(g: Game, p: Player, dt: number) {
  const b = p.brain!;
  const D = SKILL[b.diff];
  const now = g.t;
  if (p.reloadEnd > 0 && now >= p.reloadEnd) g.finishReload(p);
  if (now >= b.thinkAt) {
    b.thinkAt = now + 0.12 + Math.random() * 0.08;
    think(g, p, b);
  }
  const ws = p.weps[p.cur];
  const w = WEAPONS[ws.id];
  const pref = PREF[w.cls] ?? 16;
  let wx = 0,
    wz = 0,
    speed = D.speed;
  let lookYaw = p.yaw,
    lookPitch = 0;
  let aiming = false;
  let dist = 99;

  if (b.visible && b.target && b.target.alive) {
    const q = b.target;
    const dx = q.x - p.x,
      dz = q.z - p.z;
    dist = Math.hypot(dx, dz) || 0.01;
    const tx = dx / dist,
      tz = dz / dist;
    if (now > b.strafeUntil) {
      b.strafe = Math.random() < 0.18 ? 0 : Math.random() < 0.5 ? -1 : 1;
      b.strafeUntil = now + 0.6 + Math.random() * 1.4;
    }
    const fwd = dist > pref ? 1 : dist < pref * 0.45 ? -0.7 : 0;
    wx = tx * fwd - tz * b.strafe * 0.85;
    wz = tz * fwd + tx * b.strafe * 0.85;
    speed = D.speed * 0.85;
    const top = q.crouch ? 0.8 : 1.25;
    const ay = q.y + top - (p.y + 1.55);
    lookYaw = Math.atan2(-dx, -dz);
    lookPitch = Math.atan2(ay, dist);
    aiming = true;
    p.ads = dist > 14 && w.zoom > 1.3;
  } else {
    p.ads = false;
    // follow path
    if (b.path.length && b.pi < b.path.length) {
      const n = g.world.nav[b.path[b.pi]];
      const dx = n.x - p.x,
        dz = n.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.9) b.pi++;
      else {
        wx = dx / d;
        wz = dz / d;
        lookYaw = Math.atan2(-dx, -dz);
      }
    } else if (b.lastPos && now - b.seenAt < 5) {
      // lost the path: look toward last known position
      lookYaw = Math.atan2(-(b.lastPos[0] - p.x), -(b.lastPos[2] - p.z));
    }
    if (ws.ammo < w.mag * 0.4 && p.reloadEnd === 0) g.beginReload(p);
  }

  // turning
  const turn = D.turn * dt;
  p.yaw += Math.max(-turn, Math.min(turn, angDiff(p.yaw, lookYaw)));
  p.pitch += Math.max(-turn, Math.min(turn, lookPitch - p.pitch));

  // movement
  const k = Math.min(1, 12 * dt);
  p.vx += (wx * speed - p.vx) * k;
  p.vz += (wz * speed - p.vz) * k;
  g.world.moveBody(p, dt);

  // stuck detection
  if (now >= b.checkAt) {
    b.checkAt = now + 0.5;
    const moved = Math.hypot(p.x - b.lx, p.z - b.lz);
    b.lx = p.x;
    b.lz = p.z;
    if ((wx !== 0 || wz !== 0) && moved < 0.25 && speed > 1) {
      b.stuckT++;
      if (p.onGround) p.vy = 7.6;
      b.strafe = -b.strafe || 1;
      if (b.stuckT >= 2) {
        b.path = [];
        b.repathAt = 0;
        b.stuckT = 0;
      }
    } else b.stuckT = 0;
  }

  // shooting
  if (aiming && b.target && now >= b.reactUntil && p.reloadEnd === 0 && now >= p.nextFire) {
    if (ws.ammo <= 0) {
      g.beginReload(p);
      return;
    }
    if (now >= b.pauseEnd && now >= b.burstEnd) {
      b.burstEnd = now + rnd(D.burst);
      b.pauseEnd = b.burstEnd + rnd(D.pause);
    }
    if (now < b.burstEnd) {
      const aimErr = Math.abs(angDiff(p.yaw, lookYaw));
      if (aimErr < 0.1 + 0.8 / Math.max(6, dist)) {
        const e = D.err * (0.6 + dist / 30);
        g.shoot(p, p.yaw + (Math.random() - 0.5) * 2 * e, p.pitch + (Math.random() - 0.5) * 2 * e, p.ads ? 1 : 1.2, 1);
        if (!w.auto) b.burstEnd = now; // one shot per trigger pull on semi-autos
      }
    }
  }
}
