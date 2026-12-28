import { Screen, Btn, Panel } from './common';
import { WEAPONS, type Settings } from '@/game/config';
import { Swords, Wifi, Settings as Cog, Crosshair, HelpCircle } from 'lucide-react';

export function Menu({ settings, go }: { settings: Settings; go: (s: 'setup' | 'host' | 'join' | 'loadout' | 'settings' | 'help') => void }) {
  const [a, b] = settings.loadout;
  return (
    <Screen className="bg-[radial-gradient(ellipse_at_20%_10%,#14304f_0%,#0a1220_55%,#05080f_100%)]">
      <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'repeating-linear-gradient(135deg,#fff 0 2px,transparent 2px 22px)' }} />
      <div className="relative mx-auto flex min-h-full max-w-5xl flex-col justify-center gap-4 py-2 md:flex-row md:items-center md:gap-8">
        <div className="flex-1">
          <div className="text-[11px] font-black uppercase tracking-[0.5em] text-cyan-300">Team Deathmatch Arena</div>
          <h1 className="mt-1 text-4xl font-black italic leading-[0.95] tracking-tight sm:text-6xl">
            <span className="bg-gradient-to-r from-amber-300 via-orange-400 to-rose-500 bg-clip-text text-transparent">STRIKE</span>
            <span className="text-white">LINE</span>
            <div className="text-2xl tracking-[0.35em] text-slate-300 sm:text-3xl">ARENA</div>
          </h1>
          <p className="mt-3 max-w-md text-xs text-slate-300">
            4v4 first-person arena shooter. Gyro aiming, bots that fight back, and offline local multiplayer — no internet or server needed.
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            <span className="rounded-full border border-white/15 px-2 py-1">Gyro aim</span>
            <span className="rounded-full border border-white/15 px-2 py-1">Local multiplayer</span>
            <span className="rounded-full border border-white/15 px-2 py-1">Low-heat mode</span>
            <span className="rounded-full border border-white/15 px-2 py-1">2 maps • 8 weapons</span>
          </div>
        </div>

        <div className="w-full max-w-sm space-y-2.5 md:w-80">
          <Btn variant="primary" className="flex w-full items-center justify-center gap-2" onClick={() => go('setup')}>
            <Swords size={18} /> Quick match vs bots
          </Btn>
          <div className="grid grid-cols-2 gap-2">
            <Btn variant="accent" className="flex items-center justify-center gap-2 !px-3" onClick={() => go('host')}>
              <Wifi size={16} /> Host
            </Btn>
            <Btn variant="accent" className="flex items-center justify-center gap-2 !px-3" onClick={() => go('join')}>
              <Wifi size={16} /> Join
            </Btn>
          </div>
          <div className="text-center text-[10px] uppercase tracking-widest text-slate-400">Local multiplayer • same Wi‑Fi / hotspot</div>
          <Panel className="!p-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Loadout</div>
                <div className="text-sm font-black">{WEAPONS[a].name} <span className="text-slate-400">+</span> {WEAPONS[b].name}</div>
              </div>
              <Btn small onClick={() => go('loadout')}><Crosshair size={14} className="mr-1 inline" /> Edit</Btn>
            </div>
          </Panel>
          <div className="grid grid-cols-2 gap-2">
            <Btn onClick={() => go('settings')} className="flex items-center justify-center gap-2 !px-3"><Cog size={16} /> Settings</Btn>
            <Btn onClick={() => go('help')} className="flex items-center justify-center gap-2 !px-3"><HelpCircle size={16} /> How to play</Btn>
          </div>
          <div className="text-center text-[10px] text-slate-500">Callsign: <b className="text-slate-300">{settings.name}</b></div>
        </div>
      </div>
    </Screen>
  );
}
