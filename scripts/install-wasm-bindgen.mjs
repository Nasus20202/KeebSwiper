import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const lock = readFileSync(new URL('../Cargo.lock', import.meta.url), 'utf8')
const versions = [...lock.matchAll(/^name = "wasm-bindgen"\r?\nversion = "([^"]+)"$/gm)]
if (versions.length !== 1) throw new Error('Expected one wasm-bindgen version in Cargo.lock')

const args = ['install', 'wasm-bindgen-cli', '--locked', '--version', versions[0][1]]
const { GITHUB_PATH, RUNNER_TEMP } = process.env
if (GITHUB_PATH && RUNNER_TEMP) {
  const root = join(RUNNER_TEMP, 'wasm-bindgen')
  args.push('--root', root)
  appendFileSync(GITHUB_PATH, `${join(root, 'bin')}\n`)
}
execFileSync('cargo', args, { stdio: 'inherit' })
