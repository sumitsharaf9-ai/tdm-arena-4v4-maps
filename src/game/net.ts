// Local multiplayer over WebRTC data channels with offline (QR / code) signaling.
// No server needed: devices exchange two short codes once, then play peer-to-peer on the same Wi-Fi / hotspot.

const RTC_CONFIG: RTCConfiguration = { iceServers: [] };

export type Msg = { t: string; [k: string]: unknown };

// ---------- code encoding ----------
function b64FromBytes(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function bytesFromB64(b: string): Uint8Array {
  const s = atob(b.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const w = stream.writable.getWriter();
  void w.write(data as unknown as BufferSource);
  void w.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

export async function encodeDesc(d: RTCSessionDescriptionInit): Promise<string> {
  const json = JSON.stringify({ t: d.type, s: d.sdp });
  const raw = new TextEncoder().encode(json);
  if (typeof CompressionStream !== 'undefined') {
    try {
      return 'Z' + b64FromBytes(await pipe(raw, new CompressionStream('deflate-raw')));
    } catch {
      /* fall through */
    }
  }
  return 'R' + b64FromBytes(raw);
}

export async function decodeDesc(code: string): Promise<RTCSessionDescriptionInit> {
  code = code.trim().replace(/\s+/g, '');
  const kind = code[0];
  let bytes = bytesFromB64(code.slice(1));
  if (kind === 'Z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  const o = JSON.parse(new TextDecoder().decode(bytes));
  return { type: o.t, sdp: o.s };
}

/** Chrome hides LAN IPs behind mDNS names unless a capture permission is active. Briefly opening the camera exposes real IPs. */
async function unlockLocalIps(): Promise<MediaStream | null> {
  try {
    if (!navigator.mediaDevices?.getUserMedia) return null;
    return await navigator.mediaDevices.getUserMedia({ video: { width: 160, height: 120 } });
  } catch {
    return null;
  }
}

function waitIce(pc: RTCPeerConnection, ms = 3500): Promise<void> {
  return new Promise((res) => {
    if (pc.iceGatheringState === 'complete') return res();
    const done = () => {
      pc.removeEventListener('icegatheringstatechange', chk);
      res();
    };
    const chk = () => {
      if (pc.iceGatheringState === 'complete') done();
    };
    pc.addEventListener('icegatheringstatechange', chk);
    setTimeout(done, ms);
  });
}

export interface PeerConn {
  id: number;
  name: string;
  pc: RTCPeerConnection;
  rel: RTCDataChannel;
  unrel: RTCDataChannel;
  open: boolean;
  team: number;
}

function makeChannels(pc: RTCPeerConnection) {
  const rel = pc.createDataChannel('r', { negotiated: true, id: 0 });
  const unrel = pc.createDataChannel('u', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
  return { rel, unrel };
}

export class Net {
  role: 'host' | 'client' = 'host';
  myId = 0;
  peers = new Map<number, PeerConn>();
  private pending = new Map<number, PeerConn>();
  private nextId = 1;
  onPeerOpen: (p: PeerConn) => void = () => {};
  onPeerClose: (p: PeerConn) => void = () => {};
  onMessage: (from: number, m: Msg) => void = () => {};
  private closed = false;

  // ----- host -----
  async createInvite(): Promise<{ id: number; code: string }> {
    const stream = await unlockLocalIps();
    try {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const ch = makeChannels(pc);
      const id = this.nextId++;
      const peer: PeerConn = { id, name: 'Player', pc, rel: ch.rel, unrel: ch.unrel, open: false, team: 0 };
      this.wire(peer);
      this.pending.set(id, peer);
      await pc.setLocalDescription(await pc.createOffer());
      await waitIce(pc);
      const code = await encodeDesc(pc.localDescription!);
      return { id, code };
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
    }
  }

  async acceptReply(id: number, code: string) {
    const p = this.pending.get(id);
    if (!p) throw new Error('Invite expired');
    await p.pc.setRemoteDescription(await decodeDesc(code));
  }

  cancelInvite(id: number) {
    const p = this.pending.get(id);
    if (p && !p.open) {
      p.pc.close();
      this.pending.delete(id);
    }
  }

  // ----- client -----
  async joinWithOffer(code: string): Promise<string> {
    this.role = 'client';
    const offer = await decodeDesc(code);
    const stream = await unlockLocalIps();
    try {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const ch = makeChannels(pc);
      const peer: PeerConn = { id: 0, name: 'Host', pc, rel: ch.rel, unrel: ch.unrel, open: false, team: 0 };
      this.wire(peer);
      this.pending.set(0, peer);
      await pc.setRemoteDescription(offer);
      await pc.setLocalDescription(await pc.createAnswer());
      await waitIce(pc);
      return await encodeDesc(pc.localDescription!);
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
    }
  }

  private wire(p: PeerConn) {
    const opened = () => {
      if (p.open || this.closed) return;
      if (p.rel.readyState === 'open' && p.unrel.readyState === 'open') {
        p.open = true;
        this.pending.delete(p.id);
        this.peers.set(p.id, p);
        this.onPeerOpen(p);
      }
    };
    p.rel.onopen = opened;
    p.unrel.onopen = opened;
    const handle = (ev: MessageEvent) => {
      try {
        this.onMessage(p.id, JSON.parse(ev.data as string));
      } catch {
        /* ignore malformed */
      }
    };
    p.rel.onmessage = handle;
    p.unrel.onmessage = handle;
    const closed = () => {
      if (!p.open) return;
      p.open = false;
      this.peers.delete(p.id);
      if (!this.closed) this.onPeerClose(p);
    };
    p.rel.onclose = closed;
    p.pc.onconnectionstatechange = () => {
      const s = p.pc.connectionState;
      if (s === 'failed' || s === 'closed' || s === 'disconnected') {
        // allow short hiccups on 'disconnected'
        if (s === 'disconnected') setTimeout(() => p.pc.connectionState === 'disconnected' && closed(), 4000);
        else closed();
      }
    };
  }

  // ----- sending -----
  sendTo(id: number, m: Msg, reliable = true) {
    const p = this.peers.get(id);
    if (!p || !p.open) return;
    const ch = reliable ? p.rel : p.unrel;
    if (ch.readyState !== 'open') return;
    if (!reliable && ch.bufferedAmount > 64 * 1024) return; // drop when congested
    try {
      ch.send(JSON.stringify(m));
    } catch {
      /* ignore */
    }
  }
  sendHost(m: Msg, reliable = true) {
    this.sendTo(0, m, reliable);
  }
  broadcast(m: Msg, reliable = true, except = -1) {
    const s = JSON.stringify(m);
    for (const p of this.peers.values()) {
      if (p.id === except || !p.open) continue;
      const ch = reliable ? p.rel : p.unrel;
      if (ch.readyState !== 'open') continue;
      if (!reliable && ch.bufferedAmount > 64 * 1024) continue;
      try {
        ch.send(s);
      } catch {
        /* ignore */
      }
    }
  }

  close() {
    this.closed = true;
    for (const p of [...this.peers.values(), ...this.pending.values()]) {
      try {
        p.pc.close();
      } catch {
        /* ignore */
      }
    }
    this.peers.clear();
    this.pending.clear();
  }
}
