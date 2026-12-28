import { useState } from "react";
import heroImg from "@/assets/hero.jpg";
import { DIFFICULTIES, DURATION_OPTIONS, KILL_TARGET_OPTIONS, PRIMARY_IDS, WEAPONS, formatTime } from "@/game/config";
import type { MatchRules, Settings, WeaponId } from "@/game/types";
import { cn } from "@/utils/cn";
import LanModal, { type LanStartPayload } from "./LanModal";
import SettingsPanel from "./SettingsPanel";
import { BrandMark, Icon, KeyCap, Modal, Segmented, StatBars, WeaponGlyph } from "./primitives";
import type { IconName } from "./primitives";

type Overlay = null | "settings" | "rules" | "split" | "help" | "android" | "lan";

interface HomeProps {
  settings: Settings;
  onSettingsChange: (next: Settings) => void;
  onDeployTDM: (rules: MatchRules) => void;
  onDeploySplit: (rules: MatchRules, p1: WeaponId, p2: WeaponId) => void;
  onStartLan: (payload: LanStartPayload) => void;
}

const SPLIT_TARGETS = [10, 15, 20] as const;
const SPLIT_DURATIONS = [120, 180, 300] as const;

/* ================================ mode cards data ================================ */

const MODES: {
  key: "tdm" | "split" | "lan";
  no: string;
  title: string;
  tag: string;
  desc: string;
  chips: string[];
  cta: string;
  accent: string;
  glow: string;
  icon: IconName;
}[] = [
  {
    key: "tdm",
    no: "01",
    title: "TEAM DEATHMATCH",
    tag: "4V4 · BOT SQUADS",
    desc: "Drop into Foundry 09 with three bot allies against four enemy operators. First squad to the kill limit takes the yard. Spawn shields, infinite redeploys, fast arena rhythm.",
    chips: ["FIRST TO 20–40", "3 DIFFICULTIES", "GYRO READY"],
    cta: "SET RULES & DEPLOY",
    accent: "#ff8a3d",
    glow: "rgba(255,106,31,.22)",
    icon: "target",
  },
  {
    key: "split",
    no: "02",
    title: "SPLIT-SCREEN DUEL",
    tag: "1V1 · ONE DEVICE",
    desc: "No network, no second phone. Two operators share one screen in a vertical split — each half is a full first-person view with its own touch stick, aim drag, and fire button.",
    chips: ["LEFT P1 / RIGHT P2", "TOUCH CONTROLS", "ZERO LATENCY"],
    cta: "START A DUEL",
    accent: "#3fe0d0",
    glow: "rgba(63,224,208,.18)",
    icon: "users",
  },
  {
    key: "lan",
    no: "03",
    title: "LAN PARTY",
    tag: "UP TO 8 · WI-FI OR HOTSPOT",
    desc: "The LAN Party feature from the classics, rebuilt. The host phone runs a private relay; friends on the same Wi-Fi or hotspot join with an address. Two to eight operators, zero internet.",
    chips: ["ON-DEVICE RELAY", "AUTO-BALANCED TEAMS", "20 HZ + PREDICTION"],
    cta: "OPEN LAN LOBBY",
    accent: "#d7ff3f",
    glow: "rgba(215,255,63,.14)",
    icon: "wifi",
  },
];

const FEATURES: { icon: IconName; title: string; text: string; accent: string }[] = [
  {
    icon: "gyro",
    title: "GYRO AIM",
    text: "Relative rotation-rate aim with independent sensitivity, pitch invert and recentre. Works alongside touch drag, stick or mouse.",
    accent: "#ff8a3d",
  },
  {
    icon: "wifi",
    title: "LOCAL MULTIPLAYER",
    text: "Split-screen duels on one device, or LAN parties over Wi-Fi/hotspot with a relay bundled inside the Android app.",
    accent: "#3fe0d0",
  },
  {
    icon: "bolt",
    title: "COOLED FOR LONG PLAY",
    text: "Merged low-poly geometry, baked shadows, zero post-processing, adaptive resolution and 30/45/60 caps. Split-screen is capped at 45.",
    accent: "#d7ff3f",
  },
  {
    icon: "shield",
    title: "COMPLETELY OFFLINE",
    text: "Bots, maps, weapon tuning, audio and UI ship in one bundle. No account, no ads, no analytics, no internet permission needed for solo play.",
    accent: "#9ee8ff",
  },
];

/* ================================== TDM setup ================================== */

function TdmModal({
  open,
  onClose,
  settings,
  onSettingsChange,
  onDeploy,
  onOpenArmory,
}: {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onSettingsChange: (s: Settings) => void;
  onDeploy: (rules: MatchRules) => void;
  onOpenArmory: () => void;
}) {
  const rules = settings.rules;
  const weapon = WEAPONS[settings.primary];
  const diff = DIFFICULTIES[rules.difficulty];
  const patchRules = (p: Partial<MatchRules>) => onSettingsChange({ ...settings, rules: { ...rules, ...p } });

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      eyebrow="4V4 · FOUNDRY 09 · OFFLINE"
      title="TEAM DEATHMATCH"
      subtitle="Your squad is AZURE. Hostile EMBER operators are already moving on the yard. Tune the rules, pick your loadout and deploy."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button type="button" className="btn btn-ghost sm:w-32" onClick={onClose}>
            BACK
          </button>
          <button type="button" className="btn btn-primary flex-1 !py-4 !text-lg" onClick={() => onDeploy(rules)}>
            <Icon name="play" className="h-5 w-5" />
            DEPLOY TO FOUNDRY 09
          </button>
        </div>
      }
    >
      <div className="grid gap-5 md:grid-cols-[1.08fr_.92fr]">
        <div className="space-y-5">
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="eyebrow !tracking-[0.2em]">Kill limit</span>
              <span className="text-[11px] text-white/40">First squad to reach it wins</span>
            </div>
            <Segmented
              ariaLabel="Kill limit"
              value={rules.killTarget}
              onChange={(v) => patchRules({ killTarget: v })}
              options={KILL_TARGET_OPTIONS.map((v) => ({ value: v, label: `${v} KILLS` }))}
            />
          </div>
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="eyebrow !tracking-[0.2em]">Round time</span>
              <span className="text-[11px] text-white/40">Leader wins if time runs out</span>
            </div>
            <Segmented
              ariaLabel="Round time"
              value={rules.durationSec}
              onChange={(v) => patchRules({ durationSec: v })}
              options={DURATION_OPTIONS.map((v) => ({ value: v, label: formatTime(v) }))}
            />
          </div>
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="eyebrow !tracking-[0.2em]">Bot squad difficulty</span>
              <span className="text-[11px] text-white/40">Applies to allies &amp; enemies</span>
            </div>
            <Segmented
              ariaLabel="Bot difficulty"
              value={rules.difficulty}
              onChange={(v) => patchRules({ difficulty: v })}
              options={[
                { value: "rookie", label: "ROOKIE" },
                { value: "regular", label: "REGULAR" },
                { value: "veteran", label: "VETERAN" },
              ]}
            />
            <p className="mt-2 min-h-[2.6em] text-[12px] leading-relaxed text-white/50">{diff.blurb}</p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3.5 text-[11.5px] leading-relaxed text-white/45">
            <div className="mb-1 font-semibold tracking-wide text-white/75">ARENA LOOP</div>
            Each round you get a 1.5 s spawn shield that drops the moment you fire. Respawns take about 2.3 s and pick a safe spawn point. Headshots multiply damage; every gun loses power beyond its falloff range. Bots respawn too, so the score bar never stops.
          </div>
        </div>

        <div className="panel flex flex-col rounded-2xl p-4">
          <div className="eyebrow mb-2 !tracking-[0.2em]">EQUIPPED PRIMARY</div>
          <div className="relative overflow-hidden rounded-xl border border-white/[0.07] bg-black/30 p-3.5">
            <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-40 blur-2xl" style={{ background: weapon.accentCss }} />
            <div className="relative" style={{ color: weapon.accentCss }}>
              <WeaponGlyph id={weapon.id} className="h-20 drop-shadow-[0_10px_18px_rgba(0,0,0,.55)]" />
            </div>
            <div className="relative mt-1">
              <div className="text-[10px] font-semibold tracking-[0.2em] text-white/38">{weapon.role}</div>
              <div className="font-display text-2xl leading-tight tracking-wide text-white">{weapon.name}</div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-white/48">{weapon.tagline}</p>
              <div className="mt-3">
                <StatBars stats={weapon.stats} accent={weapon.accentCss} />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="chip !text-[9px]">{weapon.auto ? "AUTO" : "SEMI-AUTO"}</span>
                <span className="chip !text-[9px]">{weapon.mag} ROUNDS</span>
                <span className="chip !text-[9px]">{weapon.damage} DMG</span>
                <span className="chip !text-[9px]">{weapon.pellets > 1 ? `${weapon.pellets} PELLETS` : "HITSCAN"}</span>
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="text-[11.5px] leading-relaxed text-white/45">
              Sidearm: <span className="font-medium text-white/75">P9</span> · always equipped, 12 rounds
            </div>
            <button type="button" className="btn btn-outline !px-3 !py-2 !text-xs" onClick={onOpenArmory}>
              CHANGE
              <Icon name="arrowRight" className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="hairline my-3.5" />
          <div className="grid grid-cols-2 gap-2 text-[11px] text-white/45">
            <div><span className="text-white/25">MAP</span><br /><span className="text-white/80">FOUNDRY 09</span></div>
            <div><span className="text-white/25">SQUADS</span><br /><span className="text-white/80">4 V 4</span></div>
            <div><span className="text-white/25">YOUR TEAM</span><br /><span className="text-azure">AZURE</span></div>
            <div><span className="text-white/25">OPPOSITION</span><br /><span className="text-emberteam">EMBER</span></div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ================================= split setup ================================= */

function SplitModal({
  open,
  onClose,
  settings,
  onSettingsChange,
  onDeploy,
}: {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onSettingsChange: (s: Settings) => void;
  onDeploy: (rules: MatchRules, p1: WeaponId, p2: WeaponId) => void;
}) {
  const [rules, setRules] = useState<MatchRules>({ killTarget: 15, durationSec: 180, difficulty: "regular" });
  const [p1, setP1] = useState<WeaponId>(settings.primary);
  const [p2, setP2] = useState<WeaponId>(settings.p2Primary);
  const w1 = WEAPONS[p1];
  const w2 = WEAPONS[p2];
  const patch = (r: Partial<MatchRules>) => setRules((old) => ({ ...old, ...r }));
  const start = () => {
    onSettingsChange({ ...settings, primary: p1, p2Primary: p2 });
    onDeploy({ ...rules, difficulty: "regular" }, p1, p2);
  };

  const loadout = (label: string, sub: string, accent: string, value: WeaponId, setValue: (id: WeaponId) => void, weapon: typeof w1) => (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-lg tracking-[0.12em]" style={{ color: accent }}>{label}</span>
        <span className="text-[10px] font-semibold tracking-[0.16em] text-white/32">{sub}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        {PRIMARY_IDS.map((id) => {
          const active = value === id;
          const def = WEAPONS[id];
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => setValue(id)}
              className={cn(
                "rounded-lg border px-2 py-2 text-left font-display text-[13px] leading-none tracking-[0.08em] transition-all",
                active ? "border-transparent bg-white text-[#0a0f11]" : "border-white/10 bg-black/25 text-white/55 hover:border-white/25 hover:text-white/85",
              )}
            >
              {def.short}
            </button>
          );
        })}
      </div>
      <div className="mt-3.5" style={{ color: weapon.accentCss }}>
        <WeaponGlyph id={weapon.id} className="h-14" />
      </div>
      <div className="mt-1.5 text-[10px] font-semibold tracking-[0.18em] text-white/38">{weapon.role}</div>
      <div className="mt-2">
        <StatBars stats={weapon.stats} accent={weapon.accentCss} />
      </div>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      eyebrow="1V1 · ONE DEVICE · ZERO NETWORK"
      title="SPLIT-SCREEN DUEL"
      subtitle="Lay the phone or tablet in landscape and prop it between you. The left half is Player 1 (AZURE), the right half is Player 2 (EMBER). Both halves are live at once — no waiting for turns."
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button type="button" className="btn btn-ghost sm:w-32" onClick={onClose}>
            BACK
          </button>
          <button type="button" className="btn btn-primary flex-1 !py-4 !text-lg" onClick={start}>
            <Icon name="play" className="h-5 w-5" />
            START DUEL
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-azure/20 bg-azure/[0.05] p-3.5 text-[11.5px] leading-relaxed text-white/55">
            <span className="font-semibold text-azure">On a touch screen: </span>
            each half has its own movement stick (bottom-left of the half), aim-drag area, FIRE, ADS toggle, jump, reload and weapon swap. Both control sets work at the same time — real multi-touch.
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 text-[11.5px] leading-relaxed text-white/55">
            <span className="font-semibold text-white/80">On a desktop (fallback): </span>
            click the arena to lock P1&apos;s mouse. <KeyCap>WASD</KeyCap> + <KeyCap>LMB</KeyCap> for P1, <KeyCap>I</KeyCap><KeyCap>J</KeyCap><KeyCap>K</KeyCap><KeyCap>L</KeyCap> move + <KeyCap>arrows</KeyCap> aim + <KeyCap>Enter</KeyCap> fire for P2. Full list in the Field Manual.
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {loadout("PLAYER 1", "LEFT HALF · AZURE", "#3fe0d0", p1, setP1, w1)}
          {loadout("PLAYER 2", "RIGHT HALF · EMBER", "#ff6a3d", p2, setP2, w2)}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="eyebrow !tracking-[0.2em]">Kill limit</span>
              <span className="text-[11px] text-white/40">Duel ends at the cap</span>
            </div>
            <Segmented
              ariaLabel="Duel kill limit"
              value={rules.killTarget}
              onChange={(v) => patch({ killTarget: v })}
              options={SPLIT_TARGETS.map((v) => ({ value: v, label: String(v) }))}
            />
          </div>
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="eyebrow !tracking-[0.2em]">Round time</span>
              <span className="text-[11px] text-white/40">Higher score wins at 0:00</span>
            </div>
            <Segmented
              ariaLabel="Duel duration"
              value={rules.durationSec}
              onChange={(v) => patch({ durationSec: v })}
              options={SPLIT_DURATIONS.map((v) => ({ value: v, label: formatTime(v) }))}
            />
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3.5 text-[11.5px] leading-relaxed text-white/45">
          Split-screen renders the yard twice with a separate camera per half. To keep both halves smooth and the device cool, rendering is capped at 45 FPS and starts at 82% internal resolution, then adapts automatically. Aim assist works for both players when using touch. Gyroscope is disabled here because a single sensor cannot serve two independent views.
        </div>
      </div>
    </Modal>
  );
}

/* ================================== field manual ================================== */

function HelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const Row = ({ keys, text }: { keys: string[]; text: string }) => (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 py-1.5">
      <span className="flex flex-wrap items-center gap-1">{keys.map((k) => <KeyCap key={k}>{k}</KeyCap>)}</span>
      <span className="text-[12.5px] leading-relaxed text-white/55">{text}</span>
    </div>
  );
  return (
    <Modal open={open} onClose={onClose} size="lg" eyebrow="FIELD MANUAL" title="HOW TO PLAY">
      <div className="space-y-6">
        <section>
          <h3 className="mb-1.5 flex items-center gap-2 font-display text-xl tracking-wide text-white">
            <Icon name="crosshair" className="h-4 w-4 text-ember" /> TOUCH CONTROLS
          </h3>
          <ul className="list-inside space-y-1.5 text-[12.5px] leading-relaxed text-white/55">
            <li><span className="text-white/85">Move:</span> drag the joystick in the lower-left corner. Push it fully forward to auto-sprint.</li>
            <li><span className="text-white/85">Aim:</span> drag anywhere on the open arena (not on a button) with your right thumb. If Gyro is enabled in Settings, tilting the phone adds aim on top.</li>
            <li><span className="text-white/85">Fire:</span> hold FIRE for automatic weapons; tap it for each shot with the DMR, shotgun or sidearm.</li>
            <li><span className="text-white/85">Aim down sights:</span> tap ADS to toggle zoom (the Longbow opens a scope overlay). Tapping again lowers the weapon.</li>
            <li><span className="text-white/85">Jump / Reload / Swap:</span> dedicated round buttons on the right side. Swapping cancels a reload.</li>
            <li><span className="text-white/85">Pause / menu:</span> round button at the top-right. Split-screen puts it at the top-centre seam.</li>
          </ul>
        </section>
        <section>
          <h3 className="mb-1.5 flex items-center gap-2 font-display text-xl tracking-wide text-white">
            <Icon name="aim" className="h-4 w-4 text-ember" /> DESKTOP CONTROLS
          </h3>
          <p className="mb-1 text-[12px] leading-relaxed text-white/45">Click the arena once to capture the mouse. Press Esc to release it and pause.</p>
          <div className="grid gap-x-6 sm:grid-cols-2">
            <div>
              <Row keys={["W", "A", "S", "D"]} text="Move" />
              <Row keys={["Shift"]} text="Sprint" />
              <Row keys={["Space"]} text="Jump" />
              <Row keys={["R"]} text="Reload" />
            </div>
            <div>
              <Row keys={["LMB"]} text="Fire" />
              <Row keys={["RMB"]} text="Hold to aim down sights" />
              <Row keys={["Q"]} text="Swap primary / sidearm" />
              <Row keys={["Tab"]} text="Hold for scoreboard" />
            </div>
          </div>
        </section>
        <section>
          <h3 className="mb-1.5 flex items-center gap-2 font-display text-xl tracking-wide text-white">
            <Icon name="users" className="h-4 w-4 text-ember" /> SPLIT-SCREEN (TWO PLAYERS)
          </h3>
          <p className="mb-2 text-[12px] leading-relaxed text-white/45">
            Touch: both players use their own half&apos;s stick, drag area and buttons at the same time. Desktop fallback:
          </p>
          <div className="grid gap-x-6 sm:grid-cols-2">
            <div>
              <div className="eyebrow mb-0.5 !tracking-[0.2em] text-azure">Player 1 (left)</div>
              <Row keys={["W", "A", "S", "D"]} text="Move · click arena to lock mouse" />
              <Row keys={["Mouse"]} text="Aim" />
              <Row keys={["LMB"]} text="Fire" />
              <Row keys={["Space"]} text="Jump" />
              <Row keys={["R"]} text="Reload · Q swap" />
            </div>
            <div>
              <div className="eyebrow mb-0.5 !tracking-[0.2em]" style={{ color: "#ff6a3d" }}>Player 2 (right)</div>
              <Row keys={["I", "J", "K", "L"]} text="Move" />
              <Row keys={["←", "↑", "↓", "→"]} text="Aim" />
              <Row keys={["Enter"]} text="Fire" />
              <Row keys={["RShift"]} text="Jump" />
              <Row keys={["/"]} text="Reload · . swap" />
            </div>
          </div>
        </section>
        <section>
          <h3 className="mb-1.5 flex items-center gap-2 font-display text-xl tracking-wide text-white">
            <Icon name="wifi" className="h-4 w-4 text-ember" /> LAN PARTY
          </h3>
          <ol className="list-inside list-decimal space-y-1.5 text-[12.5px] leading-relaxed text-white/55">
            <li>Put every phone on the same Wi-Fi network, or turn on the host phone&apos;s hotspot and connect the others to it.</li>
            <li><span className="text-white/85">In the Android app:</span> the host taps LAN Party → Start Relay &amp; Host. The app shows an address such as <span className="font-mono text-white/75">192.168.43.1:8787</span>; friends enter it under Join.</li>
            <li><span className="text-white/85">Web build:</span> run <span className="font-mono text-white/75">npm run lan</span> on a computer (or one host phone via Termux) and open the printed <span className="font-mono">http://…:8787</span> address on every device. The first one to choose Host becomes host.</li>
            <li>When at least two operators are in the lobby, the host picks a kill limit and time, then launches the match. Everyone else starts automatically.</li>
          </ol>
        </section>
        <section>
          <h3 className="mb-1.5 flex items-center gap-2 font-display text-xl tracking-wide text-white">
            <Icon name="bolt" className="h-4 w-4 text-ember" /> PERFORMANCE &amp; THERMALS
          </h3>
          <ul className="list-inside space-y-1.5 text-[12.5px] leading-relaxed text-white/55">
            <li>The arena is merged into two static meshes and every operator is one merged mesh. There are no real-time shadow maps, no post-processing and no dynamic lights added mid-match.</li>
            <li>Auto resolution begins at a moderate pixel ratio and steps down by 8% whenever frames run late, then recovers after seven stable half-second windows.</li>
            <li>For the coolest long session choose <span className="text-white/85">Quality: Low</span> and <span className="text-white/85">FPS cap: 30</span>. Rendering halts completely while paused or in a menu.</li>
            <li>On a phone, keep the screen at a comfortable brightness, remove the case if it traps heat, and prefer Wi-Fi over hotspot for LAN.</li>
          </ul>
        </section>
      </div>
    </Modal>
  );
}

/* ================================== android modal ================================== */

function AndroidModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} size="lg" eyebrow="ANDROID PACKAGE" title="BUILD THE APK" subtitle="Arena Zero ships as a complete Capacitor Android project with a GitHub Actions workflow that assembles an installable debug APK for you.">
      <div className="space-y-5">
        <div className="rounded-xl border border-ember/25 bg-ember/[0.06] p-3.5 text-[12px] leading-relaxed text-[#ffd0b0]">
          No pre-built APK binary lives in this folder — it is generated from these sources. The workflow needs no secrets, signing keys or paid services; a public or private GitHub repository is enough.
        </div>
        <section>
          <h3 className="mb-2 font-display text-xl tracking-wide text-white">1 · PUSH TO GITHUB</h3>
          <pre className="thin-scroll overflow-x-auto rounded-xl border border-white/[0.08] bg-black/40 p-3.5 text-[11.5px] leading-relaxed text-white/70">
{`git init
git add .
git commit -m "Arena Zero — offline TDM, gyro, split-screen, LAN"
git branch -M main
git remote add origin https://github.com/<you>/arena-zero.git
git push -u origin main`}
          </pre>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/42">The push triggers <span className="font-mono text-white/65">.github/workflows/android.yml</span> automatically. You can also start it by hand from the Actions tab.</p>
        </section>
        <section>
          <h3 className="mb-2 font-display text-xl tracking-wide text-white">2 · LET GITHUB ACTIONS BUILD IT</h3>
          <p className="text-[12.5px] leading-relaxed text-white/55">
            The runner installs Node 20 and JDK 21, builds the single-file web bundle, syncs it into the Capacitor Android shell, compiles the native LAN relay plugin, then runs <span className="font-mono text-white/75">./gradlew assembleDebug</span> and uploads{" "}
            <span className="font-medium text-white/80">arena-zero-debug.apk</span> as a run artifact. Expect roughly 4–7 minutes for the first build.
          </p>
        </section>
        <section>
          <h3 className="mb-2 font-display text-xl tracking-wide text-white">3 · INSTALL ON YOUR PHONES</h3>
          <p className="text-[12.5px] leading-relaxed text-white/55">
            Open the green run → Artifacts → download <span className="font-mono text-white/75">arena-zero-debug-apk</span>, unzip it, then send the APK to each phone. Allow &ldquo;Install unknown apps&rdquo; for your file manager when Android asks. It is a debug-signed build, perfect for sideloading among friends; for the Play Store you would add your own release keystore.
          </p>
        </section>
        <section>
          <h3 className="mb-2 font-display text-xl tracking-wide text-white">LOCAL BUILD (OPTIONAL)</h3>
          <p className="text-[12px] leading-relaxed text-white/55">
            With Android Studio and JDK 21 installed: <span className="font-mono text-white/75">npm install</span> → <span className="font-mono text-white/75">npm run android:sync</span> → <span className="font-mono text-white/75">cd android &amp;&amp; ./gradlew assembleDebug</span>. On Windows use <span className="font-mono text-white/75">gradlew.bat</span>.
          </p>
        </section>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            "Capacitor 7 WebView shell · landscape locked",
            "Native LanServer plugin (Java-WebSocket relay)",
            "Gyro via DeviceMotion · needs no cloud service",
            "Offline single-file game bundle inside the APK",
          ].map((t) => (
            <div key={t} className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[11.5px] text-white/60">
              <Icon name="check" className="h-3.5 w-3.5 shrink-0 text-azure" />
              {t}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/* ====================================== home ====================================== */

export default function Home({ settings, onSettingsChange, onDeployTDM, onDeploySplit, onStartLan }: HomeProps) {
  const [overlay, setOverlay] = useState<Overlay>(null);
  const primary = WEAPONS[settings.primary];

  function scrollToArmory(): void {
    setOverlay(null);
    window.setTimeout(() => document.getElementById("armory")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  function openOverlayFor(key: "tdm" | "split" | "lan"): void {
    if (key === "tdm") setOverlay("rules");
    else if (key === "split") setOverlay("split");
    else setOverlay("lan");
  }

  return (
    <div id="az-home-scroll" className="relative h-[100dvh] w-full overflow-y-auto overflow-x-hidden bg-[#05090b] text-white thin-scroll">
      {/* fixed atmosphere */}
      <div className="grid-lines pointer-events-none fixed inset-0 opacity-[0.35]" aria-hidden="true" />
      <div className="pointer-events-none fixed -left-40 top-1/3 h-[520px] w-[520px] rounded-full opacity-60 blur-[120px]" style={{ background: "radial-gradient(circle, rgba(255,106,31,.22), transparent 65%)" }} aria-hidden="true" />
      <div className="pointer-events-none fixed -right-32 top-10 h-[480px] w-[480px] rounded-full opacity-50 blur-[120px]" style={{ background: "radial-gradient(circle, rgba(63,224,208,.16), transparent 65%)" }} aria-hidden="true" />

      {/* header */}
      <header className="relative z-30 mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:px-12">
        <div className="flex items-center gap-3">
          <BrandMark className="h-10 w-10 drop-shadow-[0_6px_18px_rgba(255,106,31,.35)]" />
          <div className="leading-none">
            <div className="font-display text-[1.55rem] leading-[0.9] tracking-[0.06em] text-white">
              ARENA <span className="text-ember">ZERO</span>
            </div>
            <div className="mt-1 text-[9px] font-semibold tracking-[0.32em] text-white/38">TACTICAL TDM · OFFLINE ARENAS</div>
          </div>
        </div>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          <button type="button" className="btn btn-ghost !px-3.5 !py-2 !text-[13px] !tracking-[0.14em]" onClick={scrollToArmory}>ARSENAL</button>
          <button type="button" className="btn btn-ghost !px-3.5 !py-2 !text-[13px] !tracking-[0.14em]" onClick={() => setOverlay("help")}>FIELD MANUAL</button>
          <button type="button" className="btn btn-ghost !px-3.5 !py-2 !text-[13px] !tracking-[0.14em]" onClick={() => setOverlay("android")}>ANDROID APK</button>
          <button type="button" className="btn btn-ghost !px-3.5 !py-2 !text-[13px] !tracking-[0.14em]" onClick={() => setOverlay("settings")}>SETTINGS</button>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOverlay("settings")}
            className="hidden items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] py-1.5 pl-2 pr-3.5 text-left transition-colors hover:border-white/20 hover:bg-white/[0.07] sm:flex"
            aria-label="Open operator settings"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-ember/40 bg-ember/15 font-display text-[13px] leading-none text-ember">
              {settings.callsign.slice(0, 1) || "P"}
            </span>
            <span className="leading-tight">
              <span className="block text-[9px] font-semibold tracking-[0.2em] text-white/35">OPERATOR</span>
              <span className="block max-w-[120px] truncate font-display text-[15px] leading-none tracking-[0.08em] text-white/90">{settings.callsign}</span>
            </span>
          </button>
          <button type="button" className="hud-btn flex h-10 w-10 lg:hidden" onClick={() => setOverlay("help")} aria-label="Field manual">
            <Icon name="book" className="h-4 w-4" />
          </button>
          <button type="button" className="hud-btn flex h-10 w-10 lg:hidden" onClick={() => setOverlay("settings")} aria-label="Settings">
            <Icon name="gear" className="h-4 w-4" />
          </button>
          <button type="button" className="hud-btn flex h-10 w-10 sm:hidden" onClick={() => setOverlay("android")} aria-label="Android APK instructions">
            <Icon name="phone" className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="relative z-10">
        {/* hero */}
        <section className="relative isolate overflow-hidden">
          <div className="absolute inset-0 -z-10" aria-hidden="true">
            <img src={heroImg} alt="" className="h-full w-full object-cover object-[68%_50%] opacity-[0.86]" draggable={false} />
            <div className="absolute inset-0 bg-[linear-gradient(90deg,#05090b_0%,rgba(5,9,11,.95)_22%,rgba(5,9,11,.62)_48%,rgba(5,9,11,.12)_78%,rgba(5,9,11,.5)_100%)]" />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,9,11,.82)_0%,transparent_22%,transparent_68%,#05090b_100%)]" />
            <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#05090b] to-transparent" />
          </div>

          <div className="mx-auto flex min-h-[620px] max-w-[1440px] flex-col justify-end px-5 pb-14 pt-10 sm:min-h-[660px] sm:px-8 lg:min-h-[720px] lg:px-12 lg:pb-20">
            <div className="max-w-[780px]">
              <div className="anim-rise mb-5 inline-flex flex-wrap items-center gap-2">
                <span className="chip !border-ember/35 !bg-ember/10 !text-[#ffbd8c]">
                  <span className="anim-pulse inline-block h-1.5 w-1.5 rounded-full bg-ember" />
                  SEASON 01 · FOUNDRY 09
                </span>
                <span className="chip hidden sm:inline-flex">NO INTERNET REQUIRED</span>
              </div>
              <h1 className="anim-rise font-display text-[clamp(3.7rem,10.5vw,8.8rem)] leading-[0.83] tracking-[-0.005em] text-white [animation-delay:.05s]">
                OWN THE
                <br />
                <span className="bg-[linear-gradient(100deg,#ffb067_0%,#ff6a1f_46%,#ff4e12_100%)] bg-clip-text text-transparent drop-shadow-[0_10px_40px_rgba(255,106,31,.25)]">ARENA.</span>
              </h1>
              <p className="anim-rise mt-6 max-w-[560px] text-[14.5px] leading-relaxed text-white/62 [animation-delay:.1s] sm:text-[15.5px]">
                A fast, tactile first-person arena shooter built for phones and offline play. Four-on-four bot squads, four primaries plus a trusty sidearm, gyroscope fine-aim, split-screen duels and real LAN parties — all inside one lightweight bundle.
              </p>
              <div className="anim-rise mt-7 flex flex-col gap-3 [animation-delay:.15s] sm:flex-row sm:items-center">
                <button type="button" className="btn btn-primary !px-7 !py-4 !text-lg" onClick={() => openOverlayFor("tdm")}>
                  <Icon name="play" className="h-5 w-5" />
                  DEPLOY · TEAM DEATHMATCH
                </button>
                <button type="button" className="btn btn-secondary !px-6 !py-4 !text-base" onClick={() => openOverlayFor("lan")}>
                  <Icon name="wifi" className="h-5 w-5 text-azure" />
                  LOCAL MULTIPLAYER
                </button>
              </div>

              <dl className="anim-rise mt-9 grid max-w-[560px] grid-cols-2 gap-x-8 gap-y-4 border-t border-white/[0.09] pt-5 [animation-delay:.2s] sm:grid-cols-4">
                {[
                  ["SQUADS", "4 V 4"],
                  ["LOADOUT", "4 + 1"],
                  ["SPLIT-SCREEN", "1 V 1"],
                  ["LAN PARTY", "2–8"],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[9px] font-semibold tracking-[0.24em] text-white/34">{label}</dt>
                    <dd className="font-display mt-1 text-[1.85rem] leading-none tracking-[0.04em] text-white/92">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* ticker */}
        <div className="relative border-y border-white/[0.07] bg-[#070c0f] py-2.5">
          <div className="flex w-max anim-marquee whitespace-nowrap">
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0 items-center font-display text-[13px] tracking-[0.24em] text-white/28" aria-hidden={copy === 1}>
                {["TEAM DEATHMATCH", "NO INTERNET REQUIRED", "GYRO AIM", "SPLIT-SCREEN 1V1", "LAN PARTY UP TO 8", "THERMAL-TUNED", "FOUNDRY 09"].map((t) => (
                  <span key={t} className="flex items-center gap-8 px-8">
                    {t}
                    <span className="inline-block h-1 w-1 rotate-45 bg-ember/70" />
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* modes */}
        <section id="modes" className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="eyebrow mb-2.5">CHOOSE YOUR MATCH</div>
              <h2 className="font-display text-[clamp(2.2rem,5vw,3.7rem)] leading-[0.9] tracking-wide text-white">
                THREE WAYS TO <span className="text-ember">PLAY</span>
              </h2>
            </div>
            <p className="max-w-[420px] text-[13px] leading-relaxed text-white/45">
              The full arena-TDM loop is here: fast respawns, kill limits, headshot multipliers, weapon falloff, medals and a scoreboard. Then take it further with two local multiplayer modes that need no router or internet.
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {MODES.map((m) => (
              <article
                key={m.key}
                className="group panel relative flex min-h-[370px] flex-col overflow-hidden rounded-[1.6rem] p-6 transition-transform duration-300 hover:-translate-y-1 sm:p-7"
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, transparent, ${m.accent}, transparent)` }} aria-hidden="true" />
                <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full opacity-70 blur-3xl transition-opacity duration-500 group-hover:opacity-100" style={{ background: m.glow }} aria-hidden="true" />
                <div className="pointer-events-none absolute -right-3 -bottom-7 font-display text-[9rem] leading-none text-white/[0.035] select-none" aria-hidden="true">{m.no}</div>
                <div className="relative mb-5 flex items-start justify-between">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl border bg-black/25" style={{ borderColor: `${m.accent}40`, color: m.accent, boxShadow: `inset 0 0 24px ${m.glow}` }}>
                    <Icon name={m.icon} className="h-6 w-6" />
                  </span>
                  <span className="rounded-full border border-white/10 bg-black/25 px-2.5 py-1 text-[9px] font-semibold tracking-[0.2em] text-white/42">{m.tag}</span>
                </div>
                <h3 className="relative font-display text-[2rem] leading-[0.92] tracking-wide text-white sm:text-[2.25rem]">{m.title}</h3>
                <p className="relative mt-3 flex-1 text-[13px] leading-relaxed text-white/52">{m.desc}</p>
                <div className="relative mt-5 flex flex-wrap gap-1.5">
                  {m.chips.map((c) => <span key={c} className="chip !text-[9px]">{c}</span>)}
                </div>
                <button
                  type="button"
                  onClick={() => openOverlayFor(m.key)}
                  className="btn relative mt-6 w-full !justify-between !rounded-xl !border !border-white/10 !bg-black/25 !px-4 !py-3.5 !text-[15px] !tracking-[0.1em] !text-white/90 transition-colors hover:!border-white/25 hover:!bg-white/[0.08]"
                >
                  {m.cta}
                  <Icon name="arrowRight" className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" style={{ color: m.accent }} />
                </button>
              </article>
            ))}
          </div>
        </section>

        {/* armory */}
        <section id="armory" className="relative mx-auto max-w-[1440px] scroll-mt-6 px-5 pb-16 sm:px-8 lg:px-12 lg:pb-20">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="eyebrow mb-2.5">ARMORY · LOADOUT</div>
              <h2 className="font-display text-[clamp(2.2rem,5vw,3.7rem)] leading-[0.9] tracking-wide text-white">
                PICK YOUR <span className="text-ember">PRIMARY</span>
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-white/45">
              <span className="text-white/30">Currently equipped</span>
              <span className="chip !border-ember/30 !bg-ember/10 !text-[#ffc59c]">{primary.name}</span>
              <span className="chip">P9 SIDEARM ALWAYS READY</span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {PRIMARY_IDS.map((id) => {
              const w = WEAPONS[id];
              const active = settings.primary === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSettingsChange({ ...settings, primary: id })}
                  className={cn(
                    "group relative flex flex-col overflow-hidden rounded-[1.5rem] border p-5 text-left transition-all duration-300",
                    active
                      ? "border-ember/60 bg-[linear-gradient(180deg,rgba(255,106,31,.13),rgba(255,255,255,.025))] shadow-[0_26px_70px_-38px_rgba(255,106,31,.8)]"
                      : "border-white/[0.08] bg-white/[0.022] hover:-translate-y-0.5 hover:border-white/20 hover:bg-white/[0.045]",
                  )}
                >
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <span className="text-[10px] font-semibold tracking-[0.2em] text-white/38">{w.role}</span>
                    <span
                      className={cn(
                        "flex h-5 w-5 items-center justify-center rounded-full border text-[10px] transition-colors",
                        active ? "border-ember bg-ember text-[#0a0c0b]" : "border-white/20 text-transparent group-hover:border-white/40",
                      )}
                      aria-hidden="true"
                    >
                      <Icon name="check" className="h-3 w-3" strokeWidth={2.4} />
                    </span>
                  </div>
                  <div className="relative overflow-hidden rounded-xl border border-white/[0.06] bg-[linear-gradient(140deg,rgba(255,255,255,.055),rgba(0,0,0,.28))] px-3 py-4" style={{ color: w.accentCss }}>
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 opacity-45 blur-2xl" style={{ background: w.accentCss }} aria-hidden="true" />
                    <WeaponGlyph id={id} className="relative h-[72px] transition-transform duration-500 group-hover:scale-[1.04]" />
                  </div>
                  <h3 className="mt-4 font-display text-[1.65rem] leading-none tracking-wide text-white">{w.name}</h3>
                  <p className="mt-2 min-h-[3.9em] text-[12px] leading-relaxed text-white/48">{w.tagline}</p>
                  <div className="mt-3 w-full">
                    <StatBars stats={w.stats} accent={w.accentCss} />
                  </div>
                  <div className="mt-4 flex w-full items-center justify-between border-t border-white/[0.07] pt-3">
                    <span className="flex flex-wrap gap-1.5">
                      <span className="chip !text-[9px]">{w.mag} RDS</span>
                      <span className="chip !text-[9px]">{w.auto ? "AUTO" : "SEMI"}</span>
                    </span>
                    <span className={cn("font-display text-[15px] tracking-[0.12em]", active ? "text-ember" : "text-white/38 group-hover:text-white/70")}>
                      {active ? "EQUIPPED" : "EQUIP"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-[11.5px] leading-relaxed text-white/35">
            Loadout changes apply to your next match immediately. In LAN play every operator fights with the loadout saved on their own device. The P9 sidearm is fixed and can be swapped in-match with Q (desktop), the SWAP button (touch), or Period (split-screen Player 2).
          </p>
        </section>

        {/* features */}
        <section className="border-y border-white/[0.07] bg-[#070c0f]/90">
          <div className="mx-auto grid max-w-[1440px] gap-px bg-white/[0.06] px-0 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="bg-[#070c0f] px-6 py-7 sm:px-8 lg:px-8 xl:px-10">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03]" style={{ color: f.accent }}>
                  <Icon name={f.icon} className="h-5 w-5" />
                </span>
                <h3 className="mt-4 font-display text-[1.45rem] leading-none tracking-wide text-white">{f.title}</h3>
                <p className="mt-2.5 text-[12.5px] leading-relaxed text-white/45">{f.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* footline call to action */}
        <section className="mx-auto max-w-[1440px] px-5 py-14 sm:px-8 lg:px-12">
          <div className="relative overflow-hidden rounded-[1.75rem] border border-ember/20 bg-[linear-gradient(120deg,rgba(255,106,31,.16),rgba(8,16,19,.9)_55%)] p-7 sm:p-10">
            <div className="hazard-bar absolute inset-x-0 top-0 h-1.5 opacity-80" aria-hidden="true" />
            <div className="relative flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div>
                <div className="eyebrow mb-2">READY WHEN YOU ARE</div>
                <h2 className="font-display text-[clamp(2rem,4.5vw,3.3rem)] leading-[0.92] tracking-wide text-white">
                  NO WIFI DETECTED. <span className="text-ember">NO PROBLEM.</span>
                </h2>
                <p className="mt-3 max-w-[620px] text-[13px] leading-relaxed text-white/50">
                  Solo TDM queues against bots instantly. Plug in earphones or go loud, tap Deploy, and the yard is yours. When it is time for friends, split-screen and LAN are one tap away.
                </p>
              </div>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button type="button" className="btn btn-primary !px-6 !py-4 !text-base" onClick={() => openOverlayFor("tdm")}>
                  <Icon name="play" className="h-5 w-5" />
                  DEPLOY NOW
                </button>
                <button type="button" className="btn btn-secondary !px-5 !py-4" onClick={() => setOverlay("help")}>
                  <Icon name="book" className="h-4 w-4" />
                  FIELD MANUAL
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* footer */}
      <footer className="relative z-10 border-t border-white/[0.07] bg-[#04080a]">
        <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-4 px-5 py-7 sm:flex-row sm:items-center sm:px-8 lg:px-12">
          <div className="flex items-center gap-3">
            <BrandMark className="h-7 w-7 opacity-90" />
            <div className="text-[11px] leading-relaxed text-white/35">
              <span className="font-semibold tracking-[0.16em] text-white/60">ARENA ZERO</span> · v1.0 · Foundry 09
              <br className="hidden sm:block" />
              <span className="hidden sm:inline"> Built for offline play. No BGMI/PUBG assets, code or affiliations are used.</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-ghost !px-3 !py-2 !text-[12px]" onClick={scrollToArmory}>ARMORY</button>
            <button type="button" className="btn btn-ghost !px-3 !py-2 !text-[12px]" onClick={() => setOverlay("help")}>MANUAL</button>
            <button type="button" className="btn btn-ghost !px-3 !py-2 !text-[12px]" onClick={() => setOverlay("android")}>ANDROID BUILD</button>
            <button type="button" className="btn btn-ghost !px-3 !py-2 !text-[12px]" onClick={() => setOverlay("settings")}>SETTINGS</button>
          </div>
        </div>
      </footer>

      {/* overlays */}
      <TdmModal open={overlay === "rules"} onClose={() => setOverlay(null)} settings={settings} onSettingsChange={onSettingsChange} onDeploy={onDeployTDM} onOpenArmory={scrollToArmory} />
      {overlay === "split" ? (
        <SplitModal open onClose={() => setOverlay(null)} settings={settings} onSettingsChange={onSettingsChange} onDeploy={onDeploySplit} />
      ) : null}
      <Modal open={overlay === "settings"} onClose={() => setOverlay(null)} size="lg" eyebrow="OPERATOR SETTINGS" title="SETTINGS" subtitle="Saved to this device. Changes apply live to a match in progress.">
        <SettingsPanel settings={settings} onChange={onSettingsChange} />
      </Modal>
      <HelpModal open={overlay === "help"} onClose={() => setOverlay(null)} />
      <AndroidModal open={overlay === "android"} onClose={() => setOverlay(null)} />
      <LanModal open={overlay === "lan"} onClose={() => setOverlay(null)} callsign={settings.callsign} onStart={onStartLan} />
    </div>
  );
}
