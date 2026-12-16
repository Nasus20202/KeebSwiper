import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

it('increases APK version codes along main and keeps the same code on a rerun', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'keebswiper-version-'))
  const script = fileURLToPath(new URL('../scripts/android-version-code.mjs', import.meta.url))
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' })
  const commit = (date) =>
    execFileSync('git', ['commit', '--allow-empty', '-qm', 'fixture'], {
      cwd,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Fixture',
        GIT_AUTHOR_EMAIL: 'fixture@example.com',
        GIT_COMMITTER_NAME: 'Fixture',
        GIT_COMMITTER_EMAIL: 'fixture@example.com',
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
      },
    })
  const version = (run) =>
    Number(
      execFileSync(process.execPath, [script], { cwd, env: { ...process.env, GITHUB_RUN_NUMBER: run } }).toString(),
    )
  try {
    git('init', '-q')
    commit('2026-12-15T00:00:00Z')
    expect(version('99')).toBe(1001)
    commit('2026-12-14T00:00:00Z')
    expect(version('100')).toBe(1002)
    expect(version('101')).toBe(1002)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
