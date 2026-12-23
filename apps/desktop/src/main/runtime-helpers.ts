import { app, dialog, Notification, shell, type BrowserWindow } from 'electron'
import type { DesktopCapabilities } from '@shared/bridge'
import type { DaemonEvent } from '@shared/protocol'
import type { Preferences } from '@shared/preferences'
import { AttachmentsService, attachmentTempRoot } from './attachments-service'
import { DesktopNotifier } from './notifications'
import type { ShortcutController } from './shortcuts'
import type { DaemonClient } from './daemon-client'
import type { BotDirectory as Directory } from './bot-directory'

export function openSystemNotificationSettings(): Promise<void> {
  if (process.platform === 'win32') return shell.openExternal('ms-settings:notifications')
  if (process.platform === 'darwin') {
    return shell.openExternal('x-apple.systempreferences:com.apple.preference.notifications')
  }
  return Promise.reject(new Error('当前系统不支持直接打开通知设置'))
}

export function createRuntimeAttachments(
  client: DaemonClient,
  getWindow: () => BrowserWindow | null,
): AttachmentsService {
  return new AttachmentsService({
    client,
    showOpenDialog: async () => {
      const options = {
        title: '选择附件',
        properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>,
      }
      const window = getWindow()
      const result = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options)
      return result.canceled ? null : result.filePaths
    },
    openPath: (path) => shell.openPath(path),
    showItemInFolder: (path) => shell.showItemInFolder(path),
    tempRoot: attachmentTempRoot(app.getPath('temp')),
  })
}

export function createRuntimeNotifier(deps: {
  getPreferences: () => Preferences
  getWindowState: () => { focused: boolean; visible: boolean }
  resolveBotName: (botId: string) => Promise<string>
  onActivate: (botId: string) => void
}): DesktopNotifier {
  return new DesktopNotifier({
    isSupported: () => Notification.isSupported(),
    getPreferences: deps.getPreferences,
    getWindowState: deps.getWindowState,
    resolveBotName: deps.resolveBotName,
    onActivate: deps.onActivate,
    createNotification: ({ title, body, onClick, onFailed }) => {
      const notification = new Notification({ title, body })
      notification.on('click', onClick)
      notification.on('failed', onFailed)
      notification.show()
    },
  })
}

export async function confirmInstallDialog(
  getWindow: () => BrowserWindow | null,
  version: string | undefined,
): Promise<boolean> {
  const options = {
    type: 'question' as const,
    buttons: ['立即重启安装', '稍后'],
    defaultId: 1,
    cancelId: 1,
    title: '重启安装更新',
    message: `已下载 v${version ?? ''}，现在重启安装？`,
  }
  const window = getWindow()
  const result = window
    ? await dialog.showMessageBox(window, options)
    : await dialog.showMessageBox(options)
  return result.response === 0
}

export function buildDesktopCapabilities(
  trayAvailable: boolean,
  notifier: DesktopNotifier | null,
  shortcut: ShortcutController | null,
): DesktopCapabilities {
  const notificationStatus = notifier?.getStatus() ?? { supported: false, error: null }
  const shortcutStatus = shortcut?.getStatus() ?? { state: 'disabled' as const }
  return {
    trayAvailable,
    notificationsSupported: notificationStatus.supported,
    notificationsError: notificationStatus.error ?? undefined,
    shortcutState: shortcutStatus.state,
    shortcutError: shortcutStatus.error,
  }
}

export function routeMainDaemonEvent(
  event: DaemonEvent,
  directory: Directory,
  notifier: DesktopNotifier | null,
): void {
  if (event.type === 'bot.created' || event.type === 'bot.updated') {
    directory.upsert(event.bot)
    return
  }
  if (event.type === 'bot.deleted') {
    directory.remove(event.botId)
    return
  }
  if (event.type === 'message.created' && event.message.role === 'bot') {
    notifier?.notifyBotMessage(event.botId, event.message)
  }
}

export function resolveBotName(
  directory: Directory & { setAll(bots: unknown[]): void },
  client: DaemonClient,
  botId: string,
): Promise<string> {
  const cached = directory.get(botId)
  if (cached) return Promise.resolve(cached)
  return client
    .listBots()
    .then((bots) => {
      directory.setAll(bots)
      return directory.get(botId) ?? botId
    })
    .catch(() => botId)
}
