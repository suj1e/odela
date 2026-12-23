export const PREFERENCES_VERSION = 1 as const

export interface Preferences {
  version: 1
  closeToTray: boolean
  notificationsEnabled: boolean
  globalShortcutEnabled: boolean
  autoCheckUpdates: boolean
}

export type PreferencesPatch = Partial<Omit<Preferences, 'version'>>

export const DEFAULT_PREFERENCES: Preferences = {
  version: PREFERENCES_VERSION,
  closeToTray: true,
  notificationsEnabled: true,
  globalShortcutEnabled: true,
  autoCheckUpdates: true,
}
