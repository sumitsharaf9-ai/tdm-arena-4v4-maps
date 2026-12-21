TDM Arena 4v4 - HD Pixel-Art, Mini-Militia Hotspot & PUBG Gyro Edition
========================================================================

Contents:
- www/index.html
  * Offline local Three.js loader + 4 rebuilt multi-tier pixel-art maps
  * Mini-Militia hotspot lobby (30Hz state + dead-reckoning interpolation, Host-authoritative bots & loot, PING/PONG RTT display, Leave Room, Rematch sync)
  * PUBG-style gyroscope (Native 200Hz AndroidGyro bridge + orientation-aware WebView devicemotion fallback, Hip/ADS/2x-6x scaling, Invert X/Y, Calibrate)
  * Smooth crouch height interpolation, phase-continuous stride + shoulder arm swing, exponential camera wall-avoidance & ADS FOV transitions, and object-pooled tracers/sparks/shells/blasts
- www/three.min.js (Three.js 0.160.0 bundled for 100% offline hotspot APK builds)
- www/maps/
    manifest.json, warehouse.json, cyberlab.json, dockyard.json, canyon.json
- android/app/src/main/java/com/tdmarena/game/
    HotspotBridge.java (zero-dependency RFC 6455 TCP_NODELAY WebSocket relay + UDP LAN/Hotspot auto-discovery + MulticastLock)
    GyroBridge.java (hardware SensorManager TYPE_GYROSCOPE 200Hz accumulator mapped to Display rotation)
    MainActivity.java (registers AndroidHotspot & AndroidGyro WebView interfaces + pause/resume lifecycle)
- android/app/src/main/AndroidManifest.xml (clean permissions + cleartext LAN WebSocket support)
- capacitor.config.json (androidScheme: http, cleartext: true, allowMixedContent: true)

How to use with Capacitor Android:
1. Copy `www/`, `capacitor.config.json`, and `android/` files into your Capacitor project root (or pull directly from GitHub).
2. Run `npx cap sync android` and build your APK (`./gradlew assembleDebug` or GitHub Actions).
3. If keeping a custom `MainActivity.java`, register both interfaces after `super.onCreate(savedInstanceState)`:
     `webView.addJavascriptInterface(new HotspotBridge(this, webView), "AndroidHotspot");`
     `webView.addJavascriptInterface(new GyroBridge(this), "AndroidGyro");`
4. Uninstall any previous APK version on phones before installing the new build.
