import { createServer, type Server } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { c as createTar } from 'tar'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PluginService } from './service'

let root: string
let source: string
let server: Server | null = null

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'odela-plugins-'))
  source = join(root, 'source', 'demo-plugin')
  await mkdir(source, { recursive: true })
  await writeFile(
    join(source, 'plugin.json'),
    JSON.stringify({
      id: 'demo.tab',
      name: 'Demo Tab',
      version: '1.0.0',
      apiVersion: 1,
      main: 'main.js'
    })
  )
  await writeFile(join(source, 'main.js'), 'export default { manifest: {}, activate() {} }\n')
})

afterEach(async () => {
  server?.close()
  server = null
  await rm(root, { recursive: true, force: true })
})

describe('plugin installer', () => {
  it('installs a plugin from a tarball URL and serves its files', async () => {
    const archive = join(root, 'plugin.tar.gz')
    await createTar({ gzip: true, file: archive, cwd: join(root, 'source') }, ['demo-plugin'])

    server = createServer(async (_request, response) => {
      response.end(await readFile(archive))
    })
    const listening = Promise.withResolvers<void>()
    server.listen(0, '127.0.0.1', () => listening.resolve())
    await listening.promise
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no test port')

    const service = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    const preview = await service.preview(
      `http://127.0.0.1:${address.port}/plugin.tar.gz`
    )
    expect(preview.manifest.id).toBe('demo.tab')
    expect(preview.archiveSha256).toMatch(/^[a-f0-9]{64}$/)
    const plugin = await service.installPreview(preview.token)
    expect(plugin.manifest.id).toBe('demo.tab')
    expect(plugin.mainUrl).toBe('odela-plugin://demo.tab/main.js')
    expect(plugin.archiveSha256).toBe(preview.archiveSha256)
    expect(plugin.rollback).toBeNull()
    expect(await service.filePath('demo.tab', 'main.js')).toContain('main.js')
    await expect(service.installPreview(preview.token)).rejects.toThrow(/expired/)
  })

  it('keeps catalog metadata and serves the icon while disabled', async () => {
    await writeFile(join(source, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>\n')
    await writeFile(
      join(source, 'plugin.json'),
      JSON.stringify({
        id: 'demo.tab',
        name: 'Demo Tab',
        version: '1.0.0',
        apiVersion: 1,
        main: 'main.js',
        description: 'A tiny tab viewer',
        category: 'Developer tools',
        icon: 'icon.svg'
      })
    )
    const service = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    const plugin = await service.installLocal(source)
    expect(plugin.manifest).toMatchObject({
      description: 'A tiny tab viewer',
      category: 'Developer tools',
      icon: 'icon.svg'
    })
    expect(plugin.iconUrl).toBe('odela-plugin://demo.tab/icon.svg')
    await service.setEnabled('demo.tab', false)
    await expect(service.filePath('demo.tab', 'icon.svg')).resolves.toContain('icon.svg')
    await expect(service.filePath('demo.tab', 'main.js')).rejects.toThrow(/not enabled/)
  })

  it('loads local development folders and can disable them', async () => {
    const service = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    const plugin = await service.installLocal(source)
    expect(plugin.source.kind).toBe('local')
    expect(await service.filePath('demo.tab', 'plugin.json')).toContain('plugin.json')
    await service.setEnabled('demo.tab', false)
    await expect(service.filePath('demo.tab', 'plugin.json')).rejects.toThrow(/not enabled/)
  })

  it('loads the index for a fresh service instance', async () => {
    const service = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    await service.installLocal(source)

    const reloaded = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    await expect(reloaded.list()).resolves.toHaveLength(1)
  })

  it('preserves the disabled state when reinstalling the same id', async () => {
    const service = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    await service.installLocal(source)
    await service.setEnabled('demo.tab', false)

    await expect(service.installLocal(source)).resolves.toMatchObject({ enabled: false })
  })

  it('rejects an invalid manifest before recording the plugin', async () => {
    const service = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    await writeFile(
      join(source, 'plugin.json'),
      JSON.stringify({ id: 'demo.tab', version: '1.0.0', apiVersion: 1, main: 'main.js' })
    )
    await expect(service.installLocal(source)).rejects.toThrow(/name/)
    await expect(service.list()).resolves.toEqual([])
  })

  it.skipIf(process.platform === 'win32')('rejects symlinks that escape the plugin', async () => {
    const outside = join(root, 'outside.txt')
    await writeFile(outside, 'secret\n')
    await symlink(outside, join(source, 'leak'))
    const service = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    await service.installLocal(source)

    await expect(service.filePath('demo.tab', 'leak')).rejects.toThrow(/escapes/)
  })

  it('rejects a plugin that needs a newer app', async () => {
    await writeFile(
      join(source, 'plugin.json'),
      JSON.stringify({
        id: 'demo.tab',
        name: 'Demo Tab',
        version: '1.0.0',
        apiVersion: 1,
        main: 'main.js',
        minAppVersion: '9.0.0'
      })
    )
    const service = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    await expect(service.previewLocal(source)).rejects.toThrow(/newer/)
  })

  it('disables an installed plugin after an app downgrade', async () => {
    await writeFile(
      join(source, 'plugin.json'),
      JSON.stringify({
        id: 'demo.tab',
        name: 'Demo Tab',
        version: '1.0.0',
        apiVersion: 1,
        main: 'main.js',
        minAppVersion: '2.0.0'
      })
    )
    const installer = new PluginService(join(root, 'installed'), () => undefined, '2.0.0')
    await installer.installLocal(source)

    const downgraded = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    const [plugin] = await downgraded.list()
    expect(plugin).toMatchObject({ enabled: false })
    expect(plugin?.blockedReason).toMatch(/newer/)
    await expect(downgraded.setEnabled('demo.tab', true)).rejects.toThrow(/newer/)
  })

  it('updates and rolls back a managed plugin', async () => {
    async function makeArchive(version: string, body: string): Promise<string> {
      const directory = join(root, `v${version}`, 'demo-plugin')
      await mkdir(directory, { recursive: true })
      await writeFile(
        join(directory, 'plugin.json'),
        JSON.stringify({
          id: 'demo.tab',
          name: 'Demo Tab',
          version,
          apiVersion: 1,
          main: 'main.js'
        })
      )
      await writeFile(join(directory, 'main.js'), body)
      const archive = join(root, `v${version}.tar.gz`)
      await createTar({ gzip: true, file: archive, cwd: join(root, `v${version}`) }, ['demo-plugin'])
      return archive
    }

    let current = await makeArchive('1.0.0', 'export const version = "1"\n')
    const nextArchive = await makeArchive('2.0.0', 'export const version = "2"\n')
    server = createServer(async (_request, response) => {
      response.end(await readFile(current))
    })
    const listening = Promise.withResolvers<void>()
    server.listen(0, '127.0.0.1', () => listening.resolve())
    await listening.promise
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no test port')
    const url = `http://127.0.0.1:${address.port}/plugin.tar.gz`

    const service = new PluginService(join(root, 'installed'), () => undefined, '1.0.0')
    await expect(service.install(url)).resolves.toMatchObject({ manifest: { version: '1.0.0' } })

    current = nextArchive
    const updated = await service.update('demo.tab')
    expect(updated.manifest.version).toBe('2.0.0')
    expect(updated.rollback).toMatchObject({ version: '1.0.0' })
    await expect(readFile(await service.filePath('demo.tab', 'main.js'), 'utf8')).resolves.toContain(
      '"2"'
    )

    const rolledBack = await service.rollback('demo.tab')
    expect(rolledBack.manifest.version).toBe('1.0.0')
    expect(rolledBack.rollback).toMatchObject({ version: '2.0.0' })
    await expect(readFile(await service.filePath('demo.tab', 'main.js'), 'utf8')).resolves.toContain(
      '"1"'
    )
  })
})
