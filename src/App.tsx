import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_MATCH, loadSettings, saveSettings, type MatchConfig, type RosterEntry, type Settings } from '@/game/config';
import type { MatchResult } from '@/game/engine';
import { Net } from '@/game/net';
import { Menu } from '@/ui/Menu';
import { MatchSetup } from '@/ui/MatchSetup';
import { Loadout } from '@/ui/Loadout';
import { SettingsScreen } from '@/ui/SettingsScreen';
import { HostLobby, JoinScreen, type LobbyPlayer } from '@/ui/Lobby';
import { GameScreen } from '@/ui/GameScreen';
import { Results, Help } from '@/ui/Results';
import { sfx } from '@/game/audio';

type ScreenId = 'menu' | 'setup' | 'host' | 'join' | 'settings' | 'loadout' | 'help' | 'game' | 'results';

interface GameInit {
  roster: RosterEntry[];
  myId: number;
  role: 'solo' | 'host' | 'client';
  cfg: MatchConfig;
  key: number;
}

const BOT_NAMES = ['Viper', 'Ghost', 'Rook', 'Blaze', 'Nova', 'Havoc', 'Raptor', 'Echo', 'Shade', 'Titan', 'Jinx', 'Onyx', 'Cobra', 'Drift', 'Kestrel', 'Mako'];

function buildRoster(humans: LobbyPlayer[], cfg: MatchConfig): RosterEntry[] {
  const r: RosterEntry[] = humans.map((h) => ({ id: h.id, name: h.name, team: h.team, bot: false }));
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  if (cfg.fillBots) {
    for (const t of [0, 1] as const) {
      const have = humans.filter((h) => h.team === t).length;
      for (let i = 0; i < cfg.teamSize - have; i++) r.push({ id: 100 + t * 20 + i, name: names.pop() || 'Bot', team: t, bot: true });
    }
  }
  return r;
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [screen, setScreen] = useState<ScreenId>('menu');
  const [cfg, setCfg] = useState<MatchConfig>(DEFAULT_MATCH);
  const [game, setGame] = useState<GameInit | null>(null);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [lobby, setLobby] = useState<LobbyPlayer[]>([]);
  const [connected, setConnected] = useState(false);
  const [toast, setToast] = useState('');
  const [portrait, setPortrait] = useState(false);

  const netRef = useRef<Net | null>(null);
  const lobbyRef = useRef<LobbyPlayer[]>([]);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const myIdRef = useRef(0);
  const keyRef = useRef(0);

  useEffect(() => {
    const f = () => setPortrait(window.innerHeight > window.innerWidth * 1.15);
    f();
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);

  useEffect(() => {
    // first user gesture unlocks audio
    const un = () => sfx.init();
    window.addEventListener('pointerdown', un, { once: true });
    return () => window.removeEventListener('pointerdown', un);
  }, []);

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(''), 3500);
  };

  const updateSettings = useCallback((s: Settings) => {
    setSettings(s);
    saveSettings(s);
  }, []);

  const setLobbyBoth = (fn: (l: LobbyPlayer[]) => LobbyPlayer[]) => {
    lobbyRef.current = fn(lobbyRef.current);
    setLobby(lobbyRef.current);
  };

  const closeNet = () => {
    netRef.current?.close();
    netRef.current = null;
    setConnected(false);
    setLobbyBoth(() => []);
  };

  // lobby-level message handling (installed whenever we are not inside a running match)
  const attachLobby = useCallback((net: Net) => {
    net.onPeerOpen = () => {
      if (net.role === 'client') net.sendHost({ t: 'hello', name: settingsRef.current.name });
    };
    net.onPeerClose = (p) => {
      if (net.role === 'host') setLobbyBoth((l) => l.filter((x) => x.id !== p.id));
      else {
        closeNet();
        setScreen('menu');
        flash('Disconnected from host');
      }
    };
    net.onMessage = (from, m) => {
      if (net.role === 'host') {
        if (m.t === 'hello') {
          const name = String(m.name || 'Player').slice(0, 14);
          setLobbyBoth((l) => {
            if (l.some((p) => p.id === from)) return l;
            const t0 = l.filter((p) => p.team === 0).length,
              t1 = l.filter((p) => p.team === 1).length;
            return [...l, { id: from, name, team: t0 <= t1 ? 0 : 1 }];
          });
          net.sendTo(from, { t: 'welcome', id: from });
        }
      } else {
        if (m.t === 'welcome') myIdRef.current = m.id as number;
        else if (m.t === 'lobby') {
          setLobbyBoth(() => m.players as LobbyPlayer[]);
          setCfg(m.cfg as MatchConfig);
          setConnected(true);
        } else if (m.t === 'start') {
          setCfg(m.cfg as MatchConfig);
          setGame({ roster: m.roster as RosterEntry[], myId: myIdRef.current, role: 'client', cfg: m.cfg as MatchConfig, key: ++keyRef.current });
          setScreen('game');
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // host: broadcast lobby changes
  useEffect(() => {
    const net = netRef.current;
    if (net && net.role === 'host' && screen === 'host') net.broadcast({ t: 'lobby', players: lobby, cfg });
  }, [lobby, cfg, screen]);

  const go = (s: ScreenId) => {
    if (s === 'host') {
      closeNet();
      const net = new Net();
      net.role = 'host';
      netRef.current = net;
      attachLobby(net);
      setLobbyBoth(() => [{ id: 0, name: settings.name, team: 0 }]);
    } else if (s === 'join') {
      closeNet();
      const net = new Net();
      net.role = 'client';
      netRef.current = net;
      attachLobby(net);
    }
    setScreen(s);
  };

  const startSolo = () => {
    const roster = buildRoster([{ id: 0, name: settings.name, team: 0 }], { ...cfg, fillBots: true });
    setGame({ roster, myId: 0, role: 'solo', cfg, key: ++keyRef.current });
    setScreen('game');
  };

  const startHost = () => {
    const net = netRef.current;
    if (!net) return;
    const roster = buildRoster(lobbyRef.current, cfg);
    net.broadcast({ t: 'start', roster, cfg });
    setGame({ roster, myId: 0, role: 'host', cfg, key: ++keyRef.current });
    setScreen('game');
  };

  const onEnd = (r: MatchResult) => {
    setResult(r);
    setScreen('results');
    if (netRef.current) attachLobby(netRef.current);
  };

  const onExit = (msg?: string) => {
    closeNet();
    setGame(null);
    setScreen('menu');
    if (msg) flash(msg);
  };

  const rematch = () => {
    if (!game) return;
    if (game.role === 'solo') {
      setGame({ ...game, key: ++keyRef.current });
      setScreen('game');
    } else if (game.role === 'host') startHost();
  };

  return (
    <div className="fixed inset-0 overflow-hidden bg-slate-950 font-sans text-white">
      {screen === 'menu' && <Menu settings={settings} go={go} />}
      {screen === 'setup' && <MatchSetup cfg={cfg} onChange={setCfg} onStart={startSolo} onBack={() => setScreen('menu')} />}
      {screen === 'settings' && <SettingsScreen settings={settings} onChange={updateSettings} onBack={() => setScreen('menu')} />}
      {screen === 'loadout' && <Loadout settings={settings} onChange={updateSettings} onBack={() => setScreen('menu')} />}
      {screen === 'help' && <Help onBack={() => setScreen('menu')} />}
      {screen === 'host' && netRef.current && (
        <HostLobby
          net={netRef.current}
          players={lobby}
          cfg={cfg}
          onCfg={setCfg}
          onStart={startHost}
          onBack={() => {
            closeNet();
            setScreen('menu');
          }}
          onSwap={(id) => setLobbyBoth((l) => l.map((p) => (p.id === id ? { ...p, team: p.team === 0 ? 1 : 0 } : p)))}
        />
      )}
      {screen === 'join' && netRef.current && (
        <JoinScreen
          net={netRef.current}
          connected={connected}
          players={lobby}
          cfg={cfg}
          meId={myIdRef.current}
          onBack={() => {
            closeNet();
            setScreen('menu');
          }}
        />
      )}
      {screen === 'game' && game && (
        <GameScreen key={game.key} cfg={game.cfg} roster={game.roster} myId={game.myId} role={game.role} net={netRef.current} settings={settings} onSettings={updateSettings} onEnd={onEnd} onExit={onExit} />
      )}
      {screen === 'results' && result && <Results r={result} canRematch={game?.role !== 'client'} waiting={game?.role === 'client'} onRematch={rematch} onMenu={() => onExit()} />}

      {toast && <div className="pointer-events-none absolute left-1/2 top-3 z-[90] -translate-x-1/2 rounded-full bg-black/80 px-4 py-2 text-xs font-bold text-amber-200">{toast}</div>}
      {portrait && screen !== 'menu' && (
        <div className="absolute inset-0 z-[100] flex flex-col items-center justify-center bg-slate-950/95 text-center">
          <div className="mb-3 text-5xl">📱↻</div>
          <div className="text-sm font-black uppercase tracking-[0.3em]">Rotate to landscape</div>
        </div>
      )}
    </div>
  );
}
