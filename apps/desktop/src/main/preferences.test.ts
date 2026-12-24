import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_PREFERENCES } from '@shared/preferences'
import {
  PreferencesStore,
  normalizePreferences,
  preferencesFilePath,
  sanitizePreferencesPatch,
} from './preferences'

function tempFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'odela-prefs-'))
  return preferencesFilePath(dir)
}

describe('preferences store (ADR-0028)', () => {
  it('normalizes defaults and flags corrupt/partial data', () => {
    expect(normalizePreferences(null)).toEqual({ preferences: DEFAULT_PREFERENCES, corrupt: true })
    const partial = normalizePreferences({ version: 1, closeToTray: false, notificationsEnabled: 'yes' })
    expect(partial.corrupt).toBe(true)
    expect(partial.preferences).toEqual({
      ...DEFAULT_PREFERENCES,
      closeToTray: false,
      showBotInHerdrApp: true,
    })
    expect(
      normalizePreferences({
        version: 1,
        closeToTray: false,
        notificationsEnabled: false,
        globalShortcutEnabled: false,
        autoCheckUpdates: false,
        showBotInHerdrApp: false,
      }).corrupt,
    ).toBe(false)
  })

  it('creates defaults on first load, persists updates atomically and sanitizes patches', () => {
    const file = tempFile()
    const store = new PreferencesStore(file)
    expect(store.load()).toEqual(DEFAULT_PREFERENCES)
    expect(existsSync(file)).toBe(true)
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    expect(raw).toEqual(DEFAULT_PREFERENCES)
    expect(raw).not.toHaveProperty('launchAtLogin')
    expect(raw).not.toHaveProperty('quitOnClose')
    expect(raw.showBotInHerdrApp).toBe(true)

    const updated = store.update({
      closeToTray: false,
      notificationsEnabled: false,
      showBotInHerdrApp: false,
      bogus: true,
    } as never)
    expect(updated).toEqual({
      ...DEFAULT_PREFERENCES,
      closeToTray: false,
      notificationsEnabled: false,
      showBotInHerdrApp: false,
    })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(updated)
    expect(
      sanitizePreferencesPatch({
        version: 2,
        closeToTray: 'x',
        autoCheckUpdates: false,
        showBotInHerdrApp: false,
      }),
    ).toEqual({ autoCheckUpdates: false, showBotInHerdrApp: false })
  })

  it('falls back to defaults on corrupt JSON without crashing', () => {
    const file = tempFile()
    writeFileSync(file, '{not json', 'utf8')
    const warnings: string[] = []
    const store = new PreferencesStore(file, (message) => warnings.push(message))
    expect(store.load()).toEqual(DEFAULT_PREFERENCES)
    expect(warnings.length).toBe(1)
  })
})
