<p align="center">
  <img src="assets/images/launcher.png" alt="Rewind's silver click wheel and amber rewind symbol" width="112">
</p>

# Rewind

**[Download Rewind for Android · v1.1.0](https://github.com/Abhinav-Anil-5670/Rewind/releases/tag/v1.1.0)** · [All releases and previews](https://github.com/Abhinav-Anil-5670/Rewind/releases)

[![Android release](https://github.com/Abhinav-Anil-5670/Rewind/actions/workflows/android-release.yml/badge.svg?branch=main)](https://github.com/Abhinav-Anil-5670/Rewind/actions/workflows/android-release.yml)

Rewind is an offline-first music player built around an iPod-inspired click wheel. Choose a folder of music you own, turn the wheel to browse your albums, and press the center to play. The library, covers, playlists and listening history stay on your device.

Built with **React Native, Expo and JavaScript**. No account, streaming subscription or server is required to listen.

## Install on Android

1. Open the stable download above and choose the **.apk** file under **Assets**.
2. Open the APK. If Android prompts you, allow installation from the browser or file manager you used. Tap **Install** and turn that permission off afterward.
3. Open Rewind and select a folder of your own music. The APK runs without Expo Go or a development server.

**v1.1.0 is the latest stable release.** Automated pre-releases are test builds. They share the stable app’s package and signing identity, so a preview can update your installed copy. Android may block downgrades. Use a separate device if you want to keep stable installed.

For previews, download both assets into one directory and run `sha256sum -c Rewind.apk.sha256` (macOS users can run `shasum -a 256 -c Rewind.apk.sha256`). Install only if the check passes.

## Previewing 1.2.0

The 1.2.0 source adds a [Sleep Timer](#sleep-timer), [Recently Played and Most Played](#listening-history) and more compact playback controls. The first signed Android preview was tested on a phone. The updated lyrics and history controls still need a standalone retest.

On Now Playing, the recessed **Show Lyrics** button sits above a reminder to hold center for more options. Wheel-only mode hides the button and keeps the progress bar in place. Hold center and select **Show Lyrics** in either mode.

### Choose your controls

After your first folder scan or successful import from Welcome, tap **Enable touchscreen** or **Click wheel only**, or highlight your choice with the wheel and press center. MENU keeps touch enabled. Skipping setup or upgrading an existing library also leaves touch on by default. Rewind remembers your choice across restarts.

**To restore touch**, hold MENU to return Home, turn to **Settings** and press center. Highlight **Touchscreen Controls** and press center again. The change takes effect immediately.

Wheel-only mode ignores taps and drags on the player display. For Search, select **Enter search** or **Clear search**. To name a playlist or edit a song, select a field, type with the system keyboard and choose **Save** or **Cancel**. System dialogs and file pickers still use the device’s own controls.

## Listening with Rewind

- **Build a library.** Choose a music folder on first launch or import individual files. Rewind scans the selected folder and its nested folders recursively, recognizes byte-identical copies and makes new discoveries available to search, playlists and Favorites.
- **Browse by feel.** Turn the wheel or tap rows. Triangles mark playable songs and chevrons open categories. Swipe through a long list while music plays, then resume wheel selection within the visible rows. All Songs is alphabetical. Albums use embedded credits and disc and track numbers. Swipe through the same collection in Cover Flow. Choose Silver, Midnight or Retro.
- **Play a queue.** Reopen the current song without restarting it. New playlists default to looping, and explicit repeat choices persist. Shuffle preserves the current song. Rewind restores the queue and position paused after a restart.
- **Follow the lyrics.** Open Show Lyrics from Now Playing. Timed lines follow the native playhead through pauses and seeks. Adjust synchronization for individual songs. Embedded and cached lyrics work offline.

| Control | Action |
| --- | --- |
| Rotate clockwise or counterclockwise | Move through a menu or browse covers |
| Center | Select the highlighted row. In Now Playing, switch between player volume (5% steps) and seeking (5-second steps), then turn to adjust. Device volume stays independent. |
| Hold center in Now Playing | Open **Playback Options**. Turn to highlight **Shuffle**, **Repeat**, **Show Lyrics**, **Sleep Timer** or **Track Options** and press center. MENU returns to Now Playing. |
| Hold center on a song | Open track actions for playlists, Favorites, editing and queue management |
| MENU | Return one screen. Hold to return home |
| Left, right and bottom | Previous, next and play/pause |
| Lyrics | Turn to seek by five seconds. Hold center to browse lines or press center briefly to adjust timing. |

Shuffle keeps the current song playing. Repeat cycles through Off, All and One. Previous, Next and Play/Pause remain available while viewing lyrics.

### Jump to a lyric

Open **Show Lyrics** from Now Playing or Playback Options. The highlighted line follows playback. The centered timing control reads **Timings 0ms** before adjustment. The hint below it changes as you browse or adjust timing.

- **With the wheel**, hold center and turn to browse without moving playback. Press center or tap **Seek Lyrics** to jump to the selected line. Press MENU to resume following playback without seeking.
- **With touch**, drag the list to pause automatic scrolling. Once scrolling stops, tap a timed line to jump there or **Live** to resume following playback.
- **To correct timing**, press center in live view, turn in 100 ms steps and press center or MENU to finish. Both direction labels start neutral. **Earlier** lights up for a positive offset such as **Timings +100ms**. **Later** lights up for a negative offset such as **Timings -100ms**. Line jumps account for this adjustment and preserve the playing or paused state.

### Sleep Timer

From **Now Playing**, hold center to open **Playback Options → Sleep Timer**. Turn the wheel and press center, or tap a row. Choose **5, 10, 15, 30, 45, 60, 90 or 120 minutes**, **End of current song** or **Off**. MENU leaves the current setting unchanged.

- **A duration** sets a deadline. Check the countdown in Now Playing or Playback Options. Time continues while playback is paused and across track or queue changes. At expiry, playback pauses in place without changing the queue, shuffle, repeat or volume.
- **End of current song** pauses at the track boundary even when repeat is on. Seeking within the track keeps the timer active. Changing songs cancels it. Press Play to replay the finished song or Next to move on.
- **Off** cancels the timer. Choosing another option replaces it. A cold launch always starts with the timer off.

The native timer uses Expo Audio’s existing player. Android schedules a deadline on the main looper and uses Media3 to pause at the end of an item. iOS uses a wall-clock timer and AVQueuePlayer. Device sleep or app suspension can delay expiry. Rewind rechecks the deadline on return.

Expo Go uses a JavaScript timer in the foreground. For a song-end timer it temporarily loads just that song into the player and retains the full queue in Rewind. Setting or cancelling it can briefly interrupt playback.

### Listening history

- **Music → Recently Played** lists up to 100 distinct available songs. A song moves to the top as soon as playback starts, even if you skip it seconds later. Opening a paused track or resuming the same session leaves the order unchanged.
- **Music → Most Played** shows counts for up to 100 available songs, highest first. Ties use the most recent qualified play, then the track ID.

Turn and press center or tap to play from a snapshot of the list. Later ranking changes leave that queue intact. Selecting the current song preserves playback. Hold center on a song for Track Options.

**Most Played** adds one play per session as soon as you have listened to **50% of the song**. A four-minute song needs two minutes of listening. Seeking past halfway, pausing and buffering earn no credit. Rewind waits for a valid duration before counting. A genuine replay or natural repeat can qualify again. Songs with no counted plays stay out of this list.

Rewind compares playhead movement with elapsed time to handle irregular player updates. Sparse callbacks, short loops and suspension may still cause undercounting.

Under **Settings → Listening History**, choose **Clear Recently Played** to keep counts, **Reset Play Counts** to keep recents, or **Clear All Listening History** to clear both. The wheel starts on **Cancel**. Select **Confirm** to proceed. These actions preserve music, playlists, favorites, artwork, metadata, lyrics and elapsed time in Listening Stats.

History stays on this device. Upgrading from v1.1.0 adds the SQLite schema 8 history table and preserves listening time. Earlier v1.2.0 previews already use schema 8. Their recent entries and play counts carry forward without recalculation. Install over the existing app to retain its library.

## Build from source

Use Node.js 24 and npm. The exact development version is in [.nvmrc](.nvmrc). Skip the clone and directory change if you are already in the repository root. The two nvm commands are optional if you already have the matching Node version.

```sh
git clone https://github.com/Abhinav-Anil-5670/Rewind.git
cd Rewind
nvm install
nvm use
npm ci
npm start -- --lan
```

Open the QR code in a compatible Expo Go client for a foreground preview. Bring a downloaded, unprotected MP3 or FLAC. There is no bundled music library. Other recognized formats include AAC, M4A and WAV, subject to native decoder support.

### Install a native build

An installed build includes the local directory module, native Sleep Timer and app-specific media controls. Expo Go has separate storage and cannot validate these features.

For Android, install Android Studio, SDK Platform 37, Build Tools 37.0.0, platform-tools, NDK 27.1.12297006 and JDK 17. Configure the Android SDK environment, connect a USB-debugging-enabled device and authorize the computer.

```sh
adb devices -l
npx expo run:android --device
```

For iOS, use macOS with Xcode 26.4 or newer, CocoaPods, a signing team and a trusted iPhone with Developer Mode enabled.

```sh
npx expo run:ios --device
```

The Expo CLI generates native projects on first run. To check Android without Metro, use `npx expo run:android --variant release --device` on a configured build host. Test on a separate device or emulator if you already have a differently signed copy installed.

Local development requires no Expo account. Local builds use a different signing key from the published APK.

## Android release automation

The [Android release workflow](.github/workflows/android-release.yml) runs on pushes to `main` or from **Actions → Android release → Run workflow** with `main` selected. Only this repository’s main branch can build and publish. Pull requests do not trigger it. One run proceeds at a time. When several pushes arrive, the newest pending run replaces the previous pending run.

1. A read-only job installs Node from `.nvmrc`, runs `npm ci`, then runs ESLint and Jest. A failure stops the workflow before Expo authentication.
2. The runner links the checkout to the existing EAS project and waits for the [preview profile](eas.json) to produce a standalone APK. EAS manages the increasing Android versionCode separately from the visible app version. The pinned CLI’s Android key creation fallback is disabled on the runner. Recheck that guard before upgrading the CLI.
3. The job checks the build status and source commit, downloads the APK, verifies its ZIP integrity, signature, package and version, then computes SHA-256.
4. A separate job verifies the checksum and uses its temporary GitHub token with `contents: write` to publish both files. Each pre-release points to the tested commit, includes generated notes and uses a tag like `android-<run-id>-<attempt>-<short-sha>`. Automated releases never claim the **Latest** label.

### Maintainer configuration

Under **Settings → Secrets and variables → Actions**, configure the following.

| Type | Name | Purpose |
| --- | --- | --- |
| Secret | `EXPO_TOKEN` | Developer access to the existing Expo owner account, available only during linking and building |
| Variable | `EAS_PROJECT_ID` | UUID of the existing Rewind project |

Keep the existing default Android keystore for `app.rewind.player` in EAS Credentials. Keep `EXPO_PUBLIC_LRCLIB_PROJECT_URL` in the EAS preview environment. Keep project linkage and signing material out of Git. Restrict writes to `main` and review workflow changes before merging.

## Architecture

| Area | Responsibility |
| --- | --- |
| [Interface](src/screens) and [components](src/components) | A safe-area-aware enclosure contains the display and wheel. Reanimated drives screen transitions and Cover Flow. |
| [Gestures](src/gestures/wheel.js) and [navigation](src/navigation/menu.js) | Gesture Handler supplies coordinates. The wheel normalizes angular deltas across ±π, rejects hub crossings and accumulates 18° steps. An ID-based navigation stack restores selection. |
| [Library](src/library) and [native folder module](modules/rewind-folder) | System pickers, recursive discovery, file ownership, hashing, tag parsing and artwork storage. |
| [SQLite](src/db) and [shared state](src/store) | Versioned migrations, foreign keys and serialized transactions protect ordered memberships, edits, source links, settings, playback snapshots and listening totals. |
| [Playback](src/audio) | One Expo Audio playlist owns playback. Separate transport and playhead subscriptions keep browsing screens independent of clock ticks. |
| [Lyrics](src/lyrics) | Timestamp parsing, cue selection, cache validation and optional online lookup. |

### From a folder to an album

Android uses the Storage Access Framework. Eligible local documents play in place. Other providers may require private copies. On iOS, the native module uses a directory picker, security-scoped bookmarks and coordinated reads to make durable copies. Manually imported files remain independent of folder changes.

Scans run after selection, on startup, on foreground return and on request. Unchanged size and modification time avoid unnecessary reads. SHA-256 identifies new or changed files, so renaming a file preserves its identity while different encodings remain distinct. Only a complete, trusted scan can establish absence. Unavailable songs retain collection links. Rewind never deletes the external original.

Albums group by normalized album title and album artist, falling back to the track artist. Bounded readers extract embedded covers from MP3 ID3v2.2 PIC and v2.3/v2.4 APIC, FLAC PICTURE and Vorbis comment artwork, and iTunes-style M4A/MP4 cover atoms.

Rewind checks image bytes for JPEG, PNG and simple static WebP, prefers front covers and shares identical images by digest. Device decoding support varies. **Settings → Rescan Metadata** can recover missing or corrupt covers without reimporting songs. Track IDs, playlist memberships, Favorites, history and manual edits stay intact. Genre remains editable as metadata.

### Finding the current song

When you open or return to a song list containing the current track, Rewind highlights it without changing the queue or restarting playback. The **Currently Playing** or **Paused** label stays with the track as you browse. Automatic track changes move the label while leaving your selection and scroll position alone.

### Wheel feedback

**Settings → Wheel sound** turns mechanical clicks on or off. Each wheel button press or recognized hold clicks once. Rotation clicks on selection and adjustment steps. Tapping or scrolling inside the display stays silent.

Drag **Wheel sound volume** or highlight it, press center and turn the wheel in 5% steps. Press center or MENU to finish. Dragging updates the level immediately. Rewind saves it on release and keeps it synchronized with wheel adjustments. The logarithmic slider runs from −20 dB at 0% to the original click gain at 100%. Use Off for silence.

Installed Android builds use a single preloaded SoundPool stream with sonification audio attributes and no audio focus request. On devices with separate sound effects, clicks can remain audible when media is muted. On some devices, system sound settings, silent mode or Do Not Disturb can silence clicks even at full wheel volume. Expo Go and iOS reuse an Expo Audio effect. Rebuild Android to include native changes.

### Playback and background audio

Expo Audio supplies native decoding, queue transitions and repeat behavior. Android builds configure a Media3 playback foreground service and lock-screen controls. iOS builds request background audio and Now Playing integration. Playback checkpoints save queue order, track ID, position, repeat, shuffle and volume. Listening totals use forward playhead movement and exclude seek jumps.

Background behavior depends on OS policy, audio focus and the connected device. JavaScript suspension can delay metadata updates and persistence. A forced stop can lose the latest checkpoint.

### Lyrics and privacy

When you open Lyrics, Rewind prefers a synchronized [LRCLIB](https://lrclib.net/docs) match over embedded timing. It checks these sources in order.

1. A valid LRCLIB result in SQLite for the current song and matching metadata.
2. A live v1 lookup when configured and connected.
3. Embedded timestamps in MP3 USLT, supported SYLT frames or FLAC comments.

Only synchronized text is displayed. Cached and embedded lyrics work offline. Reopen Lyrics after reconnecting to check for an online match. When no usable timed lines are available, **Couldn't get lyrics** offers **Retry** by tap or center press. Retry stays hidden while synchronized lyrics are available. Confirmed instrumental tracks have a separate message. Rewind saves separate timing adjustments for each source per track.

#### Configure online lookup

A fresh checkout works offline. To enable live lookup for Rewind, copy [.env.example](.env.example) to `.env.local` and set the public project page.

```dotenv
EXPO_PUBLIC_LRCLIB_PROJECT_URL=https://github.com/Abhinav-Anil-5670/Rewind
```

Restart Metro with `npm start -- --clear`. For EAS preview builds, set the same variable in your own project's `preview` environment and rebuild. Forks should use their own real public HTTPS project page. Expo embeds this value in the app. Never put secrets there. No API key is required.

On a cache miss, the client identifies itself with the app name, version and public URL. It sends only the title, artist, album and rounded duration for matching. A missing title tag may yield a filename-derived title. Audio, artwork and embedded lyrics stay local. Rewind checks the returned title, ordered artist credits, album and duration within two seconds. It throttles requests, observes Retry-After and cancels stale lookups when tracks change.

## Verification

```sh
npm run lint
npm test -- --detectOpenHandles
npm run check:deps
npm run doctor
npm audit
npx expo export --platform android
```

The [tests](tests) generate synthetic tags and media data. They exercise wheel math, navigation, queue transitions, metadata, duplicate handling, SQLite migrations, rollback, persistent storage and synchronized lyrics. Native playback events and online responses are injected for deterministic tests.

A separate live integration check ran the application service on Node with SQLite. LRCLIB returned synchronized timelines for “Yellow” by Coldplay (49 cues) and “I Want to Live” by Borislav Slavov (47 cues). Both were reused with connectivity simulated as unavailable. A synthetic unknown track returned HTTP 404 and fell back to a synthetic embedded cue. No live response bodies are included in the tests.

### Native verification for 1.2.0

Expo Go on an Android emulator showed a short play in Recently Played, then one count in Most Played after halfway. The corrected standalone APK still needs physical testing, especially history accuracy during background and locked-screen playback, native notification controls, Bluetooth and interruptions. iOS compatibility remains unverified.

Before promoting a preview, test a clean Android install and an in-place upgrade from v1.1.0. Check the existing library, artwork, lyrics, playlists, preferences and listening totals. Verify playback and timer expiry with the screen locked, repeat enabled, headset commands and notification controls. Try replacing and cancelling timers, relaunching, and clearing each ranking independently. Check wheel-only recovery, click volume and compact layouts with larger text across all three themes.
