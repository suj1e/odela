import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ThemeProvider } from './components/theme-provider'
import { installPreviewMock } from './preview/mock'
import './styles.css'

function bootstrap(): void {
  installPreviewMock()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <App />
      </ThemeProvider>
    </StrictMode>
  )
}

bootstrap()
