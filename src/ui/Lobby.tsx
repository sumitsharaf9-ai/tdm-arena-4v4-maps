import { useEffect, useState } from 'react';
import { Screen, Header, Panel, Btn } from './common';
import { MapPicker, RulesEditor } from './MatchSetup';
import { QRShow, QRScan } from './QR';
import type { Net } from '@/game/net';
import { TEAM_CSS, TEAM_NAMES, type MatchConfig } from '@/game/config';
import { getMap } from '@/game/maps';
import { Copy, ScanLine, UserPlus } from 'lucide-react';

export interface LobbyPlayer {
  id: number;
  name: string;
  team: 0 | 1;
}

function Roster({ players, cfg, meId, onSwap }: { players: LobbyPlayer[]; cfg: MatchConfig; meId: number; onSwap?: (id: number) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {[0, 1].map((t) => {
        const list = players.filter((p) => p.team === t);
        const bots = cfg.fillBots ? Math.max(0, cfg.teamSize - list.length) : 0;
        return (
          <div key={t}>
            <div className="mb-1 text-[10px] font-black uppercase tracking-[0.25em]" style={{ color: TEAM_CSS[t] }}>{TEAM_NAMES[t]}</div>
            {list.map((p) => (
              <button
                key={p.id}
                disabled={!onSwap}
                onClick={() => onSwap?.(p.id)}
                className="mb-1 flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-bold"
                style={{ background: TEAM_CSS[t] + '35', outline: p.id === meId ? '1px solid #fcd34d' : 'none' }}
              >
                <span className="truncate">{p.name}{p.id === 0 && <span className="ml-1 text-[9px] text-amber-300">HOST</span>}</span>
                {onSwap && <span className="text-[9px] text-slate-300">tap = swap</span>}
              </button>
            ))}
            {Array.from({ length: bots }, (_, i) => (
              <div key={i} className="mb-1 rounded-lg border border-dashed border-white/15 px-2.5 py-1.5 text-[11px] text-slate-500">BOT</div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function HostLobby({
  net, players, cfg, onCfg, onStart, onBack, onSwap,
}: {
  net: Net;
  players: LobbyPlayer[];
  cfg: MatchConfig;
  onCfg: (c: MatchConfig) => void;
  onStart: () => void;
  onBack: () => void;
  onSwap: (id: number) => void;
}) {
  const [inv, setInv] = useState<{ id: number; code: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState('');
  const [scan, setScan] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (inv && players.some((p) => p.id === inv.id)) {
      setInv(null);
      setReply('');
      setMsg('');
    }
  }, [players, inv]);

  const create = async () => {
    setBusy(true);
    setMsg('');
    try {
      if (inv) net.cancelInvite(inv.id);
      setInv(await net.createInvite());
    } catch (e) {
      setMsg('Could not create invite: ' + (e as Error).message);
    }
    setBusy(false);
  };
  const connect = async (code: string) => {
    if (!inv) return;
    try {
      await net.acceptReply(inv.id, code);
      setMsg('Connecting… keep both phones on the same network.');
    } catch {
      setMsg('That reply code is not valid. Try scanning again.');
    }
  };

  return (
    <Screen className="bg-gradient-to-br from-slate-950 via-[#0c1a2e] to-slate-950">
      <Header title="Host local match" onBack={() => { onBack(); }} right={<Btn variant="primary" small onClick={onStart}>Start match ›</Btn>} />
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-3">
          <Panel title={`Lobby • ${players.length} human${players.length > 1 ? 's' : ''}`}>
            <Roster players={players} cfg={cfg} meId={0} onSwap={onSwap} />
          </Panel>
          <Panel title="Invite a friend (offline)">
            {!inv ? (
              <div>
                <Btn variant="accent" className="flex w-full items-center justify-center gap-2" onClick={create} disabled={busy}>
                  <UserPlus size={16} /> {busy ? 'Creating…' : 'Add player'}
                </Btn>
                <p className="mt-2 text-[11px] text-slate-400">Both phones must be on the same Wi‑Fi, or on one phone's hotspot. No internet needed. Allow the camera when asked — it is used to scan QR codes and to expose your local network address.</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                <div>
                  <div className="mb-1 text-[11px] font-black uppercase tracking-widest text-cyan-300">Step 1 • Friend scans this</div>
                  <QRShow text={inv.code} size={230} />
                  <textarea readOnly value={inv.code} rows={2} onFocus={(e) => e.currentTarget.select()} aria-label="host code" className="mt-1 w-full rounded border border-white/10 bg-black/40 p-1 font-mono text-[8px] text-slate-400" />
                  <Btn small className="mt-2 w-full" onClick={async () => setMsg((await copy(inv.code)) ? 'Code copied' : 'Copy failed')}>
                    <Copy size={12} className="mr-1 inline" /> Copy code
                  </Btn>
                </div>
                <div className="w-full flex-1">
                  <div className="mb-1 text-[11px] font-black uppercase tracking-widest text-cyan-300">Step 2 • Scan their reply</div>
                  <Btn variant="primary" className="flex w-full items-center justify-center gap-2" onClick={() => setScan(true)}>
                    <ScanLine size={16} /> Scan reply QR
                  </Btn>
                  <div className="my-2 text-center text-[10px] uppercase text-slate-500">or paste reply code</div>
                  <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} placeholder="Paste reply code…" className="w-full rounded-lg border border-white/15 bg-black/40 p-2 font-mono text-[10px] text-white outline-none focus:border-cyan-400" />
                  <Btn small className="mt-1 w-full" disabled={!reply.trim()} onClick={() => connect(reply)}>Connect</Btn>
                  <Btn small variant="ghost" className="mt-1 w-full" onClick={() => { net.cancelInvite(inv.id); setInv(null); }}>Cancel invite</Btn>
                </div>
              </div>
            )}
            {msg && <div className="mt-2 rounded bg-black/40 p-2 text-[11px] text-amber-200">{msg}</div>}
          </Panel>
        </div>
        <div className="space-y-3">
          <Panel title="Arena"><MapPicker cfg={cfg} onChange={onCfg} /></Panel>
          <Panel title="Rules"><RulesEditor cfg={cfg} onChange={onCfg} mp /></Panel>
        </div>
      </div>
      {scan && <QRScan onClose={() => setScan(false)} onCode={(c) => { setScan(false); setReply(c); void connect(c); }} />}
    </Screen>
  );
}

export function JoinScreen({
  net, connected, players, cfg, meId, onBack,
}: {
  net: Net;
  connected: boolean;
  players: LobbyPlayer[];
  cfg: MatchConfig;
  meId: number;
  onBack: () => void;
}) {
  const [code, setCode] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(false);
  const [msg, setMsg] = useState('');

  const join = async (c: string) => {
    setBusy(true);
    setMsg('');
    try {
      setAnswer(await net.joinWithOffer(c));
    } catch (e) {
      setMsg('That host code is not valid: ' + (e as Error).message);
    }
    setBusy(false);
  };

  return (
    <Screen className="bg-gradient-to-br from-slate-950 via-[#0c1a2e] to-slate-950">
      <Header title="Join local match" onBack={onBack} />
      {connected ? (
        <div className="mx-auto max-w-xl space-y-3">
          <Panel title="Connected to host">
            <Roster players={players} cfg={cfg} meId={meId} />
            <div className="mt-3 rounded-lg bg-black/30 p-2 text-xs text-slate-300">
              Map: <b>{getMap(cfg.map).name}</b> • first to <b>{cfg.killLimit}</b> • {cfg.teamSize}v{cfg.teamSize}
            </div>
          </Panel>
          <div className="animate-pulse text-center text-xs font-black uppercase tracking-[0.3em] text-cyan-300">Waiting for the host to start…</div>
        </div>
      ) : !answer ? (
        <div className="mx-auto max-w-xl">
          <Panel title="Step 1 • Get the host's code">
            <Btn variant="accent" className="flex w-full items-center justify-center gap-2" onClick={() => setScan(true)} disabled={busy}>
              <ScanLine size={16} /> Scan host QR
            </Btn>
            <div className="my-2 text-center text-[10px] uppercase text-slate-500">or paste the host code</div>
            <textarea value={code} onChange={(e) => setCode(e.target.value)} rows={3} placeholder="Paste host code…" className="w-full rounded-lg border border-white/15 bg-black/40 p-2 font-mono text-[10px] text-white outline-none focus:border-cyan-400" />
            <Btn small className="mt-1 w-full" disabled={!code.trim() || busy} onClick={() => join(code)}>{busy ? 'Working…' : 'Continue'}</Btn>
            {msg && <div className="mt-2 rounded bg-black/40 p-2 text-[11px] text-amber-200">{msg}</div>}
            <p className="mt-2 text-[11px] text-slate-400">Be on the same Wi‑Fi (or the host's hotspot). On the host phone: Host → Add player.</p>
          </Panel>
        </div>
      ) : (
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-4 sm:flex-row sm:items-start">
          <div>
            <div className="mb-1 text-[11px] font-black uppercase tracking-widest text-cyan-300">Step 2 • Host scans this reply</div>
            <QRShow text={answer} size={230} />
            <textarea readOnly value={answer} rows={2} onFocus={(e) => e.currentTarget.select()} aria-label="reply code" className="mt-1 w-full rounded border border-white/10 bg-black/40 p-1 font-mono text-[8px] text-slate-400" />
          </div>
          <Panel className="flex-1" title="Almost there">
            <p className="text-xs text-slate-200">On the host phone tap <b>Scan reply QR</b> and point it at this screen. You'll connect automatically.</p>
            <Btn small className="mt-3" onClick={async () => setMsg((await copy(answer)) ? 'Reply code copied' : 'Copy failed')}><Copy size={12} className="mr-1 inline" /> Copy reply code</Btn>
            <div className="mt-3 animate-pulse text-[11px] font-black uppercase tracking-widest text-amber-300">Waiting for host…</div>
            {msg && <div className="mt-2 text-[11px] text-amber-200">{msg}</div>}
          </Panel>
        </div>
      )}
      {scan && <QRScan onClose={() => setScan(false)} onCode={(c) => { setScan(false); setCode(c); void join(c); }} />}
    </Screen>
  );
}
