import { useEffect, useRef, useState } from "react";
import { LAN_DURATION_OPTIONS, LAN_KILL_TARGET_OPTIONS, LAN_PORT, formatTime } from "@/game/config";
import {
  LanClient,
  isNativeAndroid,
  normalizeRelayUrl,
  startNativeLanServer,
  stopNativeLanServer,
  suggestRelayUrl,
  type NativeServerInfo,
} from "@/game/net";
import type { LanPeer, MatchRules, Team } from "@/game/types";
import { Icon, Modal, Segmented, Spinner } from "./primitives";

export interface LanStartPayload {
  client: LanClient;
  peers: LanPeer[];
  myId: number;
  hostId: number | null;
  rules: MatchRules;
  nativeServer: boolean;
}

interface LanModalProps {
  open: boolean;
  onClose: () => void;
  callsign: string;
  onStart: (payload: LanStartPayload) => void;
}

const DEFAULT_LAN_RULES: MatchRules = { killTarget: 25, durationSec: 300, difficulty: "regular" };

function parseRules(raw: unknown, fallback: MatchRules): MatchRules {
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Record<string, unknown>;
  const killTarget = LAN_KILL_TARGET_OPTIONS.includes(Number(r.killTarget) as (typeof LAN_KILL_TARGET_OPTIONS)[number]) ? Number(r.killTarget) : fallback.killTarget;
  const durationSec = LAN_DURATION_OPTIONS.includes(Number(r.durationSec) as (typeof LAN_DURATION_OPTIONS)[number]) ? Number(r.durationSec) : fallback.durationSec;
  return { killTarget, durationSec, difficulty: "regular" };
}

function describeConnectError(err: unknown, url: string): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  })();
  if (msg === "invalid-url") return "Enter a valid relay address, for example 192.168.43.1:8787.";
  if (msg === "timeout") return `No answer from ${host}. Check that both devices are on the same Wi-Fi or hotspot, that the host has the LAN room open, and that the address is exactly what the host shows.`;
  if (msg === "locked") return "That room is locked because a match is already in progress. Wait for the round to finish and try again.";
  if (msg === "full") return "That room is full — LAN matches support up to 8 operators.";
  if (msg === "denied") return "The host relay refused the connection.";
  if (typeof window !== "undefined" && window.location.protocol === "https:" && url.startsWith("ws://")) {
    return "The browser blocked an insecure ws:// connection from this HTTPS page. Open the web build over http:// on your local network (the bundled relay server serves it), or use the Android APK where the relay runs on the host phone.";
  }
  return `Could not reach ${host || "the relay"}. Make sure the address is on the same local network and the relay is running.`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy copy path */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "true");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/**
 * LAN lobby. In the packaged Android app the host phone starts the bundled
 * WebSocket relay; on the web build the same protocol runs through
 * `npm run lan` (server/lan-server.mjs). The relay only assigns ids, tracks
 * the room host and forwards messages; every game client is identical.
 */
export default function LanModal({ open, onClose, callsign, onStart }: LanModalProps) {
  const [native] = useState<boolean>(() => isNativeAndroid());
  const clientRef = useRef<LanClient | null>(null);
  if (!clientRef.current) clientRef.current = new LanClient();
  const client = clientRef.current;

  const [step, setStep] = useState<"setup" | "lobby">("setup");
  const [busy, setBusy] = useState<"host" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState<string>(() => suggestRelayUrl());
  const [relayInUse, setRelayInUse] = useState<string>("");
  const [peers, setPeers] = useState<LanPeer[]>([]);
  const [hostId, setHostId] = useState<number | null>(null);
  const [myId, setMyId] = useState<number>(-1);
  const [rules, setRules] = useState<MatchRules>({ ...DEFAULT_LAN_RULES });
  const [serverInfo, setServerInfo] = useState<NativeServerInfo | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const handedOffRef = useRef(false);
  const nativeServerRef = useRef(false);
  const onStartRef = useRef(onStart);
  onStartRef.current = onStart;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  const copyTimerRef = useRef<number | null>(null);

  const isHost = myId > 0 && hostId === myId;

  /* ---------- lifecycle ---------- */
  useEffect(() => {
    const c = client;
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (!handedOffRef.current) {
        c.leave();
        if (nativeServerRef.current) {
          nativeServerRef.current = false;
          void stopNativeLanServer();
        }
      }
    };
  }, [client]);

  function beginGame(payloadRules: MatchRules): void {
    if (handedOffRef.current) return;
    handedOffRef.current = true;
    onStartRef.current({
      client,
      peers: [...client.peers],
      myId: client.peerId,
      hostId: client.hostId,
      rules: { ...payloadRules, difficulty: "regular" },
      nativeServer: nativeServerRef.current,
    });
  }

  function attachClientHandlers(): void {
    client.setHandlers({
      onPeers: (p, h) => {
        if (handedOffRef.current) return;
        setPeers([...p]);
        setHostId(h);
        setMyId(client.peerId);
      },
      onRelay: (from, data) => {
        if (handedOffRef.current) return;
        if (data.t === "rules") {
          setRules(parseRules(data.rules, rulesRef.current));
        } else if (data.t === "start") {
          const incoming = parseRules(data.rules, rulesRef.current);
          setRules(incoming);
          beginGame(incoming);
        } else if (data.t === "reset") {
          setNotice(`${from === client.peerId ? "You" : "The host"} reopened the lobby. The relay is ready for a new round.`);
        }
      },
      onClose: () => {
        if (handedOffRef.current) return;
        setError("The relay closed the connection. The host may have stopped the room or the network dropped.");
        setStep("setup");
        setBusy(null);
        setPeers([]);
      },
      onHostLeft: () => {
        if (handedOffRef.current) return;
        setNotice("The host left. The relay promoted the next operator to host — they can launch a new round.");
      },
    });
  }

  function broadcastRules(next: MatchRules): void {
    setRules(next);
    if (isHost) client.send({ t: "rules", rules: next });
  }

  /* Keep joiners' rule summary in sync while in the lobby. */
  useEffect(() => {
    if (step !== "lobby" || !isHost) return;
    client.send({ t: "rules", rules });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules, step, isHost]);

  function resetRoom(): void {
    client.leave();
    if (nativeServerRef.current) {
      nativeServerRef.current = false;
      void stopNativeLanServer();
    }
    setServerInfo(null);
    setStep("setup");
    setBusy(null);
    setError(null);
    setNotice(null);
    setRelayInUse("");
    setPeers([]);
    setHostId(null);
    setMyId(-1);
    setCopied(null);
  }

  function handleClose(): void {
    if (handedOffRef.current) {
      onCloseRef.current();
      return;
    }
    resetRoom();
    onCloseRef.current();
  }

  function explainAndReset(err: unknown, url: string, extraStop = false): void {
    if (extraStop && nativeServerRef.current) {
      nativeServerRef.current = false;
      void stopNativeLanServer();
    }
    setServerInfo(null);
    setBusy(null);
    setError(describeConnectError(err, url));
    setStep("setup");
  }

  /* ---------- connect actions ---------- */
  async function startHost(): Promise<void> {
    if (busy) return;
    setError(null);
    setNotice(null);
    setBusy("host");
    try {
      let url = "";
      if (native) {
        let info: NativeServerInfo;
        try {
          info = await startNativeLanServer(LAN_PORT);
        } catch (e) {
          setBusy(null);
          setError(
            `The on-device relay could not start (${e instanceof Error ? e.message : "unknown error"}). Close any other Arena Zero window, then try again.`,
          );
          return;
        }
        nativeServerRef.current = true;
        setServerInfo(info);
        url = `ws://127.0.0.1:${info.port}`;
      } else {
        const normalized = normalizeRelayUrl(urlInput);
        if (!normalized) {
          setBusy(null);
          setError(describeConnectError(new Error("invalid-url"), urlInput));
          return;
        }
        url = normalized;
      }
      attachClientHandlers();
      await client.connect(url, callsign || "HOST");
      if (client.hostId !== client.peerId) {
        client.leave();
        if (nativeServerRef.current) {
          nativeServerRef.current = false;
          void stopNativeLanServer();
        }
        setServerInfo(null);
        setBusy(null);
        setStep("setup");
        setError("That relay already has a host. Use Join a room instead, or restart the relay to start a fresh room.");
        return;
      }
      setPeers([...client.peers]);
      setHostId(client.hostId);
      setMyId(client.peerId);
      setRelayInUse(url);
      setStep("lobby");
      setBusy(null);
    } catch (e) {
      explainAndReset(e, urlInput, true);
    }
  }

  async function joinRoom(): Promise<void> {
    if (busy) return;
    setError(null);
    setNotice(null);
    const normalized = normalizeRelayUrl(urlInput);
    if (!normalized) {
      setError(describeConnectError(new Error("invalid-url"), urlInput));
      return;
    }
    setBusy("join");
    try {
      attachClientHandlers();
      await client.connect(normalized, callsign || "OPERATOR");
      setPeers([...client.peers]);
      setHostId(client.hostId);
      setMyId(client.peerId);
      setRelayInUse(normalized);
      setStep("lobby");
      setBusy(null);
    } catch (e) {
      explainAndReset(e, normalized);
    }
  }

  function leaveLobby(): void {
    resetRoom();
  }

  function launchMatch(): void {
    if (!isHost || peers.length < 2) return;
    const payload: MatchRules = { ...rules, difficulty: "regular" };
    client.send({ t: "lock" });
    client.send({ t: "start", rules: payload });
    beginGame(payload);
  }

  async function handleCopy(text: string, key: string): Promise<void> {
    const ok = await copyText(text);
    setCopied(ok ? key : "failed");
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(null), 2200);
  }

  /* ---------- derived lobby data ---------- */
  const sortedPeers = [...peers].sort((a, b) => a.id - b.id);
  const primaryAddress = serverInfo && serverInfo.addresses.length > 0 ? serverInfo.addresses[0] : null;
  const shareAddress = primaryAddress && serverInfo ? `${primaryAddress}:${serverInfo.port}` : null;
  const otherAddresses = serverInfo ? serverInfo.addresses.slice(1) : [];
  const onLanHttp = typeof window !== "undefined" && window.location.protocol === "http:" && !native;

  const teamColumns: Team[] = [0, 1];

  return (
    <Modal
      open={open}
      onClose={handleClose}
      dismissable={busy === null}
      size="lg"
      eyebrow="LOCAL MULTIPLAYER"
      title={step === "lobby" ? "LAN PARTY ROOM" : "LAN PARTY"}
      subtitle={
        step === "lobby"
          ? "Up to 8 operators, split evenly across AZURE and EMBER by join order. No internet required."
          : "Play together on the same Wi-Fi or phone hotspot. No accounts, no matchmaking, no data leaving your local network."
      }
    >
      {error ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-400/25 bg-red-500/[0.08] px-3.5 py-3 text-[12px] leading-relaxed text-red-200/85">
          <Icon name="warning" className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
          <span>{error}</span>
        </div>
      ) : null}
      {notice ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-300/25 bg-amber-400/[0.07] px-3.5 py-3 text-[12px] leading-relaxed text-amber-100/85">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>{notice}</span>
        </div>
      ) : null}

      {step === "setup" ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 text-[12px] leading-relaxed text-white/55">
            <div className="mb-1 font-semibold text-white/80">How LAN play works</div>
            One device hosts a tiny relay, then everyone else joins it. Client-side prediction keeps movement responsive at 20 updates per second; hits are validated by the shooter and deaths by the victim, which is ideal for trustworthy private lobbies. Each player needs their own device and a copy of Arena Zero.
          </div>

          {native ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="panel flex flex-col rounded-2xl p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-ember/30 bg-ember/10 text-ember">
                      <Icon name="wifi" className="h-4 w-4" />
                    </span>
                    <h3 className="font-display text-xl tracking-wide text-white">HOST A MATCH</h3>
                  </div>
                  <p className="flex-1 text-[12px] leading-relaxed text-white/50">
                    Starts a private relay on this phone and shows a share address. Others join through the same Wi-Fi network or your phone&apos;s hotspot. No router setup needed.
                  </p>
                  <button type="button" className="btn btn-primary mt-3 w-full" disabled={busy !== null} onClick={() => void startHost()}>
                    {busy === "host" ? <Spinner className="h-4 w-4" /> : <Icon name="play" className="h-4 w-4" />}
                    {busy === "host" ? "STARTING RELAY…" : "START RELAY & HOST"}
                  </button>
                </div>

                <div className="panel flex flex-col rounded-2xl p-4">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-azure/30 bg-azure/10 text-azure">
                      <Icon name="users" className="h-4 w-4" />
                    </span>
                    <h3 className="font-display text-xl tracking-wide text-white">JOIN A ROOM</h3>
                  </div>
                  <p className="flex-1 text-[12px] leading-relaxed text-white/50">
                    Type the address shown on the host&apos;s screen. You can enter <span className="font-mono text-white/70">192.168.43.1</span> and port {LAN_PORT} is assumed.
                  </p>
                  <label className="mt-3 block">
                    <span className="eyebrow mb-1.5 block !tracking-[0.2em]">Relay address</span>
                    <input
                      className="field font-mono !text-[13px]"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="192.168.43.1:8787"
                      inputMode="url"
                      autoCapitalize="off"
                      autoComplete="off"
                      spellCheck={false}
                      aria-label="Relay address"
                    />
                  </label>
                  <button type="button" className="btn btn-secondary mt-3 w-full" disabled={busy !== null} onClick={() => void joinRoom()}>
                    {busy === "join" ? <Spinner className="h-4 w-4" /> : <Icon name="arrowRight" className="h-4 w-4" />}
                    {busy === "join" ? "CONNECTING…" : "JOIN ROOM"}
                  </button>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-white/38">
                Turn on the host phone&apos;s hotspot first if there is no Wi-Fi. Most hotspots use <span className="font-mono text-white/60">192.168.43.1</span>; the host screen always shows the exact address to share. If a VPN or private DNS blocks local connections, turn it off for the match.
              </p>
            </>
          ) : (
            <>
              <div className="rounded-xl border border-azure/20 bg-azure/[0.05] p-3.5 text-[12px] leading-relaxed text-white/60">
                <div className="mb-1 font-semibold text-azure">Web build: a relay device is needed once</div>
                On one computer on the same Wi-Fi (or the host phone with hotspot), run{" "}
                <span className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[11px] text-white/80">npm run lan</span> in the project. It serves this game and the relay on port {LAN_PORT} and prints the address to open on every device, for example{" "}
                <span className="font-mono text-[11px] text-white/75">http://192.168.1.20:8787</span>. Then Host on one device and Join on the others using the relay address below. In the Android APK this step is automatic.
              </div>
              {onLanHttp ? (
                <div className="rounded-xl border border-emerald-300/20 bg-emerald-400/[0.05] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-emerald-100/70">
                  This page is already being served over LAN HTTP, so the default relay address below should work as-is.
                </div>
              ) : null}
              <label className="block">
                <span className="eyebrow mb-1.5 block !tracking-[0.2em]">Relay address</span>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    className="field flex-1 font-mono !text-[13px]"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="ws://192.168.1.20:8787"
                    inputMode="url"
                    autoCapitalize="off"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Relay address"
                  />
                  <button type="button" className="btn btn-secondary sm:w-36" disabled={busy !== null} onClick={() => setUrlInput(suggestRelayUrl())}>
                    <Icon name="refresh" className="h-4 w-4" />
                    SUGGEST
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-white/38">
                  The first device that connects to an empty relay becomes the host. Both devices must reach the same relay. On HTTPS pages browsers block <span className="font-mono">ws://</span>; use{" "}
                  <span className="font-mono">http://</span> on your LAN (the bundled relay does this) or install the Android APK.
                </p>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <button type="button" className="btn btn-primary !py-3.5" disabled={busy !== null} onClick={() => void startHost()}>
                  {busy === "host" ? <Spinner className="h-4 w-4" /> : <Icon name="wifi" className="h-4 w-4" />}
                  {busy === "host" ? "OPENING ROOM…" : "HOST A ROOM"}
                </button>
                <button type="button" className="btn btn-secondary !py-3.5" disabled={busy !== null} onClick={() => void joinRoom()}>
                  {busy === "join" ? <Spinner className="h-4 w-4" /> : <Icon name="arrowRight" className="h-4 w-4" />}
                  {busy === "join" ? "CONNECTING…" : "JOIN A ROOM"}
                </button>
              </div>
            </>
          )}

          <div className="rounded-xl border border-white/[0.06] bg-black/20 px-3.5 py-3 text-[11.5px] leading-relaxed text-white/42">
            <span className="font-semibold text-white/65">Quick tips:</span> use the same operator name as your friends so the kill feed is readable. LAN matches are 20 Hz replicated but locally predicted, so movement and shooting feel immediate. Pause only stops your own input — the round keeps running.
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Room / relay info */}
          <div className="panel rounded-2xl p-4">
            {native && isHost && serverInfo ? (
              <>
                <div className="eyebrow mb-1.5">SHARE THIS ADDRESS</div>
                {shareAddress ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="min-w-0 selectable font-display text-3xl leading-none tracking-wide text-white sm:text-[2.35rem]" style={{ userSelect: "text", WebkitUserSelect: "text" }}>
                      {shareAddress}
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline !px-3 !py-2 !text-xs"
                      onClick={() => void handleCopy(shareAddress, "primary")}
                      aria-label="Copy relay address"
                    >
                      <Icon name={copied === "primary" ? "check" : "copy"} className="h-4 w-4" />
                      {copied === "primary" ? "COPIED" : "COPY"}
                    </button>
                    {copied === "failed" ? <span className="text-[11px] text-red-300/80">Copy unavailable — read it aloud.</span> : null}
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-300/25 bg-amber-400/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-amber-100/80">
                    <Icon name="warning" className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <span>No Wi-Fi or hotspot address was found. Connect the host phone to Wi-Fi or turn on its hotspot, then leave and host again so the app can read the new address.</span>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] leading-relaxed text-white/42">
                  <span>Others: open LAN Party → Join a room → enter this address.</span>
                  {otherAddresses.length > 0 ? (
                    <span>
                      Other interfaces:{" "}
                      <span className="font-mono text-white/60">
                        {otherAddresses.map((a) => `${a}:${serverInfo.port}`).join("  ·  ")}
                      </span>
                    </span>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                <div className="eyebrow mb-1.5">{isHost ? "ROOM HOST · RELAY" : "CONNECTED TO RELAY"}</div>
                <div className="font-mono text-[13px] leading-relaxed text-white/80" style={{ userSelect: "text", WebkitUserSelect: "text" }}>
                  {relayInUse}
                </div>
                {!native && isHost ? (
                  <div className="mt-2 text-[11.5px] leading-relaxed text-white/42">
                    You are the host on this relay. If a friend cannot connect, confirm they opened the same relay address and are on the same network.
                  </div>
                ) : null}
              </>
            )}
            {nativeServerRef.current && native ? (
              <div className="mt-3 border-t border-white/[0.06] pt-3 text-[11px] leading-relaxed text-white/38">
                The relay runs inside this app while the room is open. It stops when you close the room or leave the match.
              </div>
            ) : null}
          </div>

          {/* Roster */}
          <div>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h3 className="font-display text-xl tracking-wide text-white">
                SQUAD <span className="text-white/35">· {sortedPeers.length}/8 OPERATORS</span>
              </h3>
              {peers.length < 4 ? <span className="text-[11px] text-white/40">Bring a friend — at least 2 operators are needed.</span> : null}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {teamColumns.map((team) => {
                const color = team === 0 ? "#3fe0d0" : "#ff6a3d";
                const rows = Array.from({ length: 4 }).map((_, slot) => {
                  const peerIndex = slot * 2 + team;
                  return sortedPeers[peerIndex] ?? null;
                });
                return (
                  <div key={team} className="rounded-2xl border border-white/[0.08] bg-black/20 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-display text-lg tracking-[0.12em]" style={{ color }}>
                        {team === 0 ? "AZURE" : "EMBER"}
                      </span>
                      <span className="text-[10px] font-semibold tracking-[0.18em] text-white/30">TEAM {team + 1}</span>
                    </div>
                    <ul className="space-y-1.5">
                      {rows.map((p, slot) => (
                        <li
                          key={`${team}-${slot}`}
                          className={`flex min-h-[38px] items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[12.5px] ${
                            p ? "border-white/[0.08] bg-white/[0.045] text-white/85" : "border-dashed border-white/[0.07] text-white/25"
                          }`}
                        >
                          {p ? (
                            <>
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />
                                <span className="truncate font-medium">{p.name}</span>
                                {p.id === myId ? <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.12em] text-white/65">YOU</span> : null}
                                {p.id === hostId ? <span className="rounded bg-ember/15 px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.12em] text-ember">HOST</span> : null}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-white/28">#{p.id}</span>
                            </>
                          ) : (
                            <span className="text-[11px] tracking-[0.14em]">OPEN SLOT</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-white/38">
              Teams are auto-balanced by join order — seats alternate AZURE, EMBER, AZURE… Players without a partner on a team simply fight outnumbered. No bots join LAN matches.
            </p>
          </div>

          {/* Rules */}
          <div className="panel rounded-2xl p-4">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="font-display text-xl tracking-wide text-white">MATCH RULES</h3>
              <span className="text-[11px] text-white/38">{isHost ? "You control the rules." : "Set by the host."}</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[12px] font-medium text-white/70">Kill limit</div>
                <Segmented
                  ariaLabel="Kill limit"
                  size="sm"
                  value={rules.killTarget}
                  onChange={(v) => {
                    if (isHost) broadcastRules({ ...rules, killTarget: v });
                  }}
                  options={LAN_KILL_TARGET_OPTIONS.map((v) => ({ value: v, label: String(v) }))}
                />
                {!isHost ? <div className="mt-1 text-[10.5px] text-white/30">Ask the host if you want a different pace.</div> : null}
              </div>
              <div>
                <div className="mb-1.5 text-[12px] font-medium text-white/70">Round time</div>
                <Segmented
                  ariaLabel="Round time"
                  size="sm"
                  value={rules.durationSec}
                  onChange={(v) => {
                    if (isHost) broadcastRules({ ...rules, durationSec: v });
                  }}
                  options={LAN_DURATION_OPTIONS.map((v) => ({ value: v, label: formatTime(v) }))}
                />
                <div className="mt-1 text-[10.5px] text-white/30">First team to the kill limit wins, or the leader when time expires.</div>
              </div>
            </div>
            {!isHost ? (
              <div className="mt-3 rounded-lg border border-white/[0.07] bg-black/20 px-3 py-2 text-[11.5px] leading-relaxed text-white/50">
                Waiting for <span className="font-semibold text-white/75">{sortedPeers.find((p) => p.id === hostId)?.name ?? "the host"}</span> to begin. You spawn with your chosen loadout from the main menu; use the primary and P9 sidearm exactly as equipped on your own device.
              </div>
            ) : null}
          </div>

          {isHost ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" className="btn btn-primary flex-1 !py-4 !text-lg" disabled={peers.length < 2 || busy !== null} onClick={launchMatch}>
                <Icon name="play" className="h-5 w-5" />
                {peers.length < 2 ? "NEED 2+ OPERATORS" : `LAUNCH MATCH · ${rules.killTarget} KILLS / ${formatTime(rules.durationSec)}`}
              </button>
              <button type="button" className="btn btn-secondary sm:w-40" onClick={leaveLobby}>
                <Icon name="exit" className="h-4 w-4" />
                CLOSE ROOM
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="flex flex-1 items-center justify-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.035] px-4 py-3.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-white/55">
                <Spinner className="h-4 w-4" />
                Waiting for host to launch…
              </div>
              <button type="button" className="btn btn-secondary sm:w-40" onClick={leaveLobby}>
                <Icon name="exit" className="h-4 w-4" />
                LEAVE ROOM
              </button>
            </div>
          )}

          <div className="rounded-xl border border-white/[0.06] bg-black/20 px-3.5 py-3 text-[11.5px] leading-relaxed text-white/42">
            <span className="font-semibold text-white/65">Recommended for hot phones:</span> keep quality on AUTO and cap FPS at 45 or 30 from Settings. LAN play uses the same prediction and adaptive resolution as solo mode, but no bots are simulated — networking adds only a few kilobytes per second.
          </div>
        </div>
      )}
    </Modal>
  );
}
