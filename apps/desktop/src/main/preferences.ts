import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_VERSION,
  type Preferences,
  type PreferencesPatch,
} from '@shared/preferences'

export function preferencesFilePath(userDataDir: string): string {
  return join(userDataDir, 'preferences.json')
}

/** 缺字段取默认；类型错误字段回退默认并标记 corrupt；不崩溃。 */
export function normalizePreferences(raw: unknown): { preferences: Preferences; corrupt: boolean } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { preferences: { ...DEFAULT_PREFERENCES }, corrupt: true }
  }
  const record = raw as Record<string, unknown>
  let corrupt = record.version !== PREFERENCES_VERSION
  const readBool = (key: keyof Omit<Preferences, 'version'>): boolean => {
    if (typeof record[key] === 'boolean') return record[key] as boolean
    if (record[key] !== undefined) corrupt = true
    return DEFAULT_PREFERENCES[key]
  }
  return {
    preferences: {
      version: PREFERENCES_VERSION,
      closeToTray: readBool('closeToTray'),
      notificationsEnabled: readBool('notificationsEnabled'),
      globalShortcutEnabled: readBool('globalShortcutEnabled'),
      autoCheckUpdates: readBool('autoCheckUpdates'),
      showBotInHerdrApp: readBool('showBotInHerdrApp'),
    },
    corrupt,
  }
}

export function sanitizePreferencesPatch(patch: unknown): PreferencesPatch {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) return {}
  const record = patch as Record<string, unknown>
  const out: PreferencesPatch = {}
  for (const key of [
    'closeToTray',
    'notificationsEnabled',
    'globalShortcutEnabled',
    'autoCheckUpdates',
    'showBotInHerdrApp',
  ] as const) {
    if (typeof record[key] === 'boolean') out[key] = record[key]
  }
  return out
}

/** main 单写者：preferences.json 原子写（临时文件 + rename），损坏回退默认。 */
export class PreferencesStore {
  private current: Preferences = { ...DEFAULT_PREFERENCES }

  constructor(
    private readonly filePath: string,
    private readonly warn: (message: string) => void = () => undefined,
  ) {}

  load(): Preferences {
    if (!existsSync(this.filePath)) {
      this.current = { ...DEFAULT_PREFERENCES }
      this.persist(this.current)
      return this.get()
    }
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.filePath, 'utf8'))
      const { preferences, corrupt } = normalizePreferences(parsed)
      if (corrupt) this.warn('preferences.json 内容无效，已回退默认值')
      this.current = preferences
      return this.get()
    } catch {
      this.warn('preferences.json 无法解析，已回退默认值')
      this.current = { ...DEFAULT_PREFERENCES }
      return this.get()
    }
  }

  get(): Preferences {
    return { ...this.current }
  }

  update(patch: PreferencesPatch): Preferences {
    const clean = sanitizePreferencesPatch(patch)
    this.current = { ...this.current, ...clean, version: PREFERENCES_VERSION }
    this.persist(this.current)
    return this.get()
  }

  private persist(preferences: Preferences): void {
    const dir = dirname(this.filePath)
    mkdirSync(dir, { recursive: true })
    const temp = `${this.filePath}.tmp`
    writeFileSync(temp, `${JSON.stringify(preferences, null, 2)}\n`, 'utf8')
    renameSync(temp, this.filePath)
  }
}
