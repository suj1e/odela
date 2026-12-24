import { app, BrowserWindow, globalShortcut, protocol } from 'electron'
import { IPC_CHANNELS, type BridgeEvent, type DesktopInfo, type UiReportState } from '@shared/bridge'
import { DEFAULT_HERDR_STATUS } from '@shared/herdr'
import type { UpdaterState } from '@shared/updater'
import { applyDockIcon } from './app-icon'
import { createAttachmentProtocolHandler } from './attachment-protocol'
import { BotDirectory } from './bot-directory'
import { HerdrIntegration } from './herdr-integration'
import { runHerdrCommand } from './herdr-cli'
import type { DaemonClient } from './daemon-client'
import { startDaemonIfNeeded } from './daemon-launcher'
import { registerIpcHandlers } from './ipc'
import {
  bindMainWindow,
  bindRuntimeDaemon,
  buildDesktopCapabilities,
  resolveBotName,
  confirmInstallDialog,
  createRuntimeAttachments,
  createRuntimeNotifier,
  openSystemNotificationSettings,
} from './runtime-helpers'
import type { DesktopNotifier } from './notifications'
import { PreferencesStore, preferencesFilePath } from './preferences'
import { resolveProductVersion } from './product-version'
import { ShortcutController } from './shortcuts'
import { createTrayController, type TrayHandle } from './tray'
import { createUpdaterRuntime, type UpdaterRuntime } from './updater/electron-updater'
import { createMainWindow } from './window'
import { isWindowUsable } from './window-behavior'

/** 桌面主进程运行时：窗口/托盘/快捷键/通知/偏好/附件/更新与 IPC 装配。 */
export class DesktopRuntime {
  private readonly directory = new BotDirectory()
  private mainWindow: BrowserWindow | null = null
  private disposeIpc: (() => void) | null = null
  private disposeDaemonBinding: (() => void) | null = null
  private tray: TrayHandle | null = null
  private shortcut: ShortcutController | null = null
  private updater: UpdaterRuntime | null = null
  private notifier: DesktopNotifier | null = null
  private herdr: HerdrIntegration | null = null
  private showBotInHerdrApp = true
  private preferencesStore: PreferencesStore | null = null
  private desktopInfo: DesktopInfo = { version: '0.0.0', platform: process.platform }
  private updaterState: UpdaterState = { status: 'disabled', version: '0.0.0' }
  private isQuitting = false
  private outageHandled = false
  private launchInFlight = false
  private unreadTotal = 0

  constructor(
    private readonly client: DaemonClient,
    private readonly endpoint: string,
  ) {}

  async start(): Promise<void> {
    applyDockIcon()
    if (process.platform === 'win32') {
      app.setAppUserModelId(app.isPackaged ? 'com.odela.desktop' : 'com.odela.desktop.dev')
    }
    const userData = app.getPath('userData')
    this.preferencesStore = new PreferencesStore(preferencesFilePath(userData), (message) => {
      console.warn(`[preferences] ${message}`)
    })
    const preferences = this.preferencesStore.load()
    this.desktopInfo = {
      version: resolveProductVersion(app.isPackaged, app.getVersion(), app.getAppPath(), __dirname),
      platform: process.platform,
    }
    this.updater = createUpdaterRuntime({
      currentVersion: this.desktopInfo.version,
      userDataDir: userData,
      autoCheckUpdates: preferences.autoCheckUpdates,
      onState: (state) => this.handleUpdaterState(state),
      onBeforeInstall: () => {
        this.isQuitting = true
      },
    })
    this.updaterState = this.updater.controller.getState()
    this.showBotInHerdrApp = preferences.showBotInHerdrApp
    this.herdr = new HerdrIntegration({
      getPreferences: () => this.preferencesStore?.get() ?? preferences,
      getBots: () => this.client.listBots(),
      getWorkspaceRoot: async () => (await this.client.configGet()).workspace_root,
      run: (args) => runHerdrCommand(args),
      onStatus: (status) => this.sendBridgeEvent({ type: 'herdr-status', status }),
    })
    this.tray = createTrayController({
      onToggleWindow: () => this.toggleMainWindow(),
      onOpenSettings: () => {
        this.showMainWindow()
        this.sendBridgeEvent({ type: 'open-settings' })
      },
      onCheckUpdate: () => {
        void this.updater?.controller.check()
      },
      onRestartUpdate: () => void this.confirmAndInstall(),
      onOpenDownloadPage: () => {
        void this.updater?.openDownloadPage()
      },
      onQuit: () => this.quitApp(),
    })
    this.notifier = createRuntimeNotifier({
      getPreferences: () => this.preferencesStore?.get() ?? preferences,
      getWindowState: () => ({
        focused: this.mainWindow?.isFocused() ?? false,
        visible: isWindowUsable(this.mainWindow),
      }),
      resolveBotName: (botId) => resolveBotName(this.directory, this.client, botId),
      onActivate: (botId) => {
        this.showMainWindow()
        this.sendBridgeEvent({ type: 'navigate', botId })
      },
    })
    this.shortcut = new ShortcutController(
      {
        register: (accelerator, callback) => globalShortcut.register(accelerator, callback),
        unregister: (accelerator) => {
          if (globalShortcut.isRegistered(accelerator)) globalShortcut.unregister(accelerator)
        },
      },
      () => this.toggleMainWindow(),
    )
    this.shortcut.apply(preferences.globalShortcutEnabled)
    this.attachIpc()
    this.disposeDaemonBinding = bindRuntimeDaemon({
      client: this.client,
      directory: this.directory,
      notifier: this.notifier,
      onConnected: () => {
        this.outageHandled = false
      },
      onBotChange: () => {
        void this.herdr?.sync()
      },
      onConnectFailure: () => this.maybeStartDaemon(),
    })
    this.mainWindow = createMainWindow()
    bindMainWindow(this.mainWindow, {
      isQuitting: () => this.isQuitting,
      closeToTray: () => this.preferencesStore?.get().closeToTray ?? true,
      trayAvailable: () => this.tray?.available ?? false,
      onClosed: () => {
        this.mainWindow = null
      },
      onVisibilityChange: () => this.updateTray(),
    })
    this.client.start()
    this.updater.start()
    this.updateTray()
  }

  private attachIpc(): void {
    const attachments = createRuntimeAttachments(this.client, () => this.mainWindow)
    protocol.handle('odela-attachment', createAttachmentProtocolHandler(attachments))
    if (!this.preferencesStore || !this.updater) return
    this.disposeIpc = registerIpcHandlers({
      client: this.client,
      getWindow: () => this.mainWindow,
      desktopInfo: () => this.desktopInfo,
      preferences: this.preferencesStore,
      capabilities: () =>
        buildDesktopCapabilities(
          this.tray?.available ?? false,
          this.notifier,
          this.shortcut,
          this.herdr?.getStatus() ?? DEFAULT_HERDR_STATUS,
        ),
      attachments,
      updater: this.updater,
      openNotificationSettings: openSystemNotificationSettings,
      onPreferencesUpdated: (next) => this.onPreferencesUpdated(next),
      onReportState: (state) => this.onReportState(state),
      onReconnect: () => {
        this.outageHandled = false
      },
    })
  }


  private sendBridgeEvent(event: BridgeEvent): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return
    this.mainWindow.webContents.send(IPC_CHANNELS.bridgeEvent, event)
  }

  private updateTray(): void {
    this.tray?.update({
      windowVisible: isWindowUsable(this.mainWindow),
      unreadTotal: this.unreadTotal,
      updater: this.updaterState,
    })
  }

  showMainWindow(): void {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return
    if (this.mainWindow.isMinimized()) this.mainWindow.restore()
    this.mainWindow.show()
    this.mainWindow.focus()
    this.updateTray()
  }

  private hideMainWindow(): void {
    this.mainWindow?.hide()
    this.updateTray()
  }

  private toggleMainWindow(): void {
    if (this.mainWindow && this.mainWindow.isVisible() && !this.mainWindow.isMinimized()) {
      this.hideMainWindow()
    } else {
      this.showMainWindow()
    }
  }

  private quitApp(): void {
    this.isQuitting = true
    app.quit()
  }


  private async confirmAndInstall(): Promise<void> {
    if (!this.updater) return
    const confirmed = await confirmInstallDialog(() => this.mainWindow, this.updaterState.availableVersion)
    if (!confirmed) return
    try {
      await this.updater.controller.install()
    } catch {
      this.isQuitting = false
    }
  }


  private handleUpdaterState(state: UpdaterState): void {
    this.updaterState = state
    this.updateTray()
    this.sendBridgeEvent({ type: 'updater-state', state })
  }


  private maybeStartDaemon(): void {
    if (this.launchInFlight || this.outageHandled) return
    this.outageHandled = true
    this.launchInFlight = true
    this.client.setConnectionHint('正在尝试自动启动 odelad daemon…')
    void startDaemonIfNeeded(
      {
        isPackaged: app.isPackaged,
        resourcesPath: process.resourcesPath,
        executablePath: app.getPath('exe'),
      },
      this.endpoint,
    )
      .then((hint) => {
        if (hint) this.client.setConnectionHint(hint)
      })
      .finally(() => {
        this.launchInFlight = false
      })
  }

  private onPreferencesUpdated(preferences: ReturnType<PreferencesStore['get']>): void {
    const herdrChanged = this.showBotInHerdrApp !== preferences.showBotInHerdrApp
    this.showBotInHerdrApp = preferences.showBotInHerdrApp
    this.shortcut?.apply(preferences.globalShortcutEnabled)
    this.updater?.controller.setAutoCheck(preferences.autoCheckUpdates)
    if (herdrChanged) void this.herdr?.sync()
    this.updateTray()
  }

  private onReportState(state: UiReportState): void {
    this.unreadTotal = state.unreadTotal
    this.updateTray()
    if (process.platform !== 'win32') {
      try {
        app.setBadgeCount(this.unreadTotal)
      } catch {
        // 平台不支持 badge 时忽略
      }
    }
  }

  dispose(): void {
    this.isQuitting = true
    this.notifier?.clear()
    this.updater?.dispose()
    this.tray?.destroy()
    this.shortcut?.dispose()
    this.disposeDaemonBinding?.()
    this.disposeDaemonBinding = null
    this.disposeIpc?.()
    this.disposeIpc = null
    try {
      protocol.unhandle('odela-attachment')
    } catch {
      // 未注册时忽略
    }
    this.client.stop()
  }
}
