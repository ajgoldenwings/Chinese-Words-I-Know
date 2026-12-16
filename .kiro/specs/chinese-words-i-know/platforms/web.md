# Platform: Web

← [Design](../design.md)

## Status

Primary platform for this version.

## Build

- Framework: Angular 22 (standalone components)
- Build tool: Angular CLI (esbuild application builder)
- Command: `ng build --configuration production --base-href /`
- Output: static HTML/JS/CSS in `dist/`
- Source: `src/web/` (set as `sourceRoot` in `angular.json`). Shared logic is imported from `src/shared/` through the `@shared/*` path alias
- Assets: the top-level `assets/` folder is copied into the build by an `assets` glob in `angular.json`

## Hosting under a subpath

The site was first served from a GitHub Pages subpath and now lives at the domain root. The rules below still hold, so the app works under either:

1. Build with an explicit `--base-href` (`/` on the custom domain)
2. Asset URLs are always relative (`assets/...`) and resolve against `<base href>`. They never start with `/`
3. The router uses hash location (`withHashLocation()`). The static host has no server-side rewrites, so a refresh on a deep link would otherwise return a 404

## Deployment

- Host: S3 behind CloudFront at `https://chinese.anthonyjamespearson.com`. See [Custom Domain Deploy](../../custom-domain-deploy/design.md)
- Deploy: `aws s3 sync` and a CloudFront invalidation on every push to `main`
- Full pipeline: [CI/CD](../cloud/ci-cd.md)

## Asset URL scheme

Assets are served from the build output with relative paths, prefixed by `environment.assetBaseUrl`. The prefix is an empty string while assets are bundled and becomes the CDN URL when assets move to S3 + CloudFront.

- Images: `assets/images/words/<slug>.png`
- Audio: `assets/audio/words/<slug>/<slug>-<speed>.mp3`

`AudioService` and `ImageService` build these paths at runtime. See [Audio](../content/audio.md) and [Images](../content/images.md).

## Logo, favicon, and boot image
- The logo files live in `assets/images/logo/` and are served at `assets/images/logo/...` like every other asset. See [Logo](../content/logo.md)
- `src/web/index.html` links the favicon (`.ico` and PNG), the Apple touch icon, the web app manifest, and a theme color. All links are relative
- `src/web/public/manifest.webmanifest` sets the app name, `start_url` and `scope` of `./`, `display: standalone`, the theme and background colors, and the icons. Its paths are relative, so it works under the `/<repo>/` subpath
- The boot image is inside `<app-root>` in `index.html`. It shows while the app loads, and Angular replaces it on start
- The web build has no `favicon.ico` in `src/web/public/`. The logo folder is the only source for icons

## Audio playback

- Uses the native `HTMLAudioElement`. No third-party library
- Browsers block audio until the user has interacted with the page. iOS Safari is stricter: it only lets an audio element play outside a tap if that same element has already played from a tap
- `AudioService` therefore reuses **one** `HTMLAudioElement` for every sound and changes its `src`. It never creates a new element per sound
- `AudioService` is created when the app starts (an app initializer), so it is listening before the first tap. The first tap or key press anywhere in the app plays a tenth of a second of silence on that element. This unlocks it, so sounds that start outside a tap (the Listen + Tap word that plays when a round starts after a screen change) are allowed
- Replaying the recording already in the element rewinds it to `0` (`currentTime`) instead of setting `src` again. Setting `src` makes the browser reload and decode the file, which delays the sound by several hundred milliseconds in Safari
- The flashcard card uses `touch-action: manipulation`, so mobile browsers never hold a tap back while checking for a double-tap zoom
- `AudioService` reads no setting. Flashcards check `flashcardAudio` before playing; Listen + Tap always plays (its setting only shows the Repeat button)
- If a `play()` call is still rejected, `AudioService` resolves silently and the next tap tries again

## Offline (PWA)

The app registers an Angular service worker so it keeps working without a connection after the first load.

- The app shell (HTML, JS, CSS, the manifest) and the logo files in `assets/images/logo/` are precached
- Images and audio are cached at runtime on first use (cache-first). They are not precached, because the full set is about 310 MB
- The very first load needs a connection
- A new app version activates on the next launch, or immediately when a parent taps **Check for updates** in the settings panel (`SwUpdate.checkForUpdate()`, then `activateUpdate()` and a page reload). The button is hidden when the service worker is not enabled. See [Progressive Disclosure](../ux/progressive-disclosure.md#check-for-updates)
- Cached words work offline. Uncached words show the emoji fallback and play no audio
- Future: a "download for offline" action per category

## Local storage

- Progress and settings are persisted to `localStorage`
- Scope is per origin, so progress is tied to the domain the app is served from (`https://chinese.anthonyjamespearson.com`). Moving from the old `github.io` origin does not carry local progress over; signed-in sync restores it
- Clearing site data removes local progress. Cloud sync (see [Cloud Sync](../cloud/sync.md)) is the backup. Settings are local-only in this version

## Error handling

Toast, modal, inline, and full-screen error treatments are rendered as in-page UI. See [Error Handling](../ux/error-handling.md).

## Size limits

The S3 bucket has no practical size limit; the old GitHub Pages cap was 1 GB. The initial asset bundle is within that limit. See [Asset Hosting](../content/asset-hosting.md) for the point at which assets move to S3 + CloudFront.
