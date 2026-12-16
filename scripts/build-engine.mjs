import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cwd = fileURLToPath(new URL('..', import.meta.url))
const target = fileURLToPath(new URL('../target', import.meta.url))
execFileSync(
  'cargo',
  ['build', '-p', 'keeb-engine', '--target', 'wasm32-unknown-unknown', '--release', '--target-dir', target, '--locked'],
  { cwd, stdio: 'inherit' },
)
execFileSync(
  'wasm-bindgen',
  ['--target', 'web', '--out-dir', 'src/engine/generated', 'target/wasm32-unknown-unknown/release/keeb_engine.wasm'],
  { cwd, stdio: 'inherit' },
)
