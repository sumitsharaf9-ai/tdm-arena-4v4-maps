import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { gyro } from "@/game/gyro";
import type { Settings } from "@/game/types";
import { Icon, Segmented, Slider, Toggle } from "./primitives";
import type { IconName } from "./primitives";

function Section({ icon, title, hint, children }: { icon: IconName; title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-lg border border-ember/25 bg-ember/10 text-ember">
          <Icon name={icon} className="h-4 w-4" />
        </span>
        <div>
          <h3 className="font-display text-xl leading-none tracking-wide text-white">{title}</h3>
          {hint ? <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/42">{hint}</p> : null}
        </div>
      </div>
      <div className="panel rounded-2xl p-4 sm:p-5">{children}</div>
    </section>
  );
}

/**
 * Shared settings form used from the home screen and the in-game pause menu.
 * Every change is persisted by App and applied live to a running engine.
 */
export default function SettingsPanel({ settings, onChange }: { settings: Settings; onChange: (next: Settings) => void }) {
  const patch = (p: Partial<Settings>) => onChange({ ...settings, ...p });
  const [gyroNote, setGyroNote] = useState<string | null>(null);
  const [gyroTick, setGyroTick] = useState(0);

  useEffect(() => {
    if (!settings.gyroEnabled) return;
    const id = window.setInterval(() => setGyroTick((t) => t + 1), 750);
    return () => window.clearInterval(id);
  }, [settings.gyroEnabled]);

  // Force a re-read of the controller state whenever the polling tick changes.
  const gyroStatus = gyro.status;
  const statusText = gyro.describe();
  const live = gyro.live;
  const gyroTone = live ? "#3fe0d0" : gyro.status === "denied" || gyro.status === "error" || gyro.status === "unsupported" ? "#ff8a7a" : settings.gyroEnabled ? "#ffc46b" : "rgba(233,238,240,.42)";
  void gyroTick;

  const toggleGyro = async () => {
    if (settings.gyroEnabled) {
      gyro.disable();
      setGyroNote(null);
      patch({ gyroEnabled: false });
      return;
    }
    const res = await gyro.enable();
    setGyroTick((t) => t + 1);
    if (!res.ok) {
      setGyroNote(res.message ?? "Could not start the gyroscope on this device.");
      patch({ gyroEnabled: false });
      return;
    }
    setGyroNote(res.message ?? null);
    patch({ gyroEnabled: true });
  };

  const recalibrate = () => {
    gyro.reset();
    setGyroNote("Gyro aim recentred. Hold the phone comfortably and keep playing.");
    setGyroTick((t) => t + 1);
  };

  return (
    <div className="space-y-7">
      <Section icon="users" title="OPERATOR" hint="Your callsign appears on the HUD, kill feed and LAN roster.">
        <label className="block">
          <span className="eyebrow mb-2 block !tracking-[0.2em]">Callsign</span>
          <input
            className="field font-display !text-lg !tracking-[0.08em]"
            value={settings.callsign}
            maxLength={14}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => patch({ callsign: e.target.value.toUpperCase().replace(/[^A-Z0-9 _-]/g, "").slice(0, 14) })}
            onBlur={(e) => {
              if (!e.target.value.trim()) patch({ callsign: "PHANTOM" });
            }}
            placeholder="PHANTOM"
            aria-label="Callsign"
          />
        </label>
      </Section>

      <Section icon="aim" title="AIM & CONTROLS" hint="Tune how the camera responds on touch, mouse and arrow-key aiming.">
        <Slider
          label="Look sensitivity"
          value={settings.lookSensitivity}
          min={0.3}
          max={2.5}
          step={0.05}
          onChange={(v) => patch({ lookSensitivity: v })}
          formatValue={(v) => `${v.toFixed(2)}×`}
          hint="Scales touch-drag, mouse and keyboard turning. Gyro has its own slider below."
        />
        <div className="hairline my-2.5" />
        <Toggle label="Invert vertical look" description="Drag or push up to look down (applies to mouse, touch and gyro together with its own invert)." checked={settings.invertY} onChange={(v) => patch({ invertY: v })} />
        <Toggle label="Aim assist" description="A gentle pull toward enemies when firing or aiming with touch. Turn off for pure raw input." checked={settings.aimAssist} onChange={(v) => patch({ aimAssist: v })} />
        <Toggle label="Auto sprint" description="Sprint automatically when pushing the stick (or W) fully forward." checked={settings.autoSprint} onChange={(v) => patch({ autoSprint: v })} />
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-[13px] font-medium text-white/85">Touch controls</div>
            <div className="text-[11px] text-white/40">Auto shows sticks only on touch devices. Always is handy on touch laptops.</div>
          </div>
          <Segmented
            className="sm:w-64"
            size="sm"
            ariaLabel="Touch controls"
            value={settings.touchControls}
            onChange={(v) => patch({ touchControls: v })}
            options={[
              { value: "auto", label: "AUTO" },
              { value: "always", label: "ALWAYS" },
              { value: "off", label: "OFF" },
            ]}
          />
        </div>
      </Section>

      <Section icon="gyro" title="GYROSCOPE AIM" hint="Tilt the phone to fine-tune your aim while your thumb drags or your stick moves.">
        <Toggle
          label="Gyroscope aim"
          description="Uses motion sensors to add relative yaw and pitch. Works in portrait or landscape, and never needs calibration against magnetic north."
          checked={settings.gyroEnabled}
          onChange={() => {
            void toggleGyro();
          }}
        />
        <div className="mt-1 flex items-center gap-2 rounded-lg border border-white/[0.07] bg-black/25 px-3 py-2">
          <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: gyroTone, boxShadow: `0 0 10px ${gyroTone}` }} />
          <span className="text-[11.5px] leading-relaxed text-white/60">
            {settings.gyroEnabled ? statusText : "Off — enable to use tilt-to-aim in solo TDM and LAN matches."}
          </span>
        </div>
        {gyroNote ? <div className="mt-2 rounded-lg border border-ember/25 bg-ember/[0.07] px-3 py-2 text-[11.5px] leading-relaxed text-[#ffccaa]">{gyroNote}</div> : null}
        {settings.gyroEnabled ? (
          <>
            <div className="hairline my-3" />
            <Slider
              label="Gyro sensitivity"
              value={settings.gyroSensitivity}
              min={0.3}
              max={3}
              step={0.05}
              onChange={(v) => patch({ gyroSensitivity: v })}
              formatValue={(v) => `${v.toFixed(2)}×`}
              hint="1.00× follows your physical hand rotation 1:1. Most players like 1.1–1.6× with touch control."
            />
            <Toggle label="Invert gyro pitch" description="Flip tilt-up/tilt-down for gyro only." checked={settings.gyroInvertY} onChange={(v) => patch({ gyroInvertY: v })} />
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn-secondary !px-3 !py-2 !text-xs" onClick={recalibrate}>
                <Icon name="refresh" className="h-3.5 w-3.5" />
                Recenter gyro
              </button>
              <span className="text-[11px] leading-relaxed text-white/38">Gyro is inactive in split-screen because two players share one sensor.</span>
            </div>
          </>
        ) : null}
        <div className="mt-3 text-[11px] leading-relaxed text-white/35">
          On Android phones and tablets the sensor is read directly. In a browser, motion access may require HTTPS/localhost and a tap on the toggle. If no sensor data arrives the indicator above stays amber.
        </div>
        <div className="sr-only">Gyro status code: {gyroStatus}</div>
      </Section>

      <Section icon="bolt" title="PERFORMANCE & THERMALS" hint="Arena Zero renders merged low-poly geometry with baked lighting — there are no real-time shadow maps to heat up your phone.">
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-white/85">Graphics quality</div>
            <Segmented
              ariaLabel="Graphics quality"
              value={settings.quality}
              onChange={(v) => patch({ quality: v })}
              options={[
                { value: "auto", label: "AUTO" },
                { value: "low", label: "LOW" },
                { value: "medium", label: "MED" },
                { value: "high", label: "HIGH" },
              ]}
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-white/40">Sets the render resolution ceiling. Auto stays near native on desktop and around 1.2× on phones.</p>
          </div>
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-white/85">Frame rate cap</div>
            <Segmented
              ariaLabel="Frame rate cap"
              value={settings.fpsCap}
              onChange={(v) => patch({ fpsCap: v })}
              options={[
                { value: "auto", label: "AUTO" },
                { value: "30", label: "30" },
                { value: "45", label: "45" },
                { value: "60", label: "60" },
              ]}
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-white/40">Auto targets 45 FPS on phones and 60 FPS on desktop. Split-screen is capped at 45 FPS. Lower caps are the single best way to keep a phone cool during long LAN sessions.</p>
          </div>
          <Toggle label="Show FPS & render scale" description="Adds a tiny performance chip under the menu button." checked={settings.showFps} onChange={(v) => patch({ showFps: v })} />
          <div className="rounded-xl border border-azure/20 bg-azure/[0.05] p-3 text-[11.5px] leading-relaxed text-white/55">
            <span className="font-semibold text-azure">Thermal manager: </span>
            when rendered frames start arriving late, the game automatically lowers its internal resolution in small steps (down to 55%) and raises it again after a stable run. Rendering pauses completely while menus are open.
          </div>
        </div>
      </Section>

      <Section icon="sound" title="AUDIO & FEEDBACK">
        <Toggle label="Game audio" description="Synthesised gunfire, hit markers and arena whistles — no downloads, no streaming." checked={settings.sound} onChange={(v) => patch({ sound: v })} />
        <Toggle label="Vibration" description="Short haptic taps on kills and damage (supported phones only)." checked={settings.haptics} onChange={(v) => patch({ haptics: v })} />
      </Section>
    </div>
  );
}

/** Compact gyroscope status helper for HUD chips. */
export function gyroSummary(): string {
  return gyro.live ? "ACTIVE" : "NO SIGNAL";
}

/** Type helpers re-exported to keep option typing local to callers. */
export type { Settings };
