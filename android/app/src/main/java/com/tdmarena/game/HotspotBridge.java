package com.tdmarena.game;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Native zero-dependency Mini-Militia-style Local Hotspot / LAN Relay & Discovery Bridge.
 * Runs a low-latency TCP_NODELAY RFC 6455 WebSocket relay on port 8080 and a UDP room
 * beacon/listener on port 8081 across all active Wi-Fi / Hotspot interfaces.
 */
public class HotspotBridge {
    private static final String TAG = "TDMHotspot";
    private static final int WS_PORT = 8080;
    private static final int UDP_PORT = 8081;
    private static final String WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

    private final Context context;
    private final WebView webView;
    private WifiManager.MulticastLock multicastLock;

    private volatile boolean hosting = false;
    private volatile boolean discovering = false;
    private volatile String hostIp = "192.168.43.1";
    private volatile String currentRoom = "TDM4V4";
    private volatile String currentMap = "Warehouse";
    private volatile int currentPlayers = 1;

    private ServerSocket serverSocket;
    private Thread acceptThread;
    private ScheduledExecutorService beaconExec;
    private final CopyOnWriteArrayList<ClientSession> clients = new CopyOnWriteArrayList<>();

    private DatagramSocket discoverySocket;
    private Thread discoveryThread;

    private static class ClientSession {
        final Socket socket;
        final OutputStream out;
        final Object writeLock = new Object();
        volatile boolean open = true;

        ClientSession(Socket socket) throws IOException {
            this.socket = socket;
            this.out = socket.getOutputStream();
        }
    }

    public HotspotBridge(Context context, WebView webView) {
        this.context = context.getApplicationContext();
        this.webView = webView;
    }

    private void acquireMulticastLock() {
        try {
            if (multicastLock == null) {
                WifiManager wm = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    multicastLock = wm.createMulticastLock("TDMHotspotLock");
                    multicastLock.setReferenceCounted(false);
                }
            }
            if (multicastLock != null && !multicastLock.isHeld()) {
                multicastLock.acquire();
            }
        } catch (Throwable t) {
            Log.w(TAG, "MulticastLock acquire skipped", t);
        }
    }

    private void releaseMulticastLockIfIdle() {
        if (!hosting && !discovering && multicastLock != null) {
            try {
                if (multicastLock.isHeld()) multicastLock.release();
            } catch (Throwable ignored) {}
        }
    }

    @JavascriptInterface
    public String getHostIp() {
        String ip = detectLocalIp();
        if (ip != null && !ip.isEmpty()) hostIp = ip;
        return hostIp;
    }

    @JavascriptInterface
    public void updateRoomInfo(String roomName, String mapName, int playerCount) {
        if (roomName != null && !roomName.trim().isEmpty()) {
            this.currentRoom = roomName.trim();
        }
        if (mapName != null && !mapName.trim().isEmpty()) {
            this.currentMap = mapName.trim();
        }
        this.currentPlayers = Math.max(1, playerCount);
    }

    @JavascriptInterface
    public synchronized String startHost(String roomName, String mapName) {
        stopHost();
        this.currentRoom = (roomName == null || roomName.trim().isEmpty()) ? "TDM4V4" : roomName.trim();
        this.currentMap = (mapName == null || mapName.trim().isEmpty()) ? "Arena" : mapName.trim();
        this.currentPlayers = 1;
        this.hostIp = detectLocalIp();
        acquireMulticastLock();

        try {
            serverSocket = new ServerSocket();
            serverSocket.setReuseAddress(true);
            serverSocket.bind(new InetSocketAddress(WS_PORT));
            hosting = true;

            acceptThread = new Thread(this::acceptLoop, "TDM-WS-Accept");
            acceptThread.setDaemon(true);
            acceptThread.start();

            beaconExec = Executors.newSingleThreadScheduledExecutor();
            beaconExec.scheduleAtFixedRate(this::sendBeacon, 100, 900, TimeUnit.MILLISECONDS);
        } catch (Exception e) {
            Log.e(TAG, "Failed to start WebSocket host", e);
            stopHost();
        }
        return this.hostIp;
    }

    @JavascriptInterface
    public synchronized void stopHost() {
        hosting = false;
        if (beaconExec != null) {
            beaconExec.shutdownNow();
            beaconExec = null;
        }
        if (serverSocket != null) {
            try { serverSocket.close(); } catch (IOException ignored) {}
            serverSocket = null;
        }
        for (ClientSession cs : clients) {
            closeSession(cs);
        }
        clients.clear();
        releaseMulticastLockIfIdle();
    }

    @JavascriptInterface
    public synchronized void startDiscovery() {
        if (discovering) return;
        discovering = true;
        acquireMulticastLock();
        discoveryThread = new Thread(this::discoveryLoop, "TDM-UDP-Discovery");
        discoveryThread.setDaemon(true);
        discoveryThread.start();
    }

    @JavascriptInterface
    public synchronized void stopDiscovery() {
        discovering = false;
        if (discoverySocket != null) {
            try { discoverySocket.close(); } catch (Throwable ignored) {}
            discoverySocket = null;
        }
        releaseMulticastLockIfIdle();
    }

    public void destroy() {
        stopHost();
        stopDiscovery();
    }

    private void acceptLoop() {
        while (hosting && serverSocket != null && !serverSocket.isClosed()) {
            try {
                Socket sock = serverSocket.accept();
                sock.setTcpNoDelay(true);
                sock.setKeepAlive(true);
                sock.setSoTimeout(0);
                Thread clientThread = new Thread(() -> handleClient(sock), "TDM-WS-Client");
                clientThread.setDaemon(true);
                clientThread.start();
            } catch (IOException e) {
                if (hosting) Log.w(TAG, "Accept error", e);
            }
        }
    }

    private void handleClient(Socket sock) {
        ClientSession session = null;
        try {
            InputStream rawIn = new BufferedInputStream(sock.getInputStream(), 16384);
            OutputStream rawOut = sock.getOutputStream();

            String wsKey = readHttpUpgradeKey(rawIn);
            if (wsKey == null) {
                sock.close();
                return;
            }

            MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
            byte[] hash = sha1.digest((wsKey + WS_MAGIC).getBytes(StandardCharsets.UTF_8));
            String acceptKey = Base64.encodeToString(hash, Base64.NO_WRAP);

            String resp = "HTTP/1.1 101 Switching Protocols\r\n" +
                    "Upgrade: websocket\r\n" +
                    "Connection: Upgrade\r\n" +
                    "Sec-WebSocket-Accept: " + acceptKey + "\r\n\r\n";
            rawOut.write(resp.getBytes(StandardCharsets.UTF_8));
            rawOut.flush();

            session = new ClientSession(sock);
            clients.add(session);
            updateConnectedCount();

            ByteArrayOutputStream fragBuf = new ByteArrayOutputStream();
            int fragOpcode = -1;

            while (hosting && session.open && !sock.isClosed()) {
                int b0 = rawIn.read();
                if (b0 == -1) break;
                int b1 = rawIn.read();
                if (b1 == -1) break;

                boolean fin = (b0 & 0x80) != 0;
                int opcode = b0 & 0x0F;
                boolean masked = (b1 & 0x80) != 0;
                long len = b1 & 0x7F;

                if (len == 126) {
                    int h = rawIn.read();
                    int l = rawIn.read();
                    if (h < 0 || l < 0) break;
                    len = ((h & 0xFF) << 8) | (l & 0xFF);
                } else if (len == 127) {
                    len = 0;
                    for (int i = 0; i < 8; i++) {
                        int v = rawIn.read();
                        if (v < 0) { len = -1; break; }
                        len = (len << 8) | (v & 0xFF);
                    }
                    if (len < 0) break;
                }

                if (len > 1048576) break; // Guard against malformed oversized frames

                byte[] maskKey = new byte[4];
                if (masked && !readExact(rawIn, maskKey, 4)) break;

                byte[] payload = new byte[(int) len];
                if (len > 0 && !readExact(rawIn, payload, (int) len)) break;
                if (masked) {
                    for (int i = 0; i < payload.length; i++) {
                        payload[i] ^= maskKey[i & 3];
                    }
                }

                if (opcode == 0x8) { // Close
                    sendFrame(session, 0x8, new byte[0]);
                    break;
                } else if (opcode == 0x9) { // Ping -> Pong
                    sendFrame(session, 0xA, payload);
                } else if (opcode == 0xA) { // Pong
                    continue;
                } else if (opcode == 0x1 || opcode == 0x2 || opcode == 0x0) {
                    if (opcode != 0x0) {
                        fragBuf.reset();
                        fragOpcode = opcode;
                    }
                    fragBuf.write(payload);
                    if (fin && fragOpcode == 0x1) {
                        byte[] msgBytes = fragBuf.toByteArray();
                        fragBuf.reset();
                        fragOpcode = -1;
                        relayMessage(session, msgBytes);
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (session != null) {
                clients.remove(session);
                closeSession(session);
                updateConnectedCount();
            } else {
                try { sock.close(); } catch (IOException ignored) {}
            }
        }
    }

    private void updateConnectedCount() {
        int count = Math.max(1, clients.size());
        this.currentPlayers = count;
    }

    private void relayMessage(ClientSession sender, byte[] utf8Payload) {
        for (ClientSession target : clients) {
            if (target == sender || !target.open) continue;
            if (!sendFrame(target, 0x1, utf8Payload)) {
                clients.remove(target);
                closeSession(target);
            }
        }
    }

    private boolean sendFrame(ClientSession target, int opcode, byte[] payload) {
        synchronized (target.writeLock) {
            if (!target.open || target.socket.isClosed()) return false;
            try {
                int len = payload.length;
                ByteArrayOutputStream frame = new ByteArrayOutputStream(len + 10);
                frame.write(0x80 | (opcode & 0x0F));
                if (len < 126) {
                    frame.write(len);
                } else if (len <= 65535) {
                    frame.write(126);
                    frame.write((len >> 8) & 0xFF);
                    frame.write(len & 0xFF);
                } else {
                    frame.write(127);
                    for (int shift = 56; shift >= 0; shift -= 8) {
                        frame.write((int) (((long) len >> shift) & 0xFF));
                    }
                }
                if (len > 0) frame.write(payload);
                target.out.write(frame.toByteArray());
                target.out.flush();
                return true;
            } catch (IOException e) {
                return false;
            }
        }
    }

    private void closeSession(ClientSession cs) {
        cs.open = false;
        try { cs.socket.close(); } catch (IOException ignored) {}
    }

    private static boolean readExact(InputStream in, byte[] dst, int len) throws IOException {
        int off = 0;
        while (off < len) {
            int n = in.read(dst, off, len - off);
            if (n < 0) return false;
            off += n;
        }
        return true;
    }

    private static String readHttpUpgradeKey(InputStream in) throws IOException {
        ByteArrayOutputStream hdrBytes = new ByteArrayOutputStream();
        int prev3 = 0, prev2 = 0, prev1 = 0;
        while (hdrBytes.size() < 8192) {
            int c = in.read();
            if (c < 0) return null;
            hdrBytes.write(c);
            if (prev3 == '\r' && prev2 == '\n' && prev1 == '\r' && c == '\n') break;
            prev3 = prev2; prev2 = prev1; prev1 = c;
        }
        String headers = new String(hdrBytes.toByteArray(), StandardCharsets.US_ASCII);
        for (String line : headers.split("\r\n")) {
            int colon = line.indexOf(':');
            if (colon > 0) {
                String k = line.substring(0, colon).trim();
                if (k.equalsIgnoreCase("Sec-WebSocket-Key")) {
                    return line.substring(colon + 1).trim();
                }
            }
        }
        return null;
    }

    private void sendBeacon() {
        if (!hosting) return;
        try {
            String latestIp = detectLocalIp();
            if (latestIp != null && !latestIp.isEmpty()) hostIp = latestIp;

            JSONObject obj = new JSONObject();
            obj.put("ip", hostIp);
            obj.put("port", WS_PORT);
            obj.put("room", currentRoom);
            obj.put("map", currentMap);
            obj.put("players", Math.max(1, currentPlayers));
            byte[] data = obj.toString().getBytes(StandardCharsets.UTF_8);

            List<InetAddress> targets = getBroadcastAddresses();
            try (DatagramSocket ds = new DatagramSocket()) {
                ds.setBroadcast(true);
                for (InetAddress addr : targets) {
                    try {
                        ds.send(new DatagramPacket(data, data.length, addr, UDP_PORT));
                    } catch (IOException ignored) {}
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Beacon send warning", e);
        }
    }

    private void discoveryLoop() {
        try {
            discoverySocket = new DatagramSocket(null);
            discoverySocket.setReuseAddress(true);
            discoverySocket.setBroadcast(true);
            discoverySocket.bind(new InetSocketAddress(UDP_PORT));
            discoverySocket.setSoTimeout(1500);

            byte[] buf = new byte[2048];
            while (discovering && !discoverySocket.isClosed()) {
                try {
                    DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                    discoverySocket.receive(pkt);
                    String msg = new String(pkt.getData(), pkt.getOffset(), pkt.getLength(), StandardCharsets.UTF_8).trim();
                    if (msg.startsWith("{") && webView != null) {
                        final String safeQuoted = JSONObject.quote(msg);
                        webView.post(() -> {
                            try {
                                webView.evaluateJavascript(
                                    "window.onHotspotRoomFound && window.onHotspotRoomFound(" + safeQuoted + ");",
                                    null
                                );
                            } catch (Throwable ignored) {}
                        });
                    }
                } catch (SocketTimeoutException ignored) {
                } catch (IOException e) {
                    if (discovering) Log.w(TAG, "Discovery receive error", e);
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "Discovery loop failed", e);
        }
    }

    private static List<InetAddress> getBroadcastAddresses() {
        List<InetAddress> list = new ArrayList<>();
        try {
            list.add(InetAddress.getByName("255.255.255.255"));
            for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!nif.isUp() || nif.isLoopback()) continue;
                for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                    InetAddress b = ia.getBroadcast();
                    if (b instanceof Inet4Address && !list.contains(b)) {
                        list.add(b);
                    }
                }
            }
        } catch (Exception ignored) {}
        return list;
    }

    private static String detectLocalIp() {
        String bestIp = "192.168.43.1";
        int bestScore = -1;
        try {
            for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!nif.isUp() || nif.isLoopback()) continue;
                String name = nif.getName().toLowerCase();
                for (InetAddress addr : Collections.list(nif.getInetAddresses())) {
                    if (!(addr instanceof Inet4Address) || addr.isLoopbackAddress()) continue;
                    String ip = addr.getHostAddress();
                    if (ip == null) continue;
                    int score = 0;
                    if (name.contains("ap") || name.contains("swlan") || name.contains("softap")) score += 60;
                    else if (name.contains("wlan")) score += 45;
                    else if (name.contains("rndis") || name.contains("eth")) score += 20;
                    if (ip.startsWith("192.168.43.") || ip.startsWith("192.168.137.")) score += 30;
                    else if (ip.startsWith("192.168.")) score += 20;
                    else if (ip.startsWith("10.") || ip.startsWith("172.")) score += 10;
                    if (ip.endsWith(".1")) score += 8;
                    if (score > bestScore) {
                        bestScore = score;
                        bestIp = ip;
                    }
                }
            }
        } catch (Exception ignored) {}
        return bestIp;
    }
}
