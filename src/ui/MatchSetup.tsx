import { Screen, Header, Panel, Btn, Seg, Toggle } from './common';
import { getMap, MAP_COUNT } from '@/game/maps';
import type { MatchConfig } from '@/game/config';
import { cn } from '@/utils/cn';

export function MapPicker({ cfg, onChange }: { cfg: MatchConfig; onChange: (c: MatchConfig) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {Array.from({ length: MAP_COUNT }, (_, i) => getMap(i)).map((m) => (
        <button
          key={m.id}
          onClick={() => onChange({ ...cfg, map: m.id })}
          className={cn('relative overflow-hidden rounded-xl border-2 p-3 text-left transition', cfg.map === m.id ? 'border-cyan-400 bg-cyan-400/10' : 'border-white/10 bg-white/5')}
        >
          <div className="absolute inset-y-0 right-0 w-20 opacity-60" style={{ background: `linear-gradient(135deg, transparent, ${m.tint}88)` }} />
          <div className="text-sm font-black uppercase tracking-widest">{m.name}</div>
          <div className="mt-0.5 text-[11px] text-slate-300">{m.desc}</div>
        </button>
      ))}
    </div>
  );
}

export function RulesEditor({ cfg, onChange, mp }: { cfg: MatchConfig; onChange: (c: MatchConfig) => void; mp?: boolean }) {
  return (
    <div className="grid gap-x-4 sm:grid-cols-2">
      <Seg label="Kill limit" value={cfg.killLimit} options={[20, 40, 60].map((v) => ({ v, t: String(v) }))} onChange={(v) => onChange({ ...cfg, killLimit: v })} />
      <Seg label="Time limit" value={cfg.timeLimit} options={[300, 600, 900].map((v) => ({ v, t: `${v / 60} min` }))} onChange={(v) => onChange({ ...cfg, timeLimit: v })} />
      <Seg label="Team size" value={cfg.teamSize} options={[2, 3, 4, 5].map((v) => ({ v, t: `${v}v${v}` }))} onChange={(v) => onChange({ ...cfg, teamSize: v })} />
      <Seg label="Bot skill" value={cfg.difficulty} options={[{ v: 0, t: 'Easy' }, { v: 1, t: 'Normal' }, { v: 2, t: 'Hard' }]} onChange={(v) => onChange({ ...cfg, difficulty: v })} />
      {mp && <Toggle label="Fill empty slots with bots" value={cfg.fillBots} onChange={(v) => onChange({ ...cfg, fillBots: v })} />}
    </div>
  );
}

export function MatchSetup({ cfg, onChange, onStart, onBack }: { cfg: MatchConfig; onChange: (c: MatchConfig) => void; onStart: () => void; onBack: () => void }) {
  return (
    <Screen className="bg-gradient-to-br from-slate-950 via-[#0c1a2e] to-slate-950">
      <Header title="Team Deathmatch" onBack={onBack} right={<Btn variant="primary" small onClick={onStart}>Deploy ›</Btn>} />
      <div className="grid gap-3 md:grid-cols-2">
        <Panel title="Arena"><MapPicker cfg={cfg} onChange={onChange} /></Panel>
        <Panel title="Rules"><RulesEditor cfg={cfg} onChange={onChange} /></Panel>
      </div>
      <div className="mt-3 text-center text-[11px] text-slate-400">You + {cfg.teamSize - 1} bots (Azure) vs {cfg.teamSize} bots (Ember)</div>
    </Screen>
  );
}
