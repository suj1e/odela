import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { c as createTar } from 'tar'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { extractPluginArchive } from './archive'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'odela-archive-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('plugin archive', () => {
  it('extracts regular files and directories', async () => {
    const source = join(root, 'source', 'plugin')
    await mkdir(source, { recursive: true })
    await writeFile(join(source, 'plugin.json'), '{"id":"demo"}\n')
    const archive = join(root, 'plugin.tar.gz')
    await createTar({ gzip: true, file: archive, cwd: join(root, 'source') }, ['plugin'])

    const destination = join(root, 'extracted')
    await extractPluginArchive(archive, destination)
    await expect(readFile(join(destination, 'plugin', 'plugin.json'), 'utf8')).resolves.toBe(
      '{"id":"demo"}\n'
    )
  })

  it.skipIf(process.platform === 'win32')('rejects symlink entries', async () => {
    const source = join(root, 'source', 'plugin')
    await mkdir(source, { recursive: true })
    await writeFile(join(root, 'outside.txt'), 'secret\n')
    await symlink(join(root, 'outside.txt'), join(source, 'leak'))
    const archive = join(root, 'plugin.tar.gz')
    await createTar({ gzip: true, file: archive, cwd: join(root, 'source') }, ['plugin'])

    await expect(extractPluginArchive(archive, join(root, 'extracted'))).rejects.toThrow(
      /unsupported entry/
    )
  })
})
