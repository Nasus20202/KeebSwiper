# KeebSwiper

Discover mechanical keyboards one swipe at a time, then find a board, switches, keycaps, plate and stabilizers that suit your taste. KeebSwiper is a local-first Tauri 2 app with a React UI and a Rust recommendation engine. There is no KeebSwiper backend or account.

## Try the web build

Download the `keebswiper-web` artifact from this repository's [CI workflow](https://github.com/Nasus20202/KeebSwiper/actions/workflows/ci.yml) and extract it. In the directory containing its `index.html`, run `python3 -m http.server 4173` and open <http://localhost:4173>. The build can also be deployed to any static host; opening `index.html` directly from disk will not load the WASM module.

## Build from source

Install Node.js 26.15.0 LTS with npm and Rustup. Rustup uses the pinned Rust toolchain and components from `rust-toolchain.toml`.

```sh
node scripts/install-wasm-bindgen.mjs
npm ci
npm run dev       # http://localhost:1420
npm run build     # static site in dist/
npm run preview   # serve dist/ at http://localhost:4173
```

### Desktop

Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS, including WebKitGTK 4.1 on Linux. Run `npm run tauri -- dev` to develop, or `npm run tauri -- build` to package KeebSwiper.

### Installers and release signing

Download the installer for your device from [GitHub Releases](https://github.com/Nasus20202/KeebSwiper/releases):

- **Android:** Open `KeebSwiper-universal.apk` on your device. Android may ask you to allow installs from your browser or file manager.
- **Linux (x86-64):** Use the AppImage, `.deb` for Debian/Ubuntu, or `.rpm` for RPM-based distributions.
- **Windows (x86-64):** Use the `.msi` or NSIS setup `.exe`.

The release workflow runs on pushes to `main` and can also be started manually on `main`. Each successful run publishes all installers together under `v<version>-<shortsha>-<run-id>.<attempt>`; reruns never replace an existing release. CI requires all four repository Actions secrets to sign the Android APK:

- `ANDROID_KEYSTORE_BASE64`: the release keystore file, base64-encoded.
- `ANDROID_KEYSTORE_PASSWORD`: the keystore password.
- `ANDROID_KEY_ALIAS`: the alias of the signing key in the keystore.
- `ANDROID_KEY_PASSWORD`: the signing key password.

If any secret is missing, CI does not publish the release. Keep the release keystore backed up and use the same key across releases so Android can update existing installations.

### Android development

The Android Studio project is generated locally under `src-tauri/gen/android`; it is not checked in. Install JDK 17, the Android SDK (Platform 37.0), and an Android NDK, then set `JAVA_HOME`, `ANDROID_HOME`, and `NDK_HOME` as described in the [Tauri Android setup](https://v2.tauri.app/start/prerequisites/#android).

```sh
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
npm run tauri -- android init --ci --skip-targets-install
npm run tauri -- android dev
npm run tauri -- android build --apk
```

### iOS

On macOS, install Xcode and the [Tauri iOS prerequisites](https://v2.tauri.app/start/prerequisites/#ios). Generate the platform project on that Mac before building. For installation on a physical device, set `APPLE_DEVELOPMENT_TEAM` to your signing team.

```sh
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
npm run tauri -- ios init
npm run tauri -- ios dev
npm run tauri -- ios build
```

## Using KeebSwiper

- **Swipe:** left to pass, right to like, up to super like. Scroll down or use the details button to see the build specs. Buttons and arrow keys are alternative controls. A slider on wide photos and videos lets you pan without casting a vote.
- **Filters:** exclude layouts, switch types, sound profiles and case materials, set a budget, or filter to cards with playable media. Select **Apply filters** to update the deck.
- **My likes:** open any keyboard you liked or super liked, including after a restart.
- **Suggestions:** search for a keyboard or browse live posts ranked by personal fit. The app also searches enabled sources using your strongest learned traits and mixes those results into the swipe deck. Save posts and check the original source before buying.
- **Profile:** see learned traits, configure sources, manage autoplay, or clear swipes and saved builds.

The engine trains an online logistic regression model on each build's known features. Passes count as negative feedback, and super likes carry more weight than likes. Posts without technical specs are still browsable, but absent traits do not train the model. Your history, filters and optional source configuration are stored on-device. Browser and Tauri profiles are separate.

### Content sources

| Source         | Configuration                                                                         | Limits                                                                                                                                                                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reddit         | Comma-separated subreddits; optional approved Reddit installed-app client ID in Tauri | Public JSON can be blocked (including on some datacenter networks or by browser CORS). The optional native OAuth path requests a read token. It requires an approved Reddit app and has not been verified with real credentials.                                          |
| YouTube Shorts | Search phrase, optional channel IDs or @handles, and optional YouTube Data API key    | A configured key takes precedence. Native builds can search with InnerTube without a key, fall back to public Shorts pages, and use configured channel Shorts and RSS. The web build requires an API key; its short-duration filter can also return short regular videos. |

No catalog photos, clips, or typing recordings are bundled. The app parses details from post text; a field stays **Unknown** when it isn't stated. Reddit galleries can contain multiple photos, and Reddit video uses HLS audio when available. Browsers and providers can block autoplay with sound; use the player or open the original post if necessary.

The native app caches public KeyboarDB and KeyLabDB entries on-device, uses some of those models as Reddit and YouTube search terms, and adds matching database specs to Details without replacing what the post states. Suggestions include database keyboards and switches. Recent swipes carry more weight, similar suggestions are spaced apart, and one catalog search is reserved for exploration.

YouTube clips play inline on the web and in the native app when YouTube and the webview allow playback. If the player reports an error, choose **Open on YouTube** to play the clip externally.

**Optional YouTube key:** In [Google Cloud Console](https://console.cloud.google.com/), select a project, enable **YouTube Data API v3**, and create an API key under **APIs & Services → Credentials**. Restrict the key to the YouTube Data API v3; for web use, restrict allowed websites to the origin running the app where possible. Enter the key in **Profile → Sources**. The app stores it locally and sends it to Google only for API requests; it is never committed or bundled. Local storage is not a secure vault, so use a dedicated, restricted key rather than a shared or privileged credential. Automatic searching and pagination use API quota.

## Verification and specifications

```sh
cargo fmt --all --check
cargo test --locked -p keeb-engine
npm run format:check
npm run lint
npm test
npm run build
npm run icons
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo clippy --locked -p keeb-engine --target wasm32-unknown-unknown -- -D warnings
```

CI verifies that Tauri can generate the Android project from a clean checkout. Launcher icons are generated from `design/icon.svg` before Tauri CLI commands and desktop checks.

### OpenSpec

[Capability specs](openspec/specs/) describe shipped behavior. Review them in every PR and update the relevant specs in the same PR as a behavior change. See [AGENTS.md](AGENTS.md) for the contributing checklist and Conventional Commits convention.

After `npm ci`, start a change with `npm exec -- openspec new change <name>`, or use the project's `openspec-propose` agent skill. Write the proposal, design, spec deltas, and tasks before implementation. As work finishes, tick off the tasks and run:

```sh
npm exec -- openspec validate <name> --strict --type change
npm exec -- openspec archive <name> --yes
npm run spec:check
```

Archive applies the deltas to the canonical specs. Review the resulting spec and archive diff. Agents can use the `openspec-archive-change` skill instead of the archive command. CI runs the same strict validation for specs and active changes and checks that archived tasks are complete.
