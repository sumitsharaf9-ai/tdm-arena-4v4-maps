#!/usr/bin/env node
/**
 * Arena Zero — LAN relay + static web server.
 *
 *   npm run build        # produces dist/index.html
 *   npm run lan          # serves dist/ and relays LAN Party on port 8787
 *
 * Open the printed http://<lan-ip>:8787 address on every phone on the same
 * Wi-Fi/hotspot. The first device that presses "Host a room" becomes the room
 * host; everyone else joins the same origin.
 *
 * The Android app embeds the exact same relay protocol in a native Java
 * plugin (LanServerPlugin.java), so the client code is identical for web and
 * APK builds.
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";
const MAX_PEERS = 8;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

/* ------------------------------ static web server ------------------------------ */

const httpServer = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    const filePath = path.normalize(path.join(DIST, pathname));
    if (!filePath.startsWith(DIST + path.sep) && filePath !== DIST) {
      res.writeHead(403).end("Forbidden");
      return;
    }
    let target = filePath;
    try {
      const info = await stat(target);
      if (info.isDirectory()) target = path.join(target, "index.html");
    } catch {
      target = path.join(DIST, "index.html");
    }
    if (!existsSync(target)) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;background:#05090b;color:#e9eef0;padding:2rem;line-height:1.6">
        <h1 style="color:#ff6a1f">Arena Zero LAN relay is running</h1>
        <p>The web bundle has not been built yet. Run <code style="color:#3fe0d0">npm run build</code> in the project, then reload this page.</p>
        <p>Relay port: <b>${PORT}</b> · WebSocket path: any (for example <code>ws://this-host:${PORT}</code>).</p></body>`,
      );
      return;
    }
    const ext = path.extname(target).toLowerCase();
    const data = await readFile(target);
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(data);
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`Arena Zero relay error: ${err instanceof Error ? err.message : String(err)}`);
  }
});

/* ---------------------------------- relay ---------------------------------- */

const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
/** @type {Map<any, { id: number|null, name: string, hello: boolean }>} */
const clients = new Map();
let nextId = 1;
let hostId = null;
let locked = false;

function peersList() {
  return [...clients.values()]
    .filter((c) => c.hello && c.id !== null)
    .sort((a, b) => a.id - b.id)
    .map((c) => ({ id: c.id, name: c.name }));
}

function send(ws, payload) {
  if (ws.readyState !== 1) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    /* socket is closing */
  }
}

function broadcast(payload, exceptWs = null) {
  for (const [ws, c] of clients) {
    if (ws === exceptWs || !c.hello) continue;
    send(ws, payload);
  }
}

function sendPeers() {
  broadcast({ type: "peers", peers: peersList(), hostId });
}

function cleanName(raw) {
  const s = String(raw ?? "").replace(/[^\w \-.]/g, "").trim().slice(0, 16);
  return s || "OPERATOR";
}

wss.on("connection", (ws) => {
  clients.set(ws, { id: null, name: "", hello: false });

  ws.on("message", (buf) => {
    let msg;
    try {
      msg = JSON.parse(String(buf));
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    const c = clients.get(ws);
    if (!c) return;

    if (msg.type === "hello") {
      if (c.hello) return;
      if (locked) {
        send(ws, { type: "denied", reason: "locked" });
        setTimeout(() => ws.close(), 60);
        return;
      }
      if (peersList().length >= MAX_PEERS) {
        send(ws, { type: "denied", reason: "full" });
        setTimeout(() => ws.close(), 60);
        return;
      }
      c.id = nextId++;
      c.name = cleanName(msg.name);
      c.hello = true;
      if (hostId === null) hostId = c.id;
      send(ws, { type: "welcome", id: c.id, hostId, peers: peersList() });
      sendPeers();
      console.log(`[lan] + ${c.name} (#${c.id}) joined · ${peersList().length} online${hostId === c.id ? " · host" : ""}`);
      return;
    }

    if (!c.hello) return;

    if (msg.type === "leave") {
      ws.close();
      return;
    }

    if (msg.type === "relay" && msg.data && typeof msg.data === "object") {
      const data = msg.data;
      if (data.t === "lock" && c.id === hostId) locked = true;
      else if (data.t === "unlock" && c.id === hostId) locked = false;
      broadcast({ type: "relay", from: c.id, data }, ws);
    }
  });

  ws.on("close", () => {
    const c = clients.get(ws);
    clients.delete(ws);
    if (!c || !c.hello) return;
    console.log(`[lan] - ${c.name} (#${c.id}) left · ${peersList().length} online`);
    if (c.id === hostId) {
      locked = false;
      hostId = null;
      const remaining = [...clients.values()].filter((x) => x.hello && x.id !== null).sort((a, b) => a.id - b.id);
      if (remaining.length > 0) {
        hostId = remaining[0].id;
        console.log(`[lan] host left; promoted #${hostId} (${remaining[0].name})`);
      }
      broadcast({ type: "host-left" });
    }
    sendPeers();
  });

  ws.on("error", () => {
    /* close handler removes the client */
  });
});

httpServer.on("upgrade", (req, socket, head) => {
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

/* ---------------------------------- start ---------------------------------- */

function lanAddresses() {
  const out = [];
  const ifs = networkInterfaces();
  const preferred = ["wlan0", "wlp", "en0", "en1", "eth0", "ap0", "swlan0"];
  const names = Object.keys(ifs).sort((a, b) => {
    const ai = preferred.findIndex((p) => a.startsWith(p));
    const bi = preferred.findIndex((p) => b.startsWith(p));
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || a.localeCompare(b);
  });
  for (const name of names) {
    const list = ifs[name] || [];
    for (const addr of list) {
      if (addr.family !== "IPv4" || addr.internal) continue;
      if (name.startsWith("docker") || name.startsWith("br-") || name.startsWith("veth")) continue;
      out.push(addr.address);
    }
  }
  return [...new Set(out)];
}

httpServer.listen(PORT, HOST, () => {
  const addresses = lanAddresses();
  console.log("");
  console.log("  ARENA ZERO · LAN PARTY RELAY");
  console.log(`  Local:     http://localhost:${PORT}`);
  for (const a of addresses) console.log(`  Network:   http://${a}:${PORT}   (relay: ws://${a}:${PORT})`);
  if (addresses.length === 0) console.log("  No LAN IPv4 address found — connect to Wi-Fi or a hotspot first.");
  if (!existsSync(DIST)) console.log("  ! dist/ is missing — run `npm run build` before opening the page.");
  console.log("  First device to press HOST becomes room host. Up to 8 operators. Ctrl+C to stop.");
  console.log("");
});

httpServer.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Try: PORT=8788 npm run lan`);
  } else {
    console.error(err);
  }
  process.exit(1);
});

process.on("SIGINT", () => {
  console.log("\n[lan] shutting down relay…");
  for (const ws of clients.keys()) {
    try {
      ws.close();
    } catch {
      /* ignore */
    }
  }
  wss.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 600);
});
