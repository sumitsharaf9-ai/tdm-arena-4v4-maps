import { Screen, Btn } from './common';
import { TEAM_CSS, TEAM_NAMES } from '@/game/config';
import type { MatchResult } from '@/game/engine';
import { cn } from '@/utils/cn';

export function Results({ r, canRematch, waiting, onRematch, onMenu }: { r: MatchResult; canRematch: boolean; waiting: boolean; onRematch: () => void; onMenu: () => void }) {
  const win = r.winner === r.myTeam;
  const draw = r.winner === -1;
  const mvp = r.board[0];
  return (
    <Screen className="bg-[radial-gradient(ellipse_at_50%_0%,#1b3556_0%,#070c16_70%)]">
      <div className="mx-auto max-w-3xl py-2 text-center">
        <div className={cn('text-5xl font-black italic tracking-widest sm:text-6xl', draw ? 'text-slate-200' : win ? 'text-amber-300' : 'text-rose-400')}>{draw ? 'DRAW' : win ? 'VICTORY' : 'DEFEAT'}</div>
        <div className="mt-1 flex items-center justify-center gap-4 text-2xl font-black tabular-nums">
          <span style={{ color: TEAM_CSS[0] }}>{TEAM_NAMES[0]} {r.scores[0]}</span>
          <span className="text-slate-500">–</span>
          <span style={{ color: TEAM_CSS[1] }}>{r.scores[1]} {TEAM_NAMES[1]}</span>
        </div>
        {mvp && <div className="mt-1 text-xs font-bold uppercase tracking-[0.25em] text-slate-300">MVP • {mvp.name} • {mvp.kills} kills</div>}
        <div className="mt-4 grid grid-cols-2 gap-3 text-left">
          {[0, 1].map((t) => (
            <div key={t}>
              <div className="mb-1 text-[10px] font-black uppercase tracking-widest" style={{ color: TEAM_CSS[t] }}>{TEAM_NAMES[t]}</div>
              {r.board.filter((b) => b.team === t).map((b) => (
                <div key={b.id} className={cn('mb-1 flex justify-between rounded-lg px-2.5 py-1.5 text-xs font-bold', b.me && 'ring-1 ring-amber-300')} style={{ background: TEAM_CSS[t] + '30' }}>
                  <span className="truncate">{b.name}{b.bot && <span className="ml-1 text-[9px] text-slate-400">BOT</span>}</span>
                  <span className="tabular-nums">{b.kills} / {b.deaths}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="mt-5 flex justify-center gap-3">
          {canRematch && <Btn variant="primary" onClick={onRematch}>Rematch</Btn>}
          {waiting && <div className="self-center text-xs font-bold uppercase tracking-widest text-slate-300">Waiting for host…</div>}
          <Btn onClick={onMenu}>Main menu</Btn>
        </div>
      </div>
    </Screen>
  );
}

export function Help({ onBack }: { onBack: () => void }) {
  const Row = ({ k, v }: { k: string; v: string }) => (
    <div className="flex gap-2 border-b border-white/5 py-1.5 text-xs">
      <b className="w-28 shrink-0 text-cyan-300">{k}</b>
      <span className="text-slate-200">{v}</span>
    </div>
  );
  return (
    <Screen className="bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      <div className="mx-auto max-w-3xl">
        <div className="mb-3 flex items-center gap-3">
          <button onClick={onBack} className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-black uppercase tracking-widest">‹ Back</button>
          <h2 className="text-lg font-black uppercase tracking-[0.18em]">How to play</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-1 text-[11px] font-black uppercase tracking-[0.25em] text-amber-300">Match</div>
            <Row k="Goal" v="Eliminate the other team. First team to the kill limit (or highest score when the timer ends) wins." />
            <Row k="Respawn" v="Instant respawn after ~3 s with a short spawn shield. Swap loadout while waiting." />
            <Row k="Health" v="Regenerates slowly if you avoid damage for a few seconds." />
            <div className="mb-1 mt-4 text-[11px] font-black uppercase tracking-[0.25em] text-amber-300">Touch controls</div>
            <Row k="Left thumb" v="Drag to move. Push fully forward to sprint." />
            <Row k="Right thumb" v="Drag anywhere to look. Fire buttons on both sides." />
            <Row k="Scope" v="Zoom for accuracy. Snipers use a full scope view." />
            <Row k="Gyroscope" v="Tilt your phone to fine-aim. Set mode in Settings: Off / Scope only / Always." />
          </div>
          <div>
            <div className="mb-1 text-[11px] font-black uppercase tracking-[0.25em] text-amber-300">Local multiplayer</div>
            <Row k="1. Network" v="Put all phones on the same Wi‑Fi, or turn on one phone's hotspot and connect the others." />
            <Row k="2. Host" v="Main menu → Host → “Add player”. A QR code appears." />
            <Row k="3. Join" v="On the other phone: Join → Scan the QR. It shows a reply QR." />
            <Row k="4. Reply" v="On the host tap “Scan reply” and scan it. The friend appears in the lobby." />
            <Row k="5. Play" v="Repeat for more friends (up to 8 humans). Empty slots fill with bots. Host taps Start." />
            <div className="mt-2 text-[11px] text-slate-400">The match then runs phone-to-phone with no server and no internet. If you cannot scan, use the copy / paste code boxes.</div>
            <div className="mb-1 mt-4 text-[11px] font-black uppercase tracking-[0.25em] text-amber-300">Keep it cool</div>
            <Row k="Battery mode" v="Settings → Graphics: Battery + 30 FPS." />
            <Row k="Adaptive res" v="Auto-lowers resolution when the phone struggles." />
          </div>
        </div>
      </div>
    </Screen>
  );
}
