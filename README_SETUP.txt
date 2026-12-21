TDM Arena 4v4 - HD Pixel-Art & Multiplayer Bundle
================================================

Contents:
- www/index.html (HD Pixel-Art 1.15 ratio, 64x64 NearestFilter textures, throwable wall bounces,
  auto-pickup ammo/nades capped to initial limits, 4s out-of-combat auto-heal, PUBG-style
  per-slot scope selector, scorch decals, flickering Molotov flames, expanding Smoke, rimLight,
  and all local multiplayer fixes reconciled).
- www/maps/
    manifest.json, warehouse.json, cyberlab.json, dockyard.json, canyon.json
- capacitor.config.json (androidScheme: http, cleartext: true, allowMixedContent: true)
- android/app/src/main/AndroidManifest.xml (cleaned, duplicate INTERNET removed)

How to use:
1. Extract this ZIP into your project root / GitHub repo.
2. Keep your existing MainActivity.java and single HotspotBridge.java inside:
   android/app/src/main/java/com/tdmarena/game/
3. Run `npx cap sync android` and rebuild the APK (or let GitHub Actions build it).
4. Uninstall any old APK on both phones before installing the new one.
