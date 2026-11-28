import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { GitStatus } from '../../shared/files'
import { readGitDiff, readGitStatus } from './git'
import { emptyGitStatus, gitStatusFromError, parseGitStatus } from './git-parse'

const cleanup: Array<() => Promise<void>> = []

afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((run) => run()))
})

function status(records: string[], prefix = ''): GitStatus {
  return parseGitStatus(`${records.join('\0')}\0`, prefix)
}

describe('parseGitStatus', () => {
  it('reads branch headers', () => {
    const result = status([
      '# branch.oid 1111111111111111111111111111111111111111',
      '# branch.head main',
      '# branch.upstream origin/main',
      '# branch.ab +2 -1'
    ])

    expect(result).toMatchObject({
      isRepo: true,
      branch: 'main',
      detached: false,
      initial: false,
      ahead: 2,
      behind: 1,
      files: []
    })
  })

  it('handles initial and detached repositories', () => {
    expect(status(['# branch.oid (initial)', '# branch.head main']).initial).toBe(true)
    const detached = status(['# branch.oid abcdef', '# branch.head (detached)'])
    expect(detached.detached).toBe(true)
    expect(detached.branch).toBeNull()
  })

  it('parses modified, added, renamed and untracked entries', () => {
    const result = status([
      '# branch.head main',
      '1 .M N... 100644 100644 100644 aaaa bbbb src/modified file.ts',
      '1 A. N... 000000 100644 100644 0000 aaaa src/added.ts',
      '2 R. N... 100644 100644 100644 aaaa bbbb R100 src/new name.ts',
      'src/old name.ts',
      '? docs/untracked.md'
    ])

    expect(result.files).toHaveLength(4)
    expect(result.files.map((file) => file.path)).toEqual([
      'docs/untracked.md',
      'src/added.ts',
      'src/modified file.ts',
      'src/new name.ts'
    ])

    const modified = result.files.find((file) => file.path === 'src/modified file.ts')
    expect(modified).toMatchObject({
      index: '.',
      worktree: 'M',
      kind: 'modified',
      staged: false,
      unstaged: true,
      untracked: false
    })

    const added = result.files.find((file) => file.path === 'src/added.ts')
    expect(added).toMatchObject({ index: 'A', worktree: '.', kind: 'added', staged: true })

    const renamed = result.files.find((file) => file.path === 'src/new name.ts')
    expect(renamed).toMatchObject({
      kind: 'renamed',
      staged: true,
      origPath: 'src/old name.ts'
    })

    const untracked = result.files.find((file) => file.path === 'docs/untracked.md')
    expect(untracked).toMatchObject({ kind: 'untracked', untracked: true, unstaged: true })
  })

  it('marks both staged and unstaged changes on the same file', () => {
    const [file] = status(['1 MM N... 100644 100644 100644 aaaa bbbb file.txt']).files
    expect(file).toMatchObject({ index: 'M', worktree: 'M', staged: true, unstaged: true })
  })

  it('detects conflicted entries', () => {
    const [file] = status(['u UU N... 100644 100644 100644 100644 aaaa bbbb cccc conflict.txt']).files
    expect(file).toMatchObject({ kind: 'conflicted', staged: false, unstaged: false })
  })

  it('drops paths outside the workspace prefix and strips the prefix', () => {
    const result = status(
      [
        '1 .M N... 100644 100644 100644 aaaa bbbb sub/inside.txt',
        '1 .M N... 100644 100644 100644 aaaa bbbb outside.txt',
        '2 R. N... 100644 100644 100644 aaaa bbbb R100 sub/new.txt',
        'outside-old.txt',
        '2 R. N... 100644 100644 100644 aaaa bbbb R100 sub/moved.txt',
        'sub/old.txt',
        '? sub/untracked.txt'
      ],
      'sub/'
    )

    expect(result.files.map((file) => file.path)).toEqual([
      'inside.txt',
      'moved.txt',
      'new.txt',
      'untracked.txt'
    ])
    expect(result.files.find((file) => file.path === 'new.txt')?.origPath).toBeUndefined()
    expect(result.files.find((file) => file.path === 'moved.txt')?.origPath).toBe('old.txt')
  })

  it('ignores malformed records', () => {
    const result = status(['1 incomplete', '2 incomplete', 'u ff', 'garbage', '? '])
    expect(result.files).toEqual([])
  })
})

describe('gitStatusFromError', () => {
  it('recognises the not-a-repository error', () => {
    expect(gitStatusFromError('fatal: not a git repository (or any of the parent directories)')).toBe(
      true
    )
    expect(gitStatusFromError('fatal: bad revision')).toBe(false)
  })
})

describe('readGitStatus and readGitDiff', () => {
  async function repo(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'odela-files-git-'))
    cleanup.push(() => rm(dir, { recursive: true, force: true }))
    execFileSync('git', ['init', '-q'], { cwd: dir })
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir })
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir })
    await writeFile(join(dir, 'tracked.txt'), 'one\n')
    execFileSync('git', ['add', 'tracked.txt'], { cwd: dir })
    execFileSync('git', ['commit', '-qm', 'init'], { cwd: dir })
    return dir
  }

  it('reports status and produces a unified diff', async () => {
    const dir = await repo()
    await writeFile(join(dir, 'tracked.txt'), 'one\ntwo\n')
    await writeFile(join(dir, 'untracked.txt'), 'new\n')

    const status = await readGitStatus(dir)
    expect(status.isRepo).toBe(true)
    expect(status.branch).toBeTruthy()
    expect(status.files.map((file) => file.path)).toEqual(['tracked.txt', 'untracked.txt'])

    const diff = await readGitDiff(dir, { path: 'tracked.txt' })
    expect(diff.text).toContain('diff --git a/tracked.txt b/tracked.txt')
    expect(diff.text).toContain('+two')
    expect(diff.truncated).toBe(false)

    const untracked = await readGitDiff(dir, { path: 'untracked.txt', untracked: true })
    expect(untracked.untracked).toBe(true)
    expect(untracked.text).toContain('+new')
  })

  it('limits status and diffs to the workspace prefix', async () => {
    const dir = await repo()
    execFileSync('git', ['mv', 'tracked.txt', 'moved.txt'], { cwd: dir })
    execFileSync('git', ['commit', '-qm', 'move'], { cwd: dir })
    const nested = join(dir, 'nested')
    await mkdir(nested)
    await writeFile(join(nested, 'inside.txt'), 'inside\n')
    await writeFile(join(dir, 'moved.txt'), 'outside\n')
    execFileSync('git', ['add', 'nested/inside.txt'], { cwd: dir })

    const status = await readGitStatus(nested)
    expect(status.files.map((file) => file.path)).toEqual(['inside.txt'])

    const diff = await readGitDiff(nested, { path: 'inside.txt', staged: true })
    expect(diff.text).toContain('+inside')
    expect(diff.text).not.toContain('outside')
  })

  it('reports not-a-repository as a clean status', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'odela-files-nogit-'))
    cleanup.push(() => rm(dir, { recursive: true, force: true }))
    expect(await readGitStatus(dir)).toEqual(emptyGitStatus())
  })
})
