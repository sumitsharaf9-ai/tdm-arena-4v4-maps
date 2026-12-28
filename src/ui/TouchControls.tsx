import { useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/utils/cn";
import { Icon } from "./primitives";
import type { IconName } from "./primitives";

/** Callback bundle passed down from GameScreen; all calls are guarded no-ops without an engine. */
export interface GameActions {
  setMove: (view: number, x: number, y: number) => void;
  lookBy: (view: number, dx: number, dy: number) => void;
  setFiring: (view: number, down: boolean) => void;
  toggleAds: (view: number) => void;
  jump: (view: number) => void;
  reload: (view: number) => void;
  switchWeapon: (view: number) => void;
}

/* ---------------------------------- look layer ---------------------------------- */

/**
 * Transparent drag surface behind the HUD. Touch and pen pointers turn the
 * camera; mouse pointers are ignored so the engine can pointer-lock the arena
 * for desktop aiming instead.
 */
export function LookLayer({ view, actions, className }: { view: number; actions: GameActions; className?: string }) {
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse") return;
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;
    if (dx !== 0 || dy !== 0) actions.lookBy(view, dx, dy);
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
  };
  return (
    <div
      data-look-surface="true"
      className={cn("absolute touch-none", className)}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      aria-hidden="true"
    />
  );
}

/* ----------------------------------- joystick ----------------------------------- */

function Joystick({
  view,
  actions,
  size,
  style,
}: {
  view: number;
  actions: GameActions;
  size: number;
  style: CSSProperties;
}) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const baseRef = useRef<HTMLDivElement>(null);
  const pidRef = useRef<number | null>(null);
  const knobSize = Math.round(size * 0.42);
  const travel = size * 0.31;

  const apply = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dx = clientX - (r.left + r.width / 2);
    const dy = clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    const k = len > travel ? travel / len : 1;
    const ox = dx * k;
    const oy = dy * k;
    setKnob({ x: ox, y: oy });
    actions.setMove(view, ox / travel, -oy / travel);
  };

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pidRef.current !== null) return;
    e.preventDefault();
    pidRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    apply(e.clientX, e.clientY);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pidRef.current !== e.pointerId) return;
    apply(e.clientX, e.clientY);
  };
  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pidRef.current !== e.pointerId) return;
    pidRef.current = null;
    setKnob({ x: 0, y: 0 });
    actions.setMove(view, 0, 0);
  };

  return (
    <div
      ref={baseRef}
      className="pointer-events-auto absolute touch-none select-none rounded-full border border-white/20 bg-[radial-gradient(circle_at_50%_40%,rgba(255,255,255,.1),rgba(5,10,12,.48)_68%)] shadow-[inset_0_0_30px_rgba(0,0,0,.45),0_10px_30px_rgba(0,0,0,.35)] backdrop-blur-[6px]"
      style={{ width: size, height: size, ...style }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      aria-label="Movement joystick"
      role="group"
    >
      <span className="pointer-events-none absolute inset-[18%] rounded-full border border-white/[0.07]" aria-hidden="true" />
      <span className="pointer-events-none absolute left-1/2 top-[14%] h-1 w-1 -translate-x-1/2 rounded-full bg-white/25" aria-hidden="true" />
      <span className="pointer-events-none absolute left-1/2 bottom-[14%] h-1 w-1 -translate-x-1/2 rounded-full bg-white/25" aria-hidden="true" />
      <span className="pointer-events-none absolute top-1/2 left-[14%] h-1 w-1 -translate-y-1/2 rounded-full bg-white/25" aria-hidden="true" />
      <span className="pointer-events-none absolute top-1/2 right-[14%] h-1 w-1 -translate-y-1/2 rounded-full bg-white/25" aria-hidden="true" />
      <span
        className="pointer-events-none absolute left-1/2 top-1/2 flex items-center justify-center rounded-full border border-white/35 bg-[radial-gradient(circle_at_35%_30%,rgba(255,255,255,.32),rgba(160,180,186,.16)_55%,rgba(30,42,46,.55))] shadow-[0_4px_14px_rgba(0,0,0,.55),inset_0_1px_0_rgba(255,255,255,.25)]"
        style={{
          width: knobSize,
          height: knobSize,
          transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
        }}
        aria-hidden="true"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-white/70" />
      </span>
    </div>
  );
}

/* ---------------------------------- touch button ---------------------------------- */

function TouchButton({
  icon,
  label,
  ariaLabel,
  size,
  style,
  tone = "dark",
  active = false,
  onDown,
  onUp,
}: {
  icon: IconName;
  label?: string;
  ariaLabel: string;
  size: number;
  style: CSSProperties;
  tone?: "dark" | "fire";
  active?: boolean;
  onDown?: () => void;
  onUp?: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  const pressedRef = useRef(false);

  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture can fail if the pointer already ended */
    }
    if (pressedRef.current) return;
    pressedRef.current = true;
    setPressed(true);
    onDown?.();
  };
  const up = (e?: ReactPointerEvent<HTMLButtonElement>) => {
    if (!pressedRef.current) return;
    pressedRef.current = false;
    setPressed(false);
    onUp?.();
    if (e) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    }
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      className={cn(
        "pointer-events-auto absolute flex touch-none select-none flex-col items-center justify-center gap-0.5 rounded-full",
        tone === "fire" ? "hud-btn hud-fire" : "hud-btn",
        active && "on",
        pressed && "scale-95",
      )}
      style={{ width: size, height: size, ...style }}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Icon name={icon} className={size >= 64 ? "h-6 w-6" : "h-[18px] w-[18px]"} strokeWidth={tone === "fire" ? 2.1 : 1.9} />
      {label ? <span className={cn("font-display leading-none tracking-[0.1em]", size >= 64 ? "text-[10px]" : "text-[8px]", tone === "fire" ? "text-[#2a1206]" : "text-white/75")}>{label}</span> : null}
    </button>
  );
}

/* --------------------------------- touch controls --------------------------------- */

/**
 * All on-screen gameplay controls for one local view. Absolute positions are
 * relative to the nearest positioned ancestor, so split-screen simply places
 * one instance in each half.
 */
export function TouchControls({
  view,
  actions,
  compact,
  adsActive,
}: {
  view: number;
  actions: GameActions;
  compact: boolean;
  adsActive: boolean;
}) {
  const stick = compact ? 106 : Math.min(138, 128);
  const fire = compact ? 64 : 78;
  const ads = compact ? 46 : 54;
  const jump = compact ? 42 : 50;
  const reload = compact ? 40 : 48;
  const swap = compact ? 38 : 46;

  return (
    <div className="pointer-events-none absolute inset-0 z-30">
      <Joystick view={view} actions={actions} size={stick} style={{ left: compact ? 10 : 18, bottom: compact ? 10 : 18 }} />
      <TouchButton
        icon="crosshair"
        label="FIRE"
        ariaLabel="Fire"
        size={fire}
        tone="fire"
        style={{ right: compact ? 10 : 16, bottom: compact ? 10 : 16 }}
        onDown={() => actions.setFiring(view, true)}
        onUp={() => actions.setFiring(view, false)}
      />
      <TouchButton
        icon="aim"
        label={compact ? undefined : "ADS"}
        ariaLabel="Toggle aim down sights"
        size={ads}
        active={adsActive}
        style={{ right: compact ? 80 : 104, bottom: compact ? 12 : 19 }}
        onDown={() => actions.toggleAds(view)}
      />
      <TouchButton
        icon="arrowUp"
        label={compact ? undefined : "JUMP"}
        ariaLabel="Jump"
        size={jump}
        style={{ right: compact ? 14 : 22, bottom: compact ? 82 : 106 }}
        onDown={() => actions.jump(view)}
      />
      <TouchButton
        icon="reload"
        label={compact ? undefined : "RELOAD"}
        ariaLabel="Reload"
        size={reload}
        style={{ right: compact ? 62 : 82, bottom: compact ? 86 : 106 }}
        onDown={() => actions.reload(view)}
      />
      <TouchButton
        icon="swap"
        label={compact ? undefined : "SWAP"}
        ariaLabel="Swap primary and sidearm"
        size={swap}
        style={{ right: compact ? 110 : 138, bottom: compact ? 88 : 88 }}
        onDown={() => actions.switchWeapon(view)}
      />
    </div>
  );
}
