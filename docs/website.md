# Rewind website

The landing page is plain HTML, CSS and JavaScript in `docs/`. GitHub Pages serves it at the project path `/Rewind/`. No npm install, build step or custom deployment workflow is needed. Keep every file under `docs/` safe for public access.

## Preview locally

Use a local server that supports HTTP byte ranges for MP3 seeking. These commands use Ruby with WEBrick from the repository root on macOS or Linux.

```sh
mkdir -p .expo/pages-preview
test -L .expo/pages-preview/Rewind || ln -s "$PWD/docs" .expo/pages-preview/Rewind
ruby -run -e httpd .expo/pages-preview -b 127.0.0.1 -p 8000
```

Open [the local site](http://127.0.0.1:8000/Rewind/). Check the narrow menu, wheel, themes and APK links. Open [the error page](http://127.0.0.1:8000/Rewind/404.html) directly because the simple server has its own default missing-page response. Stop the server with Ctrl+C.

## Try the audio demo

[Open the local player](http://127.0.0.1:8000/Rewind/#demo). Select a track from All Songs or an album, or press Play. MENU backs out without stopping playback. The selected list becomes the queue. Manual skips wrap, including when paused. At the end of a track, Repeat One replays it, Repeat All wraps the queue, and Off stops after the last track.

- Turn the wheel to adjust volume. Press center to switch to seeking. The on-screen slider provides the same adjustments. Some mobile browsers reserve volume for hardware buttons.
- Hold center on Now Playing, tap Options, or press **O** for shuffle, repeat and Sample Lyrics. The four original example lines mark quarters of the current track. Select a line to seek. All six tracks are instrumental.
- With the player focused, use the up and down arrows to browse or adjust, Enter to select, Escape to go back, Space to play or pause, and the left and right arrows to skip. Arrow keys adjust a focused slider.
- **Wheel clicks** toggles synthesized feedback. Theme, volume, click, shuffle and repeat preferences use local storage when available. **Reset demo** stops playback, clears the source and restores defaults.

### Playback checks before publication

1. Reload with the network panel open. Expect no MP3 requests until Play or track selection. Confirm that pausing freezes the clock and that choosing the playing song again preserves its position.
2. Seek near the end and check automatic advance, all repeat modes and a shuffled pass without duplicates. Skip rapidly, switch themes and browse menus while listening. Only one track should be audible.
3. Try a blocked MP3 request, restore access and retry. Check a range request for HTTP 206 if seeking fails. Basic local servers that return only HTTP 200 for range requests can prevent seeking.
4. Check keyboard focus, wheel gestures, volume, muted clicks, sample line seeking, reload and reset. Test touch and interruptions on physical phones. Media Session actions, background playback and lock-screen controls vary by browser and device.
5. Review [recording sources and rights](assets/demo/README.md) and audition all six masters before publishing audio changes.

## GitHub Pages configuration

The [official website](https://abhinav-anil-5670.github.io/Rewind/) is live. If the publishing source needs to be restored, a repository admin or maintainer can [configure branch publishing](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

1. Open the Rewind repository on GitHub and go to **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Select **main** and **/docs**, then **Save**.
4. Wait for the Pages deployment to succeed in **Actions**. Check the published address in **Settings → Pages**. Visit [the expected site URL](https://abhinav-anil-5670.github.io/Rewind/) in a private window.
5. Check the images, demo, theme links, latest APK and checksum. Verify that a missing path under `/Rewind/` shows the custom error page with a working home link. Confirm that [the social image](https://abhinav-anil-5670.github.io/Rewind/assets/branding/social-preview.png) and [sitemap](https://abhinav-anil-5670.github.io/Rewind/sitemap.xml) load.
6. Follow **Official Website** from the root README and verify it opens the deployed site.

Keep `.nojekyll` in place. The canonical URL, social metadata, sitemap and error page assume the project path above. Only the domain root can supply a site-wide `robots.txt`. A push limited to `docs/**` and Markdown files is ignored by the Android release workflow. Changes to the root branding directory still trigger that workflow.

## Widget availability

Six WebP crops show the Android emulator with synthetic tracks and sample artwork. The widget label uses the same validated latest stable version as the header. Before v1.3.0 it says Coming, from v1.3.0 it says Available, and without trusted data it gives the minimum version as a preview. No deployment switch is needed. Follow the [promotion checklist](release-1.3.0.md) for manual copy updates.

## Content and data

- The screenshots and walkthrough are the existing Android captures. The website uses the approved branding and a byte-for-byte copy of the resized social preview in `docs/assets/branding/`.
- The browser demo uses one native audio element with no initial source. The [local catalog](assets/demo/library.js) includes six offline-rendered MP3s and an independent sample verse. The geometric album covers are original CSS gradients in `styles/demo.css`. The decorative record is CSS in `styles/main.css`. The demo never reads local files.
- The website reads public GitHub repository and release information without credentials. The README downloads badge counts all release asset downloads, including checksums and previews. The website shows a narrower count of stable APK downloads. Neither count measures people or installations. It caches valid results in local storage for one hour. Downloads count published stable assets named `Rewind.apk` or `Rewind-vX.Y.Z.apk` across available release pages, once per asset ID. Updates and repeats count. Deleted releases, drafts, pre-releases, checksums and archives are excluded. Missing data or a failed page leaves the corresponding metric unavailable. Direct downloads work independently.
- The project's MIT License does not replace third-party terms. Historical asset ownership and attribution questions remain open. The current podspec uses MIT. See [licensing](../LICENSING.md).
