// Strikeline Arena – game engine (rendering, simulation, match logic, netcode)
import * as THREE from 'three';
import {
  PLAYER, WEAPONS, TEAM_HEX, QUALITY_SCALE,
  type MatchConfig, type Settings, type RosterEntry, type Team,
} from './config';
import { World, rayAABB, type Body, type RayHit } from './world';
import { getMap, type MapDef } from './maps';
import { buildMapMesh, buildSky, buildGun, CharModel, Tracers, Particles, sharedBox, sharedMats } from './models';
import { sfx } from './audio';
import { input } from './input';
import type { Net, Msg } from './net';
import { botThink, newBrain, type BotBrain } from './bots';

export interface WState {
  id: number;
  ammo: number;
  reserve: number;
}

export interface Player extends Body {
  id: number;
  name: string;
  team: Team;
  kind: 'local' | 'bot' | 'remote';
  yaw: number;
  pitch: number;
  crouch: boolean;
  ads: boolean;
  hp: number;
  alive: boolean;
  respawnAt: number;
  protectUntil: number;
  lastDmg: number;
  life: number;
  weps: WState[];
  cur: number;
  reloadEnd: number;
  nextFire: number;
  bloom: number;
  grenades: number;
  kills: number;
  deaths: number;
  loadout: [number, number];
  model: CharModel;
  tx: number;
  ty: number;
  tz: number;
  tyaw: number;
  tpitch: number;
  speed: number;
  brain: BotBrain | null;
  lastShotAt: number;
  stepAcc: number;
  eyeH: number;
  ready: boolean;
}

export interface BoardRow {
  id: number;
  name: string;
  team: number;
  kills: number;
  deaths: number;
  me: boolean;
  bot: boolean;
}

export interface HudState {
  hp: number;
  alive: boolean;
  deploying: boolean;
  respawnIn: number;
  protect: boolean;
  wname: string;
  wcls: string;
  ammo: number;
  reserve: number;
  reloading: number;
  cur: number;
  gunIds: [number, number];
  grenades: number;
  scores: [number, number];
  timeLeft: number;
  killLimit: number;
  st: number;
  countdown: number;
  team: number;
  kills: number;
  deaths: number;
  ads: boolean;
  scoped: boolean;
  spread: number;
  fps: number;
  ping: number;
  scale: number;
  board: BoardRow[] | null;
  killer: string;
  sprint: boolean;
  lowHp: boolean;
  gyro: boolean;
}

export interface KillEntry {
  killer: string;
  victim: string;
  kteam: number;
  vteam: number;
  weapon: string;
  head: boolean;
  me: boolean; // involves me
}

export interface MatchResult {
  scores: [number, number];
  winner: number; // 0,1 or -1 draw
  board: BoardRow[];
  myTeam: number;
}

export interface GameEvents {
  onHud: (h: HudState) => void;
  onKill: (k: KillEntry) => void;
  onBanner: (title: string, sub?: string) => void;
  onHit: (head: boolean, kill: boolean) => void;
  onDamage: (angle: number) => void;
  onEnd: (r: MatchResult) => void;
  onNetLost: (reason: string) => void;
}

export interface GameOpts {
  canvas: HTMLCanvasElement;
  minimap: HTMLCanvasElement | null;
  settings: Settings;
  cfg: MatchConfig;
  roster: RosterEntry[];
  myId: number;
  role: 'solo' | 'host' | 'client';
  net: Net | null;
  events: GameEvents;
}

interface Grenade {
  b: Body;
  vx: number;
  fuse: number;
  owner: number;
  auth: boolean;
  mesh: THREE.Mesh;
}

interface Trace {
  t: number;
  kind: 0 | 1 | 2; // none, world, player
  target: Player | null;
  head: boolean;
  nx: number;
  ny: number;
  nz: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const TWO_PI = Math.PI * 2;
const angDiff = (a: number, b: number) => {
  let d = (b - a) % TWO_PI;
  if (d > Math.PI) d -= TWO_PI;
  else if (d < -Math.PI) d += TWO_PI;
  return d;
};

const BOT_WEAPONS = [0, 0, 1, 1, 2, 4, 5];
const DIFF_DMG = [0.7, 0.85, 1.0];

export class Game {
  o: GameOpts;
  settings: Settings;
  cfg: MatchConfig;
  role: 'solo' | 'host' | 'client';
  net: Net | null;
  ev: GameEvents;

  def: MapDef;
  world: World;
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  vmScene = new THREE.Scene();
  vmCam: THREE.PerspectiveCamera;
  vm = new THREE.Group();
  vmHolder = new THREE.Group();
  vmGun: THREE.Group | null = null;
  vmGunId = -1;
  vmFlash: THREE.Mesh;
  tracers: Tracers;
  particles: Particles;
  grenadePool: THREE.Mesh[] = [];
  boomPool: { m: THREE.Mesh; t: number }[] = [];
  grenades: Grenade[] = [];

  players: Player[] = [];
  byId = new Map<number, Player>();
  me!: Player;

  t = 0; // game clock (s)
  scores: [number, number] = [0, 0];
  timeLeft = 0;
  st = 0; // 0 countdown, 1 playing, 2 ended
  countdown = 4.5;
  firstBlood = false;
  killer = '';
  paused = false;
  stopped = false;
  ended = false;

  // loop / perf
  raf = 0;
  lastFrame = 0;
  minInterval = 14;
  fpsEma = 60;
  frameMsEma = 16;
  scale = 1;
  maxScale = 1;
  lastScaleChange = 0;
  slowT = 0;
  fastT = 0;
  hudT = 0;
  mapT = 0;
  netT = 0;
  pingT = 0;
  ping = 0;
  shake = 0;
  recoilAccum = 0;
  fovCur = 80;
  eyeCur = PLAYER.eye;
  bobPhase = 0;
  vmKick = 0;
  vmAds = 0;
  flashT = 0;
  myLife = 0;
  lastKillT = -99;
  multi = 0;
  streak = 0;
  adsOn = false;
  mapCanvas: HTMLCanvasElement | null = null;
  private rh: RayHit = { t: 0, nx: 0, ny: 0, nz: 0 };
  private disposeFns: (() => void)[] = [];

  constructor(o: GameOpts) {
    this.o = o;
    this.settings = o.settings;
    this.cfg = o.cfg;
    this.role = o.role;
    this.net = o.net;
    this.ev = o.events;
    this.def = getMap(o.cfg.map);
    this.world = new World(this.def.specs, this.def.half);
    this.world.buildNav([...this.def.spawns[0], ...this.def.spawns[1]]);
    this.timeLeft = o.cfg.timeLimit;

    const canvas = o.canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'default' });
    this.renderer.autoClear = false;
    this.renderer.setClearColor(this.def.fog);
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 2, 0.06, 170);
    this.camera.rotation.order = 'YXZ';
    this.vmCam = new THREE.PerspectiveCamera(58, 2, 0.01, 5);

    // scene
    this.scene.fog = new THREE.Fog(this.def.fog, this.def.fogNear, this.def.fogFar);
    this.scene.add(new THREE.HemisphereLight(0xdfeaff, 0x8a7a60, 1.35));
    const sun = new THREE.DirectionalLight(this.def.sun, 1.5);
    sun.position.set(-30, 60, 25);
    this.scene.add(sun);
    const { mesh, ground } = buildMapMesh(this.def);
    this.scene.add(mesh, ground, buildSky(this.def));
    this.tracers = new Tracers(this.scene);
    this.particles = new Particles(this.scene);
    // grenade + explosion pools
    const gg = new THREE.SphereGeometry(0.11, 6, 5);
    const gm = new THREE.MeshLambertMaterial({ color: 0x3d5a2a });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(gg, gm);
      m.visible = false;
      this.scene.add(m);
      this.grenadePool.push(m);
    }
    const bg = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.visible = false;
      this.scene.add(m);
      this.boomPool.push({ m, t: 0 });
    }
    // viewmodel scene
    this.vmScene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.8));
    const vl = new THREE.DirectionalLight(0xffffff, 1.2);
    vl.position.set(0.5, 1, 0.8);
    this.vmScene.add(vl, this.vm);
    this.vm.add(this.vmHolder);
    const armMat = sharedMats.teamDark[0];
    const mk = (m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, rx = 0, ry = 0) => {
      const b = new THREE.Mesh(sharedBox, m);
      b.scale.set(sx, sy, sz);
      b.position.set(x, y, z);
      b.rotation.set(rx, ry, 0);
      this.vmHolder.add(b);
      return b;
    };
    mk(armMat, 0.085, 0.085, 0.42, 0.045, -0.12, 0.22, 0.45);
    mk(sharedMats.skin, 0.07, 0.07, 0.09, 0.01, -0.07, 0.02);
    mk(armMat, 0.085, 0.085, 0.4, -0.12, -0.1, -0.05, 0.1, 0.5);
    mk(sharedMats.skin, 0.07, 0.07, 0.09, -0.03, -0.06, -0.24);
    this.vmFlash = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), sharedMats.flash);
    this.vmFlash.visible = false;

    this.createPlayers(o.roster, o.myId);
    this.setLoadoutModels(this.me);

    // sizing
    this.maxScale = Math.min(QUALITY_SCALE[this.settings.quality] ?? 1, window.devicePixelRatio || 1);
    this.scale = this.maxScale;
    this.minInterval = 1000 / this.settings.fpsCap - 2;
    this.resize();
    const rs = () => this.resize();
    window.addEventListener('resize', rs);
    this.disposeFns.push(() => window.removeEventListener('resize', rs));
    const vis = () => {
      if (document.hidden) input.reset();
    };
    document.addEventListener('visibilitychange', vis);
    this.disposeFns.push(() => document.removeEventListener('visibilitychange', vis));

    this.buildMapCanvas();
    sfx.init();
    sfx.setVolume(this.settings.volume);

    // net
    if (this.net) {
      this.net.onMessage = (from, m) => (this.role === 'host' ? this.hostMsg(from, m) : this.clientMsg(m));
      this.net.onPeerClose = (p) => {
        if (this.role === 'host') this.convertToBot(p.id);
        else {
          this.ev.onNetLost('Host disconnected');
        }
      };
    }

    // initial spawn
    if (this.role !== 'client') {
      this.st = 0;
      for (const p of this.players) {
        if (p.kind === 'remote') continue; // spawned when the client reports ready
        this.respawn(p, true);
      }
    } else {
      this.me.alive = false;
      this.net?.sendHost({ t: 'ready', lo: this.settings.loadout, name: this.settings.name });
    }
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ------------------------------------------------------------------ setup
  private createPlayers(roster: RosterEntry[], myId: number) {
    for (const e of roster) {
      const isMe = e.id === myId;
      const kind: Player['kind'] = isMe ? 'local' : this.role === 'client' ? 'remote' : e.bot ? 'bot' : 'remote';
      const p: Player = {
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: PLAYER.radius, h: PLAYER.height, onGround: true,
        id: e.id, name: e.name, team: e.team, kind, yaw: 0, pitch: 0, crouch: false, ads: false,
        hp: PLAYER.maxHp, alive: false, respawnAt: 0, protectUntil: 0, lastDmg: -99, life: 0,
        weps: [], cur: 0, reloadEnd: 0, nextFire: 0, bloom: 0, grenades: PLAYER.grenades,
        kills: 0, deaths: 0, loadout: [0, 6], model: new CharModel(e.team),
        tx: 0, ty: 0, tz: 0, tyaw: 0, tpitch: 0, speed: 0, brain: kind === 'bot' ? newBrain(this.cfg.difficulty) : null,
        lastShotAt: -99, stepAcc: 0, eyeH: PLAYER.eye, ready: kind !== 'remote',
      };
      p.model.root.visible = false;
      this.scene.add(p.model.root);
      this.players.push(p);
      this.byId.set(p.id, p);
      if (isMe) {
        this.me = p;
        p.loadout = [...this.settings.loadout] as [number, number];
        p.model.root.visible = false;
      }
    }
    for (const p of this.players) if (p !== this.me && p.team === this.me.team) p.model.showTag(p.name);
    for (const p of this.players) {
      if (p.kind === 'bot') p.loadout = [BOT_WEAPONS[Math.floor(Math.random() * BOT_WEAPONS.length)], Math.random() < 0.5 ? 6 : 7];
      this.giveLoadout(p);
      p.model.setGun(p.weps[0].id);
    }
  }

  private giveLoadout(p: Player) {
    p.weps = p.loadout.map((id) => ({ id, ammo: WEAPONS[id].mag, reserve: WEAPONS[id].mag * WEAPONS[id].mags }));
    p.cur = 0;
    p.grenades = PLAYER.grenades;
    p.reloadEnd = 0;
    p.model.setGun(p.weps[0].id);
  }

  setLoadout(pri: number, sec: number) {
    this.settings.loadout = [pri, sec];
    this.me.loadout = [pri, sec];
    if (this.role === 'client') this.net?.sendHost({ t: 'lo', lo: [pri, sec] });
  }

  private setLoadoutModels(p: Player) {
    if (p === this.me) this.setVmGun(p.weps[p.cur].id);
  }

  private setVmGun(id: number) {
    if (this.vmGunId === id) return;
    this.vmGunId = id;
    if (this.vmGun) this.vmHolder.remove(this.vmGun);
    this.vmGun = buildGun(id);
    this.vmHolder.add(this.vmGun);
    this.vmFlash.position.set(0, 0, -(this.vmGun.userData.muzzle as number) - 0.08);
    this.vmGun.add(this.vmFlash);
  }

  private buildMapCanvas() {
    const S = 5;
    const size = this.def.half * 2 * S;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(10,18,30,0.78)';
    g.fillRect(0, 0, size, size);
    for (const b of this.world.boxes) {
      if (b.y1 < 0.9 || b.y0 > 2.4) continue;
      const hgt = Math.min(1, b.y1 / 5);
      const v = 90 + hgt * 110;
      g.fillStyle = `rgb(${v},${v + 8},${v + 18})`;
      g.fillRect((b.x0 + this.def.half) * S, (b.z0 + this.def.half) * S, (b.x1 - b.x0) * S, (b.z1 - b.z0) * S);
    }
    this.mapCanvas = c;
  }

  resize() {
    const c = this.o.canvas;
    const w = c.clientWidth || window.innerWidth,
      h = c.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vmCam.aspect = w / h;
    this.vmCam.updateProjectionMatrix();
  }

  setPaused(p: boolean) {
    this.paused = p && this.role === 'solo';
    if (p) input.reset();
  }

  setSettings(s: Settings) {
    this.settings = s;
    this.minInterval = 1000 / s.fpsCap - 2;
    this.maxScale = Math.min(QUALITY_SCALE[s.quality] ?? 1, window.devicePixelRatio || 1);
    this.scale = this.maxScale;
    this.resize();
    sfx.setVolume(s.volume);
  }

  dispose() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    this.disposeFns.forEach((f) => f());
    input.reset();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && m.geometry !== sharedBox) m.geometry.dispose?.();
    });
    this.renderer.dispose();
  }

  // ------------------------------------------------------------------ main loop
  private loop = (ts: number) => {
    if (this.stopped) return;
    this.raf = requestAnimationFrame(this.loop);
    const elapsed = ts - this.lastFrame;
    if (elapsed < this.minInterval) return;
    this.lastFrame = ts;
    const dt = Math.min(elapsed / 1000, 0.05);
    if (!this.paused) this.update(dt);
    this.render();
    this.perfMonitor(elapsed);
  };

  private perfMonitor(ms: number) {
    this.frameMsEma += (Math.min(ms, 100) - this.frameMsEma) * 0.05;
    this.fpsEma = 1000 / this.frameMsEma;
    if (!this.settings.dynRes) return;
    const target = 1000 / this.settings.fpsCap;
    const now = performance.now();
    if (this.frameMsEma > target * 1.3) {
      this.slowT += ms;
      this.fastT = 0;
    } else if (this.frameMsEma < target * 1.08) {
      this.fastT += ms;
      this.slowT = 0;
    } else {
      this.slowT = this.fastT = 0;
    }
    if (now - this.lastScaleChange < 2500) return;
    if (this.slowT > 1500 && this.scale > 0.5) {
      this.scale = Math.max(0.5, this.scale * 0.88);
      this.lastScaleChange = now;
      this.slowT = 0;
      this.resize();
    } else if (this.fastT > 6000 && this.scale < this.maxScale) {
      this.scale = Math.min(this.maxScale, this.scale * 1.1);
      this.lastScaleChange = now;
      this.fastT = 0;
      this.resize();
    }
  }

  private render() {
    const r = this.renderer;
    r.clear();
    r.render(this.scene, this.camera);
    if (this.me.alive && this.vm.visible) {
      r.clearDepth();
      r.render(this.vmScene, this.vmCam);
    }
  }

  // ------------------------------------------------------------------ update
  private update(dt: number) {
    this.t += dt;
    if (this.role !== 'client') this.hostTick(dt);
    else if (this.st === 0) this.countdown = Math.max(0, this.countdown - dt);
    else if (this.st === 1) this.timeLeft = Math.max(0, this.timeLeft - dt);

    this.updateLocal(dt);
    for (const p of this.players) {
      if (p === this.me) continue;
      if (p.kind === 'bot' && this.role !== 'client') this.updateBot(p, dt);
      else this.smoothRemote(p, dt);
      this.animate(p, dt);
    }
    this.updateGrenades(dt);
    this.tracers.update(dt);
    this.particles.update(dt);
    for (const b of this.boomPool)
      if (b.t > 0) {
        b.t -= dt;
        const k = 1 - b.t / 0.35;
        b.m.scale.setScalar(0.5 + k * 5);
        (b.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.6 * (1 - k));
        if (b.t <= 0) b.m.visible = false;
      }
    this.netTick(dt);

    this.hudT += dt;
    if (this.hudT > 0.1) {
      this.hudT = 0;
      this.emitHud();
    }
    this.mapT += dt;
    if (this.mapT > 0.12) {
      this.mapT = 0;
      this.drawMinimap();
    }
  }

  // ------------------------------------------------------------------ host tick (match flow, bots, respawn)
  private hostTick(dt: number) {
    if (this.st === 0) {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.st = 1;
        this.countdown = 0;
        this.ev.onBanner('FIGHT!', `First to ${this.cfg.killLimit} eliminations`);
      }
      return;
    }
    if (this.st !== 1) return;
    this.timeLeft -= dt;
    for (const p of this.players) {
      if (!p.alive) {
        if (p.respawnAt > 0 && this.t >= p.respawnAt && p.ready !== false) this.respawn(p, false);
      } else if (p.hp < PLAYER.maxHp && this.t - p.lastDmg > PLAYER.regenDelay) {
        p.hp = Math.min(PLAYER.maxHp, p.hp + PLAYER.regenRate * dt);
      }
    }
    if (this.scores[0] >= this.cfg.killLimit || this.scores[1] >= this.cfg.killLimit || this.timeLeft <= 0) this.endMatch();
  }

  private endMatch() {
    if (this.st === 2) return;
    this.st = 2;
    this.timeLeft = Math.max(0, this.timeLeft);
    const board = this.getBoard();
    this.net?.broadcast({ t: 'e', sc: this.scores, b: board.map((r) => [r.id, r.kills, r.deaths]) });
    this.finish();
  }

  private finish() {
    if (this.ended) return;
    this.ended = true;
    input.reset();
    const sc = this.scores;
    const winner = sc[0] === sc[1] ? -1 : sc[0] > sc[1] ? 0 : 1;
    setTimeout(() => this.ev.onEnd({ scores: [sc[0], sc[1]], winner, board: this.getBoard(), myTeam: this.me.team }), 1800);
  }

  private pickSpawn(p: Player): number[] {
    const list = this.def.spawns[p.team];
    let best = list[0],
      bs = -1e9;
    for (const s of list) {
      let minE = 99,
        minT = 99;
      for (const q of this.players) {
        if (q === p || !q.alive) continue;
        const d = Math.hypot(q.x - s[0], q.z - s[2]);
        if (q.team !== p.team) minE = Math.min(minE, d);
        else minT = Math.min(minT, d);
      }
      const score = Math.min(minE, 40) + Math.min(minT, 2.5) * 3 + Math.random() * 6;
      if (score > bs) {
        bs = score;
        best = s;
      }
    }
    return best;
  }

  private respawn(p: Player, first: boolean) {
    const s = this.pickSpawn(p);
    p.life++;
    p.alive = true;
    p.hp = PLAYER.maxHp;
    p.x = s[0];
    p.y = s[1];
    p.z = s[2];
    p.vx = p.vy = p.vz = 0;
    p.yaw = s[3];
    p.pitch = 0;
    p.tx = p.x;
    p.ty = p.y;
    p.tz = p.z;
    p.tyaw = p.yaw;
    p.protectUntil = this.t + PLAYER.protect + (first ? 3 : 0);
    p.lastDmg = -99;
    p.crouch = false;
    p.h = PLAYER.height;
    p.respawnAt = 0;
    if (p.kind === 'bot') p.loadout = [BOT_WEAPONS[Math.floor(Math.random() * BOT_WEAPONS.length)], Math.random() < 0.5 ? 6 : 7];
    this.giveLoadout(p);
    if (p.brain) {
      p.brain.path = [];
      p.brain.target = null;
    }
    p.model.root.visible = p !== this.me;
    p.model.root.position.set(p.x, p.y, p.z);
    if (p === this.me) {
      this.onLocalRespawn();
    } else if (p.kind === 'remote' && this.net) {
      this.net.sendTo(p.id, { t: 'r', pos: [r2(p.x), r2(p.y), r2(p.z)], yaw: r2(p.yaw), life: p.life, lo: p.loadout });
    }
  }

  private onLocalRespawn() {
    const me = this.me;
    this.killer = '';
    this.streak = 0;
    this.recoilAccum = 0;
    this.adsOn = false;
    this.eyeCur = PLAYER.eye;
    me.model.root.visible = false;
    this.setVmGun(me.weps[0].id);
    input.reset();
  }

  private convertToBot(peerId: number) {
    const p = this.byId.get(peerId);
    if (!p || p.kind !== 'remote') return;
    p.kind = 'bot';
    p.brain = newBrain(this.cfg.difficulty);
    p.loadout = [BOT_WEAPONS[Math.floor(Math.random() * BOT_WEAPONS.length)], 6];
    this.ev.onBanner(`${p.name} left`, 'A bot took their place');
    p.name = p.name + ' (BOT)';
    p.ready = true;
    if (!p.alive) p.respawnAt = this.t + 1;
  }

  // ------------------------------------------------------------------ bots
  private updateBot(p: Player, dt: number) {
    if (!p.alive) return; // death animation handled in animate()
    if (this.st === 1) botThink(this, p, dt);
    else {
      p.vx = p.vz = 0;
      this.world.moveBody(p, dt);
    }
  }

  // ------------------------------------------------------------------ remote smoothing / animation
  private smoothRemote(p: Player, dt: number) {
    if (p.kind === 'local') return;
    const k = 1 - Math.exp(-dt * 14);
    const ox = p.x,
      oz = p.z;
    p.x += (p.tx - p.x) * k;
    p.y += (p.ty - p.y) * k;
    p.z += (p.tz - p.z) * k;
    p.yaw += angDiff(p.yaw, p.tyaw) * k;
    p.pitch += (p.tpitch - p.pitch) * k;
    const sp = Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 0.001);
    p.speed += (sp - p.speed) * Math.min(1, dt * 8);
  }

  private animate(p: Player, dt: number) {
    if (p === this.me) return;
    const m = p.model;
    if (!p.alive) {
      m.update(dt, 0, false, false, 0, true);
      if (m.deadT >= 1 && this.t - p.respawnAt > -0.4) m.root.visible = this.t < p.respawnAt - 0.3;
      m.root.position.set(p.x, p.y, p.z);
      return;
    }
    if (p.kind === 'bot') {
      const sp = Math.hypot(p.vx, p.vz);
      p.speed += (sp - p.speed) * Math.min(1, dt * 10);
    }
    m.root.visible = true;
    m.root.position.set(p.x, p.y, p.z);
    m.root.rotation.y = p.yaw;
    m.update(dt, p.speed, p.crouch, true, p.pitch, p.onGround || Math.abs(p.ty - p.y) < 0.1);
    m.setGun(p.weps[p.cur]?.id ?? 0);
    // footsteps
    if (p.speed > 2 && !p.crouch) {
      p.stepAcc += p.speed * dt;
      if (p.stepAcc > 2.3) {
        p.stepAcc = 0;
        const d = Math.hypot(p.x - this.me.x, p.z - this.me.z);
        if (d < 18) sfx.step(1 - d / 18, this.pan(p.x, p.z));
      }
    }
  }

  private pan(x: number, z: number) {
    const me = this.me;
    const dx = x - me.x,
      dz = z - me.z;
    const rx = Math.cos(me.yaw),
      rz = -Math.sin(me.yaw);
    const d = Math.hypot(dx, dz) || 1;
    return (dx * rx + dz * rz) / d;
  }

  // ------------------------------------------------------------------ local player
  private updateLocal(dt: number) {
    const me = this.me;
    const s = this.settings;
    const w = WEAPONS[me.weps[me.cur]?.id ?? 0];
    const canAct = me.alive && this.st === 1;

    // ---- look
    const fovK = this.camera.fov / s.fov;
    let dyaw = 0,
      dpitch = 0;
    const lk = 0.0032 * (this.adsOn ? s.adsSens * Math.pow(fovK, 0.85) : s.sens);
    dyaw -= input.lookDX * lk;
    dpitch -= input.lookDY * lk;
    input.lookDX = input.lookDY = 0;
    const gOn = s.gyroMode === 'always' || (s.gyroMode === 'scope' && this.adsOn);
    if (gOn && me.alive) {
      const gk = 2.0 * (this.adsOn ? s.gyroAdsSens * fovK : s.gyroSens);
      dyaw += input.gyroYaw * gk * (s.gyroInvertX ? -1 : 1);
      dpitch += input.gyroPitch * gk * (s.gyroInvertY ? -1 : 1);
    }
    input.gyroYaw = input.gyroPitch = 0;
    if (me.alive && this.st !== 2 && !(this.st === 0)) {
      me.yaw += dyaw;
      me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch + dpitch));
    }
    // recoil recovery
    if (this.recoilAccum > 0) {
      const rec = this.recoilAccum * Math.min(1, dt * 3.2);
      this.recoilAccum -= rec;
      me.pitch -= rec * 0.5;
    }

    if (me.alive) {
      // ---- buttons
      if (input.adsToggleQ) {
        input.adsToggleQ = false;
        this.adsOn = !this.adsOn;
      }
      if (!s.adsToggle) this.adsOn = input.adsHeld;
      if (input.crouchQ) {
        input.crouchQ = false;
        if (me.crouch) {
          if (this.world.fits(me.x, me.y, me.z, me.r, PLAYER.height)) me.crouch = false;
        } else me.crouch = true;
      }
      me.h = me.crouch ? PLAYER.crouchHeight : PLAYER.height;
      if (input.switchQ) {
        input.switchQ = false;
        if (canAct) this.switchWeapon(me);
      }
      if (input.reloadQ) {
        input.reloadQ = false;
        if (canAct) this.startReload(me);
      }
      if (input.grenadeQ) {
        input.grenadeQ = false;
        if (canAct) this.throwGrenade(me);
      }

      // ---- movement
      let mx = input.moveX,
        my = input.moveY;
      const km = input.keyMove();
      if (km.x || km.y) {
        mx = km.x;
        my = km.y;
      }
      const mag = Math.min(1, Math.hypot(mx, my));
      if (!canAct) {
        mx = my = 0;
      }
      const sprint = (mag > 0.92 && my > 0.5 && !this.adsOn && !me.crouch) || (input.sprintKey && my > 0);
      let speed = me.crouch ? PLAYER.crouchSpeed : sprint ? PLAYER.sprint : PLAYER.walk;
      speed *= w.moveMul * (this.adsOn ? 0.62 : 1);
      const fx = -Math.sin(me.yaw),
        fz = -Math.cos(me.yaw);
      const rx = Math.cos(me.yaw),
        rz = -Math.sin(me.yaw);
      const l = Math.hypot(mx, my) || 1;
      const nm = Math.min(1, l);
      const dxm = ((rx * mx + fx * my) / l) * nm * speed;
      const dzm = ((rz * mx + fz * my) / l) * nm * speed;
      const acc = me.onGround ? 14 : 2.5;
      const kk = Math.min(1, acc * dt);
      me.vx += (dxm - me.vx) * kk;
      me.vz += (dzm - me.vz) * kk;
      if (input.jumpQ) {
        input.jumpQ = false;
        if (me.onGround && canAct) {
          me.vy = PLAYER.jump;
          me.onGround = false;
          if (me.crouch) me.crouch = false;
        }
      }
      this.world.moveBody(me, dt);
      me.speed = Math.hypot(me.vx, me.vz);
      this.bobPhase += dt * me.speed * 1.9;
      if (me.onGround && me.speed > 2.2 && !me.crouch) {
        me.stepAcc += me.speed * dt;
        if (me.stepAcc > 2.4) {
          me.stepAcc = 0;
          sfx.step(0.5, 0);
        }
      }
      // fall out of world safety
      if (me.y < -5) me.y = 0;

      // ---- weapon
      me.bloom = Math.max(0, me.bloom - dt * 1.6);
      const ws = me.weps[me.cur];
      if (me.reloadEnd > 0 && this.t >= me.reloadEnd) this.finishReload(me);
      if (canAct && input.firing && me.reloadEnd === 0 && this.t >= me.nextFire) {
        if (ws.ammo > 0) {
          this.localShoot(me, w);
          if (!w.auto) input.fireTouch = Math.min(input.fireTouch, 0), (input.fireKey = false);
        } else if (ws.reserve > 0) this.startReload(me);
        else if (!w.auto) {
          sfx.click();
        }
      }
      if (ws.ammo === 0 && ws.reserve > 0 && me.reloadEnd === 0 && canAct) this.startReload(me);
      me.ads = this.adsOn;
    } else {
      this.adsOn = false;
      me.speed = 0;
    }

    // ---- camera
    const targetEye = me.crouch ? PLAYER.crouchEye : PLAYER.eye;
    this.eyeCur += (targetEye - this.eyeCur) * Math.min(1, dt * 14);
    const bob = me.alive && me.onGround ? Math.sin(this.bobPhase) * 0.025 * Math.min(1, me.speed / 5) * (this.adsOn ? 0.3 : 1) : 0;
    let eyeY = me.y + this.eyeCur + bob;
    if (!me.alive) eyeY = me.y + 0.35;
    this.shake *= Math.exp(-dt * 7);
    const sh = this.shake;
    this.camera.position.set(me.x + (Math.random() - 0.5) * sh * 0.1, eyeY + (Math.random() - 0.5) * sh * 0.1, me.z);
    this.camera.rotation.set(me.pitch + (Math.random() - 0.5) * sh * 0.03, me.yaw, me.alive ? 0 : 0.6);
    // fov
    const scoped = this.adsOn && w.zoom > 2.4;
    const baseFov = s.fov;
    const targetFov = this.adsOn && me.alive ? (2 * Math.atan(Math.tan((baseFov * Math.PI) / 360) / w.zoom) * 180) / Math.PI : baseFov + (me.speed > 6 ? 4 : 0);
    this.fovCur += (targetFov - this.fovCur) * Math.min(1, dt * 14);
    if (Math.abs(this.camera.fov - this.fovCur) > 0.05) {
      this.camera.fov = this.fovCur;
      this.camera.updateProjectionMatrix();
    }
    // viewmodel
    this.vmAds += ((this.adsOn ? 1 : 0) - this.vmAds) * Math.min(1, dt * 14);
    this.vmKick *= Math.exp(-dt * 16);
    const a = this.vmAds;
    const bobx = Math.cos(this.bobPhase * 0.5) * 0.006 * Math.min(1, me.speed / 5) * (1 - a);
    const boby = Math.abs(Math.sin(this.bobPhase)) * 0.008 * Math.min(1, me.speed / 5) * (1 - a);
    const reloadK = me.reloadEnd > 0 ? Math.sin(Math.min(1, 1 - (me.reloadEnd - this.t) / (w.reload || 1)) * Math.PI) : 0;
    this.vmHolder.scale.setScalar(0.82);
    this.vmHolder.position.set(0.17 * (1 - a) + bobx, -0.17 + 0.06 * a + boby - reloadK * 0.12, -0.32 + 0.04 * a + this.vmKick * 0.9);
    this.vmHolder.rotation.set(this.vmKick * 1.6 + reloadK * 0.6, 0.04 * (1 - a), -reloadK * 0.5);
    this.vm.visible = me.alive && !scoped && a < 0.98 ? true : me.alive && !scoped;
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.vmFlash.visible = this.flashT > 0;
      this.vmFlash.rotation.z = Math.random() * 6;
    }
    this.scoped = scoped && me.alive && this.vmAds > 0.8;
  }
  scoped = false;

  // ------------------------------------------------------------------ weapons
  private switchWeapon(p: Player) {
    p.cur = 1 - p.cur;
    p.reloadEnd = 0;
    p.nextFire = this.t + 0.35;
    this.adsOn = false;
    if (p === this.me) this.setVmGun(p.weps[p.cur].id);
    sfx.click();
  }

  private startReload(p: Player) {
    const ws = p.weps[p.cur];
    const w = WEAPONS[ws.id];
    if (p.reloadEnd > 0 || ws.ammo >= w.mag || ws.reserve <= 0) return;
    p.reloadEnd = this.t + w.reload;
    if (p === this.me) {
      sfx.reload();
      this.adsOn = false;
    }
  }

  finishReload(p: Player) {
    const ws = p.weps[p.cur];
    const w = WEAPONS[ws.id];
    const need = w.mag - ws.ammo;
    const take = p.kind === 'bot' ? need : Math.min(need, ws.reserve);
    ws.ammo += take;
    if (p.kind !== 'bot') ws.reserve -= take;
    p.reloadEnd = 0;
  }

  beginReload(p: Player) {
    this.startReload(p);
  }

  private localShoot(me: Player, w: (typeof WEAPONS)[number]) {
    const moving = me.speed > 1.5;
    let mul = moving ? 1.6 : 1;
    if (!me.onGround) mul *= 2;
    if (me.crouch) mul *= 0.7;
    this.shoot(me, me.yaw, me.pitch, mul, 1);
    // recoil
    const k = this.adsOn ? 0.7 : 1;
    const kick = w.recoilP * k * (0.85 + Math.random() * 0.3);
    me.pitch += kick;
    this.recoilAccum += kick;
    me.yaw += (Math.random() - 0.5) * 2 * w.recoilY * k;
    this.vmKick = Math.min(0.06, this.vmKick + 0.035 + w.recoilP * 1.5);
    this.flashT = 0.045;
    this.vmFlash.visible = true;
    this.shake += w.recoilP * 25;
  }

  /** Fire the current weapon for any shooter. Handles spread, hit detection, FX, net relay. */
  shoot(p: Player, yaw: number, pitch: number, spreadMul: number, dmgMul: number) {
    const ws = p.weps[p.cur];
    const w = WEAPONS[ws.id];
    ws.ammo--;
    p.nextFire = this.t + 60 / w.rpm;
    p.lastShotAt = this.t;
    const eyeY = p.y + (p.crouch ? PLAYER.crouchEye : PLAYER.eye);
    const ox = p.x,
      oy = eyeY,
      oz = p.z;
    const sy = Math.sin(yaw),
      cy = Math.cos(yaw),
      sp = Math.sin(pitch),
      cp = Math.cos(pitch);
    const fx = -sy * cp,
      fy = sp,
      fz = -cy * cp;
    const rx = cy,
      rz = -sy;
    const ux = sy * sp,
      uy = cp,
      uz = cy * sp;
    const baseSpread = (p.ads ? w.ads : w.hip) * spreadMul + p.bloom * 0.012;
    p.bloom = Math.min(1.5, p.bloom + 0.12);
    const hits = new Map<Player, { dmg: number; head: boolean }>();
    let first: Trace | null = null;
    let fdx = 0,
      fdy = 0,
      fdz = 0;
    for (let i = 0; i < w.pellets; i++) {
      const ang = Math.random() * TWO_PI,
        rad = Math.sqrt(Math.random()) * baseSpread;
      const ca = Math.cos(ang) * rad,
        sa = Math.sin(ang) * rad;
      let dx = fx + rx * ca + ux * sa,
        dy = fy + uy * sa,
        dz = fz + rz * ca + uz * sa;
      const l = Math.hypot(dx, dy, dz);
      dx /= l;
      dy /= l;
      dz /= l;
      const tr = this.trace(p, ox, oy, oz, dx, dy, dz, w.range);
      if (i === 0) {
        first = tr;
        fdx = dx;
        fdy = dy;
        fdz = dz;
      }
      if (tr.kind === 2 && tr.target) {
        let d = w.dmg * dmgMul;
        if (tr.t > w.falloff) d *= Math.max(0.45, 1 - ((tr.t - w.falloff) / Math.max(1, w.range - w.falloff)) * 0.6);
        if (tr.head) d *= w.head;
        const h = hits.get(tr.target) || { dmg: 0, head: false };
        h.dmg += d;
        h.head = h.head || tr.head;
        hits.set(tr.target, h);
      }
      if (i < 3 || w.pellets === 1) this.fxShot(p, ox, oy, oz, dx, dy, dz, tr, i === 0);
    }
    for (const [target, h] of hits) this.dealDamage(p, target, h.dmg, h.head, w.id);
    if (p === this.me || (this.role === 'host' && p.kind === 'bot')) {
      const tr = first!;
      const ex = ox + fdx * tr.t,
        ey = oy + fdy * tr.t,
        ez = oz + fdz * tr.t;
      const msg: Msg = { t: 'f', id: p.id, w: w.id, o: [r2(ox), r2(oy), r2(oz)], e: [r2(ex), r2(ey), r2(ez)], k: tr.kind };
      if (this.role === 'host') this.net?.broadcast(msg, false);
      else if (this.role === 'client') this.net?.sendHost(msg, false);
    }
    // audio
    if (p === this.me) sfx.shot(w.sound, 0.9, 0);
    else {
      const d = Math.hypot(p.x - this.me.x, p.z - this.me.z);
      sfx.shot(w.sound, 1 / (1 + d * 0.09), this.pan(p.x, p.z));
    }
    p.model.flashT = 0.05;
    p.model.flash.visible = true;
  }

  private trace(shooter: Player, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, range: number): Trace {
    const res: Trace = { t: range, kind: 0, target: null, head: false, nx: 0, ny: 1, nz: 0 };
    if (this.world.raycast(ox, oy, oz, dx, dy, dz, range, this.rh)) {
      res.t = this.rh.t;
      res.kind = 1;
      res.nx = this.rh.nx;
      res.ny = this.rh.ny;
      res.nz = this.rh.nz;
    }
    for (const q of this.players) {
      if (q === shooter || !q.alive || q.team === shooter.team) continue;
      if (this.t < q.protectUntil) continue;
      const dxz = Math.hypot(q.x - ox, q.z - oz);
      if (dxz > res.t + 1) continue;
      const top = q.crouch ? PLAYER.crouchHeight : PLAYER.height;
      const R = 0.4;
      const th = rayAABB(ox, oy, oz, dx, dy, dz, q.x - 0.27, q.y + top - 0.36, q.z - 0.27, q.x + 0.27, q.y + top + 0.06, q.z + 0.27);
      if (th >= 0 && th < res.t) {
        res.t = th;
        res.kind = 2;
        res.target = q;
        res.head = true;
        res.nx = -dx;
        res.ny = -dy;
        res.nz = -dz;
        continue;
      }
      const tb = rayAABB(ox, oy, oz, dx, dy, dz, q.x - R, q.y, q.z - R, q.x + R, q.y + top - 0.36, q.z + R);
      if (tb >= 0 && tb < res.t) {
        res.t = tb;
        res.kind = 2;
        res.target = q;
        res.head = false;
        res.nx = -dx;
        res.ny = -dy;
        res.nz = -dz;
      }
    }
    return res;
  }

  private fxShot(p: Player, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, tr: Trace, main: boolean) {
    const ex = ox + dx * tr.t,
      ey = oy + dy * tr.t,
      ez = oz + dz * tr.t;
    if (main || tr.kind) {
      let sx: number, sy: number, sz: number;
      if (p === this.me) {
        const c = this.camera;
        const a = this.vmAds;
        const cy = Math.cos(c.rotation.y),
          sy_ = Math.sin(c.rotation.y);
        sx = ox + dx * 0.9 + cy * 0.14 * (1 - a);
        sy = oy + dy * 0.9 - 0.1 * (1 - a * 0.8);
        sz = oz + dz * 0.9 - sy_ * 0.14 * (1 - a);
      } else {
        sx = ox + dx * 0.8;
        sy = oy - 0.2 + dy * 0.8;
        sz = oz + dz * 0.8;
      }
      if (tr.t > 3) this.tracers.add(sx, sy, sz, ex, ey, ez);
    }
    this.impactFx(ex, ey, ez, tr);
  }

  private impactFx(x: number, y: number, z: number, tr: { kind: number; nx: number; ny: number; nz: number }) {
    if (tr.kind === 1) this.particles.burst(x + tr.nx * 0.03, y + tr.ny * 0.03, z + tr.nz * 0.03, tr.nx, tr.ny, tr.nz, 0xd8cdb4, 4, 2.4);
    else if (tr.kind === 2) this.particles.burst(x, y, z, tr.nx, tr.ny + 0.3, tr.nz, 0xc01818, 6, 2.6);
  }

  // ------------------------------------------------------------------ damage
  private dealDamage(att: Player, victim: Player, dmg: number, head: boolean, wid: number) {
    if (att === this.me) {
      this.ev.onHit(head, victim.hp - dmg <= 0 && this.role !== 'client');
      sfx.hit(head);
      if (this.settings.haptics) navigator.vibrate?.(head ? 18 : 8);
    }
    if (this.role === 'client') {
      if (att === this.me) this.net?.sendHost({ t: 'h', v: victim.id, d: Math.round(dmg), hd: head ? 1 : 0, w: wid });
      return;
    }
    const mul = att.kind === 'bot' ? DIFF_DMG[this.cfg.difficulty] : 1;
    this.applyDamage(att.id, victim.id, dmg * mul, head, wid);
  }

  private applyDamage(attId: number, vicId: number, dmg: number, head: boolean, wid: number) {
    const v = this.byId.get(vicId);
    const a = this.byId.get(attId);
    if (!v || !a || !v.alive || this.st !== 1) return;
    if (v.team === a.team && v !== a) return;
    if (this.t < v.protectUntil) return;
    v.hp -= dmg;
    v.lastDmg = this.t;
    if (v === this.me) this.localHurt(a.x, a.z);
    else if (v.kind === 'remote') this.net?.sendTo(v.id, { t: 'd', ax: r2(a.x), az: r2(a.z), hp: Math.round(Math.max(0, v.hp)) });
    if (v.kind === 'bot' && v.brain) v.brain.hurtBy = a;
    if (v.hp <= 0) this.kill(a, v, wid, head);
  }

  private localHurt(ax: number, az: number) {
    const me = this.me;
    const dx = ax - me.x,
      dz = az - me.z;
    const fx = -Math.sin(me.yaw),
      fz = -Math.cos(me.yaw),
      rx = Math.cos(me.yaw),
      rz = -Math.sin(me.yaw);
    this.ev.onDamage(Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz));
    this.shake += 4;
    sfx.hurt();
    if (this.settings.haptics) navigator.vibrate?.(25);
  }

  private kill(a: Player, v: Player, wid: number, head: boolean) {
    v.alive = false;
    v.hp = 0;
    v.deaths++;
    v.respawnAt = this.t + PLAYER.respawn;
    if (a !== v) {
      a.kills++;
      this.scores[a.team]++;
    } else this.scores[v.team] = Math.max(0, this.scores[v.team] - 1);
    this.net?.broadcast({ t: 'k', k: a.id, v: v.id, w: wid, h: head ? 1 : 0, life: v.life });
    this.onKillEvent(a, v, wid, head);
  }

  private onKillEvent(a: Player, v: Player, wid: number, head: boolean) {
    v.alive = false;
    v.model.deadT = 0;
    v.vx = v.vz = 0;
    const wn = wid === 99 ? 'Grenade' : WEAPONS[wid]?.name || 'Rifle';
    this.ev.onKill({
      killer: a.name, victim: v.name, kteam: a.team, vteam: v.team, weapon: wn, head,
      me: a === this.me || v === this.me,
    });
    this.particles.burst(v.x, v.y + 1, v.z, 0, 0.6, 0, 0xc01818, 10, 3);
    if (v === this.me) {
      this.killer = a.name;
      this.adsOn = false;
      input.reset();
      this.streak = 0;
      this.vm.visible = false;
      this.me.respawnAt = this.t + PLAYER.respawn;
      this.me.protectUntil = 0;
      if (this.settings.haptics) navigator.vibrate?.([60, 40, 60]);
    }
    if (a === this.me && v !== this.me) {
      sfx.kill();
      this.streak++;
      if (this.t - this.lastKillT < 4.5) this.multi++;
      else this.multi = 1;
      this.lastKillT = this.t;
      const mt = ['', '', 'DOUBLE KILL', 'TRIPLE KILL', 'QUAD KILL', 'RAMPAGE'];
      let title = head ? 'HEADSHOT' : `ELIMINATED ${v.name}`;
      let sub: string | undefined = head ? `Eliminated ${v.name}` : undefined;
      if (this.multi >= 2) {
        title = mt[Math.min(5, this.multi)];
        sub = `${v.name} down` + (head ? ' • headshot' : '');
      } else if (this.streak === 3) {
        title = 'KILLING SPREE';
        sub = '3 kill streak';
      } else if (this.streak === 5) {
        title = 'UNSTOPPABLE';
        sub = '5 kill streak';
      } else if (this.streak === 8) {
        title = 'LEGENDARY';
        sub = '8 kill streak';
      }
      this.ev.onHit(head, true);
      this.ev.onBanner(title, sub);
    }
    if (!this.firstBlood) {
      this.firstBlood = true;
      if (a !== this.me) this.ev.onBanner('FIRST BLOOD', `${a.name} drew first blood`);
    }
  }

  // ------------------------------------------------------------------ grenades
  private throwGrenade(p: Player) {
    if (p.grenades <= 0 || !p.alive) return;
    p.grenades--;
    const cp = Math.cos(p.pitch),
      sp = Math.sin(p.pitch);
    const dx = -Math.sin(p.yaw) * cp,
      dz = -Math.cos(p.yaw) * cp;
    const pos: [number, number, number] = [p.x + dx * 0.5, p.y + PLAYER.eye - 0.1, p.z + dz * 0.5];
    const vel: [number, number, number] = [dx * 14 + p.vx * 0.5, sp * 14 + 3.5, dz * 14 + p.vz * 0.5];
    this.spawnGrenade(p.id, pos, vel, true);
    const msg: Msg = { t: 'g', id: p.id, p: pos.map(r2), v: vel.map(r2) };
    if (this.role === 'host') this.net?.broadcast(msg);
    else if (this.role === 'client') this.net?.sendHost(msg);
  }

  private spawnGrenade(owner: number, pos: number[], vel: number[], auth: boolean) {
    const mesh = this.grenadePool.find((m) => !m.visible);
    if (!mesh) return;
    mesh.visible = true;
    const b: Body = { x: pos[0], y: pos[1], z: pos[2], vx: vel[0], vy: vel[1], vz: vel[2], r: 0.12, h: 0.24, onGround: false };
    this.grenades.push({ b, vx: 0, fuse: 2.3, owner, auth, mesh });
  }

  private updateGrenades(dt: number) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      const b = g.b;
      const pvx = b.vx,
        pvz = b.vz,
        pvy = b.vy;
      this.world.moveBody(b, dt);
      if (pvx !== 0 && b.vx === 0) b.vx = -pvx * 0.4;
      if (pvz !== 0 && b.vz === 0) b.vz = -pvz * 0.4;
      if (b.onGround) {
        if (pvy < -2) b.vy = -pvy * 0.35;
        b.vx *= 0.86;
        b.vz *= 0.86;
      }
      g.mesh.position.set(b.x, b.y + 0.12, b.z);
      g.fuse -= dt;
      if (g.fuse <= 0) {
        this.explode(g);
        g.mesh.visible = false;
        this.grenades.splice(i, 1);
      }
    }
  }

  private explode(g: Grenade) {
    const b = g.b;
    const slot = this.boomPool.find((x) => x.t <= 0);
    if (slot) {
      slot.t = 0.35;
      slot.m.visible = true;
      slot.m.position.set(b.x, b.y + 0.4, b.z);
    }
    this.particles.burst(b.x, b.y + 0.4, b.z, 0, 1, 0, 0xffa030, 24, 7);
    this.particles.burst(b.x, b.y + 0.4, b.z, 0, 0.5, 0, 0x777777, 14, 4);
    const d = Math.hypot(b.x - this.me.x, b.z - this.me.z);
    sfx.boom(1 / (1 + d * 0.08), this.pan(b.x, b.z));
    if (d < 25) this.shake += 8 / (1 + d * 0.3);
    if (!g.auth) return;
    const owner = this.byId.get(g.owner);
    if (!owner) return;
    for (const q of this.players) {
      if (!q.alive || q.team === owner.team) continue;
      const dist = Math.hypot(q.x - b.x, q.y + 0.9 - b.y, q.z - b.z);
      if (dist > 6.5) continue;
      if (!this.world.lineClear(b.x, b.y + 0.4, b.z, q.x, q.y + 0.9, q.z)) continue;
      const dmg = 120 * Math.pow(1 - dist / 6.5, 1.2);
      if (dmg > 3) this.dealDamage(owner, q, dmg, false, 99);
    }
  }

  // ------------------------------------------------------------------ networking
  private netTick(dt: number) {
    if (!this.net || this.net.peers.size === 0 && this.role === 'host') return;
    this.netT += dt;
    if (this.netT < 0.05) return;
    this.netT = 0;
    if (this.role === 'host') {
      const me = this.me;
      void me;
      const pl = this.players.map((p) => [
        p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.yaw), r2(p.pitch), Math.round(p.hp),
        (p.crouch ? 1 : 0) | (p.alive ? 2 : 0) | (p.ads ? 4 : 0) | (this.t < p.protectUntil ? 8 : 0),
        p.weps[p.cur]?.id ?? 0, p.kills, p.deaths, p.life,
      ]);
      this.net.broadcast({ t: 'n', st: this.st, tl: Math.round(this.timeLeft * 10) / 10, cd: Math.round(this.countdown * 10) / 10, sc: this.scores, pl }, false);
    } else if (this.role === 'client' && this.me.alive) {
      const me = this.me;
      this.net.sendHost(
        { t: 's', p: [r2(me.x), r2(me.y), r2(me.z), r2(me.yaw), r2(me.pitch), (me.crouch ? 1 : 0) | (this.adsOn ? 4 : 0), me.weps[me.cur]?.id ?? 0, this.myLife] },
        false,
      );
    }
    if (this.role === 'client') {
      this.pingT += 0.05;
      if (this.pingT > 2) {
        this.pingT = 0;
        this.net.sendHost({ t: 'p', ts: performance.now() });
      }
    }
  }

  private hostMsg(from: number, m: Msg) {
    const p = this.byId.get(from);
    if (!p) return;
    switch (m.t) {
      case 'ready':
        p.ready = true;
        p.loadout = (m.lo as [number, number]) || p.loadout;
        if (m.name) p.name = String(m.name);
        if (this.st !== 2) this.respawn(p, true);
        break;
      case 's': {
        const s = m.p as number[];
        if (!p.alive || s[7] !== p.life) break;
        p.tx = s[0];
        p.ty = s[1];
        p.tz = s[2];
        p.tyaw = s[3];
        p.tpitch = s[4];
        p.crouch = !!(s[5] & 1);
        p.ads = !!(s[5] & 4);
        if (p.weps[s[6] === p.weps[0]?.id ? 0 : 1]) p.cur = s[6] === p.weps[0].id ? 0 : 1;
        break;
      }
      case 'lo':
        p.loadout = m.lo as [number, number];
        break;
      case 'f':
        this.remoteFire(m);
        this.net?.broadcast(m, false, from);
        break;
      case 'g':
        this.spawnGrenade(from, m.p as number[], m.v as number[], false);
        this.net?.broadcast(m, true, from);
        break;
      case 'h': {
        if (this.st !== 1) break;
        const v = this.byId.get(m.v as number);
        if (!v || !p.alive) break;
        // sanity: shooter must be roughly able to reach the victim
        this.applyDamage(from, v.id, Math.min(250, Number(m.d)), !!m.hd, Number(m.w));
        break;
      }
      case 'p':
        this.net?.sendTo(from, { t: 'pp', ts: m.ts });
        break;
    }
  }

  private clientMsg(m: Msg) {
    switch (m.t) {
      case 'n':
        this.applySnapshot(m);
        break;
      case 'f':
        this.remoteFire(m);
        break;
      case 'g':
        this.spawnGrenade(m.id as number, m.p as number[], m.v as number[], false);
        break;
      case 'k': {
        const a = this.byId.get(m.k as number),
          v = this.byId.get(m.v as number);
        if (a && v) {
          v.life = Math.max(v.life, m.life as number);
          this.onKillEvent(a, v, m.w as number, !!m.h);
          if (v === this.me) {
            this.me.respawnAt = this.t + PLAYER.respawn;
          }
        }
        break;
      }
      case 'd':
        this.me.hp = m.hp as number;
        this.localHurt(m.ax as number, m.az as number);
        break;
      case 'r': {
        const me = this.me;
        const pos = m.pos as number[];
        me.x = pos[0];
        me.y = pos[1];
        me.z = pos[2];
        me.vx = me.vy = me.vz = 0;
        me.yaw = m.yaw as number;
        me.pitch = 0;
        me.life = m.life as number;
        this.myLife = me.life;
        me.alive = true;
        me.hp = PLAYER.maxHp;
        me.loadout = (m.lo as [number, number]) || me.loadout;
        me.protectUntil = this.t + PLAYER.protect;
        me.crouch = false;
        me.h = PLAYER.height;
        this.giveLoadout(me);
        this.onLocalRespawn();
        break;
      }
      case 'e': {
        const sc = m.sc as [number, number];
        this.scores = [sc[0], sc[1]];
        for (const r of m.b as number[][]) {
          const p = this.byId.get(r[0]);
          if (p) {
            p.kills = r[1];
            p.deaths = r[2];
          }
        }
        this.st = 2;
        this.finish();
        break;
      }
      case 'pp':
        this.ping = Math.round(performance.now() - (m.ts as number));
        break;
    }
  }

  private applySnapshot(m: Msg) {
    this.st = m.st as number;
    const tl = m.tl as number;
    if (Math.abs(tl - this.timeLeft) > 0.5 || this.st !== 1) this.timeLeft = tl;
    this.countdown = m.cd as number;
    const sc = m.sc as number[];
    this.scores = [sc[0], sc[1]];
    for (const e of m.pl as number[][]) {
      const p = this.byId.get(e[0]);
      if (!p) continue;
      const fl = e[7];
      p.kills = e[9];
      p.deaths = e[10];
      if (p === this.me) {
        if (p.alive && e[11] === p.life) p.hp = e[6];
        continue;
      }
      const life = e[11];
      const alive = !!(fl & 2);
      if (life > p.life) {
        p.life = life;
        if (alive && !p.alive) {
          p.alive = true;
          p.x = e[1];
          p.y = e[2];
          p.z = e[3];
          p.model.root.visible = true;
        }
      }
      if (life === p.life && !alive && p.alive) p.alive = false;
      p.hp = e[6];
      p.tx = e[1];
      p.ty = e[2];
      p.tz = e[3];
      p.tyaw = e[4];
      p.tpitch = e[5];
      p.crouch = !!(fl & 1);
      p.ads = !!(fl & 4);
      if (fl & 8) p.protectUntil = this.t + 0.3;
      if (!p.weps.length || p.weps[p.cur]?.id !== e[8]) {
        p.weps = [{ id: e[8], ammo: 30, reserve: 90 }, { id: 6, ammo: 12, reserve: 40 }];
        p.cur = 0;
      }
    }
  }

  private remoteFire(m: Msg) {
    const p = this.byId.get(m.id as number);
    if (!p || p === this.me) return;
    const o = m.o as number[],
      e = m.e as number[];
    const dx = e[0] - o[0],
      dy = e[1] - o[1],
      dz = e[2] - o[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    const wdef = WEAPONS[m.w as number] || WEAPONS[0];
    p.lastShotAt = this.t;
    p.model.flashT = 0.05;
    p.model.flash.visible = true;
    if (l > 3) this.tracers.add(o[0] + (dx / l) * 0.8, o[1] - 0.2 + (dy / l) * 0.8, o[2] + (dz / l) * 0.8, e[0], e[1], e[2]);
    this.impactFx(e[0], e[1], e[2], { kind: m.k as number, nx: -dx / l, ny: -dy / l, nz: -dz / l });
    const d = Math.hypot(p.x - this.me.x, p.z - this.me.z);
    sfx.shot(wdef.sound, 1 / (1 + d * 0.09), this.pan(p.x, p.z));
  }

  // ------------------------------------------------------------------ HUD
  getBoard(): BoardRow[] {
    return this.players
      .map((p) => ({ id: p.id, name: p.name, team: p.team, kills: p.kills, deaths: p.deaths, me: p === this.me, bot: p.kind === 'bot' }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  }

  private emitHud() {
    const me = this.me;
    const ws = me.weps[me.cur] || { id: 0, ammo: 0, reserve: 0 };
    const w = WEAPONS[ws.id];
    const rel = me.reloadEnd > 0 ? 1 - (me.reloadEnd - this.t) / w.reload : 0;
    const baseSpread = (this.adsOn ? w.ads : w.hip) * (me.speed > 1.5 ? 1.6 : 1) + me.bloom * 0.012;
    this.ev.onHud({
      hp: Math.max(0, Math.round(me.hp)),
      alive: me.alive,
      deploying: this.role === 'client' && !me.alive && me.life === 0,
      respawnIn: Math.max(0, me.respawnAt - this.t),
      protect: me.alive && this.t < me.protectUntil,
      wname: w.name,
      wcls: w.cls,
      ammo: ws.ammo,
      reserve: ws.reserve,
      reloading: rel,
      cur: me.cur,
      gunIds: [me.weps[0]?.id ?? 0, me.weps[1]?.id ?? 6],
      grenades: me.grenades,
      scores: [this.scores[0], this.scores[1]],
      timeLeft: Math.max(0, this.timeLeft),
      killLimit: this.cfg.killLimit,
      st: this.st,
      countdown: Math.max(0, this.countdown),
      team: me.team,
      kills: me.kills,
      deaths: me.deaths,
      ads: this.adsOn,
      scoped: this.scoped,
      spread: baseSpread,
      fps: Math.round(this.fpsEma),
      ping: this.ping,
      scale: Math.round(this.scale * 100) / 100,
      board: input.board || this.st === 2 ? this.getBoard() : null,
      killer: this.killer,
      sprint: me.speed > 6,
      lowHp: me.alive && me.hp < 30,
      gyro: this.settings.gyroMode !== 'off',
    });
  }

  private drawMinimap() {
    const cv = this.o.minimap;
    if (!cv || !this.mapCanvas) return;
    const g = cv.getContext('2d');
    if (!g) return;
    const W = cv.width,
      S = 5,
      view = 30; // metres radius
    const me = this.me;
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(W / 2, W / 2, W / 2 - 1, 0, TWO_PI);
    g.clip();
    g.fillStyle = 'rgba(8,14,24,0.85)';
    g.fillRect(0, 0, W, W);
    const ppm = W / 2 / view;
    g.translate(W / 2, W / 2);
    g.rotate(me.yaw);
    g.scale(ppm / S, ppm / S);
    g.drawImage(this.mapCanvas, -(me.x + this.def.half) * S, -(me.z + this.def.half) * S);
    g.scale(S / ppm, S / ppm);
    for (const p of this.players) {
      if (p === me || !p.alive) continue;
      const mate = p.team === me.team;
      if (!mate && this.t - p.lastShotAt > 1.6) continue;
      const dx = (p.x - me.x) * ppm,
        dz = (p.z - me.z) * ppm;
      if (dx * dx + dz * dz > (W / 2) * (W / 2)) continue;
      g.fillStyle = mate ? '#4aa8ff' : '#ff4a3a';
      g.beginPath();
      g.arc(dx, dz, mate ? 4 : 5, 0, TWO_PI);
      g.fill();
    }
    g.restore();
    // me
    g.save();
    g.translate(W / 2, W / 2);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, W / 2, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(5, 5);
    g.lineTo(-5, 5);
    g.closePath();
    g.fill();
    g.restore();
  }
}

export { TEAM_HEX };
