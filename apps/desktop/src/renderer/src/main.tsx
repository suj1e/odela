import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import './app.css'
import App from './App'
import { createDesktopBridge } from '@/bridge/desktop-bridge'
import { AppStore } from '@/state/app-store'

const container = document.getElementById('root')
const root = createRoot(container!)

if (!window.odela) {
  root.render(
    <div className="flex h-screen w-full items-center justify-center bg-background p-6 text-center text-sm text-foreground">
      无法初始化桌面桥接，请重新启动 odela。
    </div>,
  )
} else {
  const store = new AppStore(createDesktopBridge(window.odela))
  root.render(
    <StrictMode>
      <App store={store} />
    </StrictMode>,
  )
}
