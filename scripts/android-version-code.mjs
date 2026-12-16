import { execFileSync } from 'node:child_process'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
if (git('rev-parse', '--is-shallow-repository') !== 'false') {
  throw new Error('Android release versioning requires a full Git checkout.')
}

// APKs published before automatic versioning used versionCode 1000.
console.log(1000 + Number(git('rev-list', '--first-parent', '--count', 'HEAD')))
