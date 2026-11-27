import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { BROWSER_IPC } from '../shared/browser'
import type { AppStatus } from '../shared/ipc'
import { IPC } from '../shared/ipc'
import { BrowserHost } from './browser/host'
import { registerBrowserIpc } from './browser/ipc'
import type { CoreEventFrame } from './core/client'
import { CoreService } from './core/service'
import { DesktopControl } from './control/dispatch'
import { resolveControlPaths } from './control/paths'
import { startControlServer, type ControlServer } from './control/server'
import { registerAppIpc, registerCoreIpc } from './ipc'

app.setName('odela')

let mainWindow: BrowserWindow | null = null
let browserHost: BrowserHost | null = null
let coreService: CoreService | null = null
let controlServer: ControlServer | null = null
let appStatus: AppStatus = { core: 'connecting', version: app.getVersion() }

function broadcastStatus(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(IPC.appStatus, appStatus)
  }
}

function setStatus(next: AppStatus): void {
  appStatus = next
  broadcastStatus()
}

function broadcastCoreEvent(event: CoreEventFrame): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(IPC.coreEvent, event)
  }
}

function broadcastBrowserTabs(): void {
  const tabs = browserHost?.tabs() ?? []
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(BROWSER_IPC.updated, tabs)
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#0d0d0f',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    browserHost?.destroy()
    browserHost = null
    mainWindow = null
  })
  browserHost = new BrowserHost(mainWindow, broadcastBrowserTabs)

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  registerAppIpc(() => appStatus)
  registerCoreIpc(() => coreService)
  registerBrowserIpc(() => browserHost)
  createWindow()

  void (async () => {
    const service = new CoreService()
    coreService = service
    service.onStatus((core) => {
      setStatus({ core, version: app.getVersion() })
    })
    service.onEvent((event) => {
      broadcastCoreEvent(event)
      if (event.type === 'error') console.error('[core]', event)
    })

    try {
      await service.start()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'core unavailable'
      setStatus({ core: 'unavailable', version: app.getVersion(), error: message })
      console.error('[core] connection failed', error)
    }
  })()

  void startControlServer(resolveControlPaths(), new DesktopControl())
    .then((server) => {
      controlServer = server
    })
    .catch((error: unknown) => {
      console.warn('[control] server unavailable', error)
    })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  coreService?.close()
  void controlServer?.close()
  controlServer = null
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
