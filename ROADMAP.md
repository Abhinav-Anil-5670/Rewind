# Rewind roadmap

[Back to Rewind](README.md) · [Suggest a feature](https://github.com/Abhinav-Anil-5670/Rewind/issues/new/choose)

Beyond the Wheel is in acceptance testing. Feedback from people who use the player can change the order of work. There are no promised dates.

## Completed

| Stable release | What shipped |
| --- | --- |
| [v1.2.1 — Brand Refresh](https://github.com/Abhinav-Anil-5670/Rewind/releases/tag/v1.2.1) | New Rewind monogram, launcher icon, Android adaptive and monochrome icons and updated [public branding](assets/branding/README.md). The player interface stayed the same. |
| [v1.2.0 — The Listening Experience](https://github.com/Abhinav-Anil-5670/Rewind/releases/tag/v1.2.0) | Sleep Timer, Recently Played, Most Played and separate history controls. Playback starts and qualified plays are tracked independently. Lyrics gained clearer timing feedback and a simpler seek control. |
| [v1.1.0 — Enhanced Classic Experience](https://github.com/Abhinav-Anil-5670/Rewind/releases/tag/v1.1.0) | Hold center for Playback Options, including shuffle and repeat. Optional display touch, wheel-only setup and navigation, and interactive lyric browsing and seeking. |
| [v1.0.0 — Initial Release](https://github.com/Abhinav-Anil-5670/Rewind/releases/tag/v1.0.0) | Local music library, click wheel, metadata and artwork, Cover Flow, synchronized lyrics and background playback. |

## In testing — v1.3.0 · Beyond the Wheel

All four [Android widgets](docs/widgets.md), independent themes, native customization and Settings management are implemented. Integration is complete. The signed upgrade and [physical-device checklist](docs/release-1.3.0.md) remain mandatory before stable promotion.

## Planned — Nostalgia Update

- Classic mini-games designed for wheel controls.
- Final application polish, including accessibility and layout refinements.
- More visual themes alongside Silver, Midnight and Retro.

## Under consideration

Live Lyrics is deferred. Existing synchronized lyrics remain available.

### Connected libraries

Explore Jellyfin libraries and other self-hosted music servers. Possible extensions include remote access over an existing network such as Tailscale and the ability to cache or download selected tracks for offline playback.

### Advanced audio

Explore an equalizer, presets, bass enhancement and ReplayGain for more consistent volume. Gapless playback, crossfade and basic audio editing are longer-term ideas. None of these features is committed to a release.
