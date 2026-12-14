<p align="center">
  <img src="assets/images/launcher.png" alt="Rewind's silver click wheel and amber rewind symbol" width="112">
</p>

# Rewind

Rewind is an offline-first music player built around an iPod-inspired click wheel. Choose a folder of music you own, turn the wheel to browse your albums, and press the center to play. The library, covers, playlists and listening history stay on your device.

Built with **React Native, Expo and JavaScript**. No account, streaming subscription or server is required to listen.

## Listening with Rewind

- **Build a library.** Choose a music folder on first launch or import individual files. Rewind checks subfolders, recognizes byte-identical copies and makes new discoveries available to search, playlists and Favorites.
- **Browse by feel.** Turn the wheel or tap rows. All Songs is alphabetical. Albums use embedded credits and disc and track numbers. Swipe through the same collection in Cover Flow. Choose Silver, Midnight or Retro.
- **Play a queue.** Reopen the current song without restarting it. New playlists default to looping, and explicit repeat choices persist. Shuffle preserves the current song. Rewind restores the queue and position paused after a restart.
- **Follow the lyrics.** Open Show Lyrics from Now Playing. Timed lines follow the native playhead through pauses and seeks. Adjust synchronization for individual songs. Embedded and cached lyrics work offline.

| Control | Action |
| --- | --- |
| Rotate clockwise or counterclockwise | Move through a menu or browse covers |
| Center | Select the highlighted row. In Now Playing, switch between volume and seeking |
| Hold center on a song | Open track actions for playlists, Favorites, editing and queue management |
| MENU | Return one screen. Hold to return home |
| Left, right and bottom | Previous, next and play/pause |
| Lyrics | Turn to seek. Press center to adjust timing in 100 ms steps |

## Run locally

Use Node.js 24 and npm. The exact development version is in [.nvmrc](.nvmrc). From the repository root, run the following commands. The first two are optional if you already have the matching Node version.

```sh
nvm install
nvm use
npm ci
npm start -- --lan
```

Open the QR code in a compatible Expo Go client for a foreground preview. Bring a downloaded, unprotected MP3 or FLAC. There is no bundled music library. Other recognized formats include AAC, M4A and WAV, subject to native decoder support.

### Install a native build

An installed build includes the local directory module and app-specific media controls. Expo Go has separate storage and cannot validate these features.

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

The [EAS profiles](eas.json) include an internal Android preview APK. This checkout has no linked EAS project or signing credentials. For an independent distribution, choose your own application identifiers and link your own Expo project with `npx eas-cli init`. Local development does not require an EAS account.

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

Bounded readers parse MP3 ID3v2.3/v2.4 and FLAC Vorbis Comments and PICTURE blocks. Embedded JPEG and PNG covers are shared by digest. Albums group by normalized title and album artist, falling back to the track artist. **Rescan Metadata** repairs stored tags while preserving explicit edits. Genre remains editable as metadata.

### Playback and background audio

Expo Audio supplies native decoding, queue transitions and repeat behavior. Android builds configure a Media3 playback foreground service and lock-screen controls. iOS builds request background audio and Now Playing integration. Playback checkpoints save queue order, track ID, position, repeat, shuffle and volume. Listening totals use forward playhead movement and exclude seek jumps.

Background behavior depends on OS policy, audio focus and the connected device. JavaScript suspension can delay metadata updates and persistence. A forced stop can lose the latest checkpoint.

### Lyrics and privacy

Rewind checks embedded timed text first, including timestamped MP3 USLT, interpretable SYLT and FLAC comment fields. It then checks the local synchronized cache. Plain text alone is skipped.

Online lookup is disabled by default. To enable it, copy the example file and set the variable to your real public HTTPS project page.

```sh
cp .env.example .env.local
npm start -- --clear
```

Use `EXPO_PUBLIC_LRCLIB_PROJECT_URL` for the public URL only. Expo embeds public variables in the application. Never put credentials there. Rebuild bundled installations after changing it.

When Lyrics is opened and local sources miss, a configured client can send the title, artist, album and rounded duration to [LRCLIB](https://lrclib.net/docs). A missing title tag may yield a filename-derived title. Audio, covers and embedded lyrics stay local. Responses must match the recording metadata and duration. Requests are throttled and stale responses discarded.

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

Android builds have been tested on physical devices. A JavaScript export alone cannot establish device behavior. For a new build, check downloaded files in airplane mode, folder access after restart, background track changes, headset controls, interruptions and paused restoration. iOS hardware behavior and live LRCLIB lookup remain unverified.
