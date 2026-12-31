<p align="center">
  <img src="assets/branding/logo.svg" width="104" alt="Rewind’s cream R with two rewind arrows on charcoal">
</p>

<h1 align="center">Rewind</h1>
<p align="center"><strong>Your music. Your library. The classic click wheel.</strong></p>

<p align="center">
  <a href="https://github.com/Abhinav-Anil-5670/Rewind/releases/latest"><img alt="Latest stable release" src="https://img.shields.io/github/v/release/Abhinav-Anil-5670/Rewind?label=stable&amp;color=2166ad"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/github/license/Abhinav-Anil-5670/Rewind?color=2166ad"></a>
  <a href="https://github.com/Abhinav-Anil-5670/Rewind/releases"><img alt="Total GitHub release asset downloads" src="https://img.shields.io/github/downloads/Abhinav-Anil-5670/Rewind/total?color=2166ad"></a>
  <a href="https://github.com/Abhinav-Anil-5670/Rewind"><img alt="GitHub stars" src="https://img.shields.io/github/stars/Abhinav-Anil-5670/Rewind?style=flat&amp;color=d99124"></a>
  <a href="https://github.com/Abhinav-Anil-5670/Rewind/forks"><img alt="GitHub forks" src="https://img.shields.io/github/forks/Abhinav-Anil-5670/Rewind?style=flat&amp;color=617385"></a>
</p>

Rewind is an iPod-inspired music player for Android. Pick a folder, turn the wheel to flip through album covers and press center to play. Your music works offline, with no account, ads or subscription.

<p align="center">
  <a href="https://github.com/Abhinav-Anil-5670/Rewind/releases/latest/download/Rewind.apk"><img src="https://img.shields.io/badge/Download_Android_APK-2166ad?style=for-the-badge&amp;logo=android&amp;logoColor=white" alt="Download the stable Rewind APK for Android"></a>
</p>
<p align="center">
  <a href="https://abhinav-anil-5670.github.io/Rewind/"><strong>Official Website</strong></a> ·
  <a href="https://github.com/Abhinav-Anil-5670/Rewind/releases/latest">Latest stable release</a> ·
  <a href="#install-on-android">Installation</a> ·
  <a href="#see-rewind-in-action">Watch the 23-second demo</a> ·
  <a href="ROADMAP.md">Roadmap</a>
</p>

<p align="center">
  <a href="docs/screenshots/now-playing.webp"><img width="31%" src="docs/screenshots/now-playing.webp" alt="Now Playing with Golden Relay by Elia North, album art and the silver click wheel"></a>
  <a href="docs/screenshots/cover-flow.webp"><img width="31%" src="docs/screenshots/cover-flow.webp" alt="Cover Flow with Dusk Signal between two angled album covers"></a>
  <a href="docs/screenshots/synchronized-lyrics.webp"><img width="31%" src="docs/screenshots/synchronized-lyrics.webp" alt="Synchronized lyrics with the current line highlighted above the timing control"></a>
</p>

## See Rewind in action

<p align="center"><img width="300" src="docs/demo/rewind-demo.gif" alt="Android walkthrough from the wheel and album list to Cover Flow, lyrics, playback options and the Midnight theme"></p>

## Install on Android

1. [Download Rewind.apk](https://github.com/Abhinav-Anil-5670/Rewind/releases/latest/download/Rewind.apk) on your phone. This link follows the latest **stable** release. Builds marked **Pre-release** on GitHub are for testing.
2. Open the APK. If Android asks, allow installs from the browser or file manager you used. Tap **Install**. You can turn that permission off again afterward.
3. Open Rewind and choose a folder of music you own, or import individual files. Pick **Enable touchscreen** or **Click wheel only** after setup. No music is bundled.

**Upgrading?** Open the newer APK and choose **Update**. Keep the existing app installed to preserve its library, playlists and settings. Android may block a downgrade from a newer preview.

<details>
<summary>Verify the download with SHA-256</summary>

Download [Rewind.apk.sha256](https://github.com/Abhinav-Anil-5670/Rewind/releases/latest/download/Rewind.apk.sha256) alongside the APK from the same release. From that folder, run the command for your computer.

- Linux — `sha256sum -c Rewind.apk.sha256`
- macOS — `shasum -a 256 -c Rewind.apk.sha256`
- Windows PowerShell — `Get-FileHash .\Rewind.apk -Algorithm SHA256`

Look for `Rewind.apk: OK` or compare the Windows hash with the first value in the checksum file. If they differ, discard the download.

</details>

## Press Play · Snake

**Android v1.4.0 or later** · Open **Games → Snake** and keep your album playing. Choose Classic walls or [Wrap](docs/screenshots/snake-retro.webp), pick Easy, Normal or Hard, and switch between Smooth and Classic Grid movement.

<p align="center">
  <a href="docs/screenshots/snake-menu.webp"><img width="31%" src="docs/screenshots/snake-menu.webp" alt="Retro Snake menu with a saved game, difficulty, mode and movement settings"></a>
  <a href="docs/screenshots/snake-silver.webp"><img width="31%" src="docs/screenshots/snake-silver.webp" alt="Snake turning toward an apple on the Silver player, with four wheel arrows"></a>
  <a href="docs/screenshots/snake-pause.webp"><img width="31%" src="docs/screenshots/snake-pause.webp" alt="Midnight pause menu with Resume and Pause Music controls"></a>
</p>

Tap the wheel’s four directions to steer up, right, down or left. Slide between them for continuous steering, or swipe the display with touchscreen controls enabled. Press center to pause and control the music. Resume a saved game later or beat your best score for each mode and difficulty.

**Settings → Games** lets you adjust original retro sounds and haptics independently of the music wheel. Haptics mark apples and game over.

## Android Home-Screen Widgets

Available on Android since **v1.3.0 — Beyond the Wheel**.

<p align="center">
  <img src="docs/screenshots/widget-pocket.webp" width="210" alt="Pocket iPod with a Retro wheel">
  <img src="docs/screenshots/widget-themes.webp" width="210" alt="Two Mini Players and Recently Played in three independent themes">
  <img src="docs/screenshots/widget-editor.webp" width="133" alt="Native Pocket iPod configuration">
</p>

| Widget | On your home screen |
| --- | --- |
| Mini Player · 2×2 | Pause or skip a song beside its artwork. |
| [Classic Now Playing](docs/screenshots/widget-classic.webp) · 4×2 | See the cover, elapsed time and playback controls. |
| Pocket iPod · 4×4 | Tap the wheel to control playback or open the main menu. |
| Recently Played · 4×2 | Pick from up to four tracks. Choosing another track opens Rewind to play it. |

Long-press the Android home screen, choose **Widgets → Rewind** and drag a widget into place. Choose **Follow app** or set Silver, Midnight or Retro independently. Use **Settings → Widgets** to change artwork, album or timing options where supported. [Setup and troubleshooting](docs/widgets.md)

## Find your next song

Rewind scans nested folders and picks up additions on a rescan. It groups albums by artist and title and recognizes byte-identical copies. Rewind reads MP3 and FLAC tags and artwork, plus embedded M4A covers. The scanner also recognizes AAC and WAV. Playback support depends on the device’s decoder.

Search for a song, flip through **Cover Flow**, or hold center on a track to add it to Favorites, build a playlist or play it next. New playlists loop by default. Opening the current song takes you back to playback without restarting it.

**Playback in v1.4.0.** Rewind checks the native player’s position in the queue before acting on a selection or skip. This keeps JavaScript in sync during rapid Next and Previous presses and lets you skip past unavailable files.

<p align="center">
  <a href="docs/screenshots/main-menu.webp"><img width="31%" src="docs/screenshots/main-menu.webp" alt="Main Menu with Music selected and an album sleeve beside it"></a>
  <a href="docs/screenshots/albums.webp"><img width="31%" src="docs/screenshots/albums.webp" alt="Albums grouped by title and artist with six illustrated covers visible"></a>
  <a href="docs/screenshots/all-songs.webp"><img width="31%" src="docs/screenshots/all-songs.webp" alt="Alphabetical All Songs list highlighting the currently playing track"></a>
</p>

## Use the wheel

| Gesture | What happens |
| --- | --- |
| Turn the wheel and press center | Browse and select. On Now Playing, press center to switch between player volume and seeking, then turn in 5% or five-second steps. |
| Hold center on Now Playing | Open **Playback Options** for shuffle, repeat, lyrics, Sleep Timer and track actions. |
| Press MENU or hold it | Go back one screen or return to the main menu. |
| Press the left, right or bottom button | Go to the previous track, skip ahead or toggle play and pause. |

**Keep listening.** Android background playback includes notification and lock-screen controls. Rewind restores the queue and position paused after a restart. Set **Sleep Timer** for 5, 10, 15, 30, 45, 60, 90 or 120 minutes, or choose **End of current song** to stop even when repeat is on. Changing tracks cancels the song-end option. A timed countdown continues across songs.

**Jump to a lyric.** Choose **Show Lyrics**. Hold center, turn to a line, then press center or tap **Seek Lyrics**. MENU cancels browsing. With touch enabled, drag the lyrics and tap a line, or tap **Live** to resume following playback. To fix a timing mismatch, press center in live view and turn in 100 ms steps. Positive offsets highlight **Earlier** and negative offsets highlight **Later**. Rewind saves separate adjustments for online and embedded lyrics.

## Make it yours

Choose **Settings → Appearance** to switch between Silver, Midnight and Retro. The same song is paused at the same instant in all three views.

<p align="center">
  <a href="docs/screenshots/theme-silver.webp"><img width="31%" src="docs/screenshots/theme-silver.webp" alt="Silver finish with a brushed case and white wheel"></a>
  <a href="docs/screenshots/theme-midnight.webp"><img width="31%" src="docs/screenshots/theme-midnight.webp" alt="Midnight finish with a charcoal case and dark display"></a>
  <a href="docs/screenshots/theme-retro.webp"><img width="31%" src="docs/screenshots/theme-retro.webp" alt="Retro finish with a green monochrome display and cream wheel"></a>
</p>

Adjust mechanical clicks, wheel sound volume and haptics in **Settings**. To restore touch in wheel-only mode, hold MENU, open **Settings**, highlight **Touchscreen Controls** and press center. System keyboards and file pickers still use Android’s controls.

## Listening history

**Music → Recently Played** remembers a song as soon as playback starts. **Most Played** adds one play per session when you’ve listened to at least half the song. Seeking past halfway earns no credit. Each list shows up to 100 available songs. Later changes to the ranking leave your active queue intact.

In **Settings → Listening History**, clear recent tracks, reset counts or clear both. Choose **Confirm** to apply. Your music, playlists, Favorites and total listening time stay intact.

<details>
<summary>See both rankings, Playback Options and Settings</summary>

<p align="center">
  <a href="docs/screenshots/recently-played.webp"><img width="44%" src="docs/screenshots/recently-played.webp" alt="Recently Played with Fern Dial at the top of the list"></a>
  <a href="docs/screenshots/most-played.webp"><img width="44%" src="docs/screenshots/most-played.webp" alt="Most Played showing two plays for After the Tide"></a>
  <a href="docs/screenshots/playback-options.webp"><img width="44%" src="docs/screenshots/playback-options.webp" alt="Playback Options including shuffle, repeat and Sleep Timer"></a>
  <a href="docs/screenshots/settings.webp"><img width="44%" src="docs/screenshots/settings.webp" alt="Settings with touch, haptics and wheel sound controls"></a>
</p>

</details>

Snake and widget screenshots come from Android emulator sessions with v1.4.0 and v1.3.0 respectively. The other screenshots and demo come from the [v1.2.0 Android release](https://github.com/Abhinav-Anil-5670/Rewind/releases/tag/v1.2.0) running on an emulator with fictional tracks, original artwork and sample lyrics.

## Privacy and device support

Your library, preferences and listening history stay on your device. Rewind doesn’t require cloud storage. Cached and embedded synchronized lyrics work offline. When you open Lyrics while online, Rewind can look up an uncached song before checking embedded lyrics. It sends the title, artist, album and rounded duration to [LRCLIB](https://lrclib.net/docs). A missing title tag can expose a filename-derived title. Audio and artwork stay local.

**Android permissions.** Choose the files or folder Rewind can access through the system picker. Since v1.3.0, Rewind requests no microphone, broad storage or overlay access. It declares permissions for network connectivity, audio settings, vibration, wake locks and foreground media playback.

Android is the primary tested platform. Wheel clicks depend on system sound settings and the manufacturer. Sparse playback updates or background suspension can cause undercounting or delay timer expiry. Background and locked-screen sleep timers still need testing on a wider range of devices. Physical iOS support remains unverified.

## For developers

[![Android](https://img.shields.io/badge/Android-24463c?logo=android)](#install-on-android)
[![React Native](https://img.shields.io/badge/React_Native-20232a?logo=react)](https://reactnative.dev/)
[![Expo](https://img.shields.io/badge/Expo-161926?logo=expo)](https://expo.dev/)
[![Android release workflow](https://github.com/Abhinav-Anil-5670/Rewind/actions/workflows/android-release.yml/badge.svg?branch=main)](https://github.com/Abhinav-Anil-5670/Rewind/actions/workflows/android-release.yml)

Rewind uses React Native and JavaScript with Expo. Gesture Handler turns wheel motion into menu steps. Reanimated handles transitions. One Expo Audio playlist drives playback while SQLite stores the library, queue checkpoints and history. Local Kotlin and Swift modules connect to platform features.

- [Run locally, test and explore the architecture](docs/development.md)
- [Report a bug or request a feature](https://github.com/Abhinav-Anil-5670/Rewind/issues/new/choose) · [Contribution guidelines](CONTRIBUTING.md) · [Roadmap](ROADMAP.md)

Rewind is an independent project inspired by classic portable music players. It is not affiliated with or endorsed by Apple.

## License

Rewind’s software is released under the [MIT License](LICENSE). Third-party dependencies and assets retain their own licenses and attribution requirements. See the [Android distribution record](LICENSING.md) and [browser demo asset notes](docs/assets/demo/README.md) for recording and artwork details.
