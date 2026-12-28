import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, ListOrdered, Shield } from 'lucide-react';
import { Game, type HudState, type KillEntry, type MatchResult } from '@/game/engine';
import { WEAPONS, PRIMARIES, SECONDARIES, TEAM_CSS, TEAM_NAMES, type MatchConfig, type RosterEntry, type Settings } from '@/game/config';
import { input, bindDesktop, startGyro, stopGyro } from '@/game/input';
import type { Net } from '@/game/net';
import { TouchControls } from './TouchControls';
import { SettingsPanel } from './SettingsScreen';
import { Btn } from './common';
import { cn } from '@/utils/cn';

interface Props {
  cfg: MatchConfig;
  roster: RosterEntry[];
  myId: number;
  role: 'solo' | 'host' | 'client';
  net: Net | null;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onEnd: (r: MatchResult) => void;
  onExit: (msg?: string) => void;
}

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function GameScreen(p: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [feed, setFeed] = useState<(KillEntry & { id: number })[]>([]);
  const [banner, setBanner] = useState<{ id: number; title: string; sub?: string } | null>(null);
  const [hit, setHit] = useState<{ id: number; head: boolean; kill: boolean } | null>(null);
  const [dmg, setDmg] = useState<{ id: number; a: number }[]>([]);
  const [paused, setPaused] = useState(false);
  const idc = useRef(0);
  const cb = useRef(p);
  cb.current = p;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const g = new Game({
      canvas,
      minimap: mapRef.current,
      settings: { ...cb.current.settings },
      cfg: cb.current.cfg,
      roster: cb.current.roster,
      myId: cb.current.myId,
      role: cb.current.role,
      net: cb.current.net,
      events: {
        onHud: setHud,
        onKill: (k) => {
          const id = ++idc.current;
          setFeed((f) => [...f.slice(-3), { ...k, id }]);
          setTimeout(() => setFeed((f) => f.filter((x) => x.id !== id)), 5500);
        },
        onBanner: (title, sub) => {
          const id = ++idc.current;
          setBanner({ id, title, sub });
          setTimeout(() => setBanner((b) => (b && b.id === id ? null : b)), 1900);
        },
        onHit: (head, kill) => {
          const id = ++idc.current;
          setHit({ id, head, kill });
          setTimeout(() => setHit((h) => (h && h.id === id ? null : h)), 260);
        },
        onDamage: (a) => {
          const id = ++idc.current;
          setDmg((d) => [...d.slice(-3), { id, a }]);
          setTimeout(() => setDmg((d) => d.filter((x) => x.id !== id)), 1300);
        },
        onEnd: (r) => cb.current.onEnd(r),
        onNetLost: (m) => cb.current.onExit(m),
      },
    });
    gameRef.current = g;
    (window as unknown as { __game?: Game }).__game = g;
    const unbind = bindDesktop(canvas);
    if (cb.current.settings.gyroMode !== 'off') void startGyro();
    return () => {
      unbind();
      stopGyro();
      g.dispose();
      gameRef.current = null;
    };
  }, []);

  const set = (s: Settings) => {
    p.onSettings(s);
    gameRef.current?.setSettings(s);
    if (s.gyroMode !== 'off') void startGyro();
  };
  const togglePause = (v: boolean) => {
    setPaused(v);
    gameRef.current?.setPaused(v);
    if (v) input.reset();
  };

  const team = hud?.team ?? 0;
  const ws = useMemo(() => (hud ? WEAPONS[hud.gunIds[hud.cur]] : WEAPONS[0]), [hud]);
  const safe = { paddingLeft: 'max(env(safe-area-inset-left),10px)', paddingRight: 'max(env(safe-area-inset-right),10px)', paddingTop: 'max(env(safe-area-inset-top),8px)' };

  return (
    <div className="absolute inset-0 bg-black text-white">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <canvas
        ref={mapRef}
        width={140}
        height={140}
        className="pointer-events-none absolute z-[8] h-[112px] w-[112px] rounded-full border-2 border-white/30 shadow-lg sm:h-[130px] sm:w-[130px]"
        style={{ left: 'max(env(safe-area-inset-left),10px)', top: 'max(env(safe-area-inset-top),8px)' }}
      />

      {hud && (
        <>
          {/* scope overlay */}
          {hud.scoped && (
            <div className="pointer-events-none absolute inset-0 z-[5]" style={{ background: 'radial-gradient(circle at center, transparent 0, transparent 30vh, #000 30.5vh)' }}>
              <div className="absolute left-0 right-0 top-1/2 h-px bg-black/80" />
              <div className="absolute bottom-0 top-0 left-1/2 w-px bg-black/80" />
              <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
            </div>
          )}
          {/* low hp / protect vignette */}
          {hud.lowHp && hud.alive && <div className="pointer-events-none absolute inset-0 z-[4] animate-pulse" style={{ boxShadow: 'inset 0 0 120px 30px rgba(220,20,20,.55)' }} />}
          {hud.protect && <div className="pointer-events-none absolute inset-0 z-[4]" style={{ boxShadow: 'inset 0 0 90px 10px rgba(60,200,255,.35)' }} />}

          {/* crosshair */}
          {hud.alive && !hud.scoped && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 z-[6] -translate-x-1/2 -translate-y-1/2">
              {[0, 90, 180, 270].map((r) => (
                <div key={r} className="absolute left-0 top-0" style={{ transform: `rotate(${r}deg) translateY(${-(5 + hud.spread * 700)}px)` }}>
                  <div className="-translate-x-1/2 -translate-y-full bg-white/90" style={{ width: 2, height: 9, boxShadow: '0 0 2px #000' }} />
                </div>
              ))}
              <div className="absolute -left-px -top-px h-[3px] w-[3px] rounded-full bg-white/90" />
              {hit && (
                <div key={hit.id} className="absolute left-0 top-0 animate-[hitm_.26s_ease-out_forwards]">
                  {[45, 135, 225, 315].map((r) => (
                    <div key={r} className="absolute left-0 top-0" style={{ transform: `rotate(${r}deg) translateY(-9px)` }}>
                      <div className={cn('-translate-x-1/2 -translate-y-full', hit.kill || hit.head ? 'bg-red-500' : 'bg-white')} style={{ width: 3, height: 10 }} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* damage indicators */}
          {dmg.map((d) => (
            <div key={d.id} className="pointer-events-none absolute left-1/2 top-1/2 z-[6] animate-[dmgfade_1.2s_ease-out_forwards]" style={{ transform: `rotate(${d.a}rad)` }}>
              <div className="absolute -translate-x-1/2" style={{ top: -150, width: 90, height: 26, background: 'radial-gradient(ellipse at center top, rgba(255,40,40,.95), transparent 70%)', borderRadius: '50%' }} />
            </div>
          ))}

          {/* top HUD */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-[7] flex items-start justify-between" style={safe}>
            <div className="flex flex-col gap-1">
              <div className="h-[112px] w-[112px] sm:h-[130px] sm:w-[130px]" />
              {p.settings.showFps && (
                <div className="rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-mono text-lime-300">
                  {hud.fps}fps • res {hud.scale} {p.role === 'client' ? `• ${hud.ping}ms` : ''}
                </div>
              )}
            </div>

            <div className="flex flex-col items-center">
              <div className="flex items-stretch overflow-hidden rounded-xl border border-white/20 bg-black/55 backdrop-blur-sm">
                <div className="flex w-16 flex-col items-center py-1" style={{ background: TEAM_CSS[0] + '55' }}>
                  <span className="text-[9px] font-black tracking-widest" style={{ color: TEAM_CSS[0] }}>{TEAM_NAMES[0]}</span>
                  <span className="text-2xl font-black leading-none tabular-nums">{hud.scores[0]}</span>
                </div>
                <div className="flex w-16 flex-col items-center justify-center bg-black/40">
                  <span className="text-lg font-black tabular-nums leading-none">{fmtTime(hud.timeLeft)}</span>
                  <span className="text-[8px] font-bold tracking-wider text-slate-300">FIRST TO {hud.killLimit}</span>
                </div>
                <div className="flex w-16 flex-col items-center py-1" style={{ background: TEAM_CSS[1] + '55' }}>
                  <span className="text-[9px] font-black tracking-widest" style={{ color: TEAM_CSS[1] }}>{TEAM_NAMES[1]}</span>
                  <span className="text-2xl font-black leading-none tabular-nums">{hud.scores[1]}</span>
                </div>
              </div>
              <div className="mt-1 rounded bg-black/40 px-2 text-[10px] font-bold tracking-widest text-slate-200">
                K {hud.kills} &nbsp; D {hud.deaths}
              </div>
            </div>

            <div className="flex flex-col items-end gap-1">
              <div className="pointer-events-auto flex gap-1.5">
                <button onClick={() => (input.board = !input.board)} className="rounded-lg border border-white/25 bg-black/50 p-2"><ListOrdered size={18} /></button>
                <button onClick={() => togglePause(true)} className="rounded-lg border border-white/25 bg-black/50 p-2"><Pause size={18} /></button>
              </div>
              <div className="mt-1 flex w-56 flex-col items-end gap-1">
                {feed.map((k) => (
                  <div key={k.id} className={cn('flex max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-bold backdrop-blur-sm', k.me ? 'bg-amber-500/40 ring-1 ring-amber-300' : 'bg-black/50')}>
                    <span className="truncate" style={{ color: TEAM_CSS[k.kteam] }}>{k.killer}</span>
                    <span className="text-[9px] text-slate-300">{k.head ? '🎯' : '›'} {k.weapon}</span>
                    <span className="truncate" style={{ color: TEAM_CSS[k.vteam] }}>{k.victim}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* banner */}
          {banner && (
            <div key={banner.id} className="pointer-events-none absolute inset-x-0 top-[24%] z-[8] flex flex-col items-center animate-[pop_1.9s_ease-out_forwards]">
              <div className="text-3xl font-black italic tracking-[0.15em] text-amber-300 drop-shadow-[0_3px_0_rgba(0,0,0,.8)] sm:text-5xl">{banner.title}</div>
              {banner.sub && <div className="mt-1 text-xs font-bold uppercase tracking-[0.3em] text-white drop-shadow-[0_2px_0_rgba(0,0,0,.8)]">{banner.sub}</div>}
            </div>
          )}

          {/* bottom-center: health + weapon */}
          {hud.alive && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-[7] w-[250px] -translate-x-1/2">
              <div className="mb-1 flex items-end justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-300">{ws.cls}</div>
                  <div className="text-sm font-black uppercase tracking-wider">{ws.name}</div>
                </div>
                <div className="text-right">
                  {hud.reloading > 0 ? (
                    <div className="text-xs font-black uppercase tracking-widest text-amber-300">Reloading</div>
                  ) : (
                    <div className={cn('text-3xl font-black tabular-nums leading-none', hud.ammo <= Math.ceil(ws.mag * 0.25) && 'text-red-400')}>
                      {hud.ammo}
                      <span className="text-sm text-slate-300"> / {hud.reserve}</span>
                    </div>
                  )}
                </div>
              </div>
              {hud.reloading > 0 && (
                <div className="mb-1 h-1 overflow-hidden rounded bg-white/20">
                  <div className="h-full bg-amber-300" style={{ width: `${hud.reloading * 100}%` }} />
                </div>
              )}
              <div className="relative h-4 overflow-hidden rounded-md border border-white/30 bg-black/60">
                <div className="h-full transition-all duration-150" style={{ width: `${hud.hp}%`, background: hud.hp > 50 ? 'linear-gradient(90deg,#22c55e,#a3e635)' : hud.hp > 25 ? 'linear-gradient(90deg,#f59e0b,#fbbf24)' : 'linear-gradient(90deg,#dc2626,#f87171)' }} />
                <div className="absolute inset-0 flex items-center justify-center text-[10px] font-black tracking-widest">{hud.hp}</div>
              </div>
              {hud.protect && (
                <div className="mt-1 flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-widest text-cyan-300">
                  <Shield size={12} /> Spawn shield
                </div>
              )}
            </div>
          )}

          {/* touch controls */}
          {hud.alive && !paused && <TouchControls settings={p.settings} ads={hud.ads} cur={hud.cur} grenades={hud.grenades} />}

          {/* countdown */}
          {hud.st === 0 && (
            <div className="pointer-events-none absolute inset-0 z-[9] flex flex-col items-center justify-center bg-black/35">
              <div className="text-xs font-black uppercase tracking-[0.4em] text-slate-200">Team Deathmatch</div>
              <div className="my-1 text-7xl font-black italic text-amber-300 drop-shadow-[0_4px_0_rgba(0,0,0,.7)]">{Math.max(1, Math.ceil(hud.countdown))}</div>
              <div className="text-sm font-black uppercase tracking-[0.3em]" style={{ color: TEAM_CSS[team] }}>You are team {TEAM_NAMES[team]}</div>
            </div>
          )}

          {/* death overlay */}
          {!hud.alive && hud.st !== 2 && (
            <div className="absolute inset-0 z-[20] flex flex-col items-center justify-center bg-gradient-to-b from-red-950/70 to-black/80">
              {hud.deploying ? (
                <div className="text-xl font-black uppercase tracking-[0.3em]">Deploying…</div>
              ) : (
                <>
                  <div className="text-3xl font-black uppercase italic tracking-widest text-red-400">Eliminated</div>
                  {hud.killer && <div className="mt-1 text-sm text-slate-200">by <b>{hud.killer}</b></div>}
                  <div className="mt-2 text-xs font-bold uppercase tracking-[0.3em] text-slate-300">Respawn in <span className="text-xl text-amber-300 tabular-nums">{hud.respawnIn.toFixed(1)}</span></div>
                  <LoadoutPicker
                    settings={p.settings}
                    onPick={(pri, sec) => {
                      gameRef.current?.setLoadout(pri, sec);
                      p.onSettings({ ...p.settings, loadout: [pri, sec] });
                    }}
                  />
                </>
              )}
            </div>
          )}

          {/* scoreboard */}
          {hud.board && (
            <div className="absolute inset-0 z-[25] flex items-center justify-center bg-black/60 p-3" onClick={() => (input.board = false)}>
              <div className="max-h-full w-full max-w-3xl overflow-auto rounded-2xl border border-white/20 bg-slate-900/95 p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-black uppercase tracking-widest">
                  <span style={{ color: TEAM_CSS[0] }}>{TEAM_NAMES[0]} {hud.scores[0]}</span>
                  <span className="text-slate-300">Scoreboard</span>
                  <span style={{ color: TEAM_CSS[1] }}>{hud.scores[1]} {TEAM_NAMES[1]}</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {[0, 1].map((t) => (
                    <div key={t}>
                      {hud.board!.filter((r) => r.team === t).map((r) => (
                        <div key={r.id} className={cn('mb-1 flex items-center justify-between rounded-lg px-2 py-1 text-xs font-bold', r.me ? 'ring-1 ring-amber-300' : '')} style={{ background: TEAM_CSS[t] + '30' }}>
                          <span className="truncate">{r.name}{r.bot && <span className="ml-1 text-[9px] text-slate-400">BOT</span>}</span>
                          <span className="tabular-nums text-slate-100">{r.kills} / {r.deaths}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="mt-1 text-center text-[10px] text-slate-400">Kills / Deaths • tap to close</div>
              </div>
            </div>
          )}
        </>
      )}

      {/* pause */}
      {paused && (
        <div className="absolute inset-0 z-[40] flex items-center justify-center overflow-auto bg-black/80 p-4">
          <div className="max-h-full w-full max-w-xl overflow-auto rounded-2xl border border-white/15 bg-slate-900 p-4">
            <div className="mb-2 text-center text-lg font-black uppercase tracking-[0.3em]">{p.role === 'solo' ? 'Paused' : 'Menu'}</div>
            {p.role !== 'solo' && <div className="mb-2 text-center text-[11px] text-amber-300">Multiplayer match keeps running while this menu is open.</div>}
            <SettingsPanel settings={p.settings} onChange={set} compact />
            <div className="mt-3 flex gap-2">
              <Btn variant="primary" className="flex-1" onClick={() => togglePause(false)}>Resume</Btn>
              <Btn variant="danger" className="flex-1" onClick={() => p.onExit()}>Leave match</Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function LoadoutPicker({ settings, onPick }: { settings: Settings; onPick: (pri: number, sec: number) => void }) {
  const [pri, setPri] = useState(settings.loadout[0]);
  const [sec, setSec] = useState(settings.loadout[1]);
  return (
    <div className="pointer-events-auto mt-3 w-full max-w-md px-3">
      <div className="mb-1 text-center text-[10px] font-black uppercase tracking-[0.3em] text-slate-300">Change loadout for next life</div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {PRIMARIES.map((id) => (
          <button key={id} onClick={() => { setPri(id); onPick(id, sec); }} className={cn('rounded-lg px-2.5 py-1.5 text-[11px] font-black uppercase', pri === id ? 'bg-amber-400 text-black' : 'bg-white/10')}>
            {WEAPONS[id].name}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex justify-center gap-1.5">
        {SECONDARIES.map((id) => (
          <button key={id} onClick={() => { setSec(id); onPick(pri, id); }} className={cn('rounded-lg px-2.5 py-1.5 text-[11px] font-black uppercase', sec === id ? 'bg-cyan-400 text-black' : 'bg-white/10')}>
            {WEAPONS[id].name}
          </button>
        ))}
      </div>
    </div>
  );
}
