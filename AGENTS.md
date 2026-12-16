# KeebSwiper agent and contributor guide

## Repository layout

- `src/`: React UI, source discovery, and local persistence.
- `core/`: Rust recommendation engine and spec extraction, compiled to WASM.
- `src-tauri/`: native Tauri app and platform capabilities.
- `openspec/`: canonical capability specs, proposed changes, and archives.
- `.github/`: CI, PR title validation, and releases.

## Before pushing

Use the pinned Node and Rust toolchains documented in the README. From a clean checkout, run:

```sh
node scripts/install-wasm-bindgen.mjs
npm ci
npm run spec:check
npm run format:check
npm run lint
cargo fmt --all --check
cargo test --locked -p keeb-engine
npm test
npm run build
npm run tauri -- android init --ci --skip-targets-install
test -f src-tauri/gen/android/app/src/main/AndroidManifest.xml
npm run icons
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo clippy --locked -p keeb-engine --target wasm32-unknown-unknown -- -D warnings
```

## Changes and releases

- Review the relevant OpenSpec specs for every PR. Propose changes to requirements before implementing them, and land the updated specs and completed change archive in the same PR. For changes with no requirement impact, say so in the PR rather than rewriting specs. Follow the [OpenSpec workflow](README.md#openspec).
- Use [Conventional Commits](https://www.conventionalcommits.org/) for commits and PR titles, e.g. `fix(catalog): preserve cached pages`. Common types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, and `ci`.
- Pin direct dependencies exactly where the ecosystem supports it and lock them. Use standard Renovate managers for recognized manifests. For hard-coded versions that Renovate cannot discover, add a `# renovate:` annotation with a matching custom manager. Pin GitHub Actions to a full SHA with a version comment.
- Do not commit generated `src-tauri/gen/android` sources, secrets, HAR cookies or tokens, or production catalog/media. Use sanitized test fixtures.
- Native releases contain a signed universal Android APK, Linux AppImage/DEB/RPM, and Windows EXE/MSI. CI separately uploads the static `keebswiper-web` artifact.
