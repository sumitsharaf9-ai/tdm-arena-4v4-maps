import { Screen, Header, Bar } from './common';
import { WEAPONS, PRIMARIES, SECONDARIES, type Settings, type WeaponDef } from '@/game/config';
import { cn } from '@/utils/cn';

function Card({ w, sel, onClick }: { w: WeaponDef; sel: boolean; onClick: () => void }) {
  const dps = (w.dmg * w.pellets * w.rpm) / 60;
  return (
    <button onClick={onClick} className={cn('rounded-xl border-2 p-3 text-left transition', sel ? 'border-amber-400 bg-amber-400/10' : 'border-white/10 bg-white/5')}>
      <div className="flex items-baseline justify-between">
        <div className="text-sm font-black uppercase tracking-wider">{w.name}</div>
        <div className="text-[10px] font-bold uppercase text-cyan-300">{w.cls}</div>
      </div>
      <div className="mb-2 mt-0.5 text-[11px] text-slate-300">{w.desc}</div>
      <div className="space-y-1">
        <Bar label="Damage" v={Math.min(1, (w.dmg * Math.min(w.pellets, 4)) / 110)} />
        <Bar label="Fire rate" v={Math.min(1, w.rpm / 900)} />
        <Bar label="Range" v={Math.min(1, w.range / 200)} />
        <Bar label="DPS" v={Math.min(1, dps / 300)} />
        <Bar label="Mobility" v={Math.min(1, w.moveMul / 1.1)} />
      </div>
    </button>
  );
}

export function Loadout({ settings, onChange, onBack }: { settings: Settings; onChange: (s: Settings) => void; onBack: () => void }) {
  const [pri, sec] = settings.loadout;
  return (
    <Screen className="bg-gradient-to-br from-slate-950 via-[#12202f] to-slate-950">
      <Header title="Loadout" onBack={onBack} />
      <div className="mb-1 text-[11px] font-black uppercase tracking-[0.25em] text-amber-300">Primary</div>
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {PRIMARIES.map((id) => (
          <Card key={id} w={WEAPONS[id]} sel={pri === id} onClick={() => onChange({ ...settings, loadout: [id, sec] })} />
        ))}
      </div>
      <div className="mb-1 text-[11px] font-black uppercase tracking-[0.25em] text-cyan-300">Sidearm</div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {SECONDARIES.map((id) => (
          <Card key={id} w={WEAPONS[id]} sel={sec === id} onClick={() => onChange({ ...settings, loadout: [pri, id] })} />
        ))}
      </div>
      <div className="mt-3 text-center text-[11px] text-slate-400">Every fighter also carries 2 frag grenades. You can change loadout while waiting to respawn.</div>
    </Screen>
  );
}
