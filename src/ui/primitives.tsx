import type { CSSProperties, ReactNode } from "react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/utils/cn";
import type { WeaponId } from "@/game/types";
import type { WeaponStats } from "@/game/config";

/* ------------------------------------ icons ------------------------------------ */

const PATHS: Record<string, ReactNode> = {
  play: <path d="M8 5.2 19 12 8 18.8V5.2Z" fill="currentColor" stroke="none" />,
  crosshair: (
    <>
      <circle cx="12" cy="12" r="6.6" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <path d="M12 2.2v3.6M12 18.2v3.6M2.2 12h3.6M18.2 12h3.6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.1" />
      <path d="M2.8 19.5v-1.3A3.7 3.7 0 0 1 6.5 14.5h5A3.7 3.7 0 0 1 15.2 18.2v1.3" />
      <path d="M16 11.2a3 3 0 1 0-1.4-5.6M17.5 14.8a3.2 3.2 0 0 1 3.7 3.1v1.6" />
    </>
  ),
  wifi: (
    <>
      <path d="M2.6 9.2a15 15 0 0 1 18.8 0" />
      <path d="M5.7 12.5a10.4 10.4 0 0 1 12.6 0" />
      <path d="M8.8 15.8a5.9 5.9 0 0 1 6.4 0" />
      <circle cx="12" cy="19.2" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  gyro: (
    <>
      <rect x="7" y="2.6" width="10" height="18.8" rx="2.6" />
      <path d="M10.4 6h3.2" />
      <path d="M3.2 9.3A9.4 9.4 0 0 1 11.7 4.6" />
      <path d="M20.8 14.7a9.4 9.4 0 0 1-8.5 4.7" />
      <path d="M9.2 4.8 11.7 4.6 10.6 2.4M14.8 19.4l-2.5.2 1.1 2.2" />
    </>
  ),
  bolt: <path d="M13 2.5 5.2 13.2h5L9 21.5l8.6-11.8h-5.2l.6-7.2Z" />,
  shield: (
    <>
      <path d="M12 3 4.6 5.9v5.6c0 4.6 3.1 7.8 7.4 9.6 4.3-1.8 7.4-5 7.4-9.6V5.9L12 3Z" />
      <path d="M8.8 12.1 11 14.3l4.2-4.5" />
    </>
  ),
  arrowRight: <path d="M4.5 12h15M13.5 6l6 6-6 6" />,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.2" />
      <path d="M5.5 15.3V6.2A1.7 1.7 0 0 1 7.2 4.5h9.1" />
    </>
  ),
  check: <path d="M4.8 12.6 9.4 17 19.2 7" />,
  pause: (
    <>
      <rect x="6.2" y="4.5" width="3.8" height="15" rx="1.1" fill="currentColor" stroke="none" />
      <rect x="14" y="4.5" width="3.8" height="15" rx="1.1" fill="currentColor" stroke="none" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4 17 7M7 17l-1.6 1.6" />
    </>
  ),
  book: (
    <>
      <path d="M4 5.6A2.6 2.6 0 0 1 6.6 3H20v15.4H6.6A2.6 2.6 0 0 0 4 21V5.6Z" />
      <path d="M4 18.4A2.6 2.6 0 0 1 6.6 15.8H20" />
      <path d="M8 7.6h7M8 11h5" />
    </>
  ),
  phone: (
    <>
      <rect x="6.4" y="2.4" width="11.2" height="19.2" rx="2.4" />
      <path d="M10.2 18.4h3.6" />
    </>
  ),
  rotate: (
    <>
      <rect x="7.4" y="6.6" width="9.2" height="15" rx="2.2" />
      <path d="M2.6 9.4A10 10 0 0 1 15.4 3.6" />
      <path d="M15.4 1.2v2.9h-2.9" />
    </>
  ),
  aim: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.1" />
      <path d="M12 2.4v3M12 18.6v3M2.4 12h3M18.6 12h3" />
    </>
  ),
  reload: (
    <>
      <path d="M20 12a8 8 0 1 1-2.5-5.8" />
      <path d="M20 4v4.8h-4.8" />
    </>
  ),
  swap: (
    <>
      <path d="M4 8.5h14M14.5 5l3.5 3.5-3.5 3.5" />
      <path d="M20 15.5H6M9.5 12 6 15.5 9.5 19" />
    </>
  ),
  flame: (
    <path d="M12.2 2.8c1.3 3.1 4.9 5.2 4.9 9.4a5.1 5.1 0 0 1-10.2 0c0-2 1.1-3.7 2.2-5.2.6 1.2 1.1 2.1 1.5 3 .4-2.2.9-4.8 1.6-7.2Z" />
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 7.4V12l3.2 1.9" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 11v5.2" />
      <circle cx="12" cy="7.8" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3.4 2.9 19.2h18.2L12 3.4Z" />
      <path d="M12 9.4v4.6" />
      <circle cx="12" cy="16.5" r="0.95" fill="currentColor" stroke="none" />
    </>
  ),
  exit: (
    <>
      <path d="M10.4 4.5H6.2A1.7 1.7 0 0 0 4.5 6.2v11.6a1.7 1.7 0 0 0 1.7 1.7h4.2" />
      <path d="M14.2 8 18.2 12l-4 4M18.2 12H9.4" />
    </>
  ),
  refresh: (
    <>
      <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7" />
      <path d="M20 4.2v4.5h-4.5" />
      <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3" />
      <path d="M4 19.8v-4.5h4.5" />
    </>
  ),
  sound: (
    <>
      <path d="M4 9.6h3.2L12 5.6v12.8l-4.8-4H4V9.6Z" />
      <path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.8 7.8 0 0 1 0 10.8" />
    </>
  ),
  mute: (
    <>
      <path d="M4 9.6h3.2L12 5.6v12.8l-4.8-4H4V9.6Z" />
      <path d="M15.8 9.8l4.4 4.4M20.2 9.8l-4.4 4.4" />
    </>
  ),
  skull: (
    <>
      <path d="M12 3.2a7.8 7.8 0 0 0-4.8 14c.5.4.8 1 .8 1.7v1.4h8v-1.4c0-.7.3-1.3.8-1.7A7.8 7.8 0 0 0 12 3.2Z" />
      <circle cx="9" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <path d="M11 16.8h2" />
    </>
  ),
  crown: <path d="M3.2 18h17.6l-1-9.6-4.6 4L12 5.4 8.8 12.4l-4.6-4L3.2 18Z" />,
  chevron: <path d="M9 5.5 15.5 12 9 18.5" />,
  boltFast: (
    <>
      <path d="M12 3 5.6 12.4h4.6L9.6 21l7.2-9.8h-4.4L12 3Z" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  className,
  strokeWidth = 1.8,
  style,
}: {
  name: IconName;
  className?: string;
  strokeWidth?: number;
  style?: CSSProperties;
}) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={cn("h-5 w-5 shrink-0", className)} style={style} aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("h-9 w-9", className)} aria-hidden="true">
      <defs>
        <linearGradient id="az-brand" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffa654" />
          <stop offset="1" stopColor="#f05612" />
        </linearGradient>
      </defs>
      <path d="M24 2 43 13v22L24 46 5 35V13L24 2Z" fill="url(#az-brand)" />
      <path d="M25.5 4.2 41 13.4v21.2L25.5 43.8V4.2Z" fill="rgba(0,0,0,.16)" />
      <path d="M14.6 34 24 13.4 33.4 34h-5.6l-1.7-4h-4.2l-1.7 4h-5.6Zm7-8.3h4.8L24 20.3l-2.4 5.4Z" fill="#0a0c0b" />
    </svg>
  );
}

/* ------------------------------------ modal ------------------------------------ */

interface ModalProps {
  open: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  dismissable?: boolean;
}

const MODAL_SIZES: Record<NonNullable<ModalProps["size"]>, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-4xl",
};

export function Modal({ open, onClose, eyebrow, title, subtitle, children, footer, size = "md", dismissable = true }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 h-full w-full cursor-default border-0 bg-black/75 backdrop-blur-[3px]"
        onClick={() => {
          if (dismissable) onClose();
        }}
      />
      <div className={cn("anim-rise relative flex max-h-[93dvh] w-full flex-col overflow-hidden rounded-t-[1.75rem] border border-white/10 bg-[#0a1317] shadow-[0_40px_120px_-25px_rgba(0,0,0,.95)] sm:rounded-[1.6rem]", MODAL_SIZES[size])}>
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
          <div className="min-w-0">
            {eyebrow ? <div className="eyebrow mb-1.5">{eyebrow}</div> : null}
            <h2 className="font-display text-[1.75rem] leading-[1.05] tracking-wide text-white sm:text-4xl">{title}</h2>
            {subtitle ? <p className="mt-2 max-w-prose text-[13px] leading-relaxed text-white/50">{subtitle}</p> : null}
          </div>
          <button type="button" className="hud-btn h-9 w-9 shrink-0" onClick={onClose} aria-label="Close">
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-7">{children}</div>
        {footer ? <div className="border-t border-white/[0.07] bg-black/20 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-7">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

/* ----------------------------------- controls ----------------------------------- */

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <div className="min-w-0">
        <div className={cn("text-[13.5px] font-medium text-white/90", disabled && "text-white/40")}>{label}</div>
        {description ? <div className="mt-0.5 text-[11.5px] leading-relaxed text-white/42">{description}</div> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200",
          checked ? "border-ember/70 bg-ember/85" : "border-white/15 bg-white/[0.07]",
          disabled && "opacity-40",
        )}
      >
        <span className={cn("inline-block h-[18px] w-[18px] transform rounded-full bg-white shadow-md transition-transform duration-200", checked ? "translate-x-[22px]" : "translate-x-[3px]")} />
      </button>
    </div>
  );
}

export interface SegmentedOption<T> {
  value: T;
  label: string;
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
  size = "md",
}: {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("flex w-full gap-1 rounded-xl border border-white/10 bg-black/30 p-1", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex-1 whitespace-nowrap rounded-lg font-semibold transition-all duration-150",
              size === "sm" ? "px-2 py-1.5 text-[11px]" : "px-2.5 py-2 text-xs",
              active ? "bg-white text-[#0a0f11] shadow-[0_4px_14px_-6px_rgba(0,0,0,.8)]" : "text-white/55 hover:bg-white/[0.06] hover:text-white/85",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  formatValue,
  hint,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  hint?: string;
  disabled?: boolean;
}) {
  const pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
  return (
    <div className={cn("py-1.5", disabled && "opacity-40")}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-white/85">{label}</span>
        <span className="num rounded-md bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-white/75">{formatValue ? formatValue(value) : value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        className="range mt-1.5"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--fill": `${pct}%` } as CSSProperties}
      />
      {hint ? <div className="text-[11px] leading-relaxed text-white/40">{hint}</div> : null}
    </div>
  );
}

export function StatBars({ stats, accent = "#ff8a3d" }: { stats: WeaponStats; accent?: string }) {
  const rows: [string, number][] = [
    ["DMG", stats.damage],
    ["RPM", stats.fireRate],
    ["ACC", stats.accuracy],
    ["MOB", stats.mobility],
  ];
  return (
    <div className="grid w-full grid-cols-2 gap-x-3 gap-y-1.5">
      {rows.map(([label, val]) => (
        <div key={label} className="flex items-center gap-2">
          <span className="w-7 shrink-0 text-[9px] font-semibold tracking-[0.15em] text-white/36">{label}</span>
          <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full" style={{ width: `${val}%`, background: accent }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ----------------------------------- weapon art ----------------------------------- */

export function WeaponGlyph({ id, className }: { id: WeaponId | string; className?: string }) {
  const common = { fill: "currentColor" } as const;
  return (
    <svg viewBox="0 0 260 80" className={cn("w-full", className)} aria-hidden="true">
      {id === "vulcan" ? (
        <g {...common}>
          <rect x="8" y="33" width="38" height="17" rx="3" />
          <path d="M46 30h86v20H46z" />
          <rect x="126" y="26" width="46" height="15" rx="2" opacity=".72" />
          <rect x="132" y="35" width="86" height="7" rx="2" />
          <rect x="212" y="32" width="18" height="12" rx="2" />
          <rect x="58" y="20" width="12" height="11" rx="1.5" />
          <rect x="84" y="22" width="42" height="6" rx="2" opacity=".72" />
          <path d="M98 49h20l-4 27H94l4-27Z" />
          <path d="M72 50h12l-6 20H68l4-20Z" opacity=".8" />
          <rect x="8" y="46" width="11" height="8" rx="2" opacity=".72" />
          <rect x="148" y="30" width="18" height="3" opacity=".5" />
        </g>
      ) : id === "ripper" ? (
        <g {...common}>
          <rect x="46" y="28" width="76" height="21" rx="3" />
          <rect x="118" y="25" width="34" height="16" rx="2" opacity=".75" />
          <rect x="150" y="32" width="54" height="8" rx="2" />
          <rect x="198" y="29" width="14" height="14" rx="2" />
          <rect x="14" y="30" width="34" height="5" rx="2" opacity=".7" />
          <path d="M10 30h7v22h-7z" opacity=".8" />
          <path d="M84 48h17l-3 27H78l6-27Z" />
          <path d="M62 48h10l-4 19h-10l4-19Z" opacity=".8" />
          <rect x="150" y="24" width="10" height="9" rx="1.5" />
          <rect x="176" y="19" width="32" height="9" rx="3" opacity=".72" />
          <rect x="64" y="28" width="20" height="4" opacity=".5" />
        </g>
      ) : id === "longbow" ? (
        <g {...common}>
          <rect x="6" y="33" width="48" height="18" rx="3" />
          <rect x="50" y="30" width="78" height="18" rx="2" />
          <rect x="126" y="34" width="124" height="6" rx="2" />
          <rect x="244" y="31" width="10" height="12" rx="2" />
          <rect x="122" y="27" width="62" height="12" rx="2" opacity=".72" />
          <rect x="86" y="14" width="86" height="11" rx="5" />
          <circle cx="92" cy="19.5" r="8" opacity=".5" />
          <circle cx="168" cy="19.5" r="8" opacity=".5" />
          <rect x="104" y="25" width="8" height="5" opacity=".7" />
          <rect x="146" y="25" width="8" height="5" opacity=".7" />
          <path d="M92 48h20l-3 24H88l4-24Z" opacity=".9" />
          <path d="M70 48h11l-5 20H66l4-20Z" opacity=".8" />
          <rect x="142" y="44" width="34" height="7" rx="2" opacity=".72" />
        </g>
      ) : id === "breaker" ? (
        <g {...common}>
          <rect x="4" y="32" width="46" height="20" rx="3" />
          <rect x="48" y="30" width="88" height="19" rx="2" />
          <rect x="132" y="33" width="104" height="10" rx="2" />
          <rect x="226" y="30" width="20" height="16" rx="2" />
          <rect x="136" y="46" width="60" height="12" rx="3" opacity=".72" />
          <path d="M64 48h12l-5 21H62l2-21Z" opacity=".85" />
          <rect x="92" y="24" width="26" height="6" rx="2" opacity=".65" />
          <rect x="14" y="28" width="30" height="5" rx="2" opacity=".6" />
        </g>
      ) : (
        <g {...common}>
          <rect x="72" y="28" width="108" height="16" rx="3" />
          <rect x="170" y="33" width="30" height="6" rx="2" />
          <path d="M85 44h27l-6 31H80l5-31Z" />
          <path d="M96 48h9l-1 18h-9z" opacity=".55" />
          <path d="M112 44h20v4h-12l-1 8h-9z" opacity=".55" />
          <rect x="84" y="24" width="10" height="4" rx="1.5" />
          <rect x="160" y="24" width="8" height="4" rx="1.5" />
          <rect x="118" y="31" width="40" height="3" opacity=".5" />
        </g>
      )}
    </svg>
  );
}

export function KeyCap({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-[22px] items-center justify-center rounded-[5px] border border-white/20 bg-white/[0.08] px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none text-white/80", className)}>
      {children}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span className={cn("anim-spin inline-block h-5 w-5 rounded-full border-2 border-white/20 border-t-ember", className)} aria-hidden="true" />
  );
}
