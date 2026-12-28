import { Capacitor, registerPlugin } from "@capacitor/core";
import { LAN_PORT } from "./config";
import type { LanHandlers, LanPeer, LanTransport } from "./types";

/* ----------------------------- Native LAN server ----------------------------- */

interface NativeLanServerPlugin {
  start(options: { port: number }): Promise<{ port: number; addresses: string[] }>;
  stop(): Promise<void>;
}

const LanServer = registerPlugin<NativeLanServerPlugin>("LanServer");

export interface NativeServerInfo {
  port: number;
  addresses: string[];
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  } catch {
    return false;
  }
}

/** Start the relay bundled in the Android app (org.java-websocket). */
export async function startNativeLanServer(port: number = LAN_PORT): Promise<NativeServerInfo> {
  const res = await LanServer.start({ port });
  const raw = Array.isArray(res.addresses) ? res.addresses : [];
  const addresses = raw
    .map((a) => (typeof a === "string" ? a : String((a as unknown as { address?: string }).address ?? "")))
    .filter((a) => a.length > 0);
  return { port: res.port || port, addresses };
}

export async function stopNativeLanServer(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LanServer.stop();
  } catch {
    /* server already stopped */
  }
}

/* --------------------------------- URL utils --------------------------------- */

/** Turn "192.168.43.1", "192.168.43.1:8787" or "ws://host" into a websocket URL. */
export function normalizeRelayUrl(input: string): string | null {
  let s = input.trim();
  if (!s) return null;
  s = s.replace(/\s+/g, "");
  const hadScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
  if (!hadScheme) s = `ws://${s}`;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol === "http:") u.protocol = "ws:";
  else if (u.protocol === "https:") u.protocol = "wss:";
  else if (u.protocol !== "ws:" && u.protocol !== "wss:") return null;
  if (!u.hostname) return null;
  if (u.protocol === "ws:" && !u.port) u.port = String(LAN_PORT);
  return u.toString();
}

/** Best default relay address for the current page. */
export function suggestRelayUrl(): string {
  if (typeof window === "undefined" || !window.location) return `ws://192.168.43.1:${LAN_PORT}`;
  const loc = window.location;
  const proto = loc.protocol === "https:" ? "wss:" : "ws:";
  const host = loc.hostname || "localhost";
  return `${proto}//${host}:${LAN_PORT}`;
}

/* --------------------------------- Client ---------------------------------- */

interface WireMessage {
  type?: string;
  id?: number;
  hostId?: number | null;
  peers?: LanPeer[];
  from?: number;
  data?: Record<string, unknown>;
  reason?: string;
}

/**
 * WebSocket room client. The relay server only assigns ids, tracks the room
 * host and rebroadcasts `relay` payloads; all game rules live in the engine.
 */
export class LanClient implements LanTransport {
  peerId = -1;
  hostId: number | null = null;
  peers: LanPeer[] = [];
  relayUrl = "";

  private ws: WebSocket | null = null;
  private handlers: LanHandlers = {};
  private userClosed = false;

  get isHost(): boolean {
    return this.peerId > 0 && this.hostId === this.peerId;
  }

  setHandlers(handlers: LanHandlers): void {
    this.handlers = handlers;
  }

  /** Open a websocket, send hello and resolve once the server sends `welcome`. */
  connect(url: string, name: string): Promise<void> {
    this.disconnect();
    this.userClosed = false;
    this.relayUrl = url;
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve();
      };
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        finish(new Error("invalid-url"));
        return;
      }
      this.ws = ws;
      const timer = window.setTimeout(() => {
        if (!settled) {
          finish(new Error("timeout"));
          try {
            ws.close();
          } catch {
            /* ignore */
          }
        }
      }, 7000);

      ws.onopen = () => {
        try {
          ws.send(JSON.stringify({ type: "hello", name: name.slice(0, 16) }));
        } catch {
          finish(new Error("send"));
        }
      };

      ws.onmessage = (ev) => {
        let msg: WireMessage;
        try {
          msg = JSON.parse(String(ev.data)) as WireMessage;
        } catch {
          return;
        }
        if (msg.type === "welcome") {
          if (settled) return;
          window.clearTimeout(timer);
          this.peerId = Number(msg.id) || -1;
          this.hostId = typeof msg.hostId === "number" ? msg.hostId : null;
          this.peers = Array.isArray(msg.peers) ? msg.peers : [];
          settled = true;
          resolve();
          this.handlers.onPeers?.([...this.peers], this.hostId);
          return;
        }
        if (msg.type === "denied" && !settled) {
          window.clearTimeout(timer);
          finish(new Error(msg.reason === "locked" ? "locked" : "denied"));
          return;
        }
        if (this.ws !== ws) return;
        this.handleMessage(msg);
      };

      ws.onerror = () => {
        if (!settled) {
          window.clearTimeout(timer);
          finish(new Error("connect"));
        }
      };

      ws.onclose = () => {
        if (!settled) {
          window.clearTimeout(timer);
          finish(new Error("closed"));
          return;
        }
        if (this.ws === ws) this.ws = null;
        if (!this.userClosed) this.handlers.onClose?.();
      };
    });
  }

  private handleMessage(msg: WireMessage): void {
    switch (msg.type) {
      case "peers":
        this.peers = Array.isArray(msg.peers) ? msg.peers : [];
        this.hostId = typeof msg.hostId === "number" ? msg.hostId : null;
        this.handlers.onPeers?.([...this.peers], this.hostId);
        break;
      case "relay":
        if (typeof msg.from === "number" && msg.data && typeof msg.data === "object") {
          this.handlers.onRelay?.(msg.from, msg.data);
        }
        break;
      case "host-left":
        this.handlers.onHostLeft?.();
        break;
      default:
        break;
    }
  }

  /** Broadcast a game payload to everyone else in the room. */
  send(data: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify({ type: "relay", data }));
    } catch {
      /* socket closing; onClose will surface it */
    }
  }

  /** Leave the room and close the socket. */
  leave(): void {
    this.userClosed = true;
    try {
      this.ws?.send(JSON.stringify({ type: "leave" }));
    } catch {
      /* ignore */
    }
    this.disconnect();
    this.userClosed = true;
  }

  private disconnect(): void {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onopen = null;
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    }
    this.peerId = -1;
    this.hostId = null;
    this.peers = [];
  }

  /** Detach UI handlers without leaving the room (used when the match mounts). */
  clearHandlers(): void {
    this.handlers = {};
  }
}
