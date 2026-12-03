import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import { setLanguage } from '@/i18n'
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  loadSettings,
  type DesktopSettings
} from './settings'
import { applyAppearance } from './appearance'

interface SettingsContextValue {
  settings: DesktopSettings
  set: <K extends keyof DesktopSettings>(key: K, value: DesktopSettings[K]) => void
  reset: () => void
}

const SettingsContext = createContext<SettingsContextValue | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [settings, setSettings] = useState<DesktopSettings>(loadSettings)

  useEffect(() => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
    applyAppearance(settings)
    setLanguage(settings.language)
    void window.odela.app.setLanguage(settings.language)
    void window.odela.app.setNotifications({
      turnAlerts: settings.turnAlerts,
      approvalAlerts: settings.approvalAlerts
    })
  }, [settings])

  const set = useCallback(
    <K extends keyof DesktopSettings>(key: K, value: DesktopSettings[K]): void => {
      setSettings((current) => ({ ...current, [key]: value }))
    },
    []
  )

  const reset = useCallback((): void => setSettings(DEFAULT_SETTINGS), [])

  const value = useMemo(() => ({ settings, set, reset }), [settings, set, reset])

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext)
  if (!value) throw new Error('useSettings must be used inside SettingsProvider')
  return value
}
