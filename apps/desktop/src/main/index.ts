import { app, BrowserWindow, nativeImage, nativeTheme, protocol, type Tray } from 'electron'
import { join } from 'node:path'
import { BROWSER_IPC } from '../shared/browser'
import type { AppStatus } from '../shared/ipc'
import { IPC } from '../shared/ipc'
import { PANE_IPC, type PaneTarget } from '../shared/pane'
import type { RemoteAccessInfo } from '../shared/remote'
import { NOTIFICATION_IPC } from '../shared/notifications'
import { PLUGINS_IPC } from '../shared/plugins'
import { REMOTE_IPC } from '../shared/remote'
import { TERMINAL_IPC } from '../shared/terminal'
import { UPDATER_IPC, type UpdaterState } from '../shared/updater'
import { AttachmentsService } from './attachments/service'
import { registerAttachmentsIpc } from './attachments/ipc'
import { registerBackgroundIpc } from './backgrounds/ipc'
import { registerBackgroundProtocol } from './backgrounds/protocol'
import { BackgroundService } from './backgrounds/service'
import { loadAppIcon } from './app-icon'
import { BrowserHost } from './browser/host'
import { registerBrowserIpc } from './browser/ipc'
import type { CoreEventFrame } from './core/client'
import { CoreService } from './core/service'
import { DesktopControl } from './control/dispatch'
import { resolveControlPaths } from './control/paths'
import { prepareLaunchPath } from './launch-path'
import { startControlServer, type ControlServer } from './control/server'
import { registerFilesIpc } from './files/ipc'
import { FilesService } from './files/service'
import { handleHostToolEvent, handleHostUriEvent } from './host-tools'
import { registerAgentsIpc, registerAppIpc, registerCoreIpc } from './ipc'
import { registerRemoteIpc } from './remote/ipc'
import { RemoteService } from './remote/service'
import { registerSettingsIpc } from './settings/ipc'
import { SettingsStore } from './settings/store'
import { createSpacesStore, registerSpacesIpc } from './spaces'
import { TerminalHost } from './terminal/host'
import { registerTerminalIpc } from './terminal/ipc'
import { registerUpdaterIpc } from './updater/ipc'
import { UpdaterService } from './updater/service'
import { NotificationService } from './notifications'
import { PluginService } from './plugins/service'
import { registerPluginProtocol, registerPluginsIpc } from './plugins/ipc'
import { installContextMenu } from './context-menu'
import { installWindowLinks } from './links'
import { installApplicationMenu } from './menu'
import { destroyTray, installTray, refreshTray } from './tray'
import { DEFAULT_WINDOW_BOUNDS, loadWindowState, trackWindowState } from './window-state'

app.setName('odela')
if (process.platform === 'win32') {
  // Dev runs must not claim the installed app's AUMID: a pinned dev window
  // otherwise makes Windows show Electron's name and icon for odela.
  app.setAppUserModelId(app.isPackaged ? 'org.flooc.odela' : 'org.flooc.odela.dev')
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'odela-plugin',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  },
  {
    scheme: 'odela-background',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true
    }
  }
])

const singleInstance = app.requestSingleInstanceLock()
if (!singleInstance) app.quit()

// Keep the native window chrome on the renderer's canvas token.
// Must stay in sync with --canvas in apps/desktop/src/renderer/src/styles.css.
const WINDOW_TRANSPARENT = process.platform !== 'linux'
const WINDOW_BACKGROUND = { light: '#f3f0e8', dark: '#161618' } as const
const WINDOW_SURFACE = { light: '#fffdf8', dark: '#1d1d20' } as const
const WINDOW_SYMBOL = { light: '#3f3b33', dark: '#f2efe8' } as const
const WINDOW_CONTROLS_BACKGROUND = 'rgba(0, 0, 0, 0)'

// TopBar renders a 44px header (h-11 in
// apps/desktop/src/renderer/src/features/shell/TopBar.tsx). Native macOS
// traffic lights must share that center line. trafficLightPosition is the
// button container origin; the accessibility frame starts one pixel lower.
const TITLEBAR_HEIGHT = 44
const TRAFFIC_LIGHT_POSITION = { x: 12, y: 15 } as const
let titleBarDimmed = false
let windowControlsSide: 'left' | 'right' = process.platform === 'darwin' ? 'left' : 'right'

let mainWindow: BrowserWindow | null = null
let browserHost: BrowserHost | null = null
let terminalHost: TerminalHost | null = null
let coreService: CoreService | null = null
let controlServer: ControlServer | null = null
let updaterService: UpdaterService | null = null
let remoteService: RemoteService | null = null
let settingsStore: SettingsStore | null = null
let backgroundService: BackgroundService | null = null
let tray: Tray | null = null
let quitting = false
let appStatus: AppStatus = { core: 'connecting', version: app.getVersion() }
const filesService = new FilesService()
const attachmentsService = new AttachmentsService()
const notifications = new NotificationService(
  () => mainWindow,
  (sessionId) => mainWindow?.webContents.send(NOTIFICATION_IPC.clicked, { sessionId }),
  (item) => mainWindow?.webContents.send(NOTIFICATION_IPC.inbox, item)
)

function chromeBackground(dark: boolean): string {
  // Controls on the left sit over the sidebar surface; controls on the right
  // sit over the workspace canvas. Linux reports its GTK side to the renderer.
  const palette = windowControlsSide === 'left' ? WINDOW_SURFACE : WINDOW_BACKGROUND
  return dark ? palette.dark : palette.light
}

async function overlaySymbolColor(): Promise<string> {
  const dark = nativeTheme.shouldUseDarkColors
  const fallback = dark ? WINDOW_SYMBOL.dark : WINDOW_SYMBOL.light
  try {
    const settings = await settingsStore?.get()
    const image = settings?.background.mode === 'image' ? settings.background.image : null
    const path = image ? backgroundService?.imagePath(image) : null
    if (!path) return fallback
    const source = nativeImage.createFromPath(path)
    if (source.isEmpty()) return fallback
    const sample = source.resize({ width: 64, height: 64, quality: 'good' })
    const { width, height } = sample.getSize()
    const bitmap = sample.toBitmap()
    const xStart = Math.floor(width * 0.62)
    let total = 0
    let count = 0
    for (let y = 0; y < Math.max(1, Math.floor(height * 0.28)); y += 1) {
      for (let x = xStart; x < width; x += 1) {
        const offset = (y * width + x) * 4
        total += bitmap[offset] + bitmap[offset + 1] + bitmap[offset + 2]
        count += 1
      }
    }
    if (count === 0) return fallback
    const luminance = total / (count * 3) / 255
    return luminance > 0.58 ? WINDOW_SYMBOL.light : WINDOW_SYMBOL.dark
  } catch {
    return fallback
  }
}

function overlayOptions(symbolColor: string): { color: string; symbolColor: string; height: number } {
  return { color: WINDOW_CONTROLS_BACKGROUND, symbolColor, height: TITLEBAR_HEIGHT }
}

function overlayKey(options: { color: string; symbolColor: string; height: number }): string {
  return `${options.color}|${options.symbolColor}|${options.height}`
}

let appliedChrome: { background: string; overlay: string } | null = null

let chromeRevision = 0

async function applyWindowChrome(): Promise<void> {
  const revision = ++chromeRevision
  const dark = nativeTheme.shouldUseDarkColors
  const window = BrowserWindow.getAllWindows()[0]
  if (!window) return
  const symbolColor = await overlaySymbolColor()
  if (revision !== chromeRevision || window.isDestroyed()) return
  const overlay = process.platform === 'darwin' ? null : overlayOptions(symbolColor)
  const key = overlay ? overlayKey(overlay) : ''
  const background = WINDOW_TRANSPARENT ? '#00000000' : chromeBackground(dark)
  if (appliedChrome?.background === background && appliedChrome.overlay === key) return
  if (appliedChrome?.background !== background) window.setBackgroundColor(background)
  if (overlay && appliedChrome?.overlay !== key) window.setTitleBarOverlay(overlay)
  appliedChrome = { background, overlay: key }
}

function setNativeTheme(theme: 'light' | 'dark' | 'system'): void {
  nativeTheme.themeSource = theme
  void applyWindowChrome()
}

function setTitleBarDimmedValue(dimmed: boolean): void {
  if (titleBarDimmed === dimmed) return
  titleBarDimmed = dimmed
  void applyWindowChrome()
}

function setWindowControlsSideValue(side: 'left' | 'right'): void {
  if (windowControlsSide === side) return
  windowControlsSide = side
  void applyWindowChrome()
}

function broadcastStatus(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(IPC.appStatus, appStatus)
  }
}

function broadcastFullscreen(fullscreen: boolean): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(IPC.appFullscreen, fullscreen)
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

function broadcastPluginChanged(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(PLUGINS_IPC.changed)
  }
}

function broadcastUpdaterStatus(state: UpdaterState): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(UPDATER_IPC.status, state)
  }
}

function broadcastRemoteInfo(info: RemoteAccessInfo): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(REMOTE_IPC.info, info)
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

function sendToMainWindow(channel: string): void {
  focusMainWindow()
  mainWindow?.webContents.send(channel)
}

function focusMainWindow(): void {
  if (!mainWindow) {
    if (app.isReady()) createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function createWindow(): void {
  const initialDark = nativeTheme.shouldUseDarkColors
  const saved = loadWindowState()
  // Windows/Linux only: without an explicit window icon the taskbar can fall
  // back to the Electron logo (WM_GETICON stays empty and the shell resolves
  // the process icon itself).
  const icon = process.platform === 'darwin' ? null : loadAppIcon()
  const overlay =
    process.platform === 'darwin'
      ? null
      : overlayOptions(initialDark ? WINDOW_SYMBOL.dark : WINDOW_SYMBOL.light)
  const background = WINDOW_TRANSPARENT ? '#00000000' : chromeBackground(initialDark)
  mainWindow = new BrowserWindow({
    width: saved?.width ?? DEFAULT_WINDOW_BOUNDS.width,
    height: saved?.height ?? DEFAULT_WINDOW_BOUNDS.height,
    ...(saved ? { x: saved.x, y: saved.y } : {}),
    ...(icon ? { icon } : {}),
    minWidth: 960,
    minHeight: 640,
    show: false,
    transparent: WINDOW_TRANSPARENT,
    backgroundColor: background,
    ...(process.platform === 'win32' ? { backgroundMaterial: 'mica' as const } : {}),
    ...(process.platform === 'darwin'
      ? { vibrancy: 'under-window' as const, visualEffectState: 'active' as const }
      : {}),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'darwin' ? { trafficLightPosition: TRAFFIC_LIGHT_POSITION } : {}),
    ...(overlay ? { titleBarOverlay: overlay } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  appliedChrome = { background, overlay: overlay ? overlayKey(overlay) : '' }

  trackWindowState(mainWindow)
  mainWindow.on('enter-full-screen', () => broadcastFullscreen(true))
  mainWindow.on('leave-full-screen', () => broadcastFullscreen(false))
  installApplicationMenu()
  installContextMenu(mainWindow)
  installWindowLinks(mainWindow)
  if (saved?.maximized) mainWindow.maximize()
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('close', (event) => {
    if (tray && !quitting && process.platform !== 'darwin') {
      event.preventDefault()
      mainWindow?.hide()
    }
  })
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

app.whenReady().then(async () => {
  if (!singleInstance) return
  registerAppIpc(
    () => appStatus,
    setNativeTheme,
    setTitleBarDimmedValue,
    setWindowControlsSideValue,
    (preferences) => notifications.setPreferences(preferences),
    () => mainWindow?.isFullScreen() ?? false
  )
  // Resolve the login shell PATH before spawning core or probing agents; a
  // Finder-launched app otherwise inherits launchd's minimal PATH.
  void prepareLaunchPath()
  registerAgentsIpc()
  registerCoreIpc(
    () => coreService,
    (sessions) => {
      filesService.setRoots(sessions.map((session) => session.cwd))
      notifications.setSessions(sessions)
    }
  )
  registerFilesIpc(filesService)
  registerAttachmentsIpc(attachmentsService)
  const pluginService = new PluginService(
    join(app.getPath('userData'), 'plugins'),
    broadcastPluginChanged,
    app.getVersion()
  )
  registerPluginsIpc(pluginService)
  registerPluginProtocol(pluginService)
  try {
    await pluginService.load()
  } catch (error) {
    console.error('[plugins] index load failed', error)
  }
  registerSpacesIpc(createSpacesStore())
  settingsStore = new SettingsStore(join(app.getPath('userData'), 'settings.json'))
  registerSettingsIpc(settingsStore, () => void applyWindowChrome())
  backgroundService = new BackgroundService(
    join(app.getPath('userData'), 'backgrounds'),
    settingsStore
  )
  registerBackgroundIpc(backgroundService, () => void applyWindowChrome())
  registerBackgroundProtocol(backgroundService)
  registerBrowserIpc(() => browserHost)
  registerTerminalIpc(() => terminalHost)
  updaterService = new UpdaterService(broadcastUpdaterStatus, async () => {
    // Both binaries live in resources/bin; a running copy blocks the installer.
    await remoteService?.shutdown()
    await coreService?.shutdown()
  })
  registerUpdaterIpc(() => updaterService)
  remoteService = new RemoteService(broadcastRemoteInfo)
  registerRemoteIpc(() => remoteService)
  createWindow()
  void applyWindowChrome()
  tray = installTray({
    show: focusMainWindow,
    newSession: () => sendToMainWindow(IPC.appNewSession),
    settings: () => sendToMainWindow(IPC.appOpenSettings)
  })
  if (app.isPackaged) {
    setTimeout(() => updaterService?.start(), 5000)
  }

  void (async () => {
    await prepareLaunchPath()
    const service = new CoreService(app.isPackaged ? app.getVersion() : undefined)
    coreService = service
    service.onStatus((core) => {
      setStatus({ core, version: app.getVersion() })
      if (core === 'connected') void remoteService?.start()
    })
    service.onEvent((event) => {
      broadcastCoreEvent(event)
      notifications.handleEvent(event)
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
    else focusMainWindow()
  })
})

app.on('before-quit', () => {
  quitting = true
  destroyTray()
  updaterService?.close()
  coreService?.close()
  remoteService?.close()
  remoteService = null
  void settingsStore?.flush()
  terminalHost?.destroy()
  void controlServer?.close()
  controlServer = null
})

app.on('second-instance', focusMainWindow)

app.on('window-all-closed', () => {
  if (tray) return
  if (process.platform !== 'darwin') app.quit()
})
