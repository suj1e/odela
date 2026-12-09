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
import { DEFAULT_SETTINGS, type DesktopSettings } from '../../../../shared/settings'
import { applyAppearance } from './appearance'

interface SettingsContextValue {
  settings: DesktopSettings
  set: <K extends keyof DesktopSettings>(key: K, value: DesktopSettings[K]) => void
  setMany: (patch: Partial<DesktopSettings>) => void
  reset: () => Promise<void>
}

const SettingsContext = createContext<SettingsContextValue | null>(null)

export function SettingsProvider({
  initial = DEFAULT_SETTINGS,
  children
}: {
  initial?: DesktopSettings
  children: ReactNode
}): React.JSX.Element {
  const [settings, setSettings] = useState<DesktopSettings>(initial)

  useEffect(() => {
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
      void window.odela.settings.update({ [key]: value })
    },
    []
  )

  const reset = useCallback(async (): Promise<void> => {
    const next = await window.odela.settings.reset()
    setSettings(next)
  }, [])

  const setMany = useCallback((patch: Partial<DesktopSettings>): void => {
    setSettings((current) => ({ ...current, ...patch }))
    void window.odela.settings.update(patch)
  }, [])

  const value = useMemo(() => ({ settings, set, setMany, reset }), [settings, set, setMany, reset])

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext)
  if (!value) throw new Error('useSettings must be used inside SettingsProvider')
  return value
}
