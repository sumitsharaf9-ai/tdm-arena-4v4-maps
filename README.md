# Arena Zero

**A fast, offline-first 3D tactical arena shooter for phones and the web — team deathmatch with bot squads, gyroscope aim, split-screen duels and real LAN parties. Packaged as an Android app with a GitHub Actions workflow that builds the APK for you.**

<p>
  <img alt="Android 6.0+" src="https://img.shields.io/badge/Android-6.0%2B-3fe0d0?style=flat-square" />
  <img alt="Offline" src="https://img.shields.io/badge/offline-playable-ff6a1f?style=flat-square" />
  <img alt="LAN 2-8 players" src="https://img.shields.io/badge/LAN-2--8%20players-d7ff3f?style=flat-square" />
  <img alt="License MIT" src="https://img.shields.io/badge/license-MIT-white?style=flat-square" />
</p>

> **Note on the APK:** a compiled `.apk` is not stored in this repository — it is generated from these sources by the included workflow. Push the project to GitHub and download `arena-zero-debug.apk` from the Actions run (details under [Build the APK](#build-the-apk)). Nothing else is required: no signing keys, no paid services, no secrets.

---

## What is in the game

| | |
|---|---|
| **Team Deathmatch (4 v 4)** | You + 3 bot allies (AZURE) against 4 bot enemies (EMBER) on *Foundry 09*, a walled arena-yard. First squad to the kill limit wins, or the leader when the clock hits zero. Three bot difficulties, 20/30/40 kill limits, 3:00/5:00/8:00 rounds. |
| **Split-screen Duel (1 v 1)** | Two operators share one device in a vertical split. Each half is a full first-person view with its own movement stick, aim-drag surface, FIRE, ADS, jump, reload and swap. Real simultaneous multi-touch, zero network, zero latency. |
| **LAN Party (2–8 players)** | The classic local multiplayer mode. The host phone runs a private relay; friends on the same Wi-Fi or hotspot join with an address. Teams are auto-balanced by join order (AZURE / EMBER), no bots fill the room, 15/25/40 kills, 3:00/5:00/8:00. |
| **Gyroscope aim** | Relative rotation-rate aiming (no magnetic drift, no jump, works in either landscape direction) with its own sensitivity slider, pitch invert and a recentre button. Runs alongside touch drag, a mouse or arrow-key aim. |
| **Arsenal** | Four primaries — **VK-7 Vulcan** (AR), **Ripper SMG**, **Longbow DMR** (semi-auto, scope), **Breaker 12** (shotgun) — plus the always-equipped **P9 sidearm**. Distinct damage, fire rate, bloom, recoil, falloff, zoom and movement stats. |
| **Arena-shooter feel** | Hit-scan bullets with range falloff, headshot multipliers, recoil that kicks and settles, crosshair bloom, ADS zoom, spawn shields, 2.35 s redeploys, killstreak medals (double / triple / arena overdrive), hit markers, kill feed, hold-Tab scoreboard, minimap, end-of-match report. |
| **Thermals first** | Merged low-poly geometry, baked shadows and lighting, no post-processing, no real-time lights, adaptive resolution, 30/45/60 FPS caps, complete pause when the menu is open. Details under [Performance](#performance--thermals). |

The arena-TDM loop is designed as a close homage to the squad team-deathmatch formula (kill limits, respawns, headshots, falloff, medals), recreated from scratch with original code, art, names and audio. No assets, code, trademarks or affiliations from any commercial game are used.

---

## Quick start (web)

```bash
npm install
npm run dev        # instant dev server with hot reload
npm run build      # single-file production bundle in dist/index.html
npm run preview    # serve the production bundle locally
```

`npm run build` inlines **all** JS, CSS, fonts and artwork into one HTML file (~2 MB, ~1 MB gzipped), so the game works from `file://`-style hosting, a USB stick or a WebView without a network.

### Play it on a phone on your Wi-Fi

```bash
npm run build
npm run lan        # serves dist/ and the LAN relay on http://<your-ip>:8787
```

Open the printed `http://<your-ip>:8787` address on every phone on the same Wi-Fi/hotspot. This is also the relay used by web-build LAN parties (see [Local multiplayer](#local-multiplayer)).

---

## Controls

### Touch (auto-detected, or force in Settings → Touch controls)

| Action | Control |
|---|---|
| Move | Left joystick. Push fully forward to auto-sprint |
| Aim | Drag anywhere on the open arena with the other thumb (ignored over buttons) |
| Gyro fine-aim | Tilt the phone (when gyroscope is enabled) |
| Fire | Hold **FIRE** for automatic weapons, tap for semi-autos |
| Aim down sights | Tap **ADS** to toggle zoom (the DMR opens a scope overlay) |
| Jump / Reload / Swap | Round buttons on the right; SWAP toggles primary ↔ P9 and cancels a reload |
| Menu / Pause | Round ❙❙ button, top right |

### Desktop (mouse + keyboard)

Click the arena once to capture the mouse. `Esc` releases it and opens the menu.

`W A S D` move · `Shift` sprint · `Space` jump · `LMB` fire · `RMB` hold to aim · `R` reload · `Q` swap primary/sidearm · `Tab` hold for scoreboard · `Esc` match menu.

### Split-screen on desktop (fallback)

| | Player 1 (left half) | Player 2 (right half) |
|---|---|---|
| Move | `W A S D` | `I J K L` |
| Aim | Mouse (click arena to lock) | Arrow keys |
| Fire | `LMB` | `Enter` |
| Jump | `Space` | `Right Shift` |
| Reload / Swap | `R` / `Q` | `/` / `.` |

The full reference is also inside the game under **Field Manual**.

---

## Local multiplayer

### A. Split-screen duel (one device)

1. Home → **Split-screen Duel** → pick both loadouts, kill limit and round time → **Start duel**.
2. Hold the phone/tablet in landscape between two players. The left half is Player 1 (AZURE), the right half is Player 2 (EMBER). Both halves are live at the same time.
3. Touch controls appear in each half (inset from the centre seam so thumbs do not collide). On desktop use the keyboard layout above.

Rendering is capped at 45 FPS and starts at 82 % internal resolution in this mode, with automatic adaptation afterwards. Gyro is disabled in split-screen by design — one sensor cannot serve two views.

### B. LAN party (2–8 devices)

**On the Android APK (no computer needed):**

1. Put all phones on the same Wi-Fi, or turn on the host phone's hotspot and connect the others to it.
2. Host: **Local multiplayer → Start relay & host**. The app starts a WebSocket relay inside itself (`LanServerPlugin`, port 8787) and shows the share address, e.g. `192.168.43.1:8787`.
3. Guests: **Local multiplayer → Join a room**, enter the host's address (port 8787 is assumed if omitted), then **Join room**.
4. Everyone appears in the squad list. Host sets kill limit and round time (synced live to all guests) and presses **Launch match** when at least two operators are in. All devices start together.

**On the web build (one relay device):**

1. On any computer on the same network (or one phone using Termux): `npm run build && npm run lan`. It prints `http://<ip>:8787`.
2. Open that address on every device. The first device to press **Host a room** becomes host; the relay address to type on the others is `ws://<ip>:8787` (pre-filled when the page is served from the relay).
3. Note: browsers block `ws://` from HTTPS pages, so use the plain `http://<ip>:8787` address printed by the relay, or use the APK. Device-motion (gyro) also needs a secure context, which `http://localhost` and the APK's localhost WebView provide.

**How the netcode works**

- One relay (`server/lan-server.mjs` for web, `LanServerPlugin.java` for Android) speaks an identical JSON protocol: `hello → welcome/denied`, `peers`, `relay`, `host-left`. It only assigns ids, tracks the room host and rebroadcasts payloads.
- Clients send their state at 20 Hz; remote operators are interpolated with up to 160 ms of extrapolated lag compensation for hit tests.
- The shooter validates its own hit-scan against replicated positions and sends `hit` with damage; the **victim is authoritative over its own death**, repairs its health from the hit, broadcasts `kill`, and respawns locally. This is simple, low-traffic and cheat-resistant enough for private play; it removes any need for a central authority simulation.
- The room locks when the host launches; late joiners are refused with a clear reason. If the host disconnects, the next operator is promoted automatically and the relay keeps routing.
- No bots are simulated in LAN matches, which keeps the CPU mostly on rendering.

**Troubleshooting**

| Symptom | Fix |
|---|---|
| “No answer from …” | Both devices must be on the same Wi-Fi/hotspot. Confirm the host has the room open and the address matches exactly. Disable VPN/private DNS for the session. |
| Host shows “No Wi-Fi or hotspot address” | Connect Wi-Fi or enable the hotspot first, then close and restart the relay. |
| Browser refuses `ws://` | The page is HTTPS. Use `http://<ip>:8787` from `npm run lan`, or use the APK. |
| “Room is locked” | A match is in progress / launching. Wait for it to end, or restart the relay. |
| Gyro does nothing | See [Gyroscope](#gyroscope) below. |

---

## Gyroscope

- **Where:** Settings → *Gyroscope aim* (works from the home screen or the pause menu). Independent *Gyro sensitivity*, *Invert gyro pitch* and *Recentre gyro*.
- **How:** `rotationRate` (device X/Y axes) is integrated into relative yaw/pitch deltas every frame. Because it is relative, it never drifts to magnetic north and never jumps at session start. The current screen rotation decides which axis is "up", so tilt-to-aim stays intuitive in the landscape orientation the app locks to.
- **With touch:** gyro is added on top of thumb drag. A good starting point is 1.2–1.6× sensitivity and 0.8–1.0× look sensitivity. In ADS the gyro contribution is scaled to 78 % for finer control.
- **Indicators:** the Settings panel shows *Active — sensor data streaming* when readings arrive; the HUD shows a **GYRO ACTIVE** chip under the minimap. In the pre-round countdown a banner appears if gyro is on but no sensor data has arrived yet.
- **Permissions:** Chrome on Android exposes motion events without a prompt in a secure context (the APK runs on `http://localhost`, which counts as secure). iOS-style browsers require a tap: the toggle itself requests access, so if permission was dismissed just tap the switch again. `http://<lan-ip>:8787` is **not** a secure context, so motion sensors may be unavailable on the plain web build — the APK has no such limitation.
- **Devices without a gyroscope** (many budget phones, most desktops) are detected: the toggle reports *Not available on this device* / *waiting for sensor data* and everything else continues to work.

---

## Build the APK

### Option 1 — GitHub Actions (recommended, no Android Studio needed)

This folder is already a git repository with one initial commit on `main`, so you can go straight to adding your remote and pushing:

```bash
git remote add origin https://github.com/<you>/arena-zero.git
git push -u origin main
```

If you copied the files into a fresh folder instead, initialise it first:

```bash
git init -b main
git add .
git commit -m "Arena Zero — offline TDM, gyro, split-screen, LAN"
git remote add origin https://github.com/<you>/arena-zero.git
git push -u origin main
```

`.github/workflows/android.yml` runs on every push to `main`/`master` (and on demand from the **Actions** tab → *Build Android APK* → *Run workflow*):

1. Node 20 + JDK 21 + Android SDK platform 35 / build-tools 35.0.0
2. `npm ci` → `npm run typecheck` → `npm run build` → `npx cap sync android`
3. `./gradlew assembleDebug` in `android/`
4. Uploads the artifact **`arena-zero-debug-apk`** containing `arena-zero-debug.apk`

Open the green run → **Artifacts** → download the zip → extract the APK → send it to each phone → allow *Install unknown apps* when your file manager asks. The debug build is signed with the runner's throwaway debug keystore, which is exactly right for private sideloading. (For a store release, add your own keystore and `assembleRelease`.)

Requirements for `npm ci`: commit `package-lock.json` together with `package.json` (both are in this repository).

### Option 2 — local machine

Prerequisites: Node 20+, JDK 21, Android SDK (platform 35, build-tools 35.0.0) with `ANDROID_HOME` set, or Android Studio (which supplies all of it).

```bash
npm install
npm run android:sync       # build web bundle + copy into the Capacitor Android project
npm run android:apk        # same, then ./gradlew assembleDebug
# APK at: android/app/build/outputs/apk/debug/app-debug.apk
```

On Windows run `gradlew.bat assembleDebug` inside `android/` if you prefer doing the Gradle step by hand.

### What makes the Android app special

| | |
|---|---|
| Shell | Capacitor 7 WebView, `com.arenazero.game`, minSdk 23 / targetSdk 35, **sensorLandscape** locked, edge-to-edge immersive, screen kept awake, dark launch theme, custom adaptive icon |
| Game bundle | Everything is inlined in `www/index.html` inside the APK (`android/app/src/main/assets/public/`) — the app works with no network at all |
| Native LAN relay | `android/app/src/main/java/com/arenazero/game/LanServerPlugin.java` — a WebSocket relay (Java-WebSocket 1.5.7) with the same protocol as the Node relay, plus `lanAddresses()` for the share address. Registered in `MainActivity` and driven from JS as `LanServer.start({port})` / `LanServer.stop()` |
| Permissions | `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE` — all normal permissions, no runtime prompt. No location, camera, microphone, storage or advertising id |
| Gyro | WebView `devicemotion` on `http://localhost` (a secure context), no native sensor plugin required; optional gyroscope/touchscreen/Wi-Fi hardware features declared `required="false"` |

> If you change `capacitor.config.ts` (`appId`, `appName`), re-run `npx cap sync android`. The Java package folder must match a new `appId` if you rename it.

---

## Performance & thermals

Arena Zero is built to stay smooth and cool on a phone, especially in LAN sessions.

| Technique | Effect |
|---|---|
| Whole static arena merged into **two** meshes (vertex-coloured lit + emissive unlit) | A few draw calls for the entire yard: floor, walls, containers, crates, barriers, bunkers, skyline, masts |
| Operators are **one merged mesh each**; sky is a single shader dome | Draw calls scale with player count, not with detail |
| Baked contact shadows, AO tinting and floor decals (no shadow maps, no render targets, no post-processing) | No extra scene passes, no shadow atlas memory |
| No real-time lights added during play; lights are two directional + one hemisphere | Constant shader cost |
| `MeshLambertMaterial` / `MeshBasicMaterial` only | Cheap fragment shaders |
| Adaptive resolution | Starts at a quality-dependent pixel ratio (capped by a pixel budget per quality and by device class), then lowers internal resolution in 8 % steps when rendered frames run late and raises it back after seven stable half-second windows |
| Frame-rate cap | Auto = 45 FPS on phones / 60 on desktop; 30, 45 or 60 selectable. Split-screen is capped at 45 |
| Rendering pauses when menus are open / the tab is hidden; audio is suspended | No GPU/CPU burn in the lobby, pause menu or app switcher |
| LAN: no bots, 20 Hz state, tiny payloads, no physics engine | Network adds a few KB/s; the CPU stays on rendering |
| Gyro: one passive listener, deltas consumed once per frame | Negligible cost, no drift correction loops |
| Audio fully synthesised (one noise buffer + short oscillators, one-shots only) | No streamed or decoded assets, near-zero memory |

**If the phone still gets warm:** Settings → *Quality: Low* and *FPS cap: 30*. That combination cuts GPU work roughly to a quarter of the High setting. Also lower screen brightness, remove heat-trapping cases, and prefer Wi-Fi over hotspot for long LAN sessions. Turning on *Show FPS & render scale* displays live FPS and the current internal resolution percentage.

Measured bundle size: **~2.0 MB production** (~1.05 MB gzipped), including two font weights, the variable Inter font and one hero image. All other visuals are procedural. The only generated bitmap is the menu hero; the in-match art is 3D geometry and canvas textures drawn at boot.

---

## Project structure

```
index.html, capacitor.config.ts, vite.config.ts, package.json
src/
  main.tsx, App.tsx            app shell: settings persistence, match lifecycle, LAN handoff
  index.css                    design system (Tailwind v4 theme + tactical UI classes)
  assets/hero.jpg              menu key art (generated for this project)
  game/
    types.ts                   settings, HUD/event/net types, defensive save/load
    config.ts                  weapon table, teams, bot difficulties, formatting
    map.ts                     Foundry 09 layout (rotationally symmetric), collision + LOS
    render.ts                  merged arena/avatar/gun geometry, sky shader, FX pools, textures
    engine.ts                  fixed-tick simulation, weapons, bots, LAN sync, adaptive resolution
    gyro.ts                    rotation-rate gyro controller (screen-angle aware)
    audio.ts                   fully synthesised WebAudio sound effects
    net.ts                     LanClient (WebSocket room client), native LanServer bridge
  ui/
    Home.tsx                   hero, mode cards, armory, setup modals, field manual, APK guide
    LanModal.tsx               LAN lobby: host/join, share address, roster, rules, launch
    GameScreen.tsx             HUD, crosshair/scope/hit markers, respawn, pause, report
    TouchControls.tsx          multi-touch joystick, look surfaces, fire/ADS/jump/reload/swap
    Minimap.tsx                canvas minimap
    SettingsPanel.tsx          operator, aim, gyro, performance, audio settings
    primitives.tsx             icons, modal, toggles, segmented controls, sliders, weapon art
server/
  lan-server.mjs               LAN relay + static web server (the web twin of LanServerPlugin)
android/                       Capacitor Android project (open in Android Studio or build via Gradle)
  app/src/main/java/com/arenazero/game/
    MainActivity.java          plugin registration, immersive landscape, keep-awake
    LanServerPlugin.java       native LAN relay (same protocol as server/lan-server.mjs)
.github/workflows/android.yml  builds and uploads the debug APK
```

### npm scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Production single-file bundle into `dist/` |
| `npm run preview` | Preview the production bundle |
| `npm run lan` | Relay + static server on port 8787 (`PORT=8788 npm run lan` to change) |
| `npm run typecheck` | `tsc --noEmit` (strict, unused locals/params checked) |
| `npm run android:sync` | Build + `cap sync android` |
| `npm run android:apk` | Build + sync + `./gradlew assembleDebug` |

---

## Settings reference

- **Operator:** callsign (HUD, kill feed, LAN roster).
- **Aim & controls:** look sensitivity 0.30–2.50×; invert Y (mouse/touch); aim assist (touch); auto sprint; touch controls Auto/Always/Off.
- **Gyroscope aim:** on/off with permission handling, status line, sensitivity 0.30–3.00×, invert pitch, recentre.
- **Performance & thermals:** graphics quality Auto/Low/Medium/High; FPS cap Auto/30/45/60; FPS + render-scale chip.
- **Audio & feedback:** game audio; vibration.
- **Team Deathmatch rules:** kill limit, round time, bot difficulty.

Settings persist to `localStorage` (key `arena-zero.settings.v1`), with defensive parsing so a partial or corrupted save can never break boot. Changes made from the pause menu apply live to the running match and are saved for the next session.

---

## Design notes & limitations

- **Scope:** one hand-built arena (*Foundry 09*), designed for fast 4v4 rounds with rotational symmetry so both squads get identical cover and sightlines. There is no campaign, shop, battle pass, progression system or touch-screen gyro calibration wizard — this is a focused arena shooter.
- **Bots:** perceive through line-of-sight against tall cover only, pick waypoints toward the enemy centroid, strafe while engaging, fire in bursts with a reaction delay, reload, and respawn on safe spawn points. They are tuned to feel like a squad and still be beatable on *Rookie*.
- **LAN is local-network only**, by design: no internet matchmaking, no accounts, no persistent servers. Each device needs its own copy.
- **LAN trust model:** clients are trusted (shooter validates hits, victim validates death). That is ideal for a private party on your own Wi-Fi and unsuitable for competitive online play.
- **Split-screen on small phones** is playable but cramped; it shines on tablets and phones ≥ 6.3". Rotate to landscape for the intended layout. If text or controls feel too small, that is the trade-off of two full views on one screen.
- **Web audio** starts after the first tap/click (browser autoplay rules); on Android the app audio mix continues to work while the screen is kept awake.
- **iOS** was not a target; the gyro permission code path is implemented so Safari can prompt when the toggle is tapped, but no iOS project is included.

---

## Verification performed

- **TypeScript:** strict type-check passes (`tsc --noEmit`, `noUnusedLocals`, `noUnusedParameters`).
- **Production build:** `npm run build` succeeds (single-file bundle ~2 MB).
- **Gameplay smoke tests (headless Chromium, software GL):** menu → TDM setup → deploy → countdown → live round; touch stick + FIRE consume ammo and auto-reload; pause menu opens; settings page renders. Split-screen runs two simultaneously live halves with two independent control sets at 900×420.
- **LAN relay (WebSocket clients against `server/lan-server.mjs`):** 10/10 checks — host assignment, roster broadcast, lock + rule relay, denial while locked, non-host lock ignored, state/hit forwarding, host-disconnect promotion, routing after promotion.
- **LAN through the real UI (two browser clients):** hosting, joining, 2/8 roster, rule sync to the guest (15 kills / 3:00), launch, and both clients entering the match with “LAN · 2 ONLINE” and the round countdown — zero console errors.
- **Native Java compiled:** `MainActivity.java` and `LanServerPlugin.java` were compiled with `javac` 21 against the real Android 35 SDK jar, Capacitor core 7.6.11, Java-WebSocket 1.5.7, SLF4J and the androidx jars (0 errors, class files produced). The Android resource XML files (manifest, styles, adaptive icon, colours) were parsed and validated.
- **Workflow YAML validated** with a YAML parser (job `apk`, 13 steps, triggers `push`/`pull_request`/`workflow_dispatch`).
- **Not run here:** the full Gradle build — AAPT resource linking, dexing and packaging into an APK were not executed in the authoring sandbox (no Android build tools there). The Android project, manifest, resources, Java sources and workflow are provided and wired; GitHub Actions runs the complete build. If you hit a Gradle error, send the failing task name and log line.

---

## License

MIT — do whatever you like with the code and art in this repository. See below.

```
MIT License

Copyright (c) 2026 Arena Zero contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Third-party packages keep their own licenses: `three` (MIT), `react`/`react-dom` (MIT), `ws` (MIT), `@capacitor/*` (MIT), `org.java-websocket:Java-WebSocket` (MIT), fonts under the SIL Open Font License (`Barlow Condensed`, `Inter`).
