import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { findPluginRoot, readPluginManifest } from './manifest'

let root: string

const valid = {
  id: 'demo.tab',
  name: 'Demo Tab',
  version: '1.0.0',
  apiVersion: 1,
  main: 'main.js'
}

async function writeManifest(value: unknown): Promise<void> {
  await writeFile(join(root, 'plugin.json'), JSON.stringify(value))
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'odela-manifest-'))
  await writeFile(join(root, 'main.js'), 'export default {}\n')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('plugin manifest', () => {
  it('reads a valid manifest', async () => {
    await writeManifest({ ...valid, styles: ['style.css'], minAppVersion: '1.2.3' })
    await writeFile(join(root, 'style.css'), 'body {}\n')
    await expect(readPluginManifest(root)).resolves.toEqual({
      ...valid,
      styles: ['style.css'],
      minAppVersion: '1.2.3'
    })
  })

  it('reads optional catalog metadata and an icon', async () => {
    await writeManifest({
      ...valid,
      description: 'A tiny tab viewer',
      category: 'Developer tools',
      icon: 'icon.svg'
    })
    await writeFile(join(root, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>\n')
    await expect(readPluginManifest(root)).resolves.toMatchObject({
      description: 'A tiny tab viewer',
      category: 'Developer tools',
      icon: 'icon.svg'
    })
  })

  it('rejects an icon outside the plugin package', async () => {
    await writeManifest({ ...valid, icon: '../icon.png' })
    await expect(readPluginManifest(root)).rejects.toThrow(/escapes/)
  })

  it('rejects an unsupported icon type', async () => {
    await writeManifest({ ...valid, icon: 'icon.exe' })
    await writeFile(join(root, 'icon.exe'), 'not an image')
    await expect(readPluginManifest(root)).rejects.toThrow(/icon/)
  })

  it('rejects an invalid minAppVersion', async () => {
    await writeManifest({ ...valid, minAppVersion: 'latest' })
    await expect(readPluginManifest(root)).rejects.toThrow(/minAppVersion/)
  })

  it('rejects unknown fields', async () => {
    await writeManifest({ ...valid, permissions: ['files'] })
    await expect(readPluginManifest(root)).rejects.toThrow(/unknown field/)
  })

  it('rejects a missing name', async () => {
    await writeManifest({ ...valid, name: undefined })
    await expect(readPluginManifest(root)).rejects.toThrow(/name/)
  })

  it('rejects the reserved builtin namespace', async () => {
    await writeManifest({ ...valid, id: 'odela.builtin.tab-text' })
    await expect(readPluginManifest(root)).rejects.toThrow(/reserved/)
  })

  it('rejects an unsupported api version', async () => {
    await writeManifest({ ...valid, apiVersion: 2 })
    await expect(readPluginManifest(root)).rejects.toThrow(/apiVersion/)
  })

  it('rejects a missing main file', async () => {
    await writeManifest({ ...valid, main: 'missing.js' })
    await expect(readPluginManifest(root)).rejects.toThrow()
  })

  it('rejects non-string styles', async () => {
    await writeManifest({ ...valid, styles: [''] })
    await expect(readPluginManifest(root)).rejects.toThrow(/styles/)
  })

  it('finds a manifest in a single wrapper directory', async () => {
    const wrapper = join(root, 'wrapper')
    await mkdir(wrapper)
    await writeFile(join(wrapper, 'plugin.json'), JSON.stringify(valid))
    await writeFile(join(wrapper, 'main.js'), 'export default {}\n')
    await expect(findPluginRoot(root)).resolves.toBe(wrapper)
  })
})
