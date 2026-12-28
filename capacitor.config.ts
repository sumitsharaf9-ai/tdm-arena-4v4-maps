import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Arena Zero Android shell.
 *
 * - webDir points at the single-file Vite bundle (all JS/CSS/fonts/artwork inlined).
 * - androidScheme "http" + cleartext lets the WebView open ws:// sockets to the
 *   embedded LAN relay on 127.0.0.1 and to the host phone on the local network.
 */
const config: CapacitorConfig = {
  appId: "com.arenazero.game",
  appName: "Arena Zero",
  webDir: "dist",
  backgroundColor: "#05090b",
  server: {
    androidScheme: "http",
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    backgroundColor: "#05090b",
  },
};

export default config;
