# KeebSwiper

Discover mechanical keyboards one swipe at a time, then find a board, switches, keycaps, plate and stabilizers that suit your taste. KeebSwiper is a local-first Tauri 2 app with a React UI and a Rust recommendation engine. There is no KeebSwiper backend or account.

## Try the web build

Download the `keebswiper-web` artifact from this repository's [CI workflow](https://github.com/Nasus20202/KeebSwiper/actions/workflows/ci.yml) and extract it. In the directory containing its `index.html`, run `python3 -m http.server 4173` and open <http://localhost:4173>. The build can also be deployed to any static host; opening `index.html` directly from disk will not load the WASM module.

## Build from source

Install Node.js 24 LTS with npm, and a current stable Rust toolchain:

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --locked --version 0.2.130
npm ci
npm run dev       # http://localhost:1420
npm run build     # static site in dist/
npm run preview   # serve dist/ at http://localhost:4173
```

### Desktop

Install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS, including WebKitGTK 4.1 on Linux. Run `npm run tauri -- dev` to develop, or `npm run tauri -- build` to package KeebSwiper.

### Android

The Android Studio project is checked in under `src-tauri/gen/android`. Install JDK 17, the Android SDK (Platform 37.0), and an Android NDK, then set `JAVA_HOME`, `ANDROID_HOME`, and `NDK_HOME` as described in the [Tauri Android setup](https://v2.tauri.app/start/prerequisites/#android).

```sh
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
npm run tauri -- android dev
npm run tauri -- android build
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
- **Filters:** exclude layouts, switch types, sound profiles and case materials, set a budget, or filter to cards with playable media. Select **Apply filters** to update the deck and refresh enabled sources.
- **My likes:** open any keyboard you liked or super liked, including after a restart.
- **Suggestions:** see complete sample configurations ranked by personal fit, with approximate USD prices and explanations. Save favorites and inspect each build before buying; prices and component choices are indicative, not live quotes.
- **Profile:** see learned traits, manage autoplay, or clear swipes and saved builds.

The engine trains an online logistic regression model on each build's known features. Passes count as negative feedback, and super likes carry more weight than likes. Posts without technical specs are still browsable, but absent traits do not train the model. Your history, filters and optional source configuration are stored on-device. Browser and Tauri profiles are separate.

### Content sources

| Source | Configuration | Limits |
| --- | --- | --- |
| Curated catalog | Enabled by default; no internet required after loading the app | A starter catalog of example configurations and real boards, not an exhaustive product database. Images marked as illustrations are not product photos. |
| Reddit | Comma-separated subreddit names | Public listings may be blocked or rate-limited by Reddit. Tauri requests Reddit directly from Rust, while the browser depends on Reddit's CORS policy. |
| YouTube Shorts | Public Shorts links or a search phrase and optional restricted YouTube Data API key | The API's short-duration search includes short regular videos; manually added `/shorts/` links are actual Shorts. An entered key is stored locally and sent to Google. Use a restricted key, not a shared secret. |
| Instagram Reels | Public Reel links | No automated search; private or embedding-disabled posts must be opened on the provider. |
| TikTok | Full public `/@handle/video/id` links | Metadata is requested through TikTok oEmbed when available. No automated search. |

Some browsers and embedded players will only play sound after a tap. Card previews attempt autoplay by default, and social players have their own controls. Synthesized previews illustrate approximate sound profiles; they aren't recordings of the configured board. The Keychron V1 Ultra has a recorded typing sample by [C40115](https://commons.wikimedia.org/wiki/File:Typing_on_Keychron_V1_Ultra_(Red_Linear_Switch).wav), excerpted and converted to mono MP3 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The Keychron K8 photo is by [Triple-green](https://commons.wikimedia.org/wiki/File:Keychron_K8_Non-Backlight_Wireless_Mechanical_Keyboard.jpg), resized and converted to WebP under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).

## Verification and specifications

```sh
cargo fmt --all --check
cargo test --locked -p keeb-engine
npm test
npm run build
cargo check --locked -p keebswiper
```

See [Discovery](openspec/specs/discovery/spec.md) and [Taste profile](openspec/specs/taste-profile/spec.md) for the OpenSpec requirements.
