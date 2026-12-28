import { useEffect, useState } from 'react';
import { Screen, Header, Panel, Slider, Toggle, Seg } from './common';
import { QUALITY_NAMES, type Settings } from '@/game/config';
import { gyroAvailable, input, startGyro, stopGyro } from '@/game/input';

export function SettingsPanel({ settings, onChange, compact }: { settings: Settings; onChange: (s: Settings) => void; compact?: boolean }) {
  const u = (p: Partial<Settings>) => onChange({ ...settings, ...p });
  const [live, setLive] = useState({ y: 0, p: 0, ok: false });

  useEffect(() => {
    if (compact) return;
    void startGyro();
    let acc = { y: 0, p: 0 };
    const id = setInterval(() => {
      acc = { y: acc.y + input.gyroYaw * 57.3, p: acc.p + input.gyroPitch * 57.3 };
      input.gyroYaw = input.gyroPitch = 0;
      setLive({ y: acc.y, p: acc.p, ok: gyroAvailable });
    }, 100);
    return () => {
      clearInterval(id);
      if (settings.gyroMode === 'off') stopGyro();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={compact ? 'grid gap-2 sm:grid-cols-2' : 'grid gap-3 md:grid-cols-2'}>
      <Panel title="Gyroscope aiming">
        <Seg
          label="Gyro mode"
          value={settings.gyroMode}
          options={[{ v: 'off', t: 'Off' }, { v: 'scope', t: 'Scope only' }, { v: 'always', t: 'Always' }]}
          onChange={(v) => {
            u({ gyroMode: v });
            if (v !== 'off') void startGyro();
          }}
        />
        <Slider label="Gyro sensitivity (hip)" value={settings.gyroSens} min={0.2} max={4} step={0.05} onChange={(v) => u({ gyroSens: v })} />
        <Slider label="Gyro sensitivity (scoped)" value={settings.gyroAdsSens} min={0.2} max={4} step={0.05} onChange={(v) => u({ gyroAdsSens: v })} />
        <Toggle label="Invert gyro horizontal" value={settings.gyroInvertX} onChange={(v) => u({ gyroInvertX: v })} />
        <Toggle label="Invert gyro vertical" value={settings.gyroInvertY} onChange={(v) => u({ gyroInvertY: v })} />
        {!compact && (
          <div className="mt-2 rounded-lg bg-black/30 p-2 text-[11px] text-slate-300">
            Sensor test: {live.ok ? <span className="text-lime-300">gyro detected</span> : <span className="text-amber-300">move your phone (no sensor data yet)</span>}
            <div className="mt-1 font-mono text-cyan-200">turn {live.y.toFixed(0)}° &nbsp; tilt {live.p.toFixed(0)}°</div>
            <div className="text-[10px] text-slate-400">Turn the phone left/right = positive turn. If it feels backwards use the invert switches.</div>
          </div>
        )}
      </Panel>

      <Panel title="Touch controls">
        <Slider label="Camera sensitivity" value={settings.sens} min={0.2} max={3} onChange={(v) => u({ sens: v })} />
        <Slider label="Scoped sensitivity" value={settings.adsSens} min={0.2} max={3} onChange={(v) => u({ adsSens: v })} />
        <Toggle label="Scope button toggles" hint="Off = hold to aim" value={settings.adsToggle} onChange={(v) => u({ adsToggle: v })} />
        <Slider label="Button size" value={settings.hudScale} min={0.7} max={1.3} onChange={(v) => u({ hudScale: v })} />
        <Slider label="Button opacity" value={settings.hudOpacity} min={0.3} max={1} onChange={(v) => u({ hudOpacity: v })} />
        <Toggle label="Vibration (haptics)" value={settings.haptics} onChange={(v) => u({ haptics: v })} />
      </Panel>

      <Panel title="Performance & battery" className="md:col-span-2">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Seg
            label="Graphics quality (render resolution)"
            value={settings.quality}
            options={QUALITY_NAMES.map((t, i) => ({ v: i, t }))}
            onChange={(v) => u({ quality: v })}
          />
          <Seg label="Frame rate cap" value={settings.fpsCap} options={[{ v: 30, t: '30 • cool' }, { v: 60, t: '60' }, { v: 90, t: '90' }]} onChange={(v) => u({ fpsCap: v })} />
          <Toggle label="Adaptive resolution" hint="Lowers resolution automatically when the phone struggles → less heat" value={settings.dynRes} onChange={(v) => u({ dynRes: v })} />
          <Toggle label="Show FPS / ping" value={settings.showFps} onChange={(v) => u({ showFps: v })} />
          <Slider label="Field of view" value={settings.fov} min={65} max={100} step={1} onChange={(v) => u({ fov: v })} fmt={(v) => `${v}°`} />
          <Slider label="Volume" value={settings.volume} min={0} max={1} onChange={(v) => u({ volume: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
        </div>
        <div className="mt-1 text-[11px] text-slate-400">Tip: “Battery” quality + 30 FPS keeps the phone coolest during long local-multiplayer sessions.</div>
      </Panel>

      {!compact && (
        <Panel title="Player" className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-300">
            Callsign
            <input value={settings.name} maxLength={14} onChange={(e) => u({ name: e.target.value })} className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400" />
          </label>
        </Panel>
      )}
    </div>
  );
}

export function SettingsScreen({ settings, onChange, onBack }: { settings: Settings; onChange: (s: Settings) => void; onBack: () => void }) {
  return (
    <Screen className="bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      <Header title="Settings" onBack={onBack} />
      <SettingsPanel settings={settings} onChange={onChange} />
    </Screen>
  );
}
