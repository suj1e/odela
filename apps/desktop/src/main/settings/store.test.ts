import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../shared/settings'
import { SettingsStore } from './store'

let root: string
let file: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'odela-settings-'))
  file = join(root, 'settings.json')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('SettingsStore', () => {
  it('starts from defaults when the file is missing', async () => {
    await expect(new SettingsStore(file).get()).resolves.toEqual(DEFAULT_SETTINGS)
  })

  it('persists validated settings updates', async () => {
    const store = new SettingsStore(file)
    const next = await store.update({ language: 'zh-CN', turnAlerts: false })
    expect(next.language).toBe('zh-CN')
    expect(next.turnAlerts).toBe(false)
    expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({
      version: 1,
      language: 'zh-CN',
      turnAlerts: false
    })
    await expect(new SettingsStore(file).get()).resolves.toMatchObject({
      language: 'zh-CN',
      turnAlerts: false
    })
  })

  it('resets to defaults', async () => {
    const store = new SettingsStore(file)
    await store.update({ language: 'zh-CN' })
    await expect(store.reset()).resolves.toEqual(DEFAULT_SETTINGS)
    await expect(new SettingsStore(file).get()).resolves.toEqual(DEFAULT_SETTINGS)
  })
})
