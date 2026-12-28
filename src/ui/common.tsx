import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

export function Btn({
  children, onClick, variant = 'ghost', className, disabled, small,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'accent';
  className?: string;
  disabled?: boolean;
  small?: boolean;
}) {
  const v = {
    primary: 'bg-gradient-to-b from-amber-400 to-orange-500 text-slate-950 shadow-[0_6px_0_#9a3f0a] active:translate-y-[3px] active:shadow-[0_3px_0_#9a3f0a]',
    accent: 'bg-gradient-to-b from-cyan-400 to-sky-500 text-slate-950 shadow-[0_6px_0_#0b5e86] active:translate-y-[3px] active:shadow-[0_3px_0_#0b5e86]',
    danger: 'bg-gradient-to-b from-rose-500 to-red-600 text-white shadow-[0_6px_0_#7f1020] active:translate-y-[3px] active:shadow-[0_3px_0_#7f1020]',
    ghost: 'bg-white/10 text-white border border-white/15 hover:bg-white/15 active:bg-white/20',
  }[variant];
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'rounded-xl font-black uppercase tracking-[0.12em] transition-transform select-none disabled:opacity-40 disabled:pointer-events-none',
        small ? 'px-4 py-2 text-xs' : 'px-6 py-3.5 text-sm',
        v,
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Panel({ children, className, title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <div className={cn('rounded-2xl border border-white/10 bg-slate-900/70 backdrop-blur-md p-4', className)}>
      {title && <div className="mb-3 text-[11px] font-black uppercase tracking-[0.25em] text-cyan-300/90">{title}</div>}
      {children}
    </div>
  );
}

export function Slider({
  label, value, min, max, step = 0.05, onChange, fmt,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  fmt?: (v: number) => string;
}) {
  return (
    <label className="block py-1.5">
      <div className="flex justify-between text-xs font-semibold text-slate-300">
        <span>{label}</span>
        <span className="text-cyan-300 tabular-nums">{fmt ? fmt(value) : value.toFixed(2)}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} className="mt-1 w-full accent-cyan-400" />
    </label>
  );
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <button onClick={() => onChange(!value)} className="flex w-full items-center justify-between gap-3 py-2 text-left">
      <span>
        <span className="block text-xs font-semibold text-slate-200">{label}</span>
        {hint && <span className="block text-[10px] text-slate-400">{hint}</span>}
      </span>
      <span className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', value ? 'bg-cyan-400' : 'bg-slate-600')}>
        <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all', value ? 'left-[22px]' : 'left-0.5')} />
      </span>
    </button>
  );
}

export function Seg<T extends string | number>({
  label, value, options, onChange,
}: {
  label?: string;
  value: T;
  options: { v: T; t: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="py-1.5">
      {label && <div className="mb-1 text-xs font-semibold text-slate-300">{label}</div>}
      <div className="flex gap-1 rounded-xl bg-black/30 p-1">
        {options.map((o) => (
          <button
            key={String(o.v)}
            onClick={() => onChange(o.v)}
            className={cn('flex-1 rounded-lg px-2 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors', value === o.v ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:bg-white/10')}
          >
            {o.t}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn('absolute inset-0 overflow-y-auto overflow-x-hidden text-white', className)}
      style={{ paddingLeft: 'max(env(safe-area-inset-left),16px)', paddingRight: 'max(env(safe-area-inset-right),16px)', paddingTop: 'max(env(safe-area-inset-top),12px)', paddingBottom: 'max(env(safe-area-inset-bottom),12px)' }}
    >
      {children}
    </div>
  );
}

export function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      {onBack && (
        <button onClick={onBack} className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-black uppercase tracking-widest">
          ‹ Back
        </button>
      )}
      <h2 className="text-lg font-black uppercase tracking-[0.18em] sm:text-xl">{title}</h2>
      <div className="ml-auto">{right}</div>
    </div>
  );
}

export function Bar({ label, v }: { label: string; v: number }) {
  return (
    <div className="flex items-center gap-2 text-[10px] font-bold uppercase text-slate-400">
      <span className="w-14">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded bg-white/10">
        <div className="h-full rounded bg-gradient-to-r from-cyan-400 to-amber-300" style={{ width: `${Math.max(4, Math.min(100, v * 100))}%` }} />
      </div>
    </div>
  );
}
