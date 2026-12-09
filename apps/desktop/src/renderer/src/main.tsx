import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { PluginProvider } from './plugins/PluginProvider'
import { ThemeProvider } from './components/theme-provider'
import { installPreviewMock } from './preview/mock'
import { applyAppearance } from './features/settings/appearance'
import { SettingsProvider } from './features/settings/SettingsContext'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { initI18n } from './i18n'
import './assets/fonts/fonts.css'
import './styles.css'

async function bootstrap(): Promise<void> {
  installPreviewMock()
  let settings = DEFAULT_SETTINGS
  try {
    settings = await window.odela.settings.get()
  } catch {
    // First launch or an unreadable settings file falls back to defaults.
  }
  applyAppearance(settings)
  initI18n(settings.language)
  void window.odela.app.setLanguage(settings.language)

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <SettingsProvider initial={settings}>
          <PluginProvider>
            <App />
          </PluginProvider>
        </SettingsProvider>
      </ThemeProvider>
    </StrictMode>
  )
}

void bootstrap()
