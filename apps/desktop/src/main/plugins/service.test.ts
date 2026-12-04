import { createServer, type Server } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no test port')

    const service = new PluginService(join(root, 'installed'), () => undefined)
    const plugin = await service.install(
      `http://127.0.0.1:${address.port}/plugin.tar.gz`
    )
    expect(plugin.manifest.id).toBe('demo.tab')
    expect(plugin.mainUrl).toBe('odela-plugin://demo.tab/main.js')
    expect(await service.filePath('demo.tab', 'main.js')).toContain('main.js')
  })

  it('loads local development folders and can disable them', async () => {
    const service = new PluginService(join(root, 'installed'), () => undefined)
    const plugin = await service.installLocal(source)
    expect(plugin.source.kind).toBe('local')
    expect(await service.filePath('demo.tab', 'plugin.json')).toContain('plugin.json')
    await service.setEnabled('demo.tab', false)
    await expect(service.filePath('demo.tab', 'plugin.json')).rejects.toThrow(/not enabled/)
  })
})
