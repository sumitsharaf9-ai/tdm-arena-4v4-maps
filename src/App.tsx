import { useCallback, useEffect, useRef, useState } from "react";
import { gyro } from "@/game/gyro";
import { stopNativeLanServer, type LanClient } from "@/game/net";
import { loadSettings, saveSettings } from "@/game/types";
import type { GameConfig, MatchRules, Settings, WeaponId } from "@/game/types";
import GameScreen from "@/ui/GameScreen";
import Home from "@/ui/Home";
import type { LanStartPayload } from "@/ui/LanModal";

interface ActiveGame {
  key: number;
  config: GameConfig;
  nativeLan: boolean;
}

/**
 * Arena Zero application shell. Settings are persisted here; the home screen
 * and in-match pause menu both edit the same object, and an active engine
 * receives every change live through its `settings` prop.
 */
export default function App() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [game, setGame] = useState<ActiveGame | null>(null);
  const seqRef = useRef(0);
  const initialGyro = useRef(settings.gyroEnabled);
  const lanRef = useRef<{ client: LanClient; native: boolean } | null>(null);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // On Android-like platforms without a permission prompt, attach the motion
  // listener immediately if gyro was left enabled in the saved settings.
  useEffect(() => {
    if (initialGyro.current) gyro.enableOnBoot();
  }, []);

  const applySettings = useCallback((next: Settings) => {
    setSettings(next);
  }, []);

  const nextKey = (): number => {
    seqRef.current += 1;
    return seqRef.current;
  };

  const handleDeployTDM = useCallback(
    (rules: MatchRules) => {
      if (settings.gyroEnabled) void gyro.enable();
      const config: GameConfig = {
        mode: "tdm",
        settings,
        p1Primary: settings.primary,
        p2Primary: settings.p2Primary,
        rules: { ...rules },
      };
      setGame({ key: nextKey(), config, nativeLan: false });
    },
    [settings],
  );

  const handleDeploySplit = useCallback(
    (rules: MatchRules, p1: WeaponId, p2: WeaponId) => {
      const merged: Settings = { ...settings, primary: p1, p2Primary: p2 };
      const config: GameConfig = {
        mode: "split",
        settings: merged,
        p1Primary: p1,
        p2Primary: p2,
        rules: { ...rules },
      };
      setGame({ key: nextKey(), config, nativeLan: false });
    },
    [settings],
  );

  const handleStartLan = useCallback(
    (payload: LanStartPayload) => {
      // This may run from a websocket callback for joiners; enable() is a
      // no-op on devices where the listener is already streaming.
      if (settings.gyroEnabled) void gyro.enable();
      const config: GameConfig = {
        mode: "lan",
        settings,
        p1Primary: settings.primary,
        p2Primary: settings.p2Primary,
        rules: { ...payload.rules },
        lan: {
          client: payload.client,
          peers: payload.peers,
          myId: payload.myId,
          hostId: payload.hostId,
        },
      };
      lanRef.current = { client: payload.client, native: payload.nativeServer };
      setGame({ key: nextKey(), config, nativeLan: payload.nativeServer });
    },
    [settings],
  );

  const handleExit = useCallback(() => {
    const lan = lanRef.current;
    if (lan) {
      lanRef.current = null;
      try {
        lan.client.leave();
      } catch {
        /* socket may already be closed */
      }
      if (lan.native) void stopNativeLanServer();
    }
    setGame(null);
  }, []);

  const handleRestart = useCallback(() => {
    setGame((prev) => {
      if (!prev) return prev;
      // Only solo and split-screen offer a rematch; carry the newest settings/tuning.
      return {
        key: nextKey(),
        nativeLan: false,
        config: { ...prev.config, settings },
      };
    });
  }, [settings]);

  if (game) {
    return (
      <GameScreen
        key={game.key}
        config={game.config}
        settings={settings}
        onSettingsChange={applySettings}
        onExit={handleExit}
        onRestart={handleRestart}
      />
    );
  }

  return (
    <Home
      settings={settings}
      onSettingsChange={applySettings}
      onDeployTDM={handleDeployTDM}
      onDeploySplit={handleDeploySplit}
      onStartLan={handleStartLan}
    />
  );
}
