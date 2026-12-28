import * as THREE from "three";
import { AudioEngine } from "./audio";
import { BOT_NAMES, DIFFICULTIES, PRIMARY_IDS, WEAPONS, damageAtDistance } from "./config";
import type { DifficultyDef, WeaponDef } from "./config";
import { gyro } from "./gyro";
import { ARENA, OBSTACLES, SPAWNS, WAYPOINTS, collideCircle, hasLineOfSight, teamSide } from "./map";
import {
  GUN_VIEWS,
  ImpactPool,
  TracerPool,
  buildArena,
  buildAvatarGeometry,
  buildGunGeometry,
  makeGlowTexture,
  makeNameplateTexture,
} from "./render";
import type {
  EngineCallbacks,
  GameConfig,
  GameEvent,
  GameMode,
  HudData,
  HudDot,
  HudPlayer,
  LanTransport,
  LocalHud,
  MatchRules,
  Phase,
  Settings,
  Team,
  WeaponId,
} from "./types";

const ALL_WEAPONS: WeaponId[] = [...PRIMARY_IDS, "p9"];
const RESPAWN_MS = 2350;
const PLAYER_RADIUS = 0.44;
const HIT_RADIUS = 0.44;
const BODY_HEIGHT = 1.86;
const HEAD_Y = 1.48;
const MAX_PITCH = 1.32;
const DEG = Math.PI / 180;
const DEFAULT_FOV = 80;
const SPLIT_FOV = 82;
const NET_STATE_MS = 55;
const WALL_INNER_X = ARENA.wallX - 0.7;
const WALL_INNER_Z = ARENA.wallZ - 0.7;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function moveToward(a: number, b: number, maxDelta: number): number {
  if (Math.abs(b - a) <= maxDelta) return b;
  return a + Math.sign(b - a) * maxDelta;
}
function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function gauss(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function finite(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function asTeam(v: unknown, fallback: Team): Team {
  return v === 0 || v === 1 ? v : Number(v) === 1 ? 1 : Number(v) === 0 ? 0 : fallback;
}
function asWeapon(v: unknown, fallback: WeaponId = "vulcan"): WeaponId {
  return typeof v === "string" && (ALL_WEAPONS as string[]).includes(v) ? (v as WeaponId) : fallback;
}
function easeInOut(t: number): number {
  return t * t * (3 - 2 * t);
}

/* ================================== Types ================================== */

interface InputState {
  moveX: number;
  moveY: number;
  firing: boolean;
  ads: boolean;
  fireQueued: boolean;
  jumpQueued: number;
  touchStamp: number;
}

interface BotState {
  targetId: string | null;
  visible: boolean;
  nextThinkAt: number;
  reactionUntil: number;
  fireAt: number;
  burstLeft: number;
  nextBurstAt: number;
  moveX: number;
  moveZ: number;
  nextMoveAt: number;
  strafeDir: number;
  nextStrafeAt: number;
  ammoLeft: number;
  reloadUntil: number;
}

interface Entity {
  id: string;
  peerId: number;
  name: string;
  team: Team;
  isBot: boolean;
  isLocal: boolean;
  viewIndex: number;
  remote: boolean;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  yaw: number;
  pitch: number;
  hp: number;
  alive: boolean;
  respawnAt: number;
  diedAt: number;
  spawnProtUntil: number;
  primary: WeaponId;
  secondary: WeaponId;
  slot: 0 | 1;
  ammo: [number, number];
  reloadStart: number;
  reloadEnd: number;
  nextFireAt: number;
  lastFireAt: number;
  lastFireStamp: number;
  bloom: number;
  recoilRecover: number;
  kills: number;
  deaths: number;
  streak: number;
  lastKillAt: number;
  multiCount: number;
  killedBy: string;
  hitFlashUntil: number;
  walkPhase: number;
  avatar: THREE.Group | null;
  avatarMat: THREE.MeshLambertMaterial | null;
  bot: BotState | null;
  lastNetSendAt: number;
  netInit: boolean;
  netX: number;
  netZ: number;
  netY: number;
  netYaw: number;
  netPitch: number;
  netHp: number;
  netAlive: boolean;
  netVX: number;
  netVZ: number;
  netStamp: number;
}

interface ViewState {
  index: number;
  entity: Entity;
  camera: THREE.PerspectiveCamera;
  vmScene: THREE.Scene;
  vmCamera: THREE.PerspectiveCamera;
  gunRoot: THREE.Group;
  gunMeshes: Partial<Record<WeaponId, THREE.Mesh>>;
  flash: THREE.Sprite;
  input: InputState;
  ads: number;
  fov: number;
  kick: number;
  kickVel: number;
  bob: number;
  deathDrop: number;
  shake: number;
  lastFlashAt: number;
}

type HitKind = "entity" | "cover" | "wall" | "floor" | "none";

interface ShotHit {
  t: number;
  kind: HitKind;
  entity: Entity | null;
  head: boolean;
  x: number;
  y: number;
  z: number;
}

interface LanRosterRow {
  peerId: number;
  name: string;
  team: Team;
}

interface KillRecord {
  killer: Entity | null;
  killerName: string;
  killerTeam: Team;
  killerPeerId?: number;
  victim: Entity | null;
  victimName: string;
  victimTeam: Team;
  victimPeerId?: number;
  weaponName: string;
  headshot: boolean;
}

function makeBotState(now: number, mag: number): BotState {
  return {
    targetId: null,
    visible: false,
    nextThinkAt: now + 300 + Math.random() * 500,
    reactionUntil: 0,
    fireAt: 0,
    burstLeft: 0,
    nextBurstAt: now + 500 + Math.random() * 600,
    moveX: 0,
    moveZ: 0,
    nextMoveAt: 0,
    strafeDir: Math.random() < 0.5 ? -1 : 1,
    nextStrafeAt: 0,
    ammoLeft: mag,
    reloadUntil: 0,
  };
}

/* ================================== Engine ================================== */

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private config: GameConfig;
  private settings: Settings;
  private rules: MatchRules;
  private mode: GameMode;
  private callbacks: EngineCallbacks;
  private audio = new AudioEngine();
  private isMobile: boolean;

  private glowTex: THREE.Texture;
  private tracers: TracerPool;
  private impacts: ImpactPool;
  private gunMat: THREE.MeshLambertMaterial;
  private gunGeos: Record<WeaponId, THREE.BufferGeometry>;
  private avatarGeos: [THREE.BufferGeometry, THREE.BufferGeometry];

  private entities: Entity[] = [];
  private byId = new Map<string, Entity>();
  private byPeer = new Map<number, Entity>();
  private localEntities: Entity[] = [];
  private views: ViewState[] = [];
  private viewCount = 1;

  private lanClient: LanTransport | null = null;
  private myPeerId = -1;
  private hostId: number | null = null;
  private lanRoster: LanRosterRow[] = [];
  private lanStats = new Map<number, { kills: number; deaths: number }>();

  private time = 0;
  private phase: Phase = "countdown";
  private phaseEndsAt = 2200;
  private lastCountShown = -1;
  private timeLeft = 0;
  private scores: [number, number] = [0, 0];
  private lastHudPush = -10000;

  private rafId = 0;
  private lastTs = 0;
  private lastRenderTs = 0;
  private fpsWindowStart = 0;
  private frames = 0;
  private fpsValue = 0;
  private intervalAvg = 0;
  private renderCount = 0;
  private adaptHoldUntil = 0;
  private stableWindows = 0;
  private resFactor = 1;
  private maxRes = 1;
  private minRes = 0.55;
  private effectiveDpr = 1;
  private cssW = 1280;
  private cssH = 720;
  private paused = true;
  private softPaused = false;
  private inputBlocked = false;
  private disposed = false;

  private keyboard = new Set<string>();
  private pointerLocked = false;
  private ignoreUnlock = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement, config: GameConfig, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.container = canvas.parentElement ?? canvas;
    this.config = config;
    this.callbacks = callbacks;
    this.mode = config.mode;
    this.settings = { ...config.settings, rules: { ...config.settings.rules } };
    this.rules = { ...config.rules };
    this.timeLeft = this.rules.durationSec;
    this.isMobile = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0 : false;

    const AA = !this.isMobile && this.settings.quality !== "low";
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: AA, powerPreference: "high-performance", alpha: false, stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = false;
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x0b1b24, 1);

    this.scene.fog = new THREE.Fog(0xdcb58a, ARENA.fogNear, ARENA.fogFar);
    buildArena(this.scene);

    this.glowTex = makeGlowTexture();
    this.tracers = new TracerPool(this.scene);
    this.impacts = new ImpactPool(this.scene, this.glowTex);

    this.gunMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.gunGeos = {} as Record<WeaponId, THREE.BufferGeometry>;
    for (const id of ALL_WEAPONS) this.gunGeos[id] = buildGunGeometry(id);
    this.avatarGeos = [buildAvatarGeometry(0), buildAvatarGeometry(1)];

    if (config.lan) {
      this.lanClient = config.lan.client;
      this.myPeerId = config.lan.myId;
      this.hostId = config.lan.hostId;
    }
    gyro.setTuning(this.settings.gyroSensitivity, this.settings.gyroInvertY);

    this.buildEntities();
    this.buildViews();
    this.attachEvents();

    this.resFactor = this.mode === "split" ? 0.82 : 1;
    this.maxRes = this.mode === "split" ? 0.85 : 1;
    this.handleResize();
    this.pushHud(true);

    this.paused = false;
    this.audio.setPaused(false);
    this.audio.setEnabled(this.settings.sound);
    this.adaptHoldUntil = 1500;
    this.rafId = requestAnimationFrame(this.loop);
  }

  /* ------------------------------ entity creation ------------------------------ */

  private buildEntities(): void {
    const now = 0;
    const localTeam: Team = this.mode === "lan" ? 0 : 0;
    const cfg = this.config;

    if (this.mode === "lan" && cfg.lan) {
      const sorted = [...cfg.lan.peers].sort((a, b) => a.id - b.id);
      const localPeer = sorted.find((p) => p.id === this.myPeerId);
      if (localPeer) this.myPeerId = localPeer.id;
      sorted.forEach((p, i) => {
        const team: Team = i % 2 === 0 ? 0 : 1;
        const spawnIdx = Math.min(3, Math.floor(i / 2));
        const sp = SPAWNS[team][spawnIdx];
        const isLocal = p.id === cfg.lan!.myId;
        const e = this.makeEntity({
          id: `p${p.id}`,
          peerId: p.id,
          name: p.name || "OPERATOR",
          team,
          isLocal,
          isBot: false,
          viewIndex: isLocal ? 0 : -1,
          remote: !isLocal,
          x: sp.x,
          z: sp.z,
          yaw: sp.yaw,
          primary: isLocal ? cfg.p1Primary : "vulcan",
          secondary: "p9",
          now,
        });
        this.addEntity(e);
        this.lanRoster.push({ peerId: p.id, name: e.name, team });
        this.lanStats.set(p.id, { kills: 0, deaths: 0 });
        if (isLocal) {
          this.localEntities.push(e);
          e.spawnProtUntil = 0;
        }
      });
      // Local player always exists; fall back to a self host if the roster was empty.
      if (this.localEntities.length === 0) {
        const e = this.makeEntity({
          id: "p0",
          peerId: 0,
          name: this.settings.callsign,
          team: localTeam,
          isLocal: true,
          isBot: false,
          viewIndex: 0,
          remote: false,
          x: SPAWNS[0][0].x,
          z: SPAWNS[0][0].z,
          yaw: SPAWNS[0][0].yaw,
          primary: cfg.p1Primary,
          secondary: "p9",
          now,
        });
        this.addEntity(e);
        this.localEntities.push(e);
      }
    } else if (this.mode === "split") {
      const sp0 = SPAWNS[0][0];
      const sp1 = SPAWNS[1][0];
      const p1 = this.makeEntity({
        id: "p1",
        peerId: 0,
        name: this.settings.callsign,
        team: 0,
        isLocal: true,
        isBot: false,
        viewIndex: 0,
        remote: false,
        x: sp0.x,
        z: sp0.z,
        yaw: sp0.yaw,
        primary: cfg.p1Primary,
        secondary: "p9",
        now,
      });
      const p2 = this.makeEntity({
        id: "p2",
        peerId: 0,
        name: `${this.settings.callsign.slice(0, 10)}-2`,
        team: 1,
        isLocal: true,
        isBot: false,
        viewIndex: 1,
        remote: false,
        x: sp1.x,
        z: sp1.z,
        yaw: sp1.yaw,
        primary: cfg.p2Primary,
        secondary: "p9",
        now,
      });
      this.addEntity(p1);
      this.addEntity(p2);
      this.localEntities.push(p1, p2);
    } else {
      // 4v4 Team Deathmatch: the player plus three allies against four bots.
      const sp0 = SPAWNS[0][0];
      const local = this.makeEntity({
        id: "local",
        peerId: 0,
        name: this.settings.callsign,
        team: localTeam,
        isLocal: true,
        isBot: false,
        viewIndex: 0,
        remote: false,
        x: sp0.x,
        z: sp0.z,
        yaw: sp0.yaw,
        primary: cfg.p1Primary,
        secondary: "p9",
        now,
      });
      this.addEntity(local);
      this.localEntities.push(local);

      const allyWeapons: WeaponId[] = ["ripper", "vulcan", "longbow"];
      for (let j = 0; j < 3; j++) {
        const sp = SPAWNS[0][j + 1];
        const e = this.makeEntity({
          id: `b0_${j}`,
          peerId: 0,
          name: BOT_NAMES[0][j],
          team: 0,
          isLocal: false,
          isBot: true,
          viewIndex: -1,
          remote: false,
          x: sp.x,
          z: sp.z,
          yaw: sp.yaw,
          primary: allyWeapons[j],
          secondary: "p9",
          now,
        });
        e.bot = makeBotState(now, WEAPONS[e.primary].mag);
        this.addEntity(e);
      }
      const enemyWeapons: WeaponId[] = ["vulcan", "ripper", "longbow", "breaker"];
      for (let j = 0; j < 4; j++) {
        const sp = SPAWNS[1][j];
        const e = this.makeEntity({
          id: `b1_${j}`,
          peerId: 0,
          name: BOT_NAMES[1][j],
          team: 1,
          isLocal: false,
          isBot: true,
          viewIndex: -1,
          remote: false,
          x: sp.x,
          z: sp.z,
          yaw: sp.yaw,
          primary: enemyWeapons[j],
          secondary: "p9",
          now,
        });
        e.bot = makeBotState(now, WEAPONS[e.primary].mag);
        this.addEntity(e);
      }
    }

    // Avatars + teammate nameplates are created once the local side is known.
    const allyTeam = this.localEntities[0]?.team ?? 0;
    for (const e of this.entities) {
      this.attachAvatar(e, allyTeam);
    }
  }

  private makeEntity(o: {
    id: string;
    peerId: number;
    name: string;
    team: Team;
    isLocal: boolean;
    isBot: boolean;
    viewIndex: number;
    remote: boolean;
    x: number;
    z: number;
    yaw: number;
    primary: WeaponId;
    secondary: WeaponId;
    now: number;
  }): Entity {
    return {
      id: o.id,
      peerId: o.peerId,
      name: o.name,
      team: o.team,
      isBot: o.isBot,
      isLocal: o.isLocal,
      viewIndex: o.viewIndex,
      remote: o.remote,
      x: o.x,
      z: o.z,
      y: 0,
      vx: 0,
      vz: 0,
      vy: 0,
      yaw: o.yaw,
      pitch: 0,
      hp: 100,
      alive: true,
      respawnAt: 0,
      diedAt: 0,
      spawnProtUntil: 0,
      primary: o.primary,
      secondary: o.secondary,
      slot: 0,
      ammo: [WEAPONS[o.primary].mag, WEAPONS[o.secondary].mag],
      reloadStart: 0,
      reloadEnd: 0,
      nextFireAt: 0,
      lastFireAt: -10000,
      lastFireStamp: -10000,
      bloom: 0,
      recoilRecover: 0,
      kills: 0,
      deaths: 0,
      streak: 0,
      lastKillAt: -10000,
      multiCount: 0,
      killedBy: "",
      hitFlashUntil: -10000,
      walkPhase: Math.random() * 6,
      avatar: null,
      avatarMat: null,
      bot: null,
      lastNetSendAt: 0,
      netInit: false,
      netX: o.x,
      netZ: o.z,
      netY: 0,
      netYaw: o.yaw,
      netPitch: 0,
      netHp: 100,
      netAlive: true,
      netVX: 0,
      netVZ: 0,
      netStamp: 0,
    };
  }

  private addEntity(e: Entity): void {
    this.entities.push(e);
    this.byId.set(e.id, e);
    if (e.peerId > 0) this.byPeer.set(e.peerId, e);
  }

  private attachAvatar(e: Entity, allyTeam: Team): void {
    const group = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(this.avatarGeos[e.team], mat);
    mesh.frustumCulled = true;
    group.add(mesh);
    if (!e.isLocal && e.team === allyTeam) {
      const tex = makeNameplateTexture(e.name, e.team === 0 ? "#8ff5ec" : "#ffb598");
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }),
      );
      sprite.scale.set(1.5, 0.33, 1);
      sprite.position.set(0, 2.27, 0);
      sprite.renderOrder = 20;
      group.add(sprite);
    }
    group.position.set(e.x, 0, e.z);
    group.rotation.y = e.yaw;
    this.scene.add(group);
    e.avatar = group;
    e.avatarMat = mat;
  }

  private buildViews(): void {
    this.viewCount = this.localEntities.length;
    this.views = this.localEntities.map((entity, index) => this.createView(index, entity));
    if (this.viewCount === 0) throw new Error("Arena Zero: no local player");
  }

  private createView(index: number, entity: Entity): ViewState {
    const camera = new THREE.PerspectiveCamera(this.mode === "split" ? SPLIT_FOV : DEFAULT_FOV, 1, 0.05, 620);
    camera.rotation.order = "YXZ";
    camera.position.set(entity.x, ARENA.eye, entity.z);
    this.scene.add(camera);

    const vmScene = new THREE.Scene();
    const vmCamera = new THREE.PerspectiveCamera(this.mode === "split" ? SPLIT_FOV : DEFAULT_FOV, 1, 0.02, 12);
    vmScene.add(new THREE.AmbientLight(0xfff3e2, 1.7));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.5);
    key.position.set(1.1, 1.9, 1.3);
    vmScene.add(key);
    const rim = new THREE.DirectionalLight(0x8ed4ec, 1.0);
    rim.position.set(-2, 1.2, -1);
    vmScene.add(rim);
    const gunRoot = new THREE.Group();
    vmScene.add(gunRoot);

    const gunMeshes: Partial<Record<WeaponId, THREE.Mesh>> = {};
    for (const id of ALL_WEAPONS) {
      const mesh = new THREE.Mesh(this.gunGeos[id], this.gunMat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      gunRoot.add(mesh);
      gunMeshes[id] = mesh;
    }
    const flashMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xffe1a6,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      opacity: 0.95,
    });
    const flash = new THREE.Sprite(flashMat);
    flash.visible = false;
    gunRoot.add(flash);

    return {
      index,
      entity,
      camera,
      vmScene,
      vmCamera,
      gunRoot,
      gunMeshes,
      flash,
      input: { moveX: 0, moveY: 0, firing: false, ads: false, fireQueued: false, jumpQueued: 0, touchStamp: 0 },
      ads: 0,
      fov: this.mode === "split" ? SPLIT_FOV : DEFAULT_FOV,
      kick: 0,
      kickVel: 0,
      bob: 0,
      deathDrop: 0,
      shake: 0,
      lastFlashAt: -10000,
    };
  }

  /* --------------------------------- events --------------------------------- */

  private attachEvents(): void {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
    window.addEventListener("resize", this.onResize);
    window.addEventListener("orientationchange", this.onResize);
    document.addEventListener("pointerlockchange", this.onPointerLockChange);
    document.addEventListener("mousemove", this.onMouseMove);
    document.addEventListener("mousedown", this.onMouseDown);
    document.addEventListener("mouseup", this.onMouseUp);
    document.addEventListener("pointerdown", this.onPointerDown);
    document.addEventListener("contextmenu", this.onContextMenu);
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.onResize());
      this.resizeObserver.observe(this.container);
    }
    if (this.lanClient) {
      this.lanClient.setHandlers({
        onRelay: this.onNetRelay,
        onPeers: this.onNetPeers,
        onHostLeft: this.onNetHostLeft,
        onClose: this.onNetClose,
      });
    }
  }

  private detachEvents(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("orientationchange", this.onResize);
    document.removeEventListener("pointerlockchange", this.onPointerLockChange);
    document.removeEventListener("mousemove", this.onMouseMove);
    document.removeEventListener("mousedown", this.onMouseDown);
    document.removeEventListener("mouseup", this.onMouseUp);
    document.removeEventListener("pointerdown", this.onPointerDown);
    document.removeEventListener("contextmenu", this.onContextMenu);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  private onResize = (): void => {
    if (!this.disposed) this.handleResize();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.disposed || this.paused || this.inputBlocked) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.code === "Escape" || e.code === "Tab") return;
    this.keyboard.add(e.code);
    if (e.repeat) {
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      return;
    }
    switch (e.code) {
      case "Space":
        e.preventDefault();
        this.jump(0);
        break;
      case "KeyR":
        e.preventDefault();
        this.reload(0);
        break;
      case "KeyQ":
        this.switchWeapon(0);
        break;
      case "Enter":
      case "NumpadEnter":
        if (this.mode === "split" && this.views[1]) {
          e.preventDefault();
          const inp = this.views[1].input;
          inp.firing = true;
          inp.fireQueued = true;
          inp.touchStamp = performance.now();
        }
        break;
      case "ShiftRight":
        if (this.mode === "split") {
          e.preventDefault();
          this.jump(1);
        }
        break;
      case "Slash":
        if (this.mode === "split") {
          e.preventDefault();
          this.reload(1);
        }
        break;
      case "Period":
        if (this.mode === "split") this.switchWeapon(1);
        break;
      default:
        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keyboard.delete(e.code);
    if (this.mode === "split" && this.views[1] && (e.code === "Enter" || e.code === "NumpadEnter")) {
      this.views[1].input.firing = false;
    }
  };

  private onWindowBlur = (): void => {
    if (this.disposed) return;
    this.clearInputs();
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.disposed || this.paused || this.inputBlocked || e.pointerType !== "mouse" || e.button !== 0) return;
    const target = e.target as Element | null;
    if (!target || typeof target.closest !== "function" || !target.closest("[data-look-surface]")) return;
    if (!this.pointerLocked) this.requestPointerLock();
  };

  private onContextMenu = (e: MouseEvent): void => {
    const target = e.target as Element | null;
    if (target && typeof target.closest === "function" && target.closest("[data-look-surface]")) e.preventDefault();
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.disposed || this.paused || this.inputBlocked || !this.pointerLocked) return;
    if (e.button === 0) this.setFiring(0, true);
    else if (e.button === 2) {
      e.preventDefault();
      this.setAds(0, true);
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (this.disposed || !this.pointerLocked) return;
    if (e.button === 0) this.setFiring(0, false);
    else if (e.button === 2) this.setAds(0, false);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.disposed || this.paused || this.inputBlocked || !this.pointerLocked) return;
    this.lookBy(0, e.movementX || 0, e.movementY || 0, "mouse");
  };

  private onPointerLockChange = (): void => {
    if (this.disposed) return;
    const locked = document.pointerLockElement === this.canvas;
    const was = this.pointerLocked;
    this.pointerLocked = locked;
    if (locked) {
      this.ignoreUnlock = false;
      return;
    }
    if (!was) return;
    this.releaseHeldInputs();
    if (this.ignoreUnlock) {
      this.ignoreUnlock = false;
      return;
    }
    if (this.phase === "playing" && this.mode !== "split" && !this.softPaused) {
      this.callbacks.onPointerLockLost?.();
    }
  };

  private releaseHeldInputs(): void {
    this.keyboard.clear();
    for (const v of this.views) {
      v.input.firing = false;
      v.input.ads = false;
      v.input.moveX = 0;
      v.input.moveY = 0;
      v.input.fireQueued = false;
    }
  }

  private clearInputs(): void {
    this.releaseHeldInputs();
    for (const v of this.views) v.input.jumpQueued = 0;
    gyro.reset();
  }

  /** Request mouse capture (desktop). Must originate from a user gesture. */
  requestPointerLock(): void {
    if (this.disposed || this.pointerLocked) return;
    try {
      const result = (this.canvas.requestPointerLock as () => Promise<void> | void)();
      if (result && typeof (result as Promise<void>).catch === "function") {
        (result as Promise<void>).catch(() => undefined);
      }
    } catch {
      /* pointer lock not available in this browser */
    }
  }

  /* -------------------------------- public controls -------------------------------- */

  setMove(viewIndex: number, x: number, y: number): void {
    const v = this.views[viewIndex];
    if (!v || this.inputBlocked || this.disposed) return;
    v.input.moveX = clamp(x, -1, 1);
    v.input.moveY = clamp(y, -1, 1);
    v.input.touchStamp = performance.now();
  }

  lookBy(viewIndex: number, dx: number, dy: number, source: "touch" | "mouse"): void {
    const v = this.views[viewIndex];
    if (!v || this.inputBlocked || this.disposed || this.phase === "ended") return;
    const e = v.entity;
    if (!e.alive) return;
    const base = source === "mouse" ? 0.0023 : 0.0049;
    const adsScale = v.ads > 0.5 ? 0.72 : 1;
    const sens = base * this.settings.lookSensitivity * adsScale;
    e.yaw -= dx * sens;
    const pitchDelta = (this.settings.invertY ? dy : -dy) * sens;
    e.pitch = clamp(e.pitch + pitchDelta, -MAX_PITCH, MAX_PITCH);
    if (source === "touch") v.input.touchStamp = performance.now();
  }

  setFiring(viewIndex: number, pressed: boolean): void {
    const v = this.views[viewIndex];
    if (!v || this.inputBlocked || this.disposed) return;
    v.input.firing = pressed;
    if (pressed) {
      v.input.fireQueued = true;
      v.input.touchStamp = performance.now();
    }
  }

  setAds(viewIndex: number, on: boolean): void {
    const v = this.views[viewIndex];
    if (!v || this.inputBlocked || this.disposed) return;
    v.input.ads = on;
    v.input.touchStamp = performance.now();
  }

  toggleAds(viewIndex: number): void {
    const v = this.views[viewIndex];
    if (!v) return;
    this.setAds(viewIndex, !v.input.ads);
  }

  jump(viewIndex: number): void {
    const v = this.views[viewIndex];
    if (!v || this.inputBlocked || this.disposed) return;
    v.input.jumpQueued = 1;
    v.input.touchStamp = performance.now();
  }

  reload(viewIndex: number): void {
    const v = this.views[viewIndex];
    if (!v || this.inputBlocked || this.disposed) return;
    this.startReload(v, this.time);
  }

  switchWeapon(viewIndex: number): void {
    const v = this.views[viewIndex];
    if (!v || this.inputBlocked || this.disposed) return;
    const e = v.entity;
    if (!e.alive || this.phase !== "playing") return;
    e.slot = e.slot === 0 ? 1 : 0;
    e.reloadStart = 0;
    e.reloadEnd = 0;
    e.bloom = 0;
    e.recoilRecover = 0;
    e.nextFireAt = Math.max(e.nextFireAt, this.time + 240);
    v.input.fireQueued = false;
    v.kick = 0;
    v.kickVel = 0;
    v.lastFlashAt = -10000;
    this.haptic(8);
  }

  updateSettings(settings: Settings): void {
    const gyroWas = this.settings.gyroEnabled;
    const qualityChanged = this.settings.quality !== settings.quality || this.settings.fpsCap !== settings.fpsCap;
    this.settings = { ...settings, rules: { ...settings.rules } };
    gyro.setTuning(settings.gyroSensitivity, settings.gyroInvertY);
    if (!settings.gyroEnabled) gyro.reset();
    else if (!gyroWas) gyro.reset();
    this.audio.setEnabled(settings.sound);
    if (qualityChanged) {
      this.resFactor = this.mode === "split" ? 0.82 : 1;
      this.adaptHoldUntil = this.time + 1500;
      this.stableWindows = 0;
      this.handleResize();
    }
  }

  /** Hard pause stops the frame loop & audio; soft pause keeps LAN simulation alive. */
  setPaused(paused: boolean, soft = false): void {
    if (this.disposed) return;
    if (soft) {
      if (this.softPaused === paused) return;
      this.softPaused = paused;
      this.inputBlocked = paused;
      this.audio.setPaused(paused);
      this.clearInputs();
      if (paused && this.pointerLocked) {
        this.ignoreUnlock = true;
        try {
          document.exitPointerLock();
        } catch {
          /* ignore */
        }
      }
      return;
    }
    if (this.paused === paused) return;
    this.paused = paused;
    this.softPaused = false;
    this.inputBlocked = paused;
    this.audio.setPaused(paused);
    this.clearInputs();
    if (paused) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      if (this.pointerLocked) {
        this.ignoreUnlock = true;
        try {
          document.exitPointerLock();
        } catch {
          /* ignore */
        }
      }
    } else {
      this.lastTs = 0;
      this.lastRenderTs = 0;
      this.fpsWindowStart = 0;
      this.intervalAvg = 0;
      this.renderCount = 0;
      this.adaptHoldUntil = this.time + 1600;
      this.stableWindows = 0;
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  get isSoftPaused(): boolean {
    return this.softPaused;
  }

  /* ---------------------------------- housekeeping ---------------------------------- */

  private targetFps(): number {
    const s = this.settings.fpsCap;
    const base = s === "auto" ? (this.isMobile ? 45 : 60) : Number(s);
    return this.mode === "split" ? Math.min(base, 45) : base;
  }

  private baseDpr(): number {
    const dpr = window.devicePixelRatio || 1;
    if (this.mode === "split") return Math.min(dpr, 0.95);
    switch (this.settings.quality) {
      case "low":
        return Math.min(dpr, 0.8);
      case "medium":
        return Math.min(dpr, 1.05);
      case "high":
        return Math.min(dpr, 1.75);
      default:
        return Math.min(dpr, this.isMobile ? 1.2 : 1.5);
    }
  }

  private pixelBudget(): number {
    const mobile = this.isMobile;
    if (this.mode === "split") return mobile ? 1.7e6 : 2.6e6;
    switch (this.settings.quality) {
      case "low":
        return mobile ? 0.9e6 : 1.4e6;
      case "medium":
        return mobile ? 1.5e6 : 2.6e6;
      case "high":
        return mobile ? 2.8e6 : 7.0e6;
      default:
        return mobile ? 2.0e6 : 4.4e6;
    }
  }

  private computeEffectiveDpr(): number {
    let eff = this.baseDpr() * this.resFactor;
    const budget = this.pixelBudget();
    const px = this.cssW * this.cssH;
    if (px > 0) {
      const maxByBudget = Math.sqrt(budget / px);
      if (eff > maxByBudget) eff = maxByBudget;
    }
    return clamp(eff, 0.45, 2.4);
  }

  private handleResize(): void {
    const w = Math.max(280, this.container.clientWidth || window.innerWidth || 1280);
    const h = Math.max(180, this.container.clientHeight || window.innerHeight || 720);
    this.cssW = w;
    this.cssH = h;
    this.effectiveDpr = this.computeEffectiveDpr();
    this.renderer.setPixelRatio(this.effectiveDpr);
    this.renderer.setSize(w, h, false);
    const half = Math.floor(w / 2);
    for (const v of this.views) {
      let vw = w;
      if (this.mode === "split") vw = v.index === 0 ? half : w - half;
      const aspect = Math.max(0.2, vw / h);
      if (Math.abs(v.camera.aspect - aspect) > 0.001) {
        v.camera.aspect = aspect;
        v.camera.updateProjectionMatrix();
      }
      if (Math.abs(v.vmCamera.aspect - aspect) > 0.001) {
        v.vmCamera.aspect = aspect;
        v.vmCamera.updateProjectionMatrix();
      }
    }
  }

  private adaptResolution(ts: number): void {
    if (ts < this.adaptHoldUntil || this.intervalAvg <= 0 || this.renderCount < 12) return;
    if (this.intervalAvg > 110) return; // ignore tab-switch/stall spikes
    const target = 1000 / this.targetFps();
    if (this.intervalAvg > target * 1.22) {
      this.stableWindows = 0;
      if (this.resFactor > this.minRes) {
        this.resFactor = Math.max(this.minRes, this.resFactor - 0.08);
        this.effectiveDpr = this.computeEffectiveDpr();
        this.renderer.setPixelRatio(this.effectiveDpr);
        this.renderer.setSize(this.cssW, this.cssH, false);
      }
    } else if (this.intervalAvg <= target * 1.06) {
      this.stableWindows++;
      if (this.stableWindows >= 7 && this.resFactor < this.maxRes) {
        this.stableWindows = 0;
        this.resFactor = Math.min(this.maxRes, this.resFactor + 0.035);
        this.effectiveDpr = this.computeEffectiveDpr();
        this.renderer.setPixelRatio(this.effectiveDpr);
        this.renderer.setSize(this.cssW, this.cssH, false);
      }
    } else {
      this.stableWindows = 0;
    }
  }

  /* ------------------------------------ loop ------------------------------------ */

  private loop = (ts: number): void => {
    if (this.disposed || this.paused) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
    const interval = 1000 / this.targetFps();
    if (this.lastTs === 0) {
      this.lastTs = ts;
      this.lastRenderTs = ts - interval;
      this.fpsWindowStart = ts;
      this.frames = 0;
    }
    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = clamp(rawDt, 0.0005, 0.05);
    this.update(dt);
    if (ts - this.lastRenderTs >= interval - 1.1) {
      const renderInterval = ts - this.lastRenderTs;
      this.lastRenderTs = ts;
      if (this.renderCount > 0) {
        this.intervalAvg = this.intervalAvg > 0 ? this.intervalAvg * 0.86 + Math.min(renderInterval, 160) * 0.14 : renderInterval;
      }
      this.renderCount++;
      this.render();
      this.frames++;
    }
    if (ts - this.fpsWindowStart >= 500) {
      const elapsed = ts - this.fpsWindowStart;
      this.fpsValue = this.frames > 0 ? (this.frames * 1000) / elapsed : 0;
      this.frames = 0;
      this.fpsWindowStart = ts;
      this.adaptResolution(ts);
    }
    this.pushHud(false);
  };

  private update(dt: number): void {
    this.time += dt * 1000;
    const now = this.time;

    if (this.phase === "countdown") {
      const left = this.phaseEndsAt - now;
      const sec = Math.max(0, Math.ceil(left / 1000));
      if (sec !== this.lastCountShown) {
        this.lastCountShown = sec;
        if (sec > 0 && sec <= 4) this.audio.countBeep(sec === 1);
      }
      if (left <= 0) this.startPlaying();
    } else if (this.phase === "playing") {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) this.finishMatch();
    }

    // Gyro aim is consumed once per frame and only applies to the single-view modes.
    if (this.settings.gyroEnabled) {
      const g = gyro.consume();
      if (this.viewCount === 1 && this.mode !== "split" && this.phase === "playing" && !this.inputBlocked && this.views[0]) {
        const v = this.views[0];
        const e = v.entity;
        if (e.alive) {
          const scale = v.ads > 0.5 ? 0.78 : 1;
          e.yaw -= g.yawRight * scale;
          e.pitch = clamp(e.pitch + g.pitchUp * scale, -MAX_PITCH, MAX_PITCH);
        }
      }
    }

    for (const v of this.views) this.updateLocal(v, dt, now);
    this.updateBots(dt, now);
    this.updateRemotes(dt);
    this.tracers.update(dt);
    this.impacts.update(dt);
    this.updateAvatars(dt, now);
    for (const v of this.views) this.updateView(v, dt, now);
    if (this.lanClient) this.sendLocalState(false);
  }

  private startPlaying(): void {
    this.phase = "playing";
    this.timeLeft = this.rules.durationSec;
    const now = this.time;
    for (const e of this.entities) {
      if (!e.alive) continue;
      e.spawnProtUntil = now + 1500;
      if (e.bot) {
        const b = e.bot;
        b.nextThinkAt = now + 300 + Math.random() * 500;
        b.reactionUntil = now + 500 + Math.random() * 400;
        b.nextBurstAt = now + 500 + Math.random() * 500;
        b.nextMoveAt = 0;
      }
    }
    for (const v of this.views) v.input.fireQueued = false;
    this.audio.whistle(true);
    this.emit({ type: "notice", text: "ENGAGE", tone: "good" });
    this.pushHud(true);
  }

  private finishMatch(): void {
    if (this.phase !== "playing") return;
    this.phase = "ended";
    for (const v of this.views) {
      v.input.firing = false;
      v.input.fireQueued = false;
      v.input.ads = false;
      v.input.jumpQueued = 0;
    }
    this.audio.whistle(false);
    this.audio.setEnabled(false);
    if (this.pointerLocked) {
      this.ignoreUnlock = true;
      try {
        document.exitPointerLock();
      } catch {
        /* ignore */
      }
    }
    this.pushHud(true);
  }

  /* ----------------------------------- local update ----------------------------------- */

  private currentDef(e: Entity): WeaponDef {
    return e.slot === 0 ? WEAPONS[e.primary] : WEAPONS[e.secondary];
  }

  private updateLocal(v: ViewState, dt: number, now: number): void {
    const e = v.entity;
    const input = v.input;
    const def = this.currentDef(e);

    if (this.phase !== "playing" || !e.alive || this.inputBlocked) {
      input.fireQueued = false;
      input.jumpQueued = 0;
    }

    // Local split-screen player 2 aims with the arrow keys on desktop.
    if (this.mode === "split" && v.index === 1 && e.alive && this.phase === "playing" && !this.inputBlocked) {
      const k = this.keyboard;
      const yawIn = (k.has("ArrowRight") ? 1 : 0) - (k.has("ArrowLeft") ? 1 : 0);
      const pitchIn = (k.has("ArrowUp") ? 1 : 0) - (k.has("ArrowDown") ? 1 : 0);
      if (yawIn !== 0 || pitchIn !== 0) {
        const s = 2.1 * dt * this.settings.lookSensitivity * (v.ads > 0.5 ? 0.7 : 1);
        e.yaw -= yawIn * s;
        e.pitch = clamp(e.pitch + pitchIn * s * 0.68, -MAX_PITCH, MAX_PITCH);
      }
    }

    if (!e.alive) {
      if (this.phase === "playing" && now >= e.respawnAt) {
        this.respawnEntity(e);
        if (this.mode === "lan") this.sendLocalState(true);
      } else {
        e.vx = 0;
        e.vz = 0;
      }
      return;
    }

    // Complete an in-progress reload.
    if (e.reloadEnd > 0 && now >= e.reloadEnd) {
      e.ammo[e.slot] = def.mag;
      e.reloadStart = 0;
      e.reloadEnd = 0;
    }

    if (this.phase !== "playing" || this.inputBlocked) {
      const k = 1 - Math.exp(-12 * dt);
      e.vx += (0 - e.vx) * k;
      e.vz += (0 - e.vz) * k;
      e.vy -= 15.5 * dt;
      e.y += e.vy * dt;
      if (e.y <= 0) {
        e.y = 0;
        e.vy = 0;
      }
      return;
    }

    const k = this.keyboard;
    let inX = input.moveX;
    let inY = input.moveY;
    if (v.index === 0) {
      inX += (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
      inY += (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0);
    } else {
      inX += (k.has("KeyL") ? 1 : 0) - (k.has("KeyJ") ? 1 : 0);
      inY += (k.has("KeyI") ? 1 : 0) - (k.has("KeyK") ? 1 : 0);
    }
    inX = clamp(inX, -1, 1);
    inY = clamp(inY, -1, 1);
    const mag = Math.hypot(inX, inY);
    if (mag > 1) {
      inX /= mag;
      inY /= mag;
    }

    // Jump.
    if (input.jumpQueued > 0) {
      input.jumpQueued = 0;
      if (e.y <= 0.01) {
        e.vy = 5.4;
        this.haptic(6);
      }
    }
    if (e.y > 0 || e.vy > 0) {
      e.vy -= 15.5 * dt;
      e.y += e.vy * dt;
      if (e.y <= 0) {
        e.y = 0;
        e.vy = 0;
      }
    }

    const adsAmt = v.ads;
    const shiftSprint = this.mode !== "split" && (k.has("ShiftLeft") || k.has("ShiftRight")) && inY > 0.3;
    const autoSprint =
      this.settings.autoSprint &&
      inY > 0.86 &&
      Math.abs(inX) < 0.7 &&
      !input.ads &&
      adsAmt < 0.25 &&
      !input.firing &&
      now - e.lastFireAt > 450 &&
      e.reloadEnd <= now;
    const sprint = !input.ads && adsAmt < 0.5 && (shiftSprint || autoSprint) && e.reloadEnd <= now;
    const speed = 4.35 * def.moveMult * (1 - (1 - def.adsMoveMult) * adsAmt) * (sprint ? 1.3 : 1) * (inY < 0 ? 0.84 : 1);
    const sy = Math.sin(e.yaw);
    const cy = Math.cos(e.yaw);
    const dvx = (-sy * inY + cy * inX) * speed;
    const dvz = (-cy * inY - sy * inX) * speed;
    const accel = 1 - Math.exp(-16 * dt);
    e.vx += (dvx - e.vx) * accel;
    e.vz += (dvz - e.vz) * accel;
    const prevX = e.x;
    const prevZ = e.z;
    const moved = collideCircle(e.x + e.vx * dt, e.z + e.vz * dt, PLAYER_RADIUS);
    e.x = moved.x;
    e.z = moved.z;
    if (Math.hypot(e.x - prevX, e.z - prevZ) < 0.0006 && Math.hypot(dvx, dvz) > 0.6) {
      e.vx *= 0.55;
      e.vz *= 0.55;
    }

    if (e.bloom > 0) e.bloom = Math.max(0, e.bloom - def.bloomDecay * dt);
    if (e.recoilRecover > 0 && now - e.lastFireStamp > 150) {
      const r = Math.min(e.recoilRecover, 2.7 * dt);
      e.pitch = clamp(e.pitch - r, -MAX_PITCH, MAX_PITCH);
      e.recoilRecover -= r;
    }

    const wantFire = def.auto ? input.firing || input.fireQueued : input.fireQueued;
    if (wantFire) this.tryFireLocal(v, def, now);

    if (this.settings.aimAssist && !this.pointerLocked && e.alive && (input.firing || input.ads)) {
      this.applyAimAssist(v, dt);
    }
  }

  private applyAimAssist(v: ViewState, dt: number): void {
    const e = v.entity;
    const ads = v.ads > 0.5;
    const threshold = ads ? 0.055 : 0.04;
    let bestYaw = 0;
    let bestPitch = 0;
    let bestScore = threshold;
    let found = false;
    for (const o of this.entities) {
      if (!o.alive || o.team === e.team) continue;
      const dx = o.x - e.x;
      const dz = o.z - e.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 36 || dist < 1) continue;
      if (!hasLineOfSight(e.x, e.z, o.x, o.z)) continue;
      const desiredYaw = Math.atan2(-dx, -dz);
      const desiredPitch = Math.atan2(o.y + 1.2 - (ARENA.eye + e.y), dist);
      const yawErr = angleDelta(e.yaw, desiredYaw);
      const pitchErr = desiredPitch - e.pitch;
      const angDist = Math.hypot(yawErr * Math.cos(e.pitch), pitchErr);
      if (angDist < bestScore) {
        bestScore = angDist;
        bestYaw = yawErr;
        bestPitch = pitchErr;
        found = true;
      }
    }
    if (!found) return;
    const pull = (1 - bestScore / threshold) * (ads ? 3.4 : 1.8) * dt;
    e.yaw += bestYaw * pull;
    e.pitch = clamp(e.pitch + bestPitch * pull, -MAX_PITCH, MAX_PITCH);
  }

  private startReload(v: ViewState, now: number): void {
    const e = v.entity;
    const def = this.currentDef(e);
    if (!e.alive || this.phase !== "playing" || now < e.reloadEnd || e.ammo[e.slot] >= def.mag) return;
    e.reloadStart = now;
    e.reloadEnd = now + def.reload * 1000;
    v.input.fireQueued = false;
    this.audio.reload(def.reload);
    this.haptic(8);
  }

  private muzzleWorld(v: ViewState, def: WeaponDef, out: THREE.Vector3): THREE.Vector3 {
    const spec = GUN_VIEWS[def.id];
    const a = easeInOut(v.ads);
    const lx = lerp(spec.hip[0], spec.ads[0], a) + spec.muzzle[0];
    const ly = lerp(spec.hip[1], spec.ads[1], a) + spec.muzzle[1] + v.kick * 0.22;
    const lz = lerp(spec.hip[2], spec.ads[2], a) + spec.muzzle[2] + v.kick * 0.8;
    out.set(lx, ly, lz).applyQuaternion(v.camera.quaternion).add(v.camera.position);
    return out;
  }

  private tryFireLocal(v: ViewState, def: WeaponDef, now: number): void {
    const e = v.entity;
    const input = v.input;
    if (this.phase !== "playing" || !e.alive || this.inputBlocked) {
      input.fireQueued = false;
      return;
    }
    if (e.reloadEnd > now) return;
    if (now < e.nextFireAt) return;
    if (e.ammo[e.slot] <= 0) {
      input.fireQueued = false;
      this.startReload(v, now);
      return;
    }
    if (def.auto) {
      if (!input.firing && !input.fireQueued) return;
    } else if (!input.fireQueued) return;

    input.fireQueued = false;
    e.ammo[e.slot] -= 1;
    e.nextFireAt = now + 60000 / def.rpm;
    e.lastFireAt = now;
    e.spawnProtUntil = 0;
    e.lastFireStamp = now;

    const ads = v.ads > 0.5;
    const speedFactor = Math.min(1, Math.hypot(e.vx, e.vz) / 4.35);
    const spreadDeg = clamp(
      (ads ? def.spreadAds : def.spreadHip) +
        (e.y > 0.02 ? def.spreadAir * 0.5 : 0) +
        speedFactor * def.spreadMove * (ads ? 0.5 : 1) +
        e.bloom * (ads ? 0.35 : 1),
      0,
      8,
    );
    const spreadRad = spreadDeg * DEG;
    const origin = new THREE.Vector3(e.x, ARENA.eye + e.y, e.z);
    const dir = new THREE.Vector3();
    const muzzle = this.muzzleWorld(v, def, new THREE.Vector3());
    const lanHits = new Map<number, { dmg: number; head: boolean }>();
    let hitSomething = false;
    let headHit = false;
    let killedSomething = false;
    let closestT = Infinity;
    const end = new THREE.Vector3();

    for (let pellet = 0; pellet < def.pellets; pellet++) {
      const r = spreadRad * Math.sqrt(Math.random());
      const phi = Math.random() * Math.PI * 2;
      const shotYaw = e.yaw - Math.cos(phi) * r;
      const shotPitch = clamp(e.pitch + Math.sin(phi) * r, -1.45, 1.45);
      const cp = Math.cos(shotPitch);
      dir.set(-Math.sin(shotYaw) * cp, Math.sin(shotPitch), -Math.cos(shotYaw) * cp);
      const hit = this.raycastShot(origin, dir, def.range, e);
      if (hit.kind === "entity" && hit.entity) {
        hitSomething = true;
        const target = hit.entity;
        if (hit.head) headHit = true;
        if (target.remote) {
          const dmg = Math.max(1, Math.round(damageAtDistance(def, hit.t) * (hit.head ? def.headMult : 1)));
          const prev = lanHits.get(target.peerId);
          if (prev) {
            prev.dmg += dmg;
            prev.head = prev.head || hit.head;
          } else {
            lanHits.set(target.peerId, { dmg, head: hit.head });
          }
        } else {
          const dmg = damageAtDistance(def, hit.t) * (hit.head ? def.headMult : 1);
          const killed = this.applyDamage(target, dmg, e, def.name, hit.head);
          if (killed) killedSomething = true;
        }
      } else if (hit.kind === "cover" || hit.kind === "wall" || hit.kind === "floor") {
        this.impacts.spawn(hit.x, hit.y, hit.z, 0.34, 0.15, 0xffdca0);
        if (pellet === 0) this.audio.impact(clamp(1 - hit.t / 45, 0.15, 1) * 0.8);
      }
      if (hit.t < closestT) {
        closestT = hit.t;
        end.set(hit.x, hit.y, hit.z);
      }
      // Show one tracer for slugs and up to three for buckshot.
      if (pellet === 0 || (def.pellets > 1 && pellet < 3)) {
        this.tracers.spawn(muzzle.x, muzzle.y, muzzle.z, hit.x, hit.y, hit.z, 0.075, 0);
      }
    }

    // Recoil.
    const adsKick = ads ? 0.86 : 1;
    const kp = def.recoilPitch * DEG * adsKick;
    e.pitch = clamp(e.pitch + kp * 0.58, -MAX_PITCH, MAX_PITCH);
    e.yaw += (Math.random() * 2 - 1) * def.recoilYaw * DEG * 0.5 * adsKick;
    e.recoilRecover += kp * 0.36;
    e.bloom = Math.min(def.bloomMax, e.bloom + def.bloomPerShot);

    v.kickVel += def.kickBack * 14;
    v.lastFlashAt = now;
    const flashMat = v.flash.material as THREE.SpriteMaterial;
    flashMat.rotation = Math.random() * Math.PI * 2;
    const flashSize = def.id === "breaker" ? 0.24 : def.id === "longbow" ? 0.16 : def.id === "p9" ? 0.09 : def.id === "ripper" ? 0.11 : 0.14;
    v.flash.scale.setScalar(flashSize * (ads ? 0.8 : 1));
    this.audio.shot(def.sfx, 1);

    if (hitSomething) {
      this.audio.hit(headHit);
      this.haptic(10);
      if (lanHits.size === 0) {
        this.emit({ type: "hit", view: v.index, headshot: headHit, kill: killedSomething });
      } else {
        this.emit({ type: "hit", view: v.index, headshot: headHit, kill: false });
      }
    }

    if (this.lanClient) {
      this.lanClient.send({
        t: "shoot",
        w: def.id,
        ox: +muzzle.x.toFixed(2),
        oy: +muzzle.y.toFixed(2),
        oz: +muzzle.z.toFixed(2),
        ex: +end.x.toFixed(2),
        ey: +end.y.toFixed(2),
        ez: +end.z.toFixed(2),
        imp: hitSomething || closestT < Infinity,
      });
      for (const [targetPeerId, info] of lanHits) {
        this.lanClient.send({
          t: "hit",
          targetId: targetPeerId,
          dmg: info.dmg,
          headshot: info.head,
          weaponId: def.id,
          weaponName: def.name,
          killerPeerId: this.myPeerId,
          killerName: e.name,
          killerTeam: e.team,
        });
      }
    }

    if (e.ammo[e.slot] <= 0 && e.alive) this.startReload(v, now);
  }

  /* ------------------------------------ raycast ------------------------------------ */

  private raycastShot(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number, shooter: Entity): ShotHit {
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dx = dir.x;
    const dy = dir.y;
    const dz = dir.z;
    let bestT = maxDist;
    let bestKind: HitKind = "none";
    let bestEntity: Entity | null = null;
    let bestHead = false;

    // Player cylinders.
    for (const e of this.entities) {
      if (!e.alive || e.id === shooter.id || e.team === shooter.team) continue;
      let ex = e.x;
      let ez = e.z;
      if (e.remote && e.netInit) {
        const lag = clamp((this.time - e.netStamp) / 1000, 0, 0.16);
        ex = clamp(e.x + e.netVX * lag, -ARENA.playX, ARENA.playX);
        ez = clamp(e.z + e.netVZ * lag, -ARENA.playZ, ARENA.playZ);
      }
      const fx = ox - ex;
      const fz = oz - ez;
      const a = dx * dx + dz * dz;
      if (a < 1e-6) {
        if (fx * fx + fz * fz > HIT_RADIUS * HIT_RADIUS) continue;
        const ty = dy > 0.001 ? (e.y + BODY_HEIGHT - oy) / dy : dy < -0.001 ? (e.y - oy) / dy : -1;
        if (ty > 0.03 && ty < bestT) {
          bestT = ty;
          bestKind = "entity";
          bestEntity = e;
          bestHead = false;
        }
        continue;
      }
      const c = fx * fx + fz * fz - HIT_RADIUS * HIT_RADIUS;
      const b = 2 * (fx * dx + fz * dz);
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const sq = Math.sqrt(disc);
      const t1 = (-b - sq) / (2 * a);
      const t2 = (-b + sq) / (2 * a);
      for (const t of [t1, t2]) {
        if (t <= 0.03 || t >= bestT) continue;
        const py = oy + dy * t;
        const low = e.y + 0.06;
        const high = e.y + BODY_HEIGHT;
        if (py < low || py > high) continue;
        bestT = t;
        bestKind = "entity";
        bestEntity = e;
        bestHead = py >= e.y + HEAD_Y;
        break;
      }
    }

    // Cover props (slab test).
    for (const o of OBSTACLES) {
      const t = rayBox(ox, oy, oz, dx, dy, dz, o.x - o.hx, 0, o.z - o.hz, o.x + o.hx, o.h, o.z + o.hz);
      if (t > 0.03 && t < bestT) {
        bestT = t;
        bestKind = "cover";
        bestEntity = null;
        bestHead = false;
      }
    }

    // Floor.
    if (dy < -0.0001) {
      const t = -oy / dy;
      if (t > 0.03 && t < bestT) {
        bestT = t;
        bestKind = "floor";
        bestEntity = null;
        bestHead = false;
      }
    }

    // Arena walls (bullets above wall height escape to max range).
    const checkWall = (t: number): void => {
      if (t > 0.03 && t < bestT) {
        const py = oy + dy * t;
        if (py >= 0 && py <= ARENA.wallH) {
          bestT = t;
          bestKind = "wall";
          bestEntity = null;
          bestHead = false;
        }
      }
    };
    if (dx > 0.0001) checkWall((WALL_INNER_X - ox) / dx);
    else if (dx < -0.0001) checkWall((-WALL_INNER_X - ox) / dx);
    if (dz > 0.0001) checkWall((WALL_INNER_Z - oz) / dz);
    else if (dz < -0.0001) checkWall((-WALL_INNER_Z - oz) / dz);

    return { t: bestT, kind: bestKind, entity: bestEntity, head: bestHead, x: ox + dx * bestT, y: oy + dy * bestT, z: oz + dz * bestT };
  }

  /* ------------------------------------ damage ------------------------------------ */

  private applyDamage(target: Entity, amount: number, attacker: Entity | null, weaponName: string, headshot: boolean): boolean {
    if (!target.alive || this.phase !== "playing") return false;
    if (attacker && attacker.team === target.team) return false;
    if (target.spawnProtUntil > this.time) return false;
    const dmg = Math.max(1, Math.round(amount));
    target.hp = Math.max(0, target.hp - dmg);
    target.hitFlashUntil = this.time + 150;
    if (target.isLocal) {
      const v = this.views[target.viewIndex];
      if (v) v.shake = Math.max(v.shake, headshot ? 0.5 : 0.32);
    }
    if (target.hp <= 0) {
      const killerName = attacker ? attacker.name : "THE ARENA";
      const killerTeam: Team = attacker ? attacker.team : ((1 - target.team) as Team);
      this.killEntity(target, attacker, killerName, killerTeam, undefined, weaponName, headshot);
      return true;
    }
    if (target.isLocal) {
      this.audio.hurt(0.85);
      this.haptic(14);
    }
    return false;
  }

  private killEntity(
    victim: Entity,
    killer: Entity | null,
    killerName: string,
    killerTeam: Team,
    killerPeerId: number | undefined,
    weaponName: string,
    headshot: boolean,
  ): void {
    this.markDead(victim, killerName);
    const rec: KillRecord = {
      killer,
      killerName,
      killerTeam,
      killerPeerId,
      victim,
      victimName: victim.name,
      victimTeam: victim.team,
      victimPeerId: victim.peerId > 0 ? victim.peerId : undefined,
      weaponName,
      headshot,
    };
    this.recordKill(rec);
  }

  private markDead(victim: Entity, killerName: string): void {
    const now = this.time;
    victim.alive = false;
    victim.hp = 0;
    victim.diedAt = now;
    victim.respawnAt = now + RESPAWN_MS;
    victim.killedBy = killerName;
    victim.vx = 0;
    victim.vz = 0;
    victim.vy = 0;
    victim.reloadStart = 0;
    victim.reloadEnd = 0;
    victim.bloom = 0;
    victim.recoilRecover = 0;
    if (victim.isBot && victim.bot) {
      victim.bot.targetId = null;
      victim.bot.visible = false;
      victim.bot.burstLeft = 0;
      victim.bot.nextBurstAt = now + 600;
      victim.bot.nextThinkAt = now + 500;
    }
    if (victim.isLocal) {
      const v = this.views[victim.viewIndex];
      if (v) {
        v.input.firing = false;
        v.input.fireQueued = false;
        v.input.jumpQueued = 0;
        v.input.ads = false;
        v.input.moveX = 0;
        v.input.moveY = 0;
        v.shake = Math.max(v.shake, 0.6);
      }
      for (const code of ["Space", "KeyR", "KeyQ", "KeyW", "KeyA", "KeyS", "KeyD", "KeyI", "KeyJ", "KeyK", "KeyL", "Enter", "NumpadEnter", "ShiftRight"]) {
        this.keyboard.delete(code);
      }
    }
  }

  private recordKill(r: KillRecord): void {
    const now = this.time;
    const kTeam = asTeam(r.killerTeam, 0);
    const vTeam = asTeam(r.victimTeam, 1);
    if (kTeam !== vTeam) this.scores[kTeam] = (this.scores[kTeam] ?? 0) + 1;

    const killer = r.killer;
    const victim = r.victim;
    if (killer) {
      killer.kills += 1;
      killer.streak += 1;
      killer.multiCount = now - killer.lastKillAt < 3600 ? Math.min(4, killer.multiCount + 1) : 1;
      killer.lastKillAt = now;
    }
    if (victim) {
      victim.deaths += 1;
      victim.streak = 0;
    }
    if (this.mode === "lan") {
      const kId = r.killerPeerId ?? (killer && killer.peerId > 0 ? killer.peerId : undefined);
      const vId = r.victimPeerId ?? (victim && victim.peerId > 0 ? victim.peerId : undefined);
      if (kId !== undefined) {
        const st = this.lanStats.get(kId);
        if (st) st.kills += 1;
        else this.lanStats.set(kId, { kills: 1, deaths: 0 });
      }
      if (vId !== undefined) {
        const st = this.lanStats.get(vId);
        if (st) st.deaths += 1;
        else this.lanStats.set(vId, { kills: 0, deaths: 1 });
      }
    }

    const localKiller = !!killer && killer.isLocal;
    const viewIndex = killer && killer.isLocal ? killer.viewIndex : 0;
    this.emit({
      type: "kill",
      killerName: r.killerName,
      victimName: r.victimName,
      killerTeam: kTeam,
      victimTeam: vTeam,
      weaponName: r.weaponName,
      headshot: r.headshot,
      local: localKiller,
      view: viewIndex,
    });

    if (localKiller && killer) {
      this.audio.kill();
      this.haptic(34);
      if (killer.multiCount === 2) this.emit({ type: "notice", text: "DOUBLE KILL", tone: "good" });
      else if (killer.multiCount === 3) this.emit({ type: "notice", text: "TRIPLE KILL", tone: "good" });
      else if (killer.multiCount >= 4) this.emit({ type: "notice", text: "ARENA OVERDRIVE", tone: "good" });
    }
    if (victim && victim.isLocal) {
      this.audio.hurt(1);
      this.haptic(70);
    }

    if (this.phase === "playing" && (this.scores[0] >= this.rules.killTarget || this.scores[1] >= this.rules.killTarget)) {
      this.finishMatch();
    }
  }

  private respawnEntity(e: Entity): void {
    const sp = this.chooseSpawn(e);
    const now = this.time;
    e.x = sp.x;
    e.z = sp.z;
    e.y = 0;
    e.vx = 0;
    e.vz = 0;
    e.vy = 0;
    e.yaw = sp.yaw;
    e.pitch = 0;
    e.hp = 100;
    e.alive = true;
    e.slot = 0;
    e.ammo = [WEAPONS[e.primary].mag, WEAPONS[e.secondary].mag];
    e.reloadStart = 0;
    e.reloadEnd = 0;
    e.bloom = 0;
    e.recoilRecover = 0;
    e.killedBy = "";
    e.nextFireAt = now + 200;
    e.lastFireStamp = -10000;
    e.spawnProtUntil = now + 1700;
    e.diedAt = 0;
    if (e.bot) {
      e.bot.targetId = null;
      e.bot.visible = false;
      e.bot.reactionUntil = now + 350 + Math.random() * 300;
      e.bot.nextThinkAt = now + 250 + Math.random() * 300;
      e.bot.burstLeft = 0;
      e.bot.fireAt = now + 200;
      e.bot.nextBurstAt = now + 500 + Math.random() * 500;
      e.bot.moveX = 0;
      e.bot.moveZ = 0;
      e.bot.nextMoveAt = 0;
      e.bot.strafeDir = Math.random() < 0.5 ? -1 : 1;
      e.bot.ammoLeft = WEAPONS[e.primary].mag;
      e.bot.reloadUntil = 0;
    }
    if (e.remote) {
      e.netInit = false;
      e.netX = e.x;
      e.netZ = e.z;
      e.netY = 0;
      e.netYaw = e.yaw;
      e.netPitch = 0;
      e.netAlive = true;
      e.netHp = 100;
    }
    if (e.isLocal) {
      const v = this.views[e.viewIndex];
      if (v) {
        v.input.firing = false;
        v.input.ads = false;
        v.input.fireQueued = false;
        v.input.jumpQueued = 0;
        v.input.moveX = 0;
        v.input.moveY = 0;
        v.ads = 0;
        v.kick = 0;
        v.kickVel = 0;
        v.lastFlashAt = -10000;
      }
    }
  }

  private chooseSpawn(e: Entity): { x: number; z: number; yaw: number } {
    const points = SPAWNS[e.team];
    let best = points[0];
    let bestScore = -Infinity;
    for (const p of points) {
      let nearestEnemy = 60;
      for (const o of this.entities) {
        if (!o.alive || o.team === e.team) continue;
        let ox = o.x;
        let oz = o.z;
        if (o.remote && o.netInit) {
          const lag = clamp((this.time - o.netStamp) / 1000, 0, 0.16);
          ox += o.netVX * lag;
          oz += o.netVZ * lag;
        }
        nearestEnemy = Math.min(nearestEnemy, Math.hypot(ox - p.x, oz - p.z));
      }
      let allyPenalty = 0;
      for (const o of this.entities) {
        if (!o.alive || o.id === e.id || o.team !== e.team) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (d < 1.7) allyPenalty += 14 - d * 6;
      }
      // Prefer the spawn that is deepest in friendly territory as a tiebreaker.
      const depthBonus = teamSide(e.team) * p.x * 0.02;
      const score = nearestEnemy + depthBonus + Math.random() * 2.2 - allyPenalty;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  /* ------------------------------------- bots ------------------------------------- */

  private updateBots(dt: number, now: number): void {
    if (this.phase !== "playing") {
      for (const e of this.entities) {
        if (e.isBot) {
          e.vx = 0;
          e.vz = 0;
        }
      }
      return;
    }
    for (const e of this.entities) {
      if (!e.isBot || !e.bot) continue;
      if (!e.alive) {
        e.vx = 0;
        e.vz = 0;
        if (now >= e.respawnAt) this.respawnEntity(e);
        continue;
      }
      this.updateBot(e, e.bot, dt, now);
    }
  }

  private updateBot(e: Entity, b: BotState, dt: number, now: number): void {
    const diff = DIFFICULTIES[this.rules.difficulty];
    const def = WEAPONS[e.primary];
    const eyeY = e.y + 1.5;

    // Perception tick.
    if (now >= b.nextThinkAt) {
      b.nextThinkAt = now + diff.thinkSec * 1000 * (0.8 + Math.random() * 0.4);
      let best: Entity | null = null;
      let bestDist = Infinity;
      for (const o of this.entities) {
        if (!o.alive || o.team === e.team) continue;
        const d = Math.hypot(o.x - e.x, o.z - e.z);
        if (d > diff.sightRange || d >= bestDist) continue;
        if (hasLineOfSight(e.x, e.z, o.x, o.z)) {
          best = o;
          bestDist = d;
        }
      }
      if (best) {
        if (b.targetId !== best.id) {
          b.targetId = best.id;
          b.reactionUntil = now + diff.reactionSec * 1000 * (0.85 + Math.random() * 0.35);
          b.burstLeft = 0;
        }
        b.visible = true;
      } else {
        b.targetId = null;
        b.visible = false;
        b.burstLeft = 0;
      }
    }

    let target: Entity | null = null;
    if (b.targetId) {
      const t = this.byId.get(b.targetId);
      if (t && t.alive && t.team !== e.team) target = t;
    }
    if (!target) b.visible = false;

    const dxT = target ? target.x - e.x : 0;
    const dzT = target ? target.z - e.z : 0;
    const distT = target ? Math.hypot(dxT, dzT) : Infinity;

    // Desired velocity.
    let dirX = 0;
    let dirZ = 0;
    let speed = 3.8;
    if (target && b.visible) {
      const nx = dxT / Math.max(0.01, distT);
      const nz = dzT / Math.max(0.01, distT);
      if (now >= b.nextStrafeAt) {
        b.strafeDir = Math.random() < 0.5 ? -1 : 1;
        b.nextStrafeAt = now + 650 + Math.random() * 950;
      }
      const advance = distT > 17 ? 0.95 : distT < 6.5 ? -0.95 : 0.12;
      dirX = -nz * b.strafeDir + nx * advance;
      dirZ = nx * b.strafeDir + nz * advance;
      const m = Math.hypot(dirX, dirZ) || 1;
      dirX /= m;
      dirZ /= m;
      speed = distT > 18 ? 3.7 : 3.15;
    } else {
      if (now >= b.nextMoveAt || (Math.hypot(b.moveX - e.x, b.moveZ - e.z) < 1.3 && b.nextMoveAt > 0)) {
        const wp = this.pickWaypoint(e);
        b.moveX = wp[0];
        b.moveZ = wp[1];
        b.nextMoveAt = now + 2300 + Math.random() * 1900;
      }
      const wx = b.moveX - e.x;
      const wz = b.moveZ - e.z;
      const wd = Math.hypot(wx, wz);
      if (wd > 0.4) {
        // If the enemy is already close, converge directly instead of touring waypoints.
        if (target && distT < 11) {
          dirX = dxT / distT;
          dirZ = dzT / distT;
          speed = 3.3;
        } else {
          dirX = wx / wd;
          dirZ = wz / wd;
        }
      }
    }
    const desiredVx = dirX * speed;
    const desiredVz = dirZ * speed;
    const accel = 1 - Math.exp(-9 * dt);
    e.vx += (desiredVx - e.vx) * accel;
    e.vz += (desiredVz - e.vz) * accel;
    const prevX = e.x;
    const prevZ = e.z;
    const c = collideCircle(e.x + e.vx * dt, e.z + e.vz * dt, PLAYER_RADIUS);
    e.x = c.x;
    e.z = c.z;
    if (Math.hypot(e.x - prevX, e.z - prevZ) < 0.03 * dt * 60 && Math.hypot(desiredVx, desiredVz) > 1.2) {
      // Stuck on cover: choose a fresh route soon and slide around it.
      b.nextMoveAt = Math.min(b.nextMoveAt, now + 350);
      const pushAngle = Math.atan2(e.z - (dirZ !== 0 ? e.z + dirZ : e.z + 1), e.x - (dirX !== 0 ? e.x + dirX : e.x + 1));
      e.vx += Math.cos(pushAngle) * 2.1 * dt * 12;
      e.vz += Math.sin(pushAngle) * 2.1 * dt * 12;
    }

    // Facing + firing.
    if (target && b.visible) {
      const desiredYaw = Math.atan2(-dxT, -dzT);
      const aimY = target.y + (Math.random() < diff.headChance ? 1.52 : 1.1);
      const desiredPitch = Math.atan2(aimY - eyeY, distT);
      e.yaw += clamp(angleDelta(e.yaw, desiredYaw), -9 * dt, 9 * dt);
      e.pitch += clamp(desiredPitch - e.pitch, -7 * dt, 7 * dt);
      const facing = Math.abs(angleDelta(e.yaw, desiredYaw));
      if (now >= b.reactionUntil && now >= b.reloadUntil && facing < 0.28 && distT <= Math.min(def.range * 0.9, diff.sightRange)) {
        if (b.burstLeft <= 0) {
          if (now >= b.nextBurstAt) {
            b.burstLeft = def.auto ? Math.floor(diff.burstMin + Math.random() * (diff.burstMax - diff.burstMin + 1)) : 1;
            b.fireAt = now;
          }
        }
        if (b.burstLeft > 0 && now >= b.fireAt) {
          if (b.ammoLeft <= 0) {
            b.ammoLeft = def.mag;
            b.reloadUntil = now + def.reload * 1000;
            b.burstLeft = 0;
            b.nextBurstAt = b.reloadUntil + 80;
          } else {
            this.botFire(e, def, diff, now);
            b.ammoLeft -= 1;
            b.fireAt = now + 60000 / def.rpm;
            b.burstLeft -= 1;
            if (b.burstLeft <= 0) {
              b.nextBurstAt = now + (diff.pauseMin + Math.random() * (diff.pauseMax - diff.pauseMin)) * 1000;
              if (b.ammoLeft <= 0) {
                b.ammoLeft = def.mag;
                b.reloadUntil = now + def.reload * 1000;
                b.nextBurstAt = b.reloadUntil + 100;
              }
            }
            e.spawnProtUntil = 0;
          }
        }
      }
    } else {
      const sp = Math.hypot(e.vx, e.vz);
      if (sp > 0.45) {
        const desiredYaw = Math.atan2(-e.vx, -e.vz);
        e.yaw += clamp(angleDelta(e.yaw, desiredYaw), -6 * dt, 6 * dt);
      }
      e.pitch += clamp(0 - e.pitch, -3 * dt, 3 * dt);
    }
  }

  private pickWaypoint(e: Entity): [number, number] {
    let cx = 0;
    let cz = 0;
    let n = 0;
    for (const o of this.entities) {
      if (o.alive && o.team !== e.team) {
        cx += o.x;
        cz += o.z;
        n++;
      }
    }
    if (n > 0) {
      cx /= n;
      cz /= n;
    } else {
      cx = -teamSide(e.team) * 16;
      cz = (Math.random() - 0.5) * 14;
    }
    let best: [number, number] = WAYPOINTS[0];
    let bestScore = Infinity;
    for (const wp of WAYPOINTS) {
      const dOwn = Math.hypot(wp[0] - e.x, wp[1] - e.z);
      const dEnemy = Math.hypot(wp[0] - cx, wp[1] - cz);
      const advance = teamSide(e.team) * wp[0] * 0.2;
      const score = dOwn * 0.5 + dEnemy * 0.5 + advance + Math.random() * 7.5;
      if (score < bestScore) {
        bestScore = score;
        best = wp;
      }
    }
    return best;
  }

  private botFire(e: Entity, def: WeaponDef, diff: DifficultyDef, now: number): void {
    const eyeY = e.y + 1.5;
    const origin = new THREE.Vector3(e.x, eyeY, e.z);
    const dir = new THREE.Vector3();
    const err = diff.aimError * DEG;
    const muzzX = e.x - Math.sin(e.yaw) * 0.8;
    const muzzZ = e.z - Math.cos(e.yaw) * 0.8;
    const muzzleY = eyeY - 0.28;
    let endX = 0;
    let endY = 0;
    let endZ = 0;
    let haveEnd = false;
    let hitAny = false;
    const pellets = def.pellets;
    for (let p = 0; p < pellets; p++) {
      const yawErr = gauss() * err;
      const pitchErr = gauss() * err * 0.72;
      let yaw = e.yaw + yawErr;
      let pitch = clamp(e.pitch + pitchErr, -1.45, 1.45);
      if (pellets > 1) {
        const sp = def.spreadHip * DEG * Math.sqrt(Math.random());
        const ang = Math.random() * Math.PI * 2;
        yaw += Math.cos(ang) * sp;
        pitch = clamp(pitch + Math.sin(ang) * sp, -1.45, 1.45);
      }
      const cp = Math.cos(pitch);
      dir.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
      const hit = this.raycastShot(origin, dir, def.range, e);
      if (!haveEnd || (hit.kind === "entity" && hit.t < 999)) {
        if (p === 0 || hit.kind === "entity") {
          endX = hit.x;
          endY = hit.y;
          endZ = hit.z;
          haveEnd = true;
        }
      }
      if (hit.kind === "entity" && hit.entity) {
        const dmg = damageAtDistance(def, hit.t) * diff.damageMult * (hit.head ? def.headMult : 1);
        this.applyDamage(hit.entity, dmg, e, def.name, hit.head);
        hitAny = true;
      } else if (hit.kind === "cover" || hit.kind === "floor" || hit.kind === "wall") {
        if (p === 0) this.impacts.spawn(hit.x, hit.y, hit.z, 0.3, 0.14, 0xffdca0);
      }
      if (p === 0) {
        endX = hit.x;
        endY = hit.y;
        endZ = hit.z;
        haveEnd = true;
      }
    }
    if (!haveEnd) return;
    this.tracers.spawn(muzzX, muzzleY, muzzZ, endX, endY, endZ, 0.075, e.team === 0 ? 1 : 0);
    this.impacts.spawn(e.x - Math.sin(e.yaw) * 0.95, eyeY - 0.25 + Math.sin(e.pitch) * 0.3, e.z - Math.cos(e.yaw) * 0.95, 0.3, 0.05, 0xffd489);
    const vol = this.soundVolumeAt(e.x, e.z);
    if (vol > 0.03) this.audio.shot(def.sfx, vol * 0.9);
    if (hitAny && Math.random() < 0.4) this.audio.impact(vol * 0.5);
    e.lastFireAt = now;
  }

  private soundVolumeAt(x: number, z: number): number {
    let d = Infinity;
    for (const v of this.views) {
      const e = v.entity;
      d = Math.min(d, Math.hypot(e.x - x, e.z - z));
    }
    if (!Number.isFinite(d)) return 0;
    return clamp(1 - d / 48, 0.04, 1);
  }

  /* ----------------------------------- remotes ----------------------------------- */

  private updateRemotes(dt: number): void {
    const t = 1 - Math.exp(-16 * dt);
    for (const e of this.entities) {
      if (!e.remote || !e.netInit) continue;
      e.x += (e.netX - e.x) * t;
      e.z += (e.netZ - e.z) * t;
      e.y += (e.netY - e.y) * Math.min(1, t * 1.4);
      e.yaw += angleDelta(e.yaw, e.netYaw) * t;
      e.pitch += (e.netPitch - e.pitch) * t;
      e.vx = e.netVX;
      e.vz = e.netVZ;
    }
  }

  /* ----------------------------------- network ----------------------------------- */

  private sendLocalState(force: boolean): void {
    const client = this.lanClient;
    if (!client || this.mode !== "lan") return;
    const e = this.localEntities[0];
    if (!e) return;
    const now = this.time;
    if (!force && now - e.lastNetSendAt < NET_STATE_MS) return;
    e.lastNetSendAt = now;
    client.send({
      t: "state",
      x: +clamp(e.x, -40, 40).toFixed(2),
      z: +clamp(e.z, -40, 40).toFixed(2),
      y: +clamp(e.y, 0, 3).toFixed(2),
      yaw: +e.yaw.toFixed(3),
      pitch: +clamp(e.pitch, -1.4, 1.4).toFixed(3),
      hp: Math.round(e.hp),
      alive: e.alive,
    });
  }

  private onNetRelay = (from: number, data: Record<string, unknown>): void => {
    if (this.disposed) return;
    const t = data.t;
    if (t === "state") this.onNetState(from, data);
    else if (t === "shoot") this.onNetShoot(from, data);
    else if (t === "hit") this.onNetHit(from, data);
    else if (t === "kill") this.onNetKill(from, data);
  };

  private onNetPeers = (peers: { id: number; name: string }[], hostId: number | null): void => {
    if (this.disposed) return;
    this.hostId = hostId;
    if (this.mode !== "lan" || this.phase !== "playing") return;
    const ids = new Set(peers.map((p) => p.id));
    for (const e of [...this.entities]) {
      if (!e.remote || !e.peerId) continue;
      if (!ids.has(e.peerId)) this.removeRemote(e);
    }
  };

  private onNetHostLeft = (): void => {
    if (this.disposed) return;
    this.emit({ type: "notice", text: "HOST LEFT — MATCH CONTINUES", tone: "warn" });
  };

  private onNetClose = (): void => {
    if (this.disposed) return;
    this.emit({ type: "notice", text: "CONNECTION LOST", tone: "warn" });
  };

  private removeRemote(e: Entity): void {
    this.byId.delete(e.id);
    if (e.peerId > 0) this.byPeer.delete(e.peerId);
    if (e.avatar) {
      this.scene.remove(e.avatar);
      e.avatar.traverse((o) => {
        const sm = o as THREE.Sprite;
        if ((sm as unknown as { isSprite?: boolean }).isSprite && sm.material) {
          const m = sm.material as THREE.SpriteMaterial;
          m.map?.dispose();
          m.dispose();
        }
      });
      if (e.avatarMat) e.avatarMat.dispose();
      e.avatar = null;
      e.avatarMat = null;
    }
    const idx = this.entities.indexOf(e);
    if (idx >= 0) this.entities.splice(idx, 1);
  }

  private onNetState(from: number, d: Record<string, unknown>): void {
    const e = this.byPeer.get(from);
    if (!e || !e.remote) return;
    const now = this.time;
    const nx = clamp(finite(d.x, e.netX), -ARENA.playX, ARENA.playX);
    const nz = clamp(finite(d.z, e.netZ), -ARENA.playZ, ARENA.playZ);
    const ny = clamp(finite(d.y, 0), 0, 2.5);
    const nyaw = finite(d.yaw, e.netYaw);
    const npitch = clamp(finite(d.pitch, 0), -1.4, 1.4);
    const alive = d.alive === true;
    const hp = clamp(finite(d.hp, e.netHp), 0, 100);
    if (e.netStamp > 0) {
      const dtS = (now - e.netStamp) / 1000;
      if (dtS > 0.012 && dtS < 1.2) {
        e.netVX = e.netVX * 0.25 + clamp((nx - e.netX) / dtS, -8, 8) * 0.75;
        e.netVZ = e.netVZ * 0.25 + clamp((nz - e.netZ) / dtS, -8, 8) * 0.75;
      } else {
        e.netVX = 0;
        e.netVZ = 0;
      }
    }
    e.netStamp = now;
    e.netX = nx;
    e.netZ = nz;
    e.netY = ny;
    e.netYaw = nyaw;
    e.netPitch = npitch;
    e.netHp = hp;
    e.netAlive = alive;
    if (!e.netInit) {
      e.netInit = true;
      e.x = nx;
      e.z = nz;
      e.y = ny;
      e.yaw = nyaw;
      e.pitch = npitch;
      e.alive = alive;
    }
    if (alive && !e.alive) {
      e.x = nx;
      e.z = nz;
      e.y = ny;
      e.yaw = nyaw;
      e.pitch = 0;
      e.hp = hp;
      e.alive = true;
      e.diedAt = 0;
      e.spawnProtUntil = now + 300;
    } else if (!alive && e.alive) {
      if (e.hp > 0) e.hp = 0;
      e.alive = false;
      e.diedAt = now;
    } else if (alive) {
      e.hp = hp;
    }
  }

  private onNetShoot(from: number, d: Record<string, unknown>): void {
    const shooter = this.byPeer.get(from);
    const w = asWeapon(d.w);
    const def = WEAPONS[w];
    const ox = clamp(finite(d.ox, 0), -80, 80);
    const oy = clamp(finite(d.oy, 1.5), -5, 40);
    const oz = clamp(finite(d.oz, 0), -80, 80);
    const ex = clamp(finite(d.ex, 0), -80, 80);
    const ey = clamp(finite(d.ey, 1.5), -5, 45);
    const ez = clamp(finite(d.ez, 0), -80, 80);
    const myTeam = this.localEntities[0]?.team ?? 0;
    const color = shooter && shooter.team === myTeam ? 1 : 0;
    this.tracers.spawn(ox, oy, oz, ex, ey, ez, 0.075, color);
    if (d.imp === true) this.impacts.spawn(ex, ey, ez, 0.32, 0.15, 0xffdca0);
    const dist = shooter ? Math.hypot(shooter.x - (this.localEntities[0]?.x ?? 0), shooter.z - (this.localEntities[0]?.z ?? 0)) : 20;
    const vol = clamp(1 - dist / 48, 0.05, 1);
    if (shooter) {
      shooter.lastFireAt = this.time;
      this.audio.shot(def.sfx, vol);
    } else {
      this.audio.shot(def.sfx, vol * 0.6);
    }
  }

  private onNetHit(from: number, d: Record<string, unknown>): void {
    if (Number(d.targetId) !== this.myPeerId) return;
    const me = this.localEntities[0];
    if (!me || !me.alive || this.phase !== "playing") return;
    if (me.spawnProtUntil > this.time) return;
    const dmg = clamp(Math.round(finite(d.dmg, 0)), 1, 160);
    const killerName = typeof d.killerName === "string" ? d.killerName.slice(0, 16) : "OPERATOR";
    const killerTeam = asTeam(d.killerTeam, ((1 - me.team) as Team));
    const killerPeerId = Math.floor(finite(d.killerPeerId, from));
    const weaponName = typeof d.weaponName === "string" ? d.weaponName.slice(0, 24) : "VK-7 VULCAN";
    const headshot = d.headshot === true;
    const now = this.time;
    me.hp = Math.max(0, me.hp - dmg);
    me.hitFlashUntil = now + 150;
    const v = this.views[0];
    if (v) v.shake = Math.max(v.shake, headshot ? 0.55 : 0.34);
    if (me.hp > 0) {
      this.audio.hurt(0.9);
      this.haptic(14);
      return;
    }
    // Fatal hit: this client is authoritative for its own death.
    const killer = this.byPeer.get(killerPeerId) ?? null;
    this.markDead(me, killerName);
    this.recordKill({
      killer,
      killerName,
      killerTeam,
      killerPeerId,
      victim: me,
      victimName: me.name,
      victimTeam: me.team,
      victimPeerId: this.myPeerId,
      weaponName,
      headshot,
    });
    this.lanClient?.send({
      t: "kill",
      killerPeerId,
      killerName,
      killerTeam,
      victimPeerId: this.myPeerId,
      victimName: me.name,
      victimTeam: me.team,
      weaponName,
      headshot,
    });
    this.sendLocalState(true);
  }

  private onNetKill(from: number, d: Record<string, unknown>): void {
    const killerPeerId = Math.floor(finite(d.killerPeerId, from));
    const victimPeerId = Math.floor(finite(d.victimPeerId, -1));
    const killerName = typeof d.killerName === "string" ? d.killerName.slice(0, 16) : "OPERATOR";
    const victimName = typeof d.victimName === "string" ? d.victimName.slice(0, 16) : "OPERATOR";
    const killerTeam = asTeam(d.killerTeam, 0);
    const victimTeam = asTeam(d.victimTeam, 1);
    const weaponName = typeof d.weaponName === "string" ? d.weaponName.slice(0, 24) : "VK-7 VULCAN";
    const headshot = d.headshot === true;
    const killer = this.byPeer.get(killerPeerId) ?? null;
    const victim = this.byPeer.get(victimPeerId) ?? null;
    if (victim && victim.isLocal) return; // own death is recorded locally before broadcasting
    if (victim && victim.alive) {
      victim.alive = false;
      victim.hp = 0;
      victim.diedAt = this.time;
      victim.killedBy = killerName;
      victim.vx = 0;
      victim.vz = 0;
      victim.vy = 0;
    }
    this.recordKill({
      killer,
      killerName,
      killerTeam,
      killerPeerId,
      victim,
      victimName,
      victimTeam,
      victimPeerId,
      weaponName,
      headshot,
    });
  }

  /* ----------------------------------- avatars ----------------------------------- */

  private updateAvatars(dt: number, now: number): void {
    for (const e of this.entities) {
      if (!e.avatar) continue;
      if (!e.alive) {
        e.avatar.visible = false;
        continue;
      }
      const speed = e.remote ? Math.hypot(e.netVX, e.netVZ) : Math.hypot(e.vx, e.vz);
      e.walkPhase += speed * 2.1 * dt;
      const bob = Math.sin(e.walkPhase * 2) * 0.028 * clamp(speed / 4, 0, 1.1);
      e.avatar.position.set(e.x, e.y + bob, e.z);
      e.avatar.rotation.y = e.yaw;
      if (e.avatarMat) {
        if (now < e.hitFlashUntil) e.avatarMat.emissive.setHex(0x7a3014);
        else if (e.spawnProtUntil > now) e.avatarMat.emissive.setHex(0x0e2630);
        else e.avatarMat.emissive.setHex(0x000000);
      }
    }
  }

  /* ---------------------------------- view update ---------------------------------- */

  private updateView(v: ViewState, dt: number, now: number): void {
    const e = v.entity;
    const def = this.currentDef(e);

    // ADS blend.
    const wantAds = v.input.ads && e.alive && this.phase === "playing" && !this.inputBlocked && e.reloadEnd <= now;
    v.ads = moveToward(v.ads, wantAds ? 1 : 0, dt * (wantAds ? 9 : 8));
    const ads = easeInOut(clamp(v.ads, 0, 1));

    // View-model recoil spring.
    v.kickVel -= (v.kick * 175 + v.kickVel * 19) * dt;
    v.kick += v.kickVel * dt;
    v.kick = clamp(v.kick, -0.05, 0.2);
    v.shake = Math.max(0, v.shake - dt * 2.3);
    v.deathDrop = moveToward(v.deathDrop, e.alive ? 0 : 1, dt * 3.4);

    const speed = Math.min(1.15, Math.hypot(e.vx, e.vz) / 4.2);
    if (e.alive && e.y <= 0.02) v.bob += dt * (3.2 + speed * 6.4);
    const bobAmt = speed * (1 - ads * 0.75) * (e.y <= 0.02 ? 1 : 0.2);
    const bobY = Math.abs(Math.sin(v.bob)) * 0.008 * bobAmt;
    const swayX = Math.sin(v.bob) * 0.007 * bobAmt;
    const phaseEnded = this.phase === "ended";
    const scoped = def.id === "longbow" && v.ads > 0.55;

    // Camera.
    const cam = v.camera;
    const shakeX = v.shake > 0.001 ? (Math.random() * 2 - 1) * v.shake * 0.03 : 0;
    const shakeY = v.shake > 0.001 ? (Math.random() * 2 - 1) * v.shake * 0.03 : 0;
    cam.position.set(e.x + shakeX, ARENA.eye + e.y + bobY - v.deathDrop * 1.15 + shakeY, e.z);
    cam.rotation.set(e.pitch, e.yaw, (Math.random() * 2 - 1) * v.shake * 0.02, "YXZ");
    cam.updateMatrixWorld();

    // FOV blend (the scope overlay takes over on the DMR).
    const baseFov = this.mode === "split" ? SPLIT_FOV : DEFAULT_FOV;
    const targetFov = baseFov * (1 - (1 - def.zoom) * ads);
    const nextFov = v.fov + (targetFov - v.fov) * (1 - Math.exp(-14 * dt));
    if (Math.abs(nextFov - v.fov) > 0.005) {
      v.fov = nextFov;
      cam.fov = nextFov;
      cam.updateProjectionMatrix();
      v.vmCamera.fov = nextFov;
      v.vmCamera.updateProjectionMatrix();
    }

    // View-model transform.
    const spec = GUN_VIEWS[def.id];
    const gunShown = e.alive && !scoped && !phaseEnded;
    const gx = lerp(spec.hip[0], spec.ads[0], ads) + swayX;
    const gy = lerp(spec.hip[1], spec.ads[1], ads) + bobY + v.kick * 0.23;
    const gz = lerp(spec.hip[2], spec.ads[2], ads) + v.kick * 0.9;
    v.gunRoot.position.set(gx, gy, gz);
    const rx = lerp(spec.hipRot[0], spec.adsRot[0], ads) + v.kick * 1.5;
    const ry = lerp(spec.hipRot[1], spec.adsRot[1], ads) * (1 - ads * 0.8) + Math.sin(v.bob) * 0.006 * bobAmt;
    const rz = lerp(spec.hipRot[2], spec.adsRot[2], ads) - v.input.moveX * 0.025 * (1 - ads);
    v.gunRoot.rotation.set(rx, ry, rz);
    v.gunRoot.visible = e.alive;

    for (const id of ALL_WEAPONS) {
      const m = v.gunMeshes[id];
      if (!m) continue;
      const visible = gunShown && id === def.id;
      if (m.visible !== visible) m.visible = visible;
    }
    const flashing = gunShown && now - v.lastFlashAt < 52;
    v.flash.visible = flashing;
    if (flashing) {
      v.flash.position.set(spec.muzzle[0], spec.muzzle[1], spec.muzzle[2] - 0.03);
    }
  }

  /* ------------------------------------ render ------------------------------------ */

  private render(): void {
    const r = this.renderer;
    const W = this.cssW;
    const H = this.cssH;
    r.setScissorTest(false);
    r.setViewport(0, 0, W, H);
    r.clear(true, true, true);

    const half = Math.floor(W / 2);
    const viewRect = (i: number): [number, number] => {
      if (this.mode !== "split") return [0, W];
      return i === 0 ? [0, half] : [half, W - half];
    };

    for (const v of this.views) {
      const [vx, vw] = viewRect(v.index);
      r.setViewport(vx, 0, vw, H);
      r.setScissor(vx, 0, vw, H);
      r.setScissorTest(true);
      for (const e of this.entities) {
        if (e.avatar) e.avatar.visible = e.alive && e.id !== v.entity.id;
      }
      r.render(this.scene, v.camera);
    }
    // View models are drawn with a cleared depth buffer so they never clip into walls.
    for (const v of this.views) {
      const [vx, vw] = viewRect(v.index);
      r.setViewport(vx, 0, vw, H);
      r.setScissor(vx, 0, vw, H);
      r.setScissorTest(true);
      r.clearDepth();
      r.render(v.vmScene, v.vmCamera);
    }
    r.setScissorTest(false);
  }

  /* ------------------------------------- HUD ------------------------------------- */

  private emit(ev: GameEvent): void {
    try {
      this.callbacks.onEvent(ev);
    } catch {
      /* never let UI errors take the frame loop down */
    }
  }

  private haptic(ms: number): void {
    if (!this.settings.haptics) return;
    try {
      const nav = navigator as Navigator & { vibrate?: (pattern: number | number[]) => boolean };
      if (typeof nav.vibrate === "function") nav.vibrate(ms);
    } catch {
      /* haptics unsupported */
    }
  }

  private buildHud(): HudData {
    const now = this.time;
    const allyTeam = this.localEntities[0]?.team ?? 0;
    const ref = this.localEntities[0];
    const locals: LocalHud[] = [];
    for (const v of this.views) {
      const e = v.entity;
      const def = this.currentDef(e);
      locals.push({
        index: v.index,
        id: e.id,
        name: e.name,
        team: e.team,
        hp: Math.max(0, Math.round(e.hp)),
        alive: e.alive,
        respawnIn: e.alive ? 0 : Math.max(0, (e.respawnAt - now) / 1000),
        killedBy: e.killedBy,
        ammo: e.ammo[e.slot],
        magSize: def.mag,
        weaponId: def.id,
        weaponName: def.name,
        weaponRole: def.role,
        weaponSlot: e.slot,
        reloading: e.reloadEnd > now,
        reloadProgress: e.reloadEnd > now ? clamp((now - e.reloadStart) / Math.max(1, e.reloadEnd - e.reloadStart), 0, 1) : 0,
        ads: v.input.ads && e.alive,
        kills: e.kills,
        deaths: e.deaths,
        streak: e.streak,
        spawnShield: e.alive ? Math.max(0, (e.spawnProtUntil - now) / 1000) : 0,
      });
    }

    const players: HudPlayer[] = [];
    if (this.mode === "lan") {
      for (const row of this.lanRoster) {
        const st = this.lanStats.get(row.peerId) ?? { kills: 0, deaths: 0 };
        players.push({
          key: `p${row.peerId}`,
          peerId: row.peerId,
          name: row.name,
          team: row.team,
          kills: st.kills,
          deaths: st.deaths,
          local: row.peerId === this.myPeerId,
        });
      }
    } else {
      for (const e of this.entities) {
        players.push({
          key: e.id,
          peerId: undefined,
          name: e.name,
          team: e.team,
          kills: e.kills,
          deaths: e.deaths,
          local: e.isLocal,
        });
      }
    }
    players.sort((a, b) => a.team - b.team || b.kills - a.kills || a.deaths - b.deaths || a.name.localeCompare(b.name));

    const dots: HudDot[] = [];
    for (const e of this.entities) {
      if (!e.alive) continue;
      const d = ref ? Math.hypot(e.x - ref.x, e.z - ref.z) : 99;
      const visible = e.isLocal || e.team === allyTeam || now - e.lastFireAt < 1800 || d < 9;
      dots.push({ x: e.x, z: e.z, yaw: e.yaw, team: e.team, local: e.isLocal, alive: e.alive, visible });
    }

    return {
      mode: this.mode,
      phase: this.phase,
      countdown: this.phase === "countdown" ? Math.max(0, Math.ceil((this.phaseEndsAt - now) / 1000)) : 0,
      timeLeft: this.timeLeft,
      scores: [this.scores[0], this.scores[1]],
      target: this.rules.killTarget,
      locals,
      players,
      dots,
      fps: Math.round(this.fpsValue),
      resScale: Math.round(this.effectiveDpr * 100) / 100,
      pointerLocked: this.pointerLocked,
      gyroActive: this.settings.gyroEnabled && this.mode !== "split" && gyro.live,
      myPeerId: this.myPeerId,
      hostId: this.hostId,
      online: this.mode === "lan",
    };
  }

  private pushHud(force: boolean): void {
    const now = this.time;
    if (!force && now - this.lastHudPush < 90) return;
    this.lastHudPush = now;
    try {
      this.callbacks.onHud(this.buildHud());
    } catch {
      /* keep the loop alive if the HUD throws */
    }
  }

  /* ------------------------------------ dispose ------------------------------------ */

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.detachEvents();
    if (this.pointerLocked) {
      this.ignoreUnlock = true;
      try {
        document.exitPointerLock();
      } catch {
        /* ignore */
      }
    }
    if (this.lanClient) this.lanClient.setHandlers({});
    gyro.reset();
    this.audio.dispose();
    this.tracers.dispose();
    this.impacts.dispose();

    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    const sweep = (obj: THREE.Object3D): void => {
      obj.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const geom = (mesh as unknown as { geometry?: THREE.BufferGeometry }).geometry;
        if (geom && !geos.has(geom)) {
          geos.add(geom);
          geom.dispose();
        }
        const mo = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
        const list = Array.isArray(mo) ? mo : mo ? [mo] : [];
        for (const m of list) {
          if (mats.has(m)) continue;
          mats.add(m);
          const mm = m as THREE.MeshBasicMaterial;
          mm.map?.dispose();
          m.dispose();
        }
      });
    };
    sweep(this.scene);
    for (const v of this.views) sweep(v.vmScene);
    this.glowTex.dispose();
    this.entities = [];
    this.views = [];
    this.byId.clear();
    this.byPeer.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/* --------------------------------- helpers --------------------------------- */

function rayBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): number {
  let tmin = 0;
  let tmax = Infinity;
  const axes: [number, number, number, number][] = [
    [ox, dx, minX, maxX],
    [oy, dy, minY, maxY],
    [oz, dz, minZ, maxZ],
  ];
  for (const [o, d, mn, mx] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o < mn || o > mx) return -1;
    } else {
      let t1 = (mn - o) / d;
      let t2 = (mx - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin > 0 ? tmin : tmax > 0 ? 0.001 : -1;
}


