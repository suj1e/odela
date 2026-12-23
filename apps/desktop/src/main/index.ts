import { app, BrowserWindow } from 'electron'
import { applyDockIcon } from './app-icon'
import { DaemonClient } from './daemon-client'
import { resolveDaemonEndpoint } from './daemon-endpoint'
import { startDaemonIfNeeded } from './daemon-launcher'
import { resolveProductVersion } from './product-version'
import { registerIpcHandlers } from './ipc'
import { createMainWindow } from './window'

let mainWindow: BrowserWindow | null = null
let disposeIpc: (() => void) | null = null
let offStatus: (() => void) | null = null
let offConnectFailure: (() => void) | null = null
const endpoint = resolveDaemonEndpoint()
const client = new DaemonClient(endpoint)

let outageHandled = false
let launchInFlight = false

function launchOptions() {
  return {
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    executablePath: app.getPath('exe'),
  }
}

function maybeStartDaemon(): void {
  if (launchInFlight || outageHandled) return
  outageHandled = true
  launchInFlight = true
  client.setConnectionHint('正在尝试自动启动 odelad daemon…')
  void startDaemonIfNeeded(launchOptions(), endpoint)
    .then((hint) => {
      if (hint) client.setConnectionHint(hint)
    })
    .finally(() => {
      launchInFlight = false
    })
}

app.whenReady().then(() => {
  applyDockIcon()
  disposeIpc = registerIpcHandlers({
    client,
    getWindow: () => mainWindow,
    desktopInfo: () => ({
      version: resolveProductVersion(app.isPackaged, app.getVersion(), app.getAppPath(), __dirname),
      platform: process.platform,
    }),
    onReconnect: () => {
      // 手动重试允许在上次自动拉起失败后再次尝试。
      outageHandled = false
    },
  })
  offStatus = client.onConnectionStatus((status) => {
    if (status.state === 'connected') outageHandled = false
  })
  offConnectFailure = client.onConnectFailure(() => {
    if (outageHandled) return
    maybeStartDaemon()
  })
  mainWindow = createMainWindow()
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  client.start()
})

app.on('window-all-closed', () => {
  app.quit()
})

app.on('before-quit', () => {
  offConnectFailure?.()
  offConnectFailure = null
  offStatus?.()
  offStatus = null
  disposeIpc?.()
  disposeIpc = null
  client.stop()
})
