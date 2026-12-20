# Rewind website

The landing page is plain HTML, CSS and JavaScript in `docs/`. GitHub Pages serves it at the project path `/Rewind/`. No npm install, build step or custom deployment workflow is needed. Keep every file under `docs/` safe for public access.

## Preview locally

From the repository root on macOS or Linux with Python 3, run the following commands.

```sh
mkdir -p .expo/pages-preview
test -L .expo/pages-preview/Rewind || ln -s "$PWD/docs" .expo/pages-preview/Rewind
python3 -m http.server 8000 --bind 127.0.0.1 --directory .expo/pages-preview
```

Open [the local site](http://127.0.0.1:8000/Rewind/). Check the narrow menu, wheel, themes and APK links. Open [the error page](http://127.0.0.1:8000/Rewind/404.html) directly because the simple server has its own default missing-page response. Stop the server with Ctrl+C.

## Publish with GitHub Pages

Once the site is on the remote `main` branch, a repository admin or maintainer can [configure branch publishing](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

1. Open the Rewind repository on GitHub and go to **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Select **main** and **/docs**, then **Save**.
4. Wait for the Pages deployment to succeed in **Actions**. Check the published address in **Settings → Pages**. Visit [the expected site URL](https://abhinav-anil-5670.github.io/Rewind/) in a private window.
5. Check the images, demo, theme links, latest APK and checksum. Verify that a missing path under `/Rewind/` shows the custom error page with a working home link. Confirm that [the social image](https://abhinav-anil-5670.github.io/Rewind/assets/branding/social-preview.png) and [sitemap](https://abhinav-anil-5670.github.io/Rewind/sitemap.xml) load.
6. Only after verification, uncomment the **Official website** link in the root README and remove its activation note.

Keep `.nojekyll` in place. The canonical URL, social metadata, sitemap and error page assume the project path above. Only the domain root can supply a site-wide `robots.txt`. A push limited to `docs/**` and Markdown files is ignored by the Android release workflow. Changes to the root branding directory still trigger that workflow.

## Content and data

- The screenshots and walkthrough are the existing Android captures. The website uses the approved branding and a byte-for-byte copy of the resized social preview in `docs/assets/branding/`.
- The silent browser demo uses original fictional track data and sample verses in `scripts/demo.js`. The geometric album covers are original CSS gradients in `styles/demo.css`. The decorative record is CSS in `styles/main.css`. The demo never reads local files.
- The website reads public GitHub repository and release information without credentials. It caches valid results in local storage for one hour. Downloads count published stable assets named `Rewind.apk` or `Rewind-vX.Y.Z.apk` across available release pages, once per asset ID. Updates and repeats count. Deleted releases, drafts, pre-releases, checksums and archives are excluded. Missing data or a failed page leaves the corresponding metric unavailable. Direct downloads work independently.
- The project's MIT License does not replace third-party terms. Historical asset ownership and attribution questions and the iOS podspec licensing discrepancy remain open.
