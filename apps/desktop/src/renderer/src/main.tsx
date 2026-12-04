import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { PluginProvider } from './plugins/PluginProvider'
import { ThemeProvider } from './components/theme-provider'
import { installPreviewMock } from './preview/mock'
import { applyAppearance } from './features/settings/appearance'
import { SettingsProvider } from './features/settings/SettingsContext'
import { loadSettings } from './features/settings/settings'
import { initI18n } from './i18n'
import './assets/fonts/fonts.css'
import './styles.css'

function bootstrap(): void {
  installPreviewMock()
  const settings = loadSettings()
  applyAppearance(settings)
  initI18n(settings.language)
  void window.odela.app.setLanguage(settings.language)

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <SettingsProvider>
          <PluginProvider>
            <App />
          </PluginProvider>
        </SettingsProvider>
      </ThemeProvider>
    </StrictMode>
  )
}

bootstrap()
