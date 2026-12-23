import { ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'
import {
  IPC_CHANNELS,
  type BridgeEvent,
  type DaemonConnectionState,
  type DesktopCapabilities,
  type DesktopInfo,
  type IpcError,
  type IpcResult,
  type UiReportState,
} from '@shared/bridge'
import type { Preferences } from '@shared/preferences'
import type { DaemonClient } from './daemon-client'
import { DaemonRpcError } from './daemon-errors'
import type { AttachmentsService } from './attachments-service'
import type { PreferencesStore } from './preferences'
import type { UpdaterController } from './updater/updater-controller'
import {
  parseAnswerInput,
  parseCreateBotInput,
  parseDiscardAttachmentInput,
  parseListMessagesInput,
  parseMarkReadInput,
  parseOpenAttachmentInput,
  parsePickAttachmentsInput,
  parsePreferencesPatch,
  parseSearchInput,
  parseSendToBotInput,
  parseSuggestInput,
  parseUiReportState,
  parseUpdateBotInput,
  parseContextInput,
  requiredText,
  asRecord,
} from './ipc-args'

export interface IpcDependencies {
  client: DaemonClient
  getWindow: () => BrowserWindow | null
  desktopInfo: () => DesktopInfo
  preferences: PreferencesStore
  capabilities: () => DesktopCapabilities
  attachments: AttachmentsService
  updater: { controller: UpdaterController; openDownloadPage: () => Promise<void> }
  openNotificationSettings: () => Promise<void>
  onPreferencesUpdated: (preferences: Preferences) => void
  onReportState: (state: UiReportState) => void
  onReconnect?: () => void
}

function ok<T>(value: T): IpcResult<T> {
  return { ok: true, value }
}

function failure(error: unknown): IpcResult<never> {
  let payload: IpcError = { message: '操作失败，请重试' }
  if (error instanceof DaemonRpcError) {
    payload = {
      message: error.message,
      kind: error.kind ?? (error.code === undefined ? 'transport' : undefined),
      ...(error.code !== undefined ? { code: error.code } : {}),
    }
  } else if (error instanceof Error && error.message) {
    payload = { message: error.message }
  }
  return { ok: false, error: payload }
}

async function toResult<T>(work: () => Promise<T>): Promise<IpcResult<T>> {
  try {
    return ok(await work())
  } catch (error) {
    return failure(error)
  }
}

const handledChannels = [
  IPC_CHANNELS.desktopInfo,
  IPC_CHANNELS.desktopCapabilities,
  IPC_CHANNELS.openNotificationSettings,
  IPC_CHANNELS.connectionStatus,
  IPC_CHANNELS.reconnect,
  IPC_CHANNELS.configGet,
  IPC_CHANNELS.preferencesGet,
  IPC_CHANNELS.preferencesUpdate,
  IPC_CHANNELS.botsList,
  IPC_CHANNELS.botsSuggest,
  IPC_CHANNELS.botsCreate,
  IPC_CHANNELS.botsUpdate,
  IPC_CHANNELS.botsDelete,
  IPC_CHANNELS.messagesList,
  IPC_CHANNELS.messagesSendToBot,
  IPC_CHANNELS.messagesAnswer,
  IPC_CHANNELS.messagesMarkRead,
  IPC_CHANNELS.messagesContext,
  IPC_CHANNELS.searchQuery,
  IPC_CHANNELS.attachmentsPick,
  IPC_CHANNELS.attachmentsDiscard,
  IPC_CHANNELS.attachmentsOpen,
  IPC_CHANNELS.attachmentsReveal,
  IPC_CHANNELS.updaterGetState,
  IPC_CHANNELS.updaterCheck,
  IPC_CHANNELS.updaterDownload,
  IPC_CHANNELS.updaterInstall,
  IPC_CHANNELS.updaterOpenDownloadPage,
]

/** 注册最小 IPC 面：一个意图一个固定通道；preload 不暴露任意 invoke。 */
export function registerIpcHandlers(deps: IpcDependencies): () => void {
  const { client, getWindow, desktopInfo, preferences, attachments, updater } = deps
  const send = (event: BridgeEvent) => {
    const window = getWindow()
    if (!window || window.isDestroyed()) return
    window.webContents.send(IPC_CHANNELS.bridgeEvent, event)
  }
  const offEvent = client.onEvent((event) => send({ type: 'daemon-event', event }))
  const offStatus = client.onConnectionStatus((status: DaemonConnectionState) =>
    send({ type: 'connection', status }),
  )
  const onReportState = (_event: unknown, raw: unknown) => {
    const state = parseUiReportState(raw)
    if (state) deps.onReportState(state)
  }
  ipcMain.on(IPC_CHANNELS.uiReportState, onReportState)

  ipcMain.handle(IPC_CHANNELS.desktopInfo, () => desktopInfo())
  ipcMain.handle(IPC_CHANNELS.desktopCapabilities, () => deps.capabilities())
  ipcMain.handle(IPC_CHANNELS.openNotificationSettings, () =>
    toResult(async () => {
      await deps.openNotificationSettings()
      return null
    }),
  )
  ipcMain.handle(IPC_CHANNELS.connectionStatus, () => client.getConnectionStatus())
  ipcMain.handle(IPC_CHANNELS.reconnect, () => {
    try {
      deps.onReconnect?.()
      client.reconnect()
      return ok(null)
    } catch (error) {
      return failure(error)
    }
  })
  ipcMain.handle(IPC_CHANNELS.configGet, () => toResult(() => client.configGet()))
  ipcMain.handle(IPC_CHANNELS.preferencesGet, () => ok(preferences.get()))
  ipcMain.handle(IPC_CHANNELS.preferencesUpdate, (_event, raw: unknown) => {
    try {
      const updated = preferences.update(parsePreferencesPatch(raw))
      deps.onPreferencesUpdated(updated)
      return ok(updated)
    } catch (error) {
      return failure(error)
    }
  })

  ipcMain.handle(IPC_CHANNELS.botsList, () => toResult(() => client.listBots()))
  ipcMain.handle(IPC_CHANNELS.botsSuggest, (_event, raw: unknown) =>
    toResult(() => client.suggestBot(parseSuggestInput(raw))),
  )
  ipcMain.handle(IPC_CHANNELS.botsCreate, (_event, raw: unknown) =>
    toResult(() => client.createBot(parseCreateBotInput(raw))),
  )
  ipcMain.handle(IPC_CHANNELS.botsUpdate, (_event, raw: unknown) =>
    toResult(() => client.updateBot(parseUpdateBotInput(raw))),
  )
  ipcMain.handle(IPC_CHANNELS.botsDelete, (_event, raw: unknown) =>
    toResult(async () => {
      const id = typeof raw === 'string' ? raw : requiredText(asRecord(raw), 'id', '要删除的 Bot')
      await client.deleteBot(id)
      return null
    }),
  )

  ipcMain.handle(IPC_CHANNELS.messagesList, (_event, raw: unknown) =>
    toResult(() => client.listMessages(parseListMessagesInput(raw))),
  )
  ipcMain.handle(IPC_CHANNELS.messagesSendToBot, (_event, raw: unknown) =>
    toResult(() => client.sendToBot(parseSendToBotInput(raw))),
  )
  ipcMain.handle(IPC_CHANNELS.messagesAnswer, (_event, raw: unknown) =>
    toResult(() => client.answer(parseAnswerInput(raw))),
  )
  ipcMain.handle(IPC_CHANNELS.messagesMarkRead, (_event, raw: unknown) =>
    toResult(() => client.markRead(parseMarkReadInput(raw))),
  )
  ipcMain.handle(IPC_CHANNELS.messagesContext, (_event, raw: unknown) =>
    toResult(() => client.context(parseContextInput(raw))),
  )
  ipcMain.handle(IPC_CHANNELS.searchQuery, (_event, raw: unknown) =>
    toResult(() => client.search(parseSearchInput(raw))),
  )

  ipcMain.handle(IPC_CHANNELS.attachmentsPick, (_event, raw: unknown) => {
    const input = parsePickAttachmentsInput(raw)
    return toResult(() => attachments.pick(input.botId, input.maxCount))
  })
  ipcMain.handle(IPC_CHANNELS.attachmentsDiscard, (_event, raw: unknown) => {
    const input = parseDiscardAttachmentInput(raw)
    return toResult(async () => {
      await attachments.discard(input.botId, input.attachmentId)
      return null
    })
  })
  ipcMain.handle(IPC_CHANNELS.attachmentsOpen, (_event, raw: unknown) => {
    const input = parseOpenAttachmentInput(raw)
    return toResult(async () => {
      await attachments.open(input.botId, input.attachmentId, input.name)
      return null
    })
  })
  ipcMain.handle(IPC_CHANNELS.attachmentsReveal, (_event, raw: unknown) => {
    const input = parseOpenAttachmentInput(raw)
    return toResult(async () => {
      await attachments.reveal(input.botId, input.attachmentId, input.name)
      return null
    })
  })

  ipcMain.handle(IPC_CHANNELS.updaterGetState, () => ok(updater.controller.getState()))
  ipcMain.handle(IPC_CHANNELS.updaterCheck, () => toResult(() => updater.controller.check()))
  ipcMain.handle(IPC_CHANNELS.updaterDownload, () => toResult(() => updater.controller.download()))
  ipcMain.handle(IPC_CHANNELS.updaterInstall, () =>
    toResult(async () => {
      await updater.controller.install()
      return null
    }),
  )
  ipcMain.handle(IPC_CHANNELS.updaterOpenDownloadPage, () =>
    toResult(async () => {
      await updater.openDownloadPage()
      return null
    }),
  )

  return () => {
    offEvent()
    offStatus()
    ipcMain.removeListener(IPC_CHANNELS.uiReportState, onReportState)
    for (const channel of handledChannels) ipcMain.removeHandler(channel)
  }
}
