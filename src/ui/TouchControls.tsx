import { useRef, type ReactNode, type PointerEvent as RPE } from 'react';
import { Crosshair, Scan, ChevronUp, ChevronsDown, RotateCcw, Repeat, Bomb } from 'lucide-react';
import { input } from '@/game/input';
import type { Settings } from '@/game/config';
import { cn } from '@/utils/cn';

function Btn({
  className, style, onDown, onUp, children,
}: {
  className?: string;
  style?: React.CSSProperties;
  onDown: () => void;
  onUp?: () => void;
  children: ReactNode;
}) {
  const down = useRef(false);
  const up = () => {
    if (down.current) {
      down.current = false;
      onUp?.();
    }
  };
  return (
    <div
      className={cn('absolute flex items-center justify-center rounded-full border-2 border-white/40 bg-white/10 text-white backdrop-blur-[2px] active:bg-white/30', className)}
      style={style}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        if (!down.current) {
          down.current = true;
          onDown();
        }
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        up();
      }}
      onPointerCancel={up}
      onLostPointerCapture={up}
    >
      {children}
    </div>
  );
}

export function TouchControls({ settings, ads, cur, grenades }: { settings: Settings; ads: boolean; cur: number; grenades: number }) {
  const joy = useRef<{ id: number; cx: number; cy: number } | null>(null);
  const look = useRef<{ id: number; x: number; y: number } | null>(null);
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const s = settings.hudScale;
  const R = 62 * s;

  const showJoy = (x: number, y: number, active: boolean) => {
    const b = baseRef.current;
    if (!b) return;
    b.style.left = x - R + 'px';
    b.style.top = y - R + 'px';
    b.style.opacity = active ? '1' : '0.45';
  };
  const moveKnob = (dx: number, dy: number) => {
    if (knobRef.current) knobRef.current.style.transform = `translate(${dx}px,${dy}px)`;
  };

  const onDown = (e: RPE<HTMLDivElement>) => {
    const x = e.clientX,
      y = e.clientY;
    const W = window.innerWidth,
      H = window.innerHeight;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!joy.current && x < W * 0.42 && y > H * 0.22) {
      joy.current = { id: e.pointerId, cx: x, cy: y };
      showJoy(x, y, true);
    } else if (!look.current) {
      look.current = { id: e.pointerId, x, y };
    }
  };
  const onMove = (e: RPE<HTMLDivElement>) => {
    const j = joy.current;
    if (j && j.id === e.pointerId) {
      let dx = e.clientX - j.cx,
        dy = e.clientY - j.cy;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        // drag the base along so the thumb never leaves it
        const k = (d - R) / d;
        j.cx += dx * k;
        j.cy += dy * k;
        showJoy(j.cx, j.cy, true);
        dx = e.clientX - j.cx;
        dy = e.clientY - j.cy;
      }
      input.moveX = Math.max(-1, Math.min(1, dx / R));
      input.moveY = Math.max(-1, Math.min(1, -dy / R));
      moveKnob(dx, dy);
      return;
    }
    const l = look.current;
    if (l && l.id === e.pointerId) {
      input.lookDX += e.clientX - l.x;
      input.lookDY += e.clientY - l.y;
      l.x = e.clientX;
      l.y = e.clientY;
    }
  };
  const onUp = (e: RPE<HTMLDivElement>) => {
    if (joy.current?.id === e.pointerId) {
      joy.current = null;
      input.moveX = input.moveY = 0;
      moveKnob(0, 0);
      showJoy(24 + R + 30, window.innerHeight - R - 44, false);
    }
    if (look.current?.id === e.pointerId) look.current = null;
  };

  const sc = { transform: `scale(${s})`, opacity: settings.hudOpacity } as React.CSSProperties;
  const fire = (
    <>
      <Btn className="h-24 w-24" style={{ right: 30, bottom: 66, borderColor: 'rgba(255,120,60,.8)', background: 'rgba(255,100,40,.28)' }} onDown={() => input.fireTouch++} onUp={() => (input.fireTouch = Math.max(0, input.fireTouch - 1))}>
        <Crosshair size={40} />
      </Btn>
    </>
  );

  return (
    <div className="absolute inset-0 z-10 touch-none select-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      {/* joystick */}
      <div
        ref={baseRef}
        className="pointer-events-none absolute rounded-full border-2 border-white/40 bg-white/5"
        style={{ width: R * 2, height: R * 2, left: 24 + 30, top: `calc(100vh - ${R * 2 + 44}px)`, opacity: 0.45 }}
      >
        <div ref={knobRef} className="absolute rounded-full border border-white/60 bg-white/30" style={{ width: R * 0.9, height: R * 0.9, left: R - (R * 0.9) / 2, top: R - (R * 0.9) / 2 }} />
      </div>

      {/* right cluster */}
      <div className="absolute bottom-0 right-0 origin-bottom-right" style={{ width: 300, height: 280, marginRight: 'max(env(safe-area-inset-right),6px)', ...sc }}>
        {fire}
        <Btn className={cn('h-14 w-14', ads && 'border-cyan-300 bg-cyan-400/40')} style={{ right: 146, bottom: 120 }} onDown={() => { if (settings.adsToggle) input.adsToggleQ = true; else input.adsHeld = true; }} onUp={() => { if (!settings.adsToggle) input.adsHeld = false; }}>
          <Scan size={26} />
        </Btn>
        <Btn className="h-14 w-14" style={{ right: 150, bottom: 38 }} onDown={() => (input.jumpQ = true)}>
          <ChevronUp size={30} />
        </Btn>
        <Btn className="h-12 w-12" style={{ right: 226, bottom: 74 }} onDown={() => (input.crouchQ = true)}>
          <ChevronsDown size={24} />
        </Btn>
        <Btn className="h-12 w-12" style={{ right: 34, bottom: 178 }} onDown={() => (input.reloadQ = true)}>
          <RotateCcw size={22} />
        </Btn>
        <Btn className="h-12 w-12" style={{ right: 96, bottom: 206 }} onDown={() => (input.switchQ = true)}>
          <Repeat size={22} />
          <span className="absolute -bottom-1 -right-1 rounded bg-black/70 px-1 text-[9px] font-black">{cur + 1}</span>
        </Btn>
        <Btn className="h-12 w-12" style={{ right: 226, bottom: 140 }} onDown={() => (input.grenadeQ = true)}>
          <Bomb size={22} />
          <span className="absolute -bottom-1 -right-1 rounded bg-black/70 px-1 text-[9px] font-black">{grenades}</span>
        </Btn>
      </div>

      {/* left fire button */}
      <div className="absolute bottom-0 left-0 origin-bottom-left" style={{ width: 120, height: 330, marginLeft: 'max(env(safe-area-inset-left),6px)', ...sc }}>
        <Btn className="h-16 w-16" style={{ left: 8, bottom: 205, borderColor: 'rgba(255,120,60,.8)', background: 'rgba(255,100,40,.25)' }} onDown={() => input.fireTouch++} onUp={() => (input.fireTouch = Math.max(0, input.fireTouch - 1))}>
          <Crosshair size={28} />
        </Btn>
      </div>
    </div>
  );
}
