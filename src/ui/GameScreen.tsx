import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TEAMS, WEAPONS, formatTime } from "@/game/config";
import { GameEngine } from "@/game/engine";
import { gyro } from "@/game/gyro";
import type { GameConfig, GameEvent, HudData, LocalHud, Settings, Team } from "@/game/types";
import { cn } from "@/utils/cn";
import Minimap from "./Minimap";
import SettingsPanel from "./SettingsPanel";
import { KeyCap, Icon, Modal, Spinner } from "./primitives";
import { LookLayer, TouchControls, type GameActions } from "./TouchControls";

interface GameScreenProps {
  config: GameConfig;
  settings: Settings;
  onSettingsChange: (settings: Settings) => void;
  onExit: () => void;
  onRestart: () => void;
}

interface FeedItem {
  id: number;
  killerName: string;
  victimName: string;
  killerTeam: Team;
  victimTeam: Team;
  weapon: string;
  headshot: boolean;
  local: boolean;
  view: number;
}

interface ToastItem {
  id: number;
  text: string;
  tone: "good" | "info" | "warn";
}

interface HitMark {
  key: number;
  headshot: boolean;
  kill: boolean;
}

const TOAST_TONE: Record<ToastItem["tone"], string> = {
  good: "#e6ffb0",
  info: "#d7f2f5",
  warn: "#ffc46b",
};

function shortWeapon(name: string): string {
  const def = Object.values(WEAPONS).find((w) => w.name === name);
  return def ? def.short : name.split(" ").slice(0, 2).join(" ");
}

function teamColor(team: Team): string {
  return TEAMS[team]?.css ?? "#fff";
}

function KdText({ kills, deaths }: { kills: number; deaths: number }) {
  return <span className="num">{(kills / Math.max(1, deaths)).toFixed(2)}</span>;
}

export default function GameScreen({ config, settings, onSettingsChange, onExit, onRestart }: GameScreenProps) {
  const mode = config.mode;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [hud, setHud] = useState<HudData | null>(null);
  const hudRef = useRef<HudData | null>(null);
  hudRef.current = hud;
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const [pausePanel, setPausePanel] = useState<"main" | "settings">("main");
  const pausePanelRef = useRef<"main" | "settings">("main");
  pausePanelRef.current = pausePanel;
  const [showScore, setShowScore] = useState(false);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [hits, setHits] = useState<Record<number, HitMark>>({});
  const [portrait, setPortrait] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  const feedSeq = useRef(0);
  const toastSeq = useRef(0);
  const hitSeq = useRef(0);
  const [isTouch] = useState<boolean>(
    () => typeof window !== "undefined" && ((window.matchMedia && window.matchMedia("(pointer: coarse)").matches) || navigator.maxTouchPoints > 0),
  );
  const showTouch = settings.touchControls === "always" || (settings.touchControls === "auto" && isTouch);

  const actions = useMemo<GameActions>(
    () => ({
      setMove: (view, x, y) => engineRef.current?.setMove(view, x, y),
      lookBy: (view, dx, dy) => engineRef.current?.lookBy(view, dx, dy, "touch"),
      setFiring: (view, down) => engineRef.current?.setFiring(view, down),
      toggleAds: (view) => engineRef.current?.toggleAds(view),
      jump: (view) => engineRef.current?.jump(view),
      reload: (view) => engineRef.current?.reload(view),
      switchWeapon: (view) => engineRef.current?.switchWeapon(view),
    }),
    [],
  );

  const handleEngineEvent = useCallback((ev: GameEvent) => {
    if (ev.type === "hit") {
      const key = ++hitSeq.current;
      setHits((prev) => ({ ...prev, [ev.view]: { key, headshot: ev.headshot, kill: ev.kill } }));
      return;
    }
    if (ev.type === "notice") {
      const id = ++toastSeq.current;
      setToasts((prev) => [...prev.slice(-2), { id, text: ev.text, tone: ev.tone }]);
      window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 2500);
      return;
    }
    const id = ++feedSeq.current;
    const item: FeedItem = {
      id,
      killerName: ev.killerName,
      victimName: ev.victimName,
      killerTeam: ev.killerTeam,
      victimTeam: ev.victimTeam,
      weapon: shortWeapon(ev.weaponName),
      headshot: ev.headshot,
      local: ev.local,
      view: ev.view,
    };
    setFeed((prev) => [item, ...prev].slice(0, 5));
    window.setTimeout(() => setFeed((prev) => prev.filter((f) => f.id !== id)), 5800);
  }, []);

  const openPause = useCallback(() => {
    setPausePanel("main");
    setPaused(true);
  }, []);

  const resumeGame = useCallback(() => {
    setPausePanel("main");
    setPaused(false);
    try {
      if (window.matchMedia && window.matchMedia("(pointer: fine)").matches) engineRef.current?.requestPointerLock();
    } catch {
      /* pointer lock is best-effort */
    }
  }, []);

  /* Engine lifecycle: exactly one engine per mounted match. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: GameEngine | null = null;
    try {
      engine = new GameEngine(canvas, { ...config, settings: settingsRef.current }, {
        onHud: (next) => setHud(next),
        onEvent: handleEngineEvent,
        onPointerLockLost: () => {
          if (config.mode !== "split") openPause();
        },
      });
      engineRef.current = engine;
    } catch (err) {
      console.error("Arena Zero failed to start", err);
      setInitError(err instanceof Error ? err.message : "WebGL could not be initialised on this device.");
    }
    return () => {
      engineRef.current = null;
      try {
        engine?.dispose();
      } catch {
        /* ignore disposal errors during unmount */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (hudRef.current?.phase === "ended") return;
    engine.setPaused(paused, mode === "lan");
  }, [paused, mode]);

  useEffect(() => {
    if (hud?.phase !== "ended") return;
    if (pausedRef.current) setPaused(false);
    setPausePanel("main");
    setShowScore(false);
    engineRef.current?.setPaused(true);
  }, [hud?.phase]);

  /* Keyboard: Esc toggles the menu, Tab holds the scoreboard. */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const h = hudRef.current;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (e.code === "Tab") {
        if (h?.phase === "playing" && !pausedRef.current) {
          e.preventDefault();
          setShowScore(true);
        }
        return;
      }
      if (e.code === "Escape" && !e.repeat) {
        if (!h || h.phase !== "playing") return;
        if (pausedRef.current) {
          e.preventDefault();
          if (pausePanelRef.current === "settings") setPausePanel("main");
          else resumeGame();
        } else {
          e.preventDefault();
          openPause();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Tab") setShowScore(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        const h = hudRef.current;
        if (h?.phase === "playing" && !pausedRef.current) openPause();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [openPause, resumeGame]);

  useEffect(() => {
    const update = () => setPortrait(window.innerHeight > window.innerWidth);
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  const leaveMatch = useCallback(() => {
    onExit();
  }, [onExit]);

  /* ------------------------------ derived HUD values ------------------------------ */

  const localList = hud?.locals ?? [];
  const first = localList[0];
  const ended = hud?.phase === "ended";
  const countdown = hud?.phase === "countdown" && !paused;
  const scoreVisible = !!hud && hud.phase === "playing" && !paused && showScore;
  const winner: Team | null = hud ? (hud.scores[0] > hud.scores[1] ? 0 : hud.scores[1] > hud.scores[0] ? 1 : null) : null;
  const topPlayerKey = hud ? [...hud.players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)[0]?.key : undefined;

  const resultLabel = (() => {
    if (!hud || !first) return "";
    if (mode === "split") {
      if (winner === null) return "DRAW";
      return winner === 0 ? "PLAYER 1 WINS" : "PLAYER 2 WINS";
    }
    if (winner === null) return "DRAW";
    return winner === first.team ? "VICTORY" : "DEFEAT";
  })();
  const resultColor = resultLabel === "DRAW" ? "#e9eef0" : mode === "split" ? teamColor(winner ?? 0) : resultLabel === "VICTORY" ? "#8ff5ec" : "#ff9a80";

  /* ------------------------------ per-view overlay JSX ------------------------------ */

  const renderViewOverlay = (i: number) => {
    if (!hud) return null;
    const local: LocalHud | undefined = hud.locals[i];
    if (!local) return null;
    const hp = Math.max(0, Math.min(100, local.hp));
    const vig = !local.alive ? 0.9 : Math.max(0, (55 - hp) / 55) * 0.78;
    const scoped = local.ads && local.weaponId === "longbow" && local.alive && hud.phase === "playing";
    const hit = hits[i];
    const shield = local.spawnShield;

    return (
      <>
        <div className="vignette-red pointer-events-none absolute inset-0 z-[1]" style={{ opacity: vig }} aria-hidden="true" />

        {scoped ? (
          <div className="pointer-events-none absolute inset-0 z-[4]" aria-hidden="true">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(0,0,0,0)_0%,rgba(0,0,0,0)_29%,rgba(2,5,6,.72)_35%,rgba(1,3,4,.97)_47%,#000_60%)]" />
            <div className="absolute left-1/2 top-1/2 h-px w-[64%] max-w-[620px] -translate-x-1/2 -translate-y-1/2 bg-white/80" />
            <div className="absolute left-1/2 top-1/2 h-[64%] w-px -translate-x-1/2 -translate-y-1/2 bg-white/80" />
            <div className="absolute left-1/2 top-1/2 h-[6px] w-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ember shadow-[0_0_8px_rgba(255,106,31,.9)]" />
            <div className="absolute left-1/2 top-1/2 h-px w-[22px] -translate-x-1/2 -translate-y-1/2 bg-white/50" />
            <div className="absolute left-1/2 top-1/2 h-[22px] w-px -translate-x-1/2 -translate-y-1/2 bg-white/50" />
            {[30, 42].map((off) => (
              <span key={off}>
                <span className="absolute left-1/2 top-1/2 h-px w-[10px] -translate-y-1/2 bg-white/55" style={{ marginLeft: off }} />
                <span className="absolute left-1/2 top-1/2 h-px w-[10px] -translate-y-1/2 bg-white/55" style={{ marginLeft: -off - 10 }} />
                <span className="absolute left-1/2 top-1/2 h-[10px] w-px -translate-x-1/2 bg-white/55" style={{ marginTop: off }} />
                <span className="absolute left-1/2 top-1/2 h-[10px] w-px -translate-x-1/2 bg-white/55" style={{ marginTop: -off - 10 }} />
              </span>
            ))}
            <div className="absolute left-1/2 top-1/2 h-[34vmin] w-[34vmin] max-h-[320px] max-w-[320px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.06]" />
          </div>
        ) : null}

        {local.alive && hud.phase !== "ended" && !scoped ? (
          <div
            className="pointer-events-none absolute left-1/2 top-1/2 z-[3] h-10 w-10 -translate-x-1/2 -translate-y-1/2"
            style={{ transform: `translate(-50%, -50%) scale(${local.ads ? 0.84 : 1})`, opacity: local.ads ? 0.72 : 0.95 }}
            aria-hidden="true"
          >
            <span className="absolute left-1/2 top-1/2 h-[3px] w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,.95)]" />
            <span className="absolute left-1/2 top-[7px] h-[7px] w-[2px] -translate-x-1/2 rounded-[1px] bg-white shadow-[0_0_3px_rgba(0,0,0,.9)]" />
            <span className="absolute left-1/2 bottom-[7px] h-[7px] w-[2px] -translate-x-1/2 rounded-[1px] bg-white shadow-[0_0_3px_rgba(0,0,0,.9)]" />
            <span className="absolute left-[7px] top-1/2 h-[2px] w-[7px] -translate-y-1/2 rounded-[1px] bg-white shadow-[0_0_3px_rgba(0,0,0,.9)]" />
            <span className="absolute right-[7px] top-1/2 h-[2px] w-[7px] -translate-y-1/2 rounded-[1px] bg-white shadow-[0_0_3px_rgba(0,0,0,.9)]" />
          </div>
        ) : null}

        {hit && local.alive && hud.phase !== "ended" ? (
          <div key={hit.key} className="anim-hit pointer-events-none absolute left-1/2 top-1/2 z-[5] h-14 w-14 -translate-x-1/2 -translate-y-1/2" aria-hidden="true">
            {[0, 90, 180, 270].map((deg) => (
              <span
                key={deg}
                className="absolute left-1/2 top-1/2 h-[2.5px] w-[3px] rounded-[1px]"
                style={{
                  background: hit.headshot ? "#ff6b52" : hit.kill ? "#ffcf6b" : "#f4fbfc",
                  transform: `rotate(${deg}deg) translate(15px, -50%)`,
                  height: 15,
                  width: 2.5,
                  boxShadow: "0 0 4px rgba(0,0,0,.9)",
                }}
              />
            ))}
          </div>
        ) : null}

        {!local.alive && hud.phase === "playing" ? (
          <div className="pointer-events-none absolute inset-0 z-[6] flex flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_45%,rgba(8,12,14,.5),rgba(3,6,8,.9))] px-3 text-center">
            <div className="eyebrow">{mode === "split" ? `PLAYER ${i + 1} DOWN` : "YOU ARE DOWN"}</div>
            <div className="mt-2 max-w-full truncate font-display text-[1.6rem] leading-none tracking-wide text-[#ffb598] sm:text-4xl">
              KILLED BY {local.killedBy || "THE ARENA"}
            </div>
            <div className="mt-3 flex items-center gap-2 font-display text-lg tracking-wide text-white/90 sm:text-2xl">
              <Icon name="refresh" className="anim-spin h-4 w-4 text-ember" />
              REDEPLOYING IN <span className="num text-ember">{Math.max(0, local.respawnIn).toFixed(1)}</span>
            </div>
            <div className="mt-3 h-1 w-40 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-ember transition-[width] duration-150" style={{ width: `${Math.min(100, Math.max(0, 100 - (local.respawnIn / 2.35) * 100))}%` }} />
            </div>
          </div>
        ) : null}

        {mode === "split" ? (
          <div className="pointer-events-none absolute inset-x-2 top-[max(7px,env(safe-area-inset-top))] z-[2] flex flex-col items-center gap-1.5">
            <div className="hud-glass flex items-center gap-2.5 rounded-xl px-2.5 py-1">
              <span className="font-display text-[17px] leading-none" style={{ color: TEAMS[0].css }}>{hud.scores[0]}</span>
              <span className="num font-display text-[19px] leading-none text-white">{formatTime(hud.timeLeft)}</span>
              <span className="font-display text-[17px] leading-none" style={{ color: TEAMS[1].css }}>{hud.scores[1]}</span>
            </div>
            <div className="hud-glass flex w-full max-w-[232px] items-center gap-2 rounded-lg px-2 py-1.5">
              <span className="shrink-0 font-display text-[12px] leading-none tracking-[0.08em]" style={{ color: teamColor(local.team) }}>
                P{i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="h-[5px] w-full overflow-hidden rounded-full bg-black/60 ring-1 ring-white/10">
                  <div
                    className="h-full rounded-full transition-[width] duration-150"
                    style={{ width: `${hp}%`, background: hp > 55 ? "#e9f2f3" : hp > 25 ? "#ffb13d" : "#ff5a46" }}
                  />
                  {local.reloading ? <div className="-mt-[5px] h-full rounded-full bg-ember/85 transition-[width]" style={{ width: `${local.reloadProgress * 100}%` }} /> : null}
                </div>
              </div>
              <span className="num shrink-0 text-[11.5px] font-semibold leading-none text-white">
                {local.ammo}
                <span className="text-white/35">/{local.magSize}</span>
              </span>
            </div>
            <div className="flex w-full max-w-[232px] items-center justify-between gap-2 px-1 text-[8px] font-semibold tracking-[0.14em] text-white/42">
              <span className="truncate">{local.weaponName}</span>
              {!local.alive ? null : shield > 0.05 ? <span className="shrink-0 text-azure">SHIELD {shield.toFixed(1)}</span> : local.reloading ? <span className="shrink-0 text-ember">RELOADING</span> : local.ads ? <span className="shrink-0 text-azure">ADS</span> : null}
            </div>
          </div>
        ) : null}
      </>
    );
  };

  /* ------------------------------------ render ------------------------------------ */

  if (initError) {
    return (
      <div className="flex h-[100dvh] w-full flex-col items-center justify-center gap-4 bg-[#05090b] px-6 text-center text-white">
        <Icon name="warning" className="h-9 w-9 text-ember" />
        <h1 className="font-display text-4xl tracking-wide">ARENA UNAVAILABLE</h1>
        <p className="max-w-md text-[13px] leading-relaxed text-white/55">
          This browser could not start the 3D renderer ({initError}). Enable hardware acceleration / WebGL, close other heavy tabs and try again. On Android, update Android System WebView.
        </p>
        <button type="button" className="btn btn-primary mt-2" onClick={leaveMatch}>
          BACK TO BASE
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-[100dvh] w-full select-none overflow-hidden bg-[#05090b] text-white" style={{ touchAction: "none" }}>
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" aria-label="Arena Zero game view" />

      {/* Pointer look / touch look surfaces sit directly above the canvas. */}
      {mode === "split" ? (
        <>
          <LookLayer view={0} actions={actions} className="inset-y-0 left-0 z-10 w-1/2" />
          <LookLayer view={1} actions={actions} className="inset-y-0 left-1/2 z-10 w-1/2" />
          <div className="pointer-events-none absolute inset-y-0 left-1/2 z-[14] w-px bg-white/10" aria-hidden="true" />
        </>
      ) : (
        <LookLayer view={0} actions={actions} className="inset-0 z-10" />
      )}

      {!hud ? (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#05090b]">
          <Spinner className="h-6 w-6" />
          <div className="font-display text-2xl tracking-[0.16em] text-white/70">ENTERING FOUNDRY 09</div>
          <div className="text-[11px] tracking-[0.18em] text-white/30">BUILDING THE YARD</div>
        </div>
      ) : (
        <>
          {/* per-view overlays and split-screen panes */}
          {mode === "split" ? (
            [0, 1].map((i) => (
              <div key={i} className={cn("pointer-events-none absolute inset-y-0 z-20 overflow-hidden", i === 0 ? "left-0 w-1/2" : "left-1/2 w-1/2")}>
                {renderViewOverlay(i)}
                {showTouch && first ? (
                  // Inset the controls from the centre seam so the two players' thumbs stay apart.
                  <div className="absolute inset-y-0" style={i === 0 ? { left: 0, right: 16 } : { left: 16, right: 0 }}>
                    <TouchControls view={i} actions={actions} compact adsActive={!!hud.locals[i]?.ads} />
                  </div>
                ) : null}
              </div>
            ))
          ) : (
            <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">{renderViewOverlay(0)}</div>
          )}

          {/* touch controls (single-view modes) */}
          {mode !== "split" && showTouch ? <TouchControls view={0} actions={actions} compact={false} adsActive={!!hud.locals[0]?.ads} /> : null}

          {/* ---------------------------------- single HUD ---------------------------------- */}
          {mode !== "split" && first ? (
            <>
              {/* top score bar */}
              <div
                className="pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 items-stretch gap-1"
                style={{ top: "max(10px, env(safe-area-inset-top))" }}
              >
                <div className="hud-glass flex items-center gap-2 rounded-xl px-3 py-1.5" style={{ boxShadow: `inset 0 -2px 0 ${TEAMS[0].css}` }}>
                  <span className="font-display text-[15px] leading-none tracking-[0.12em]" style={{ color: TEAMS[0].css }}>{TEAMS[0].name}</span>
                  <span className="num font-display text-[2rem] leading-none text-white">{hud.scores[0]}</span>
                </div>
                <div className="hud-glass flex min-w-[102px] flex-col items-center justify-center rounded-xl px-3 py-1.5">
                  <div className="num font-display text-[1.75rem] leading-none text-white">{formatTime(hud.timeLeft)}</div>
                  <div className="mt-0.5 whitespace-nowrap text-[8px] font-semibold tracking-[0.18em] text-white/42">
                    {hud.mode === "lan" ? `LAN · ${hud.players.length} ONLINE` : `FIRST TO ${hud.target}`}
                  </div>
                </div>
                <div className="hud-glass flex items-center gap-2 rounded-xl px-3 py-1.5" style={{ boxShadow: `inset 0 -2px 0 ${TEAMS[1].css}` }}>
                  <span className="num font-display text-[2rem] leading-none text-white">{hud.scores[1]}</span>
                  <span className="font-display text-[15px] leading-none tracking-[0.12em]" style={{ color: TEAMS[1].css }}>{TEAMS[1].name}</span>
                </div>
              </div>

              {/* minimap (hidden on very narrow screens) */}
              <div className="pointer-events-none absolute left-3 z-30 hidden sm:block" style={{ top: "calc(max(10px, env(safe-area-inset-top)) + 66px)" }}>
                <Minimap hud={hud} />
                {hud.gyroActive ? (
                  <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md hud-glass px-2 py-1 text-[8.5px] font-semibold tracking-[0.16em] text-azure">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-azure" /> GYRO ACTIVE
                  </div>
                ) : null}
              </div>

              {/* bottom weapon / health card */}
              <div className="pointer-events-none absolute inset-x-0 z-30 flex justify-center px-3" style={{ bottom: "max(13px, env(safe-area-inset-bottom))" }}>
                <div className="flex flex-col items-center gap-1.5" style={{ width: "min(256px, 32vw)", minWidth: 156 }}>
                  <div className="flex items-end gap-2 text-shadow-hud">
                    <span className={cn("num font-display text-[2.6rem] leading-[0.78]", first.ammo === 0 ? "text-red-300" : "text-white")}>{first.ammo}</span>
                    <span className="num pb-[3px] font-display text-[1.1rem] leading-none text-white/40">/ {first.magSize}</span>
                    {first.reloading ? <span className="mb-0.5 ml-1 rounded bg-ember/20 px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] text-ember">RELOADING</span> : null}
                  </div>
                  <div className="max-w-full truncate text-[10px] font-semibold tracking-[0.16em] text-white/55">
                    {first.weaponName} <span className="text-white/25">·</span> {first.weaponRole}
                    {!showTouch && first.weaponSlot === 0 ? <span className="text-white/28"> · Q SWAP</span> : null}
                  </div>
                  <div className="relative h-[7px] w-full overflow-hidden rounded-full bg-black/60 ring-1 ring-white/15">
                    <div
                      className="h-full rounded-full transition-[width] duration-200"
                      style={{ width: `${Math.max(0, Math.min(100, first.hp))}%`, background: first.hp > 55 ? "#e9f2f3" : first.hp > 25 ? "#ffb13d" : "#ff5a46" }}
                    />
                    {first.reloading ? <div className="absolute inset-y-0 left-0 bg-ember/80" style={{ width: `${first.reloadProgress * 100}%` }} /> : null}
                  </div>
                  <div className="flex w-full items-center justify-between text-[9.5px] font-semibold tracking-[0.14em] text-white/45">
                    <span className={first.hp <= 25 ? "text-red-300" : ""}>HP {first.hp}</span>
                    {first.alive && shieldLeft(first) > 0.05 ? (
                      <span className="text-azure">SHIELD {shieldLeft(first).toFixed(1)}s</span>
                    ) : (
                      <span className="text-white/30">{mode === "lan" ? "LAN MATCH" : "ARENA TDM"}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* kill feed */}
              <div className="pointer-events-none absolute right-3 z-30 flex max-w-[46vw] flex-col items-end gap-1.5" style={{ top: "calc(max(10px, env(safe-area-inset-top)) + 64px)" }}>
                {feed.map((f) => (
                  <div
                    key={f.id}
                    className={cn("anim-feed flex items-center gap-1.5 rounded-lg hud-glass px-2.5 py-1.5 text-[10.5px] leading-none", f.local ? "border-ember/35" : "")}
                  >
                    <span className="max-w-[88px] truncate font-semibold" style={{ color: teamColor(f.killerTeam) }}>{f.killerName}</span>
                    <Icon name="crosshair" className="h-3 w-3 shrink-0 text-white/35" strokeWidth={2} />
                    <span className="max-w-[88px] truncate font-semibold" style={{ color: teamColor(f.victimTeam) }}>{f.victimName}</span>
                    <span className="shrink-0 font-mono text-[8.5px] tracking-tight text-white/35">{f.weapon}</span>
                    {f.headshot ? <span className="shrink-0 rounded bg-ember/20 px-1 py-0.5 text-[8px] font-bold text-ember">HS</span> : null}
                  </div>
                ))}
              </div>

              {/* fps chip */}
              {settings.showFps ? (
                <div className="pointer-events-none absolute right-3 z-30 rounded-md hud-glass px-2 py-1 font-mono text-[9px] tracking-tight text-white/55" style={{ top: "calc(max(10px, env(safe-area-inset-top)) + 56px)" }}>
                  {hud.fps} FPS · {Math.round(hud.resScale * 100)}%
                </div>
              ) : null}

              {/* desktop click-to-aim hint */}
              {!showTouch && hud.phase === "playing" && !hud.pointerLocked && !paused ? (
                <div className="pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 rounded-full hud-glass px-4 py-2 text-center text-[10px] font-semibold tracking-[0.14em] text-white/70" style={{ bottom: "calc(max(13px, env(safe-area-inset-bottom)) + 112px)" }}>
                  CLICK THE ARENA TO TAKE AIM <span className="text-white/30">·</span> <span className="text-white/45">WASD MOVE · SPACE JUMP · R RELOAD · Q SWAP</span>
                </div>
              ) : null}
            </>
          ) : null}

          {/* pause button */}
          <button
            type="button"
            aria-label="Open match menu"
            onClick={openPause}
            className={cn("hud-btn absolute z-40", mode === "split" ? "left-1/2 h-9 w-9 -translate-x-1/2" : "right-3 h-11 w-11")}
            style={{ top: mode === "split" ? "max(8px, env(safe-area-inset-top))" : "max(10px, env(safe-area-inset-top))" }}
          >
            <Icon name="pause" className="h-4 w-4" />
          </button>

          {/* rotating-device hint — never blocks play */}
          {portrait && hud.phase === "playing" && !paused ? (
            <div className="pointer-events-none absolute left-1/2 top-[64%] z-40 flex -translate-x-1/2 items-center gap-2 rounded-full hud-glass px-3.5 py-2 text-[10px] font-semibold tracking-[0.14em] text-white/65">
              <Icon name="rotate" className="h-4 w-4 text-ember" />
              {mode === "split" ? "ROTATE TO LANDSCAPE FOR SPLIT-SCREEN" : "ROTATE TO LANDSCAPE FOR THE FULL ARENA"}
            </div>
          ) : null}

          {/* notices / medals */}
          <div className="pointer-events-none absolute left-1/2 z-[46] flex w-full max-w-[92vw] -translate-x-1/2 flex-col items-center gap-1.5" style={{ top: mode === "split" ? "72px" : "calc(max(10px, env(safe-area-inset-top)) + 84px)" }}>
            {toasts.map((t) => (
              <div key={t.id} className="anim-toast flex items-center gap-2 rounded-full border border-white/15 bg-black/65 px-4 py-1.5 backdrop-blur-md">
                <span className="inline-block h-1.5 w-1.5 rotate-45" style={{ background: TOAST_TONE[t.tone] }} />
                <span className="font-display text-[1.35rem] leading-none tracking-[0.14em]" style={{ color: TOAST_TONE[t.tone] }}>{t.text}</span>
              </div>
            ))}
          </div>

          {/* ---------------------------------- scoreboard (hold Tab) ---------------------------------- */}
          {scoreVisible ? (
            <div className="pointer-events-none absolute inset-0 z-[56] flex items-center justify-center bg-[#03080a]/55 p-3 backdrop-blur-[2px] anim-fade">
              <div className="hud-glass w-full max-w-[700px] rounded-2xl p-4 sm:p-5">
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <h3 className="font-display text-2xl tracking-wide text-white">SCOREBOARD</h3>
                  <span className="text-[10px] font-semibold tracking-[0.16em] text-white/40">
                    {mode === "lan" ? "LAN PARTY" : mode === "split" ? "SPLIT-SCREEN DUEL" : "TEAM DEATHMATCH"} · FIRST TO {hud.target} · {formatTime(hud.timeLeft)}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {([0, 1] as Team[]).map((team) => (
                    <div key={team}>
                      <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1.5">
                        <span className="font-display text-lg tracking-[0.12em]" style={{ color: teamColor(team) }}>{TEAMS[team].name}</span>
                        <span className="num font-display text-2xl leading-none text-white">{hud.scores[team]}</span>
                      </div>
                      <table className="w-full text-left text-[11.5px]">
                        <thead>
                          <tr className="text-[9px] font-semibold tracking-[0.14em] text-white/30">
                            <th className="pb-1 font-semibold">OPERATOR</th>
                            <th className="w-10 pb-1 text-right font-semibold">K</th>
                            <th className="w-10 pb-1 text-right font-semibold">D</th>
                          </tr>
                        </thead>
                        <tbody>
                          {hud.players.filter((p) => p.team === team).map((p) => (
                            <tr key={p.key} className={cn("border-t border-white/[0.05]", p.local ? "bg-white/[0.05]" : "")}>
                              <td className="max-w-[150px] truncate py-1.5 font-medium text-white/80">
                                {p.key === topPlayerKey ? <Icon name="crown" className="mr-1 inline h-3 w-3 align-[-2px] text-[#ffd166]" /> : null}
                                {p.name}
                                {p.local ? <span className="ml-1.5 rounded bg-white/10 px-1 py-0.5 text-[8px] tracking-[0.1em] text-white/55">YOU</span> : null}
                              </td>
                              <td className="num py-1.5 text-right text-white/75">{p.kills}</td>
                              <td className="num py-1.5 text-right text-white/45">{p.deaths}</td>
                            </tr>
                          ))}
                          {hud.players.filter((p) => p.team === team).length === 0 ? (
                            <tr><td colSpan={3} className="py-2 text-[11px] text-white/30">No operators on this squad.</td></tr>
                          ) : null}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
                <div className="mt-3 text-center text-[9px] tracking-[0.16em] text-white/30">RELEASE TAB TO CLOSE</div>
              </div>
            </div>
          ) : null}

          {/* ---------------------------------- countdown overlay ---------------------------------- */}
          {countdown ? (
            <div className="pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(5,10,12,.55)_0%,rgba(3,7,9,.9)_78%)] px-5 text-center backdrop-blur-[1px] anim-fade">
              <div className="eyebrow mb-2">
                {mode === "lan" ? `LAN PARTY · ${hud.players.length} OPERATORS · FIRST TO ${hud.target}` : mode === "split" ? "SPLIT-SCREEN DUEL" : "TEAM DEATHMATCH · FOUNDRY 09"}
              </div>
              <div key={hud.countdown} className="anim-pop num font-display text-[clamp(5rem,16vw,10rem)] leading-[0.8] text-white drop-shadow-[0_14px_50px_rgba(255,106,31,.28)]">
                {hud.countdown > 0 ? hud.countdown : "GO"}
              </div>
              <div className="mt-4 font-display text-xl tracking-[0.18em] text-ember sm:text-2xl">GET READY</div>
              <div className="mt-2 max-w-[560px] text-[11.5px] leading-relaxed text-white/45">
                {mode === "lan"
                  ? "First team to the kill limit wins, or the leader when the clock hits zero. Your loadout is local to your device."
                  : mode === "split"
                    ? "Left half is Player 1, right half is Player 2. Touch controls on a phone; on desktop click the arena to lock P1's mouse."
                    : "AZURE versus EMBER · 4 v 4. First squad to the kill limit wins. Headshots hit harder; falloff reduces damage at long range."}
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45">
                {showTouch ? (
                  <>
                    <span className="chip !text-[9px]">LEFT STICK MOVE</span>
                    <span className="chip !text-[9px]">DRAG TO AIM</span>
                    <span className="chip !text-[9px]">FIRE TO SHOOT</span>
                  </>
                ) : mode === "split" ? (
                  <>
                    <span className="rounded-md border border-white/10 bg-black/30 px-2.5 py-1.5">P1 <span className="text-white/30">·</span> WASD + mouse · LMB fire · Space jump · R reload</span>
                    <span className="rounded-md border border-white/10 bg-black/30 px-2.5 py-1.5">P2 <span className="text-white/30">·</span> IJKL move · arrows aim · Enter fire · RShift jump · / reload</span>
                  </>
                ) : (
                  <>
                    <span className="chip !text-[9px]">CLICK TO LOCK MOUSE</span>
                    <span className="chip !text-[9px]">WASD MOVE</span>
                    <span className="chip !text-[9px]">SHIFT SPRINT</span>
                    <span className="chip !text-[9px]">SPACE JUMP</span>
                    <span className="chip !text-[9px]">R RELOAD</span>
                  </>
                )}
              </div>
              {mode !== "split" && settings.gyroEnabled && !gyro.live ? (
                <div className="mt-3 rounded-full border border-amber-300/25 bg-amber-400/[0.07] px-3.5 py-1.5 text-[10.5px] tracking-[0.08em] text-amber-100/75">
                  GYRO IS ON BUT NO MOTION DATA HAS ARRIVED YET —{" "}
                  {gyro.listeningNow ? "check that the device has a gyroscope, or toggle it off in Settings." : "tap Settings → Gyroscope aim to grant motion access."}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* ---------------------------------- pause overlay ---------------------------------- */}
          {paused && !ended ? (
            <div className="absolute inset-0 z-[60] flex items-center justify-center bg-[#04090b]/78 p-4 backdrop-blur-md anim-fade">
              <div className="w-full max-w-md rounded-[1.7rem] border border-white/10 bg-[#0a1317]/95 p-5 shadow-[0_40px_120px_-30px_rgba(0,0,0,.95)] anim-rise sm:p-7">
                <div className="eyebrow mb-1.5">{mode === "lan" ? "LAN MATCH · MENU" : "MATCH PAUSED"}</div>
                <h2 className="font-display text-[2.6rem] leading-none tracking-wide text-white">{mode === "lan" ? "MATCH MENU" : "PAUSED"}</h2>
                {mode === "lan" ? (
                  <p className="mt-2 text-[12px] leading-relaxed text-amber-100/65">
                    A LAN round keeps running while this menu is open — your operator stays still and can be eliminated. Close the menu to jump back in.
                  </p>
                ) : (
                  <p className="mt-2 text-[12px] leading-relaxed text-white/45">
                    {mode === "split" ? "Both halves are frozen. Take a breather — the duel resumes exactly where you left it." : "The yard is frozen and the audio is suspended. Resume when ready."}
                  </p>
                )}

                {first ? (
                  <div className="mt-4 grid grid-cols-4 gap-2">
                    {[
                      ["KILLS", first.kills],
                      ["DEATHS", first.deaths],
                      ["STREAK", first.streak],
                      ["SCORE", `${hud.scores[first.team]}-${hud.scores[first.team === 0 ? 1 : 0]}`],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl border border-white/[0.07] bg-black/25 px-2 py-2.5 text-center">
                        <div className="num font-display text-[1.55rem] leading-none text-white">{value}</div>
                        <div className="mt-1 text-[8px] font-semibold tracking-[0.16em] text-white/35">{label}</div>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="mt-5 flex flex-col gap-2">
                  <button type="button" className="btn btn-primary !py-3.5 !text-lg" onClick={resumeGame}>
                    <Icon name="play" className="h-5 w-5" />
                    RESUME MATCH
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className="btn btn-secondary" onClick={() => setPausePanel("settings")}>
                      <Icon name="gear" className="h-4 w-4" />
                      SETTINGS
                    </button>
                    <button type="button" className="btn btn-danger" onClick={leaveMatch}>
                      <Icon name="exit" className="h-4 w-4" />
                      LEAVE MATCH
                    </button>
                  </div>
                </div>

                <div className="hairline my-4" />
                <div className="text-[10.5px] leading-relaxed text-white/38">
                  {mode === "split" ? (
                    <span>
                      <span className="text-white/65">P1:</span> WASD + mouse · LMB fire · Space jump · R reload · Q swap.{" "}
                      <span className="text-white/65">P2:</span> IJKL move · arrows aim · Enter fire · RShift jump · / reload · . swap.
                    </span>
                  ) : showTouch ? (
                    <span>
                      <span className="text-white/65">Touch:</span> left stick moves, drag the open view to aim, tap ADS to toggle zoom, round buttons jump, reload and swap. Gyro adds tilt-to-aim when enabled.
                    </span>
                  ) : (
                    <span>
                      <span className="text-white/65">Keyboard:</span> <KeyCap>WASD</KeyCap> move · <KeyCap>Shift</KeyCap> sprint · <KeyCap>Space</KeyCap> jump · <KeyCap>R</KeyCap> reload · <KeyCap>Q</KeyCap> swap · <KeyCap>Tab</KeyCap> scoreboard · <KeyCap>Esc</KeyCap> menu.
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* ---------------------------------- end report ---------------------------------- */}
          {ended ? (
            <div className="absolute inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-[radial-gradient(ellipse_at_top,rgba(14,25,29,.88),rgba(3,6,8,.97))] p-3 backdrop-blur-md anim-fade thin-scroll sm:p-6">
              <div className="my-auto w-full max-w-[820px] rounded-[1.8rem] border border-white/10 bg-[#081115]/90 p-5 shadow-[0_50px_140px_-30px_RGBA(0,0,0,1)] anim-rise sm:p-8">
                <div className="flex flex-col items-center text-center">
                  <div className="eyebrow mb-2">MATCH COMPLETE · {mode === "lan" ? "LAN PARTY" : mode === "split" ? "SPLIT-SCREEN DUEL" : "TEAM DEATHMATCH"}</div>
                  <h2 className="font-display text-[clamp(3rem,8vw,5.6rem)] leading-[0.85] tracking-wide" style={{ color: resultColor }}>
                    {resultLabel}
                  </h2>
                  <div className="mt-4 flex items-center justify-center gap-3 sm:gap-5">
                    <div className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: `${TEAMS[0].css}14`, boxShadow: `inset 0 -2px 0 ${TEAMS[0].css}` }}>
                      <span className="font-display text-lg tracking-[0.12em]" style={{ color: TEAMS[0].css }}>{mode === "split" ? "PLAYER 1" : TEAMS[0].name}</span>
                      <span className="num font-display text-[2.4rem] leading-none text-white">{hud.scores[0]}</span>
                    </div>
                    <span className="font-display text-lg text-white/25">VS</span>
                    <div className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: `${TEAMS[1].css}14`, boxShadow: `inset 0 -2px 0 ${TEAMS[1].css}` }}>
                      <span className="num font-display text-[2.4rem] leading-none text-white">{hud.scores[1]}</span>
                      <span className="font-display text-lg tracking-[0.12em]" style={{ color: TEAMS[1].css }}>{mode === "split" ? "PLAYER 2" : TEAMS[1].name}</span>
                    </div>
                  </div>
                  <div className="mt-2.5 text-[11px] font-semibold tracking-[0.16em] text-white/35">
                    {hud.timeLeft <= 0.05 ? "TIME EXPIRED" : `KILL LIMIT ${hud.target} REACHED`}
                    {mode === "lan" ? ` · ${hud.players.length} OPERATORS` : ""}
                  </div>
                </div>

                {first ? (
                  <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      ["YOUR KILLS", first.kills],
                      ["YOUR DEATHS", first.deaths],
                      ["K / D", mode === "split" ? `${first.kills}:${first.deaths}` : (first.kills / Math.max(1, first.deaths)).toFixed(2)],
                      ["BEST STREAK", first.streak],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-3 text-center">
                        <div className="num font-display text-[1.9rem] leading-none text-white">{value}</div>
                        <div className="mt-1 text-[8px] font-semibold tracking-[0.16em] text-white/35">{label}</div>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {([0, 1] as Team[]).map((team) => (
                    <div key={team} className="rounded-2xl border border-white/[0.07] bg-black/20 p-3">
                      <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1.5">
                        <span className="font-display text-lg tracking-[0.12em]" style={{ color: teamColor(team) }}>{mode === "split" ? `PLAYER ${team + 1}` : TEAMS[team].name}</span>
                        <span className="num font-display text-xl leading-none text-white">{hud.scores[team]}</span>
                      </div>
                      <table className="w-full text-left text-[12px]">
                        <thead>
                          <tr className="text-[9px] font-semibold tracking-[0.14em] text-white/28">
                            <th className="pb-1 font-semibold">OPERATOR</th>
                            <th className="w-9 pb-1 text-right font-semibold">K</th>
                            <th className="w-9 pb-1 text-right font-semibold">D</th>
                            <th className="w-12 pb-1 text-right font-semibold">K/D</th>
                          </tr>
                        </thead>
                        <tbody>
                          {hud.players.filter((p) => p.team === team).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths).map((p) => (
                            <tr key={p.key} className={cn("border-t border-white/[0.05]", p.local ? "bg-white/[0.045]" : "")}>
                              <td className="max-w-[150px] truncate py-1.5 font-medium text-white/80">
                                {p.key === topPlayerKey ? <Icon name="crown" className="mr-1 inline h-3 w-3 align-[-2px] text-[#ffd166]" /> : null}
                                {p.name}
                                {p.local ? <span className="ml-1.5 rounded bg-white/10 px-1 py-0.5 text-[8px] tracking-[0.1em] text-white/55">YOU</span> : null}
                              </td>
                              <td className="num py-1.5 text-right text-white/75">{p.kills}</td>
                              <td className="num py-1.5 text-right text-white/45">{p.deaths}</td>
                              <td className="py-1.5 text-right text-white/55"><KdText kills={p.kills} deaths={p.deaths} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>

                <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                  {mode !== "lan" ? (
                    <button type="button" className="btn btn-primary flex-1 !py-4 !text-lg" onClick={onRestart}>
                      <Icon name="refresh" className="h-5 w-5" />
                      PLAY AGAIN
                    </button>
                  ) : null}
                  <button type="button" className={cn("btn !py-4 !text-base", mode === "lan" ? "btn-primary flex-1 !text-lg" : "btn-secondary sm:w-48")} onClick={leaveMatch}>
                    <Icon name="exit" className="h-4 w-4" />
                    BACK TO BASE
                  </button>
                </div>
                {mode === "lan" ? (
                  <p className="mt-3 text-center text-[10.5px] leading-relaxed text-white/35">
                    LAN rooms stay open on the host&apos;s relay until the host closes the room. Return to the base and open LAN Party again to run a rematch.
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      )}

      {/* Settings as a modal above the pause overlay; changes apply live. */}
      <Modal
        open={paused && !ended && pausePanel === "settings"}
        onClose={() => setPausePanel("main")}
        size="lg"
        eyebrow="MATCH SETTINGS"
        title="SETTINGS"
        subtitle={mode === "lan" ? "Changes apply live. The LAN round continues while this dialog is open." : "Changes apply live and persist for your next session."}
      >
        <SettingsPanel settings={settings} onChange={onSettingsChange} />
      </Modal>
    </div>
  );
}

function shieldLeft(local: LocalHud): number {
  return Math.max(0, local.spawnShield);
}
