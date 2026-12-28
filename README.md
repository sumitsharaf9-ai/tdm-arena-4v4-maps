# Strikeline Arena

An original 4v4 **team-deathmatch arena shooter** for Android (and the browser), built with React, Three.js and Capacitor.
It is inspired by the *genre* of mobile arena / TDM modes — it is its own game, with its own maps, weapons, characters, art and sounds.

## Features

- **Team Deathmatch** – 2–5 per side, first to 20/40/60 kills or highest score when time runs out, 3 s respawns with a spawn shield, kill feed, streak banners, scoreboard, minimap that shows teammates and enemies who fire.
- **8 weapons + frag grenades** – carbine, SMG, shotgun, sniper (4× scope), marksman rifle, LMG, 2 sidearms. Change loadout in the menu or while waiting to respawn.
- **2 maps** – *Dockyard* (containers, 2-level warehouse, sniper towers) and *Sandstone* (compact ruins with roof decks).
- **Touch controls** – floating joystick, drag-to-look, two fire buttons, scope, jump, crouch, reload, weapon swap, grenade. Button size/opacity adjustable.
- **Gyroscope aiming** – Off / Scope only / Always, separate hip and scoped sensitivity, invert switches, live sensor test in Settings.
- **Bots** with path-finding, reaction time, strafing and 3 skill levels.
- **Local multiplayer (no server, no internet)** – up to 8 humans, empty slots filled with bots. Peer-to-peer over the same Wi‑Fi or one phone's hotspot (WebRTC data channels). The only "handshake" is a one-time QR / code exchange.
- **Built to stay cool** – render-resolution presets (Battery → Ultra), 30/60/90 FPS cap, adaptive resolution that backs off when the phone struggles, one merged draw call for the whole map, pooled effects, no shadows, no post-processing, tiny network packets (20 Hz).

## Get the APK (GitHub Actions – no Android Studio needed)

1. Create a new GitHub repository and push this whole folder to it (`main` branch).
2. Open the repo → **Actions** tab → **Build Android APK**. It runs automatically on every push (or press **Run workflow**).
3. When it turns green, open the run and download **StrikelineArena-apk** from *Artifacts*. Unzip → `StrikelineArena.apk`.
4. Copy the APK to your phone and install it (allow "Install unknown apps" when asked).
5. Optional: push a tag such as `v1.0.0` and the APK is also attached to a GitHub Release, so you can download it straight from the phone.

The APK is a debug-signed build, which is fine for personal installs and testing.

### Build locally (optional)

```bash
npm install
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug      # needs JDK 17 + Android SDK
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

## Playing local multiplayer

1. All phones on the same Wi‑Fi (or connect them to one phone's hotspot).
2. **Host** phone: Main menu → **Host** → **Add player**. A QR code appears.
3. **Friend's** phone: **Join** → **Scan host QR**. A reply QR appears.
4. Host: **Scan reply QR**. The friend shows up in the lobby (tap a name to swap teams).
5. Repeat *Add player* for more friends, choose map / rules, press **Start match**.

Allow the **camera** permission when asked – it is used to scan QR codes and lets the phone expose its local network address to WebRTC. If scanning is not possible, use the code text boxes (copy / paste the codes any way you like).

If a player leaves mid-match a bot takes over their character.

## Settings worth knowing

| Goal | Setting |
| --- | --- |
| Coolest phone | Graphics **Battery**, FPS cap **30**, Adaptive resolution **on** |
| Smoothest play | Graphics **High**, FPS cap **60/90** |
| Gyro feels backwards | Settings → Gyroscope → invert horizontal / vertical |
| Gyro too fast/slow | Adjust *Gyro sensitivity (hip)* and *(scoped)* |

## Development

```bash
npm install
npm run dev      # browser preview – WASD + mouse (click canvas), Space jump, C crouch, R reload, G grenade, Q swap, Tab scoreboard
npm run build    # single-file production build in dist/
```

Project layout: `src/game` (engine, bots, world/collision/nav, networking, audio, input), `src/ui` (menus, HUD, touch controls), `android/` (Capacitor project), `.github/workflows/build-apk.yml` (APK pipeline).
