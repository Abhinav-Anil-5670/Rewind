# Developing Rewind

[Rewind](../README.md) · [Contribution guidelines](../CONTRIBUTING.md) · [Architecture](#architecture) · [Release automation](#android-release-automation)

## Run locally

Use Node.js 24 and npm. The [version file](../.nvmrc) pins the development runtime. Skip the two `nvm` commands if you already have that version.

```sh
git clone https://github.com/Abhinav-Anil-5670/Rewind.git
cd Rewind
nvm install
nvm use
npm ci
npm start -- --lan
```

For a foreground preview, open the QR code with an Expo Go client compatible with SDK 58 on the same network. For an emulator, start an Android virtual device and press **a** in the Expo terminal. Bring a short, unprotected test track. The app ships without music. The six instrumental tracks under `docs/assets/demo/audio/` are only for the website.

Expo Go has separate storage and lacks the local native modules. Use an installed build for full folder access, native wheel sounds, lock-screen integration, background playback and sleep timers. In Expo Go a JavaScript deadline handles timed pauses. End-of-song mode temporarily gives the decoder only the current item while preserving the logical queue.

### Build on a device

For Android, configure Android Studio, SDK Platform 37, Build Tools 37.0.0, platform-tools, NDK 27.1.12297006 and JDK 17. Set the Android SDK environment and start an emulator or connect an authorized USB-debugging device.

```sh
adb devices -l
npx expo run:android --device
```

Use a separate emulator or test phone if you already have the signed GitHub release. Local signing keys can differ. For iOS, use macOS, Xcode, CocoaPods and a signing team for a physical device, then run `npx expo run:ios --device`. The Expo CLI generates native projects on first run. Rebuild after changing a native module. Local development needs no access to the release owner’s Expo account.

### Optional online lyrics

Leave the environment unset for offline testing. To enable lookup, copy [the example](../.env.example) to `.env.local`, set `EXPO_PUBLIC_LRCLIB_PROJECT_URL` to your public HTTPS project page and restart with `npm start -- --clear`. This URL identifies the client and is embedded in the app. Never put credentials there.

### Checks

```sh
npm run lint
npm test
npm run check:deps
npm run doctor
npx expo export --platform android
```

The [tests](../tests) use synthetic tracks and controlled playback and network events. An Android JavaScript export checks bundling. Test native audio focus, background transitions, headset controls and timer expiry on an installed build.

## Architecture

The React Native display and wheel share a JavaScript navigation reducer. React context supplies the library session. Components subscribe to transport or playhead changes with `useSyncExternalStore`.

```mermaid
flowchart TD
    Wheel[Wheel and touch] --> UI[React Native screens]
    UI --> Library[Library and scanner]
    Library --> Files[System picker and local files]
    Library --> DB[(SQLite)]
    UI --> Engine[Playback engine]
    Engine --> Audio[Expo Audio playlist]
    Timer[Native sleep timer] --> Audio
    Engine --> History[Listening sessions]
    History --> DB
    UI --> Lyrics[Timed lyrics]
    Lyrics --> DB
    Lyrics -->|Optional lookup| LRCLIB
    Lyrics -->|Seek| Engine
```

| Area | Responsibility |
| --- | --- |
| [Interface](../src/screens) and [components](../src/components) | A safe-area-aware enclosure contains the display and wheel. Reanimated drives screen transitions and Cover Flow. |
| [Gestures](../src/gestures/wheel.js) and [navigation](../src/navigation/menu.js) | Gesture Handler supplies coordinates. The wheel normalizes angular deltas across ±π, rejects hub crossings and accumulates 18° steps. An ID-based navigation stack restores selection. |
| [Library](../src/library) and [native folder module](../modules/rewind-folder) | System pickers, recursive discovery, file ownership, hashing, tag parsing and artwork storage. |
| [SQLite](../src/db) and [shared state](../src/store) | Versioned migrations, foreign keys and serialized transactions protect ordered memberships, edits, source links, settings, playback snapshots and listening totals. |
| [Playback](../src/audio) | One Expo Audio playlist owns playback. Separate transport and playhead subscriptions keep browsing screens independent of clock ticks. |
| [Lyrics](../src/lyrics) | Timestamp parsing, cue selection, cache validation and optional online lookup. |

### From a folder to an album

Android uses the Storage Access Framework. Eligible local documents play in place. Other providers may require private copies. On iOS, the native module uses a directory picker, security-scoped bookmarks and coordinated reads to make durable copies. Manually imported files remain independent of folder changes.

Scans run after selection, on startup, on foreground return and on request. Unchanged size and modification time avoid unnecessary reads. SHA-256 identifies new or changed files, so renaming a file preserves its identity while different encodings remain distinct. Only a complete, trusted scan can establish absence. Unavailable songs retain collection links. Rewind never deletes the external original.

Albums group by normalized album title and album artist, falling back to the track artist. Bounded readers extract embedded covers from MP3 ID3v2.2 PIC and v2.3/v2.4 APIC, FLAC PICTURE and Vorbis comment artwork, and iTunes-style M4A/MP4 cover atoms.

Rewind checks image bytes for JPEG, PNG and simple static WebP, prefers front covers and shares identical images by digest. Device decoding support varies. **Settings → Rescan Metadata** can recover missing or corrupt covers without reimporting songs. Track IDs, playlist memberships, Favorites, history and manual edits stay intact. Genre remains editable as metadata.

### Playback, history and lyrics

The [playback engine](../src/audio/engine.js) owns the native playlist. Its checkpoint restores track identity, order, position, shuffle, repeat, volume and listening session. Android uses a Media3 playback service. The [native modules](../modules/rewind-folder) use Kotlin for Android folder access, SoundPool clicks and ExoPlayer timer controls, and Swift for iOS folder access and AVQueuePlayer timers.

[History](../src/audio/history.js) records a confirmed playback start independently of qualification. The [listening meter](../src/audio/listening.js) compares forward movement with elapsed time. A session can qualify once, at half of a known duration. The [SQLite repository](../src/db/history.js) guards writes with the session key and maintains separate recent and play-count timestamps. A running queue keeps its original snapshot when rankings change.

The [lyrics service](../src/lyrics/service.js) checks a matching local cache, tries LRCLIB when enabled and connected, then falls back to embedded synchronized cues. Per-track timing adjustments are separate for each source. [Cue selection](../src/lyrics/timing.js) follows the playhead and reverses the offset when seeking.

## Press Play · Android v1.4.0

**Games → Snake** is the only game. Center starts, pauses or resumes play. During play the four wheel buttons steer. Hold MENU to pause. With a track loaded, use Pause Music or Resume Music in the pause menu. **Settings → Games** adjusts feedback separately from the wheel.

The [game engine](../src/games/snake.js) and [round controller](../src/games/round.js) save six local records and one unfinished round in the existing SQLite state table (schema 8). Interrupted games return paused. The latest moves since the last checkpoint may be lost on abrupt termination.

[GameSounds.kt](../modules/rewind-folder/android/src/main/java/app/rewind/folder/GameSounds.kt) synthesizes original start, apple and loss sounds plus level, record and victory accents as 22,050 Hz mono PCM pitch sweeps. Each apple has one 72 ms blip and one optional light haptic request. Milestone accents share the same sample. Android SoundPool loads temporary WAVs, then the generator removes them. No sampled music, extra player, service, permission or third-party dependency is required. Game sound is unavailable on iOS and Expo Go.

### Local build receipts

The v1.4.0 local build exported a signed APK, then stalled deleting its external workspace. The wrapper was still waiting for EAS to exit and could not write its receipt. For future local builds, set `EAS_LOCAL_BUILD_SKIP_CLEANUP=1` and use a fresh, private workspace. Record the exact source revision and build configuration. Verify the APK signature and signer, package, version, increasing version code, permissions and SHA-256 against the build record. Save the receipt before separately cleaning up only that build’s workspace. Keep signing material and receipts out of Git.

### Signed Android phone checklist

Record the commit, phone, Android version and any failures before promotion. The original intermittent Next issue on the phone has no confirmed cause. Missing files and delayed native status events are two separately reproduced failure modes. Keep personal screenshots and logs private.

- [ ] **Before installing**, record folder access, library counts, playlists, favorites, listening history, settings and each widget's configuration. Keep a backup of the original music. Use the signed preview from the tested commit, never a local debug-signed build.
- [ ] Verify the saved SHA-256 checksum before transferring the APK. Compare `apksigner verify --print-certs` and `aapt dump badging` for the installed APK and candidate. Require matching certificates, `app.rewind.player`, version 1.4.0 and a higher version code (the signed refined Snake test uses 14). To copy the installed base APK for comparison, locate it with `adb shell pm path app.rewind.player` and use `adb pull` with the returned base.apk path, omitting the `package:` prefix.
- [ ] Install only as an **in-place update**. Stop on any mismatch or request to remove Rewind. Never uninstall, clear data or force a downgrade. Recheck the recorded state, nested folder scan, metadata, art, lyrics, Recently Played, Most Played, shuffle and repeat.
- [ ] Start a different middle song in All Songs. Check the active queue. Repeat Next and Previous from Now Playing and the list, including rapid presses, while playing and paused. Check the start-of-queue Previous restart and the last song with Repeat Off.
- [ ] Start a playlist with a different order. Browse All Songs and reopen the same track. Confirm no restart or queue replacement. Selecting a different song should switch queues. Without explicit preferences, expect Repeat All for playlists and Off for All Songs. Test explicit shuffle and repeat modes and natural completion.
- [ ] With disposable copies only, temporarily move the next file outside its folder before a rescan. Skip past it, restore it and go back. Confirm paused state is preserved. Never move personal originals for this test.
- [ ] Compare the app clock with the Android media-session timeline after a paused skip. The system can temporarily retain an old position. Check the selected title and actual resume point separately. Repeat with notification and Bluetooth transport, near a song boundary and after locking and unlocking. If a skip fails, record the queue index, playback state, mode and file availability.
- [ ] Try Silver, Midnight and Retro. Play Easy, Normal and Hard in Classic and Wrap. Check wall, self-hit, fruit, score and game-over behavior.
- [ ] Tap MENU for up, Next for right, Play/Pause for down and Previous for left. Slide across quadrants without lifting. Hover near diagonals and check for jitter, repeated commands or accidental reversals. Queue two rapid turns. Try swipes, wheel-only play, holding MENU and normal wheel behavior after exit.
- [ ] Compare Smooth (default) and Classic Grid under Games → Snake → Movement Style. Test corners, growth and Wrap seams. Check that reduced motion temporarily uses grid steps without changing the saved preference.
- [ ] Resume a saved round from the first test build and verify the six records. Pause, restart, exit, reopen and lock the screen. Check that returning restores a paused game without catch-up.
- [ ] Collect an apple with sound and vibration both enabled, each enabled alone and both disabled. Expect one blip and one light pulse when enabled. Check start, level, record, game-over and victory cues. Vary game volume independently of music and wheel clicks.
- [ ] Pause and resume music from the pause menu. Check position, queue, automatic advancement, interruptions, wired headphones, Bluetooth, external controls and sleep timer expiry during play. Watch for input lag, stutter, heat and battery drain in extended Hard sessions.
- [ ] Use Mini Player, Classic Now Playing, Pocket iPod and Recently Played during gameplay. Verify transport, shortcuts, saved themes and display options. Check responsiveness, battery consumption and heat during an extended session.

## Android widgets and release checks

[Launcher setup](widgets.md) · [Changelog and phone acceptance](release-1.3.0.md) · [Licensing](../LICENSING.md)

The native providers in `modules/rewind-folder/android` observe the existing Expo Audio player through Media3. The JS bridge in `src/widgets` publishes playback and recent rows. SQLite owns history. Widget actions use explicit intents and instance tokens. The native editor stores per-ID display options. Rebuild Android after native changes.

With JDK 17, Gradle 9.4.1 wrapper cache, SDK Platform 35 and Build Tools 37.0.0, run `bash tests/android/run-widget-checks.sh emulator-5554` against a disposable emulator. Set `ANDROID_HOME`, point `ANDROID_DEBUG_KEYSTORE` at an existing absolute debug key path and supply its password in `ANDROID_DEBUG_STORE_PASSWORD`. Never use production credentials.

Run `npm audit --omit=dev` separately from the full audit. The latter reports [parse5 denial of service](https://github.com/advisories/GHSA-wp8c-jm64-5g84) through jsdom, its types and Jest’s jsdom environment. The locked 7.3.0 is the latest compatible 7.x. Fixed 8.1.1 lies outside the consumers’ ranges. Avoid untrusted HTML in tests and update when supported. npm does not scan Maven or bundled native libraries.

### Fingerprint tooling

The initial production audit reported three moderate entries for one [minimatch pattern compilation advisory](https://github.com/advisories/GHSA-p9q2-3w37-w9wr). Expo 58.1.5 brings in @expo/fingerprint 0.22.0, whose existing override selected minimatch 11.0.13. The override now pins 11.0.25, keeping SDK 58. Fingerprinting runs during development and builds. Neither fingerprint nor minimatch appeared in the Android Hermes bundle or source map. Recheck with `npm audit --omit=dev` after lockfile changes. This result excludes development-only packages.

## Distribution notices

Before distributing an APK, inventory the JavaScript modules in the release bundle and the resolved Android runtime dependencies, including packaged native libraries and their upstream components. The npm lockfile also contains build tools and platform variants that may never reach the device.

- Collect the exact copyright, license and required attribution files from the versions shipped. Preserve existing notices and check any source availability or modification requirements. The root MIT license covers Rewind software and cannot replace these notices.
- Compare the inventory with the signed APK and accompanying release materials. Verify that recipients who follow the direct download link can obtain the required notices. Document gaps before promoting a binary.
- Review permissions in the final manifest against the features in use. Expo templates and Android libraries can add declarations beyond those listed in `app.json`.

## Android release automation

The [Android release workflow](../.github/workflows/android-release.yml) skips pushes to `main` that change only Markdown, `docs/`, issue or pull request templates, or the root `LICENSE`. Any other changed file, including the workflow itself, triggers a run. To run manually, choose **Actions → Android release → Run workflow** and select `main`.

Only this repository’s main branch can build and publish. Pull requests do not trigger it. One run proceeds at a time. When several pushes arrive, the newest pending run replaces the previous pending run.

1. A read-only job installs Node from `.nvmrc`, runs `npm ci`, then runs ESLint and Jest. A failure stops the workflow before Expo authentication.
2. The runner links the checkout to the existing EAS project and waits for the [preview profile](../eas.json) to produce a standalone APK. EAS manages the increasing Android versionCode separately from the visible app version. The pinned CLI’s Android key creation fallback is disabled on the runner. Recheck that guard before upgrading the CLI.
3. The job checks the build status and source commit, downloads the APK, verifies its ZIP integrity, signature, package and version, then computes SHA-256.
4. A separate job verifies the checksum and uses its temporary GitHub token with `contents: write` to publish the APK, checksum and matching `Rewind-NOTICES.txt` generated by `node tools/export-attributions.cjs`. Each pre-release points to the tested commit, includes generated notes and uses a tag like `android-<run-id>-<attempt>-<short-sha>`. Automated releases never claim the **Latest** label.

### Maintainer configuration

Under **Settings → Secrets and variables → Actions**, configure the following.

| Type | Name | Purpose |
| --- | --- | --- |
| Secret | `EXPO_TOKEN` | Developer access to the existing Expo owner account, available only during linking and building |
| Variable | `EAS_PROJECT_ID` | UUID of the existing Rewind project |

Keep the existing default Android keystore for `app.rewind.player` in EAS Credentials. Keep `EXPO_PUBLIC_LRCLIB_PROJECT_URL` in the EAS preview environment. Keep project linkage and signing material out of Git. Restrict writes to `main` and review workflow changes before merging.
