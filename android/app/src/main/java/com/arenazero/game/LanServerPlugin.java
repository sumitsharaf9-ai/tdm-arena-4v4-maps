package com.arenazero.game;

import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.java_websocket.WebSocket;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.server.WebSocketServer;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Arena Zero — on-device LAN Party relay.
 *
 * <p>This is the native twin of {@code server/lan-server.mjs}. It speaks the
 * exact same JSON control protocol, so the JavaScript client in
 * {@code src/game/net.ts} cannot tell the two apart:</p>
 *
 * <pre>
 *   client -> server : {"type":"hello","name":"PHANTOM"}
 *   server -> client : {"type":"welcome","id":1,"hostId":1,"peers":[{"id":1,"name":"PHANTOM"}]}
 *   server -> all    : {"type":"peers","peers":[...],"hostId":1}
 *   client -> server : {"type":"relay","data":{ ...game payload... }}
 *   server -> others : {"type":"relay","from":1,"data":{ ...game payload... }}
 *   server -> all    : {"type":"host-left"}            (when the host disconnects)
 *   server -> client : {"type":"denied","reason":"locked" | "full"}
 * </pre>
 *
 * <p>The relay only assigns ids, tracks the room host and rebroadcasts payloads.
 * All game rules run in the web bundle on each device: the shooter validates its
 * own hits and the victim validates its own death, which keeps an 8-player LAN
 * room responsive and cheat-resistant enough for private play.</p>
 */
@CapacitorPlugin(name = "LanServer")
public class LanServerPlugin extends Plugin {
    private static final String TAG = "ArenaZeroLan";
    private static final int MAX_PEERS = 8;
    private static final int DEFAULT_PORT = 8787;

    private RelayServer server;
    private int boundPort = DEFAULT_PORT;

    /** JS: LanServer.start({ port }) -> { port, addresses[] }. */
    @PluginMethod
    public void start(PluginCall call) {
        Integer requestedPort = call.getInt("port");
        int port = requestedPort == null ? DEFAULT_PORT : requestedPort;
        if (port < 1024 || port > 65535) {
            port = DEFAULT_PORT;
        }
        stopServer();
        try {
            RelayServer relay = new RelayServer(new InetSocketAddress("0.0.0.0", port));
            relay.setReuseAddr(true);
            relay.setConnectionLostTimeout(20);
            relay.start();
            if (!relay.awaitStarted(3000)) {
                try {
                    relay.stop(400);
                } catch (Exception ignored) {
                    // nothing was bound yet
                }
                call.reject("The LAN relay did not start in time. Port " + port + " may already be in use.");
                return;
            }
            server = relay;
            int actual = relay.getPort();
            boundPort = actual > 0 ? actual : port;
            JSONArray addresses = new JSONArray();
            for (String address : lanAddresses()) {
                addresses.put(address);
            }
            JSObject result = new JSObject();
            result.put("port", boundPort);
            result.put("addresses", addresses);
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "Could not start relay", e);
            server = null;
            call.reject("The LAN relay could not start: " + e.getMessage());
        }
    }

    /** JS: LanServer.stop() -> resolves once the socket is released. */
    @PluginMethod
    public void stop(PluginCall call) {
        stopServer();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        stopServer();
        super.handleOnDestroy();
    }

    private void stopServer() {
        RelayServer relay = server;
        server = null;
        if (relay != null) {
            try {
                relay.stop(700);
            } catch (Exception e) {
                Log.w(TAG, "Error while stopping relay", e);
            }
        }
    }

    /**
     * Wi-Fi / hotspot addresses other devices on the same network can reach.
     * Ordered so that wlan/ap interfaces (the hotspot and Wi-Fi radio) come first.
     */
    private List<String> lanAddresses() {
        List<String> result = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> all = NetworkInterface.getNetworkInterfaces();
            if (all == null) {
                return result;
            }
            List<NetworkInterface> interfaces = Collections.list(all);
            Collections.sort(interfaces, (a, b) -> rank(a.getName()) - rank(b.getName()));
            for (NetworkInterface nif : interfaces) {
                String name = nif.getName() == null ? "" : nif.getName();
                if (!nif.isUp() || nif.isLoopback()) {
                    continue;
                }
                if (name.startsWith("dummy") || name.startsWith("rmnet") || name.startsWith("p2p")
                        || name.startsWith("tun") || name.startsWith("ppp")) {
                    continue;
                }
                for (InetAddress address : Collections.list(nif.getInetAddresses())) {
                    if (!(address instanceof Inet4Address) || address.isLoopbackAddress() || !address.isSiteLocalAddress()) {
                        continue;
                    }
                    String host = address.getHostAddress();
                    if (host != null && !result.contains(host)) {
                        result.add(host);
                    }
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Address lookup failed", e);
        }
        return result;
    }

    private static int rank(String name) {
        if (name == null) {
            return 40;
        }
        if (name.startsWith("wlan") || name.startsWith("ap") || name.startsWith("swlan")) {
            return 0;
        }
        if (name.startsWith("eth") || name.startsWith("en")) {
            return 1;
        }
        if (name.startsWith("rndis") || name.startsWith("usb")) {
            return 2;
        }
        return 20;
    }

    /* ------------------------------ relay implementation ------------------------------ */

    private static final class ClientState {
        int id = -1;
        String name = "";
        boolean hello = false;
    }

    private static final class RelayServer extends WebSocketServer {
        private final Map<WebSocket, ClientState> clients = new ConcurrentHashMap<>();
        private final CountDownLatch started = new CountDownLatch(1);
        private final Handler main = new Handler(Looper.getMainLooper());
        private int nextId = 1;
        private Integer hostId = null;
        private boolean locked = false;

        RelayServer(InetSocketAddress address) {
            super(address);
        }

        boolean awaitStarted(long millis) {
            try {
                return started.await(millis, TimeUnit.MILLISECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return false;
            }
        }

        @Override
        public void onStart() {
            started.countDown();
            Log.i(TAG, "Relay listening on port " + getPort());
        }

        @Override
        public void onOpen(WebSocket conn, ClientHandshake handshake) {
            clients.put(conn, new ClientState());
        }

        @Override
        public synchronized void onClose(WebSocket conn, int code, String reason, boolean remote) {
            ClientState state = clients.remove(conn);
            if (state == null || !state.hello) {
                return;
            }
            if (hostId != null && hostId == state.id) {
                locked = false;
                hostId = null;
                ClientState promoted = null;
                for (ClientState other : clients.values()) {
                    if (!other.hello) {
                        continue;
                    }
                    if (promoted == null || other.id < promoted.id) {
                        promoted = other;
                    }
                }
                if (promoted != null) {
                    hostId = promoted.id;
                }
                broadcastNow(makeHostLeft(), null);
            }
            broadcastNow(makePeers(), null);
        }

        @Override
        public synchronized void onMessage(WebSocket conn, String message) {
            ClientState state = clients.get(conn);
            if (state == null) {
                return;
            }
            JSONObject msg;
            try {
                msg = new JSONObject(message);
            } catch (JSONException e) {
                return;
            }
            String type = msg.optString("type", "");

            if ("hello".equals(type)) {
                if (state.hello) {
                    return;
                }
                if (locked) {
                    denyAndClose(conn, "locked");
                    return;
                }
                int helloCount = 0;
                for (ClientState other : clients.values()) {
                    if (other.hello) {
                        helloCount++;
                    }
                }
                if (helloCount >= MAX_PEERS) {
                    denyAndClose(conn, "full");
                    return;
                }
                state.id = nextId++;
                state.name = cleanName(msg.optString("name", ""));
                state.hello = true;
                if (hostId == null) {
                    hostId = state.id;
                }
                JSONObject welcome = new JSONObject();
                try {
                    welcome.put("type", "welcome");
                    welcome.put("id", state.id);
                    welcome.put("hostId", hostId == null ? JSONObject.NULL : hostId);
                    welcome.put("peers", peersArray());
                } catch (JSONException ignored) {
                    // literal keys and primitive values cannot fail here
                }
                safeSend(conn, welcome.toString());
                broadcastNow(makePeers(), null);
                return;
            }

            if (!state.hello) {
                return;
            }

            if ("leave".equals(type)) {
                try {
                    conn.close(1000, "bye");
                } catch (Exception ignored) {
                    // already closing
                }
                return;
            }

            if ("relay".equals(type)) {
                JSONObject data = msg.optJSONObject("data");
                if (data == null) {
                    return;
                }
                String inner = data.optString("t", "");
                if ("lock".equals(inner) && hostId != null && state.id == hostId) {
                    locked = true;
                } else if ("unlock".equals(inner) && hostId != null && state.id == hostId) {
                    locked = false;
                }
                JSONObject out = new JSONObject();
                try {
                    out.put("type", "relay");
                    out.put("from", state.id);
                    out.put("data", data);
                } catch (JSONException ignored) {
                    return;
                }
                broadcastNow(out.toString(), conn);
            }
        }

        @Override
        public void onError(WebSocket conn, Exception ex) {
            if (conn == null) {
                Log.e(TAG, "Relay error", ex);
            }
        }

        /* ---------------------------------- helpers ---------------------------------- */

        private JSONArray peersArray() {
            List<ClientState> list = new ArrayList<>();
            for (ClientState state : clients.values()) {
                if (state.hello) {
                    list.add(state);
                }
            }
            Collections.sort(list, (a, b) -> a.id - b.id);
            JSONArray array = new JSONArray();
            for (ClientState state : list) {
                JSONObject peer = new JSONObject();
                try {
                    peer.put("id", state.id);
                    peer.put("name", state.name);
                } catch (JSONException ignored) {
                    // cannot happen for primitive values
                }
                array.put(peer);
            }
            return array;
        }

        private String makePeers() {
            JSONObject out = new JSONObject();
            try {
                out.put("type", "peers");
                out.put("peers", peersArray());
                out.put("hostId", hostId == null ? JSONObject.NULL : hostId);
            } catch (JSONException ignored) {
                // cannot happen for these literal keys
            }
            return out.toString();
        }

        private String makeHostLeft() {
            JSONObject out = new JSONObject();
            try {
                out.put("type", "host-left");
            } catch (JSONException ignored) {
                // cannot happen
            }
            return out.toString();
        }

        private void broadcastNow(String text, WebSocket except) {
            for (Map.Entry<WebSocket, ClientState> entry : clients.entrySet()) {
                WebSocket socket = entry.getKey();
                if (socket == except || !entry.getValue().hello) {
                    continue;
                }
                safeSend(socket, text);
            }
        }

        private void safeSend(WebSocket socket, String text) {
            try {
                if (socket != null && socket.isOpen()) {
                    socket.send(text);
                }
            } catch (Exception e) {
                Log.w(TAG, "Send failed", e);
            }
        }

        /**
         * Refuse a connection after giving the denial frame time to flush.
         * The JS client waits for `welcome`, so closing immediately would hide
         * the reason ("locked" / "full") from the lobby UI.
         */
        private void denyAndClose(final WebSocket socket, String reason) {
            final String payload = "{\"type\":\"denied\",\"reason\":\"" + reason + "\"}";
            safeSend(socket, payload);
            main.postDelayed(() -> {
                try {
                    socket.close(1000, reason);
                } catch (Exception ignored) {
                    // already closing
                }
            }, 160);
        }

        private static String cleanName(String raw) {
            if (raw == null) {
                return "OPERATOR";
            }
            String name = raw.replaceAll("[^\\w \\-.]", "").trim();
            if (name.length() > 16) {
                name = name.substring(0, 16);
            }
            return name.isEmpty() ? "OPERATOR" : name;
        }
    }
}
