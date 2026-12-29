# Rewind v1.3.0 — Beyond the Wheel

**Release candidate. Physical-device acceptance is pending.** [Stable downloads](https://github.com/Abhinav-Anil-5670/Rewind/releases/latest) continue to point to the last promoted build.

## Release notes

Put Rewind on your Android home screen. Choose Mini Player (2×2), Classic Now Playing (4×2), Pocket iPod (4×4) or Recently Played (4×2). Each copy can follow the app theme or keep its own Silver, Midnight or Retro finish. Adjust artwork and supported display options in the native editor or **Settings → Widgets**.

This update improves playback controls after app restarts, guards against outdated shortcuts, updates compatible dependencies and removes the overlay permission. Read third-party notices offline in Settings.

[Widget setup](widgets.md) · Layouts depend on the launcher. Background restrictions can delay updates. Choosing another recent track opens Rewind. Live Lyrics is deferred.

## Technical changelog

- Four RemoteViews providers share the existing Expo Audio playlist through Media3. A bounded artwork cache and event-driven updates avoid periodic polling. No additional playback service or schema change (SQLite v8).
- Per-instance preferences, batch ID restore and token rotation protect configuration. Private receivers check ownership and commands. Cold activity delivery, history revision checks and single-use navigation prevent stale or duplicate selections.
- Expo 58.1.5, expo-sqlite 58.0.20 and jest-expo 58.0.18. React Native 0.88.2, expo-audio 58.0.12, Reanimated 4.7.1, Worklets 0.13.3 and Media3 1.9.1 retained.
- Generated satin and wheel click, MIT module metadata, 62 offline entries and a [downloadable notice supplement](../LICENSING.md). No overlay access or automatic backup. Launcher-visible metadata stays local.
- API 35 emulator checks cover native widget state and commands. The local arm64 release variant launched and registered all providers. Neither a phone upgrade nor the EAS-signed package has been verified.

## Signed candidate acceptance

Record phone, OS, launcher, grid, commit, build ID and results privately. Keep the current installation. **Never uninstall, clear storage or downgrade to work around an error.**

- [ ] Back up original music and record counts, folder access, playlists, favorites, preferences, history, lyric offset and paused queue. Save the current stable APK and checksum separately.
- [ ] Verify the candidate SHA-256 against its matching checksum. Use Android Build Tools to run `apksigner verify --print-certs` and `aapt dump badging` on both APKs. Require the same signing certificate as v1.2.1, package `app.rewind.player`, version 1.3.0 and a code higher than the installed code (published v1.2.1 uses 8). Stop on mismatch. Never install the local debug-signed APK on this phone.
- [ ] Open the EAS-signed candidate on the phone. Proceed only if Android offers an **update**. Verify all recorded state and folder grants before rescanning. Test offline songs, nested folders, artwork, lyrics, wheel and rescan without duplicates.
- [ ] Add all four widgets, cancel and retry setup, add a second copy, change themes independently and test Follow app. Save, edit via Settings, resize narrow/wide, remove and re-add. Check names, missing art and each display switch.
- [ ] Compare play, pause, previous, next, rapid taps, seek, shuffle, repeat and completion across widgets, notification and player. Test Pocket MENU and center, Classic clock, current and different recent cards, See All and a missing track. Check for duplicate starts or history counts.
- [ ] Test Bluetooth controls and disconnect, incoming calls or other audio interruptions, lock-screen controls and two track transitions with screen off. Check five-minute and end-of-song Sleep Timer without unintended resume.
- [ ] Reboot and check saved settings, widgets and no autoplay. After normal process eviction test a different recent song. After force-stop reopen manually. Compare an hour of background playback with and without widgets for battery use, heat and stalls.
- [ ] Test TalkBack focus and labels, large display size, 130% and 150% text, contrast and tap targets. Read Settings → Third-party notices offline.
- [ ] Reconcile every shipped ABI, runtime notices, suffix data, permissions and assets with [distribution checks](../LICENSING.md). Block promotion on failures or missing evidence.

## Stable promotion

After every gate passes, confirm the tested SHA is the source of the automated pre-release. Create a stable GitHub release tagged `v1.3.0` at that exact commit. Attach the **same tested bytes** of `Rewind.apk`, `Rewind.apk.sha256` and `Rewind-NOTICES.txt`. Include the release notes above, attribution and source links. Mark as latest stable, leaving prior releases intact. Verify all latest download links and the digest. Refresh the README preview wording, roadmap, this status and phone results. Check the website label after the one-hour GitHub cache expires.
