import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FilesService } from './service'

let tempRoot: string
let workspace: string
let outside: string
let service: FilesService

beforeEach(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), 'odela-files-test-'))
  workspace = join(tempRoot, 'workspace')
  outside = join(tempRoot, 'outside')
  await mkdir(workspace)
  await mkdir(outside)
  await writeFile(join(outside, 'secret.txt'), 'outside secret')
  service = new FilesService()
  service.setRoots([workspace])
})

afterEach(async () => {
  await rm(tempRoot, { recursive: true, force: true })
})

describe('filesystem sandbox', () => {
  it('rejects parent-directory traversal for every operation', async () => {
    await writeFile(join(workspace, 'moved.txt'), 'inside')
    await expect(service.list(workspace, '..')).rejects.toThrow(/escapes workspace/)
    await expect(service.read(workspace, '../outside/secret.txt')).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.read(workspace, join(outside, 'secret.txt'))).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.metadata(workspace, '../outside')).rejects.toThrow(/escapes workspace/)
    await expect(service.write(workspace, '../escape.txt', 'x')).rejects.toThrow(/escapes workspace/)
    await expect(service.createFile(workspace, '../escape.txt')).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.createDirectory(workspace, '../escape')).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.rename(workspace, '../outside/secret.txt', 'stolen.txt')).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.rename(workspace, 'moved.txt', '../outside/moved.txt')).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.remove(workspace, '../outside/secret.txt')).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.gitDiff(workspace, { path: '../outside/secret.txt' })).rejects.toThrow(
      /escapes workspace/
    )
    expect(await readFile(join(outside, 'secret.txt'), 'utf8')).toBe('outside secret')
  })

  it('rejects symlinks pointing outside the workspace', async () => {
    await writeFile(join(workspace, 'inside.txt'), 'inside')
    await symlink(outside, join(workspace, 'outside-dir'))
    await symlink(join(outside, 'secret.txt'), join(workspace, 'secret-link'))

    await expect(service.list(workspace, 'outside-dir')).rejects.toThrow(/escapes workspace/)
    await expect(service.read(workspace, 'outside-dir/secret.txt')).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.write(workspace, 'outside-dir/new.txt', 'x')).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.write(workspace, 'outside-dir/missing/new.txt', 'x')).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.createFile(workspace, 'outside-dir/new.txt')).rejects.toThrow(
      /escapes workspace/
    )
    await expect(service.read(workspace, 'secret-link')).rejects.toThrow(/escapes workspace/)
    await expect(service.write(workspace, 'secret-link', 'overwritten')).rejects.toThrow(
      /escapes workspace/
    )
    expect(await readFile(join(outside, 'secret.txt'), 'utf8')).toBe('outside secret')
    expect(await stat(join(workspace, 'inside.txt'))).toBeTruthy()
  })

  it('refuses to write through a dangling symlink', async () => {
    await symlink(join(outside, 'phantom.txt'), join(workspace, 'dangling'))
    await expect(service.write(workspace, 'dangling', 'x')).rejects.toThrow(/not accessible/)
    await expect(readFile(join(outside, 'phantom.txt'), 'utf8')).rejects.toThrow()
  })

  it('refuses to modify the workspace root itself', async () => {
    await expect(service.remove(workspace, '')).rejects.toThrow(/root/)
    await expect(service.rename(workspace, '', 'renamed')).rejects.toThrow(/root/)
  })

  it('rejects unknown workspaces', async () => {
    const other = join(tempRoot, 'other')
    await mkdir(other)
    await expect(service.list(other, '')).rejects.toThrow(/not allowed/)
  })
})

describe('documents outside the workspace sandbox', () => {
  it('resolves, opens and saves user-selected files anywhere on disk', async () => {
    const target = join(outside, 'secret.txt')
    const resolved = await service.resolveDocument(workspace, target)
    expect(resolved).toBe(await realpath(target))

    expect(await service.openDocument(resolved)).toMatchObject({
      path: await realpath(target),
      name: 'secret.txt',
      content: 'outside secret'
    })

    await service.writeDocument(resolved, 'edited outside')
    expect(await readFile(target, 'utf8')).toBe('edited outside')
  })

  it('rejects directories for document tabs', async () => {
    await expect(service.resolveDocument(workspace, outside)).rejects.toThrow(/not a file/)
    await expect(service.openDocument(outside)).rejects.toThrow(/not a file/)
  })
})

describe('filesystem operations', () => {
  it('lists entries with metadata, directories first', async () => {
    await mkdir(join(workspace, 'src'))
    await writeFile(join(workspace, 'src', 'app.ts'), 'console.log(1)\n')
    await writeFile(join(workspace, 'readme.md'), '# hi\n')
    await mkdir(join(workspace, 'node_modules'))
    await writeFile(join(workspace, 'node_modules', 'hidden.js'), 'x')

    expect((await service.list(workspace, '')).map((entry) => entry.name)).toEqual([
      'src',
      'readme.md'
    ])

    const entries = await service.list(workspace, 'src')
    expect(entries[0]).toMatchObject({ name: 'app.ts', path: 'src/app.ts', type: 'file' })
    expect(entries[0]?.size).toBe('console.log(1)\n'.length)
    expect(entries[0]?.modifiedAt).toBeTypeOf('number')
  })

  it('reads, writes, creates, renames and removes inside the workspace', async () => {
    await writeFile(join(workspace, 'note.txt'), 'v1')
    expect(await service.read(workspace, 'note.txt')).toEqual({
      path: 'note.txt',
      content: 'v1'
    })

    await service.write(workspace, 'note.txt', 'v2')
    expect((await service.read(workspace, 'note.txt')).content).toBe('v2')

    await service.createDirectory(workspace, 'drafts')
    await service.createFile(workspace, 'drafts/new.txt')
    await expect(service.createFile(workspace, 'drafts/new.txt')).rejects.toThrow()
    await expect(service.createDirectory(workspace, 'drafts')).rejects.toThrow()

    await service.rename(workspace, 'drafts/new.txt', 'drafts/renamed.txt')
    expect((await service.metadata(workspace, 'drafts/renamed.txt')).path).toBe(
      'drafts/renamed.txt'
    )
    await expect(service.rename(workspace, 'drafts/renamed.txt', 'note.txt')).rejects.toThrow(
      /already exists/
    )

    await service.remove(workspace, 'drafts/renamed.txt')
    await expect(service.read(workspace, 'drafts/renamed.txt')).rejects.toThrow(/does not exist/)

    await service.createFile(workspace, 'drafts/keep.txt')
    await expect(service.remove(workspace, 'drafts')).rejects.toThrow()
  })

  it('follows symlinks that stay inside the workspace', async () => {
    await writeFile(join(workspace, 'inside.txt'), 'inside')
    await symlink(join(workspace, 'inside.txt'), join(workspace, 'alias.txt'))
    expect((await service.read(workspace, 'alias.txt')).content).toBe('inside')
    expect(await service.metadata(workspace, 'alias.txt')).toMatchObject({
      path: 'alias.txt',
      type: 'symlink'
    })
  })

  it('searches the workspace recursively without following symlinks', async () => {
    await mkdir(join(workspace, 'src', 'payments'), { recursive: true })
    await mkdir(join(workspace, 'node_modules'))
    await writeFile(join(workspace, 'src', 'payments', 'refund.ts'), 'refund')
    await writeFile(join(workspace, 'README.md'), 'readme')
    await writeFile(join(workspace, 'node_modules', 'refund.js'), 'hidden')
    await symlink(join(outside, 'secret.txt'), join(workspace, 'secret-link'))

    const results = await service.search(workspace, 'refund')
    expect(results.map((entry) => entry.path)).toEqual(['src/payments/refund.ts'])
    expect(await service.absolutePath(workspace, 'src/payments/refund.ts')).toBe(
      await realpath(join(workspace, 'src', 'payments', 'refund.ts'))
    )
    await expect(service.absolutePath(workspace, '../outside/secret.txt')).rejects.toThrow(
      /escapes workspace/
    )
  })

  it('returns directories and files for a workspace search', async () => {
    await mkdir(join(workspace, 'src'))
    await writeFile(join(workspace, 'src', 'index.ts'), 'index')

    const results = await service.search(workspace, 'src')
    expect(results).toMatchObject([
      { path: 'src', type: 'directory' },
      { path: 'src/index.ts', type: 'file' }
    ])
  })

  it('reads supported images as data URLs and rejects other files', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1WQAAAAASUVORK5CYII=',
      'base64'
    )
    await writeFile(join(workspace, 'icon.png'), png)
    await writeFile(join(workspace, 'notes.txt'), 'hello')

    expect(await service.readImage(workspace, 'icon.png')).toMatchObject({
      path: 'icon.png',
      mime: 'image/png'
    })
    await expect(service.readImage(workspace, 'notes.txt')).rejects.toThrow(/unsupported image/)
  })

  it('reports a clean status for a workspace that is not a git repository', async () => {
    expect(await service.gitStatus(workspace)).toMatchObject({ isRepo: false, files: [] })
  })

  it('diffs tracked files that were deleted', async () => {
    execFileSync('git', ['init', '-q'], { cwd: workspace })
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: workspace })
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: workspace })
    await writeFile(join(workspace, 'gone.txt'), 'old\n')
    execFileSync('git', ['add', 'gone.txt'], { cwd: workspace })
    execFileSync('git', ['commit', '-qm', 'init'], { cwd: workspace })
    await rm(join(workspace, 'gone.txt'))

    const status = await service.gitStatus(workspace)
    expect(status.files).toMatchObject([{ path: 'gone.txt', kind: 'deleted' }])

    const diff = await service.gitDiff(workspace, { path: 'gone.txt' })
    expect(diff.text).toContain('-old')
  })
})
