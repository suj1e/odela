import { app, BrowserWindow, nativeImage, nativeTheme } from 'electron'
import { join } from 'node:path'
import { BROWSER_IPC } from '../shared/browser'
import type { AppStatus } from '../shared/ipc'
import { IPC } from '../shared/ipc'
import { PANE_IPC, type PaneTarget } from '../shared/pane'
import { TERMINAL_IPC } from '../shared/terminal'
import { UPDATER_IPC, type UpdaterState } from '../shared/updater'
import { BrowserHost } from './browser/host'
import { registerBrowserIpc } from './browser/ipc'
import type { CoreEventFrame } from './core/client'
import { CoreService } from './core/service'
import { DesktopControl } from './control/dispatch'
import { resolveControlPaths } from './control/paths'
import { startControlServer, type ControlServer } from './control/server'
import { registerFilesIpc } from './files/ipc'
import { FilesService } from './files/service'
import { handleHostToolEvent, handleHostUriEvent } from './host-tools'
import { registerAppIpc, registerCoreIpc } from './ipc'
import { createSpacesStore, registerSpacesIpc } from './spaces'
import { TerminalHost } from './terminal/host'
import { registerTerminalIpc } from './terminal/ipc'
import { registerUpdaterIpc } from './updater/ipc'
import { UpdaterService } from './updater/service'

app.setName('odela')

// Keep the native window chrome on the renderer's canvas token.
// Must stay in sync with --canvas in apps/desktop/src/renderer/src/styles.css.
const WINDOW_BACKGROUND = { light: '#fbfaf6', dark: '#161618' } as const
const WINDOW_SYMBOL = { light: '#3f3b33', dark: '#f2efe8' } as const

let mainWindow: BrowserWindow | null = null
let browserHost: BrowserHost | null = null
let terminalHost: TerminalHost | null = null
let coreService: CoreService | null = null
let controlServer: ControlServer | null = null
let updaterService: UpdaterService | null = null
let appStatus: AppStatus = { core: 'connecting', version: app.getVersion() }
const filesService = new FilesService()

function applyDockIcon(): void {
  if (process.platform !== 'darwin' || !app.dock) return
  const iconPath = app.isPackaged
    ? join(process.resourcesPath, 'icon-mac.png')
    : join(__dirname, '../../resources/icon-mac.png')
  const image = nativeImage.createFromPath(iconPath)
  if (image.isEmpty()) {
    console.warn('[dock] icon unavailable', iconPath)
    return
  }
  // macOS derives a dark variant for the legacy .icns bundle icon that turns
  // the light face details nearly black on a dark Dock. Pin the high-contrast
  // icon so the Dock stays legible in both appearances.
  app.dock.setIcon(image)
}

function setNativeTheme(theme: 'light' | 'dark' | 'system'): void {
  nativeTheme.themeSource = theme
  const dark = theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors)
  const window = BrowserWindow.getAllWindows()[0]
  if (!window) return
  window.setBackgroundColor(dark ? WINDOW_BACKGROUND.dark : WINDOW_BACKGROUND.light)
  if (process.platform !== 'darwin') {
    window.setTitleBarOverlay({
      color: dark ? WINDOW_BACKGROUND.dark : WINDOW_BACKGROUND.light,
      symbolColor: dark ? WINDOW_SYMBOL.dark : WINDOW_SYMBOL.light,
      height: 36
    })
  }
}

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

function broadcastTerminalData(id: string, data: string): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(TERMINAL_IPC.data, { id, data })
  }
}

function broadcastTerminalExit(id: string, exitCode: number, signal?: number): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(TERMINAL_IPC.exit, { id, exitCode, signal })
  }
}

function broadcastUpdaterStatus(state: UpdaterState): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(UPDATER_IPC.status, state)
  }
}

function openPane(pane: PaneTarget, path?: string): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(PANE_IPC.open, { pane, path })
  }
}

function closePane(pane: PaneTarget): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(PANE_IPC.close, { pane })
  }
}

function createWindow(): void {
  const initialDark = nativeTheme.shouldUseDarkColors
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'darwin'
      ? {}
      : {
          titleBarOverlay: {
            color: initialDark ? WINDOW_BACKGROUND.dark : WINDOW_BACKGROUND.light,
            symbolColor: initialDark ? WINDOW_SYMBOL.dark : WINDOW_SYMBOL.light,
            height: 36
          }
        }),
    backgroundColor: initialDark ? WINDOW_BACKGROUND.dark : WINDOW_BACKGROUND.light,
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
    terminalHost?.destroy()
    browserHost = null
    terminalHost = null
    mainWindow = null
  })
  browserHost = new BrowserHost(mainWindow, broadcastBrowserTabs)
  terminalHost = new TerminalHost(broadcastTerminalData, broadcastTerminalExit)

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  registerAppIpc(() => appStatus, setNativeTheme)
  registerCoreIpc(
    () => coreService,
    (sessions) => filesService.setRoots(sessions.map((session) => session.cwd))
  )
  registerFilesIpc(filesService)
  registerSpacesIpc(createSpacesStore())
  registerBrowserIpc(() => browserHost)
  registerTerminalIpc(() => terminalHost)
  updaterService = new UpdaterService(broadcastUpdaterStatus)
  registerUpdaterIpc(() => updaterService)
  applyDockIcon()
  createWindow()
  if (app.isPackaged) {
    setTimeout(() => void updaterService?.check(), 5000)
  }

  void (async () => {
    const service = new CoreService()
    coreService = service
    service.onStatus((core) => {
      setStatus({ core, version: app.getVersion() })
    })
    service.onEvent((event) => {
      broadcastCoreEvent(event)
      if (event.type === 'host.uri.requested') {
        void handleHostUriEvent(event, service, filesService).catch((error) =>
          console.error('[host uri]', error)
        )
      }
      if (event.type === 'host.tool.requested') {
        void handleHostToolEvent(
          event,
          service,
          filesService,
          () => browserHost,
          () => openPane('browser')
        ).catch((error) =>
          console.error('[host tool]', error)
        )
      }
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

  void startControlServer(
    resolveControlPaths(),
    new DesktopControl({
      getBrowser: () => browserHost,
      getCore: () => coreService,
      files: filesService,
      openPane,
      closePane
    })
  )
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
  terminalHost?.destroy()
  void controlServer?.close()
  controlServer = null
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
