export interface DesktopSettings {
  harness: 'omp' | 'pi'
  reduceMotion: boolean
  compact: boolean
  turnAlerts: boolean
  approvalAlerts: boolean
}

export const DEFAULT_SETTINGS: DesktopSettings = {
  harness: 'omp',
  reduceMotion: false,
  compact: false,
  turnAlerts: true,
  approvalAlerts: true
}

export const SETTINGS_STORAGE_KEY = 'odela.settings'

export function parseSettings(raw: string | null): DesktopSettings {
  if (!raw) return DEFAULT_SETTINGS

  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return DEFAULT_SETTINGS
    const record = value as Record<string, unknown>

    return {
      harness: record.harness === 'pi' ? 'pi' : DEFAULT_SETTINGS.harness,
      reduceMotion: booleanSetting(record.reduceMotion, DEFAULT_SETTINGS.reduceMotion),
      compact: booleanSetting(record.compact, DEFAULT_SETTINGS.compact),
      turnAlerts: booleanSetting(record.turnAlerts, DEFAULT_SETTINGS.turnAlerts),
      approvalAlerts: booleanSetting(record.approvalAlerts, DEFAULT_SETTINGS.approvalAlerts)
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function loadSettings(): DesktopSettings {
  return parseSettings(localStorage.getItem(SETTINGS_STORAGE_KEY))
}

function booleanSetting(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}
