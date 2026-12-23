import { ipcMain } from 'electron'
import type { BrowserWindow } from 'electron'
import {
  IPC_CHANNELS,
  type BridgeEvent,
  type DaemonConnectionState,
  type DesktopInfo,
  type IpcError,
  type IpcResult,
} from '@shared/bridge'
import { DaemonRpcError } from './daemon-errors'
import type { DaemonClient } from './daemon-client'

export interface IpcDependencies {
  client: DaemonClient
  getWindow: () => BrowserWindow | null
  desktopInfo: () => DesktopInfo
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

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function requiredText(record: Record<string, unknown>, key: string, label: string): string {
  const value = record[key]
  if (typeof value !== 'string' || !value.trim()) throw new DaemonRpcError(`缺少${label}`, -32602)
  return value
}

function optionalText(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

const handledChannels = [
  IPC_CHANNELS.desktopInfo,
  IPC_CHANNELS.connectionStatus,
  IPC_CHANNELS.reconnect,
  IPC_CHANNELS.configGet,
  IPC_CHANNELS.botsList,
  IPC_CHANNELS.botsSuggest,
  IPC_CHANNELS.botsCreate,
  IPC_CHANNELS.botsDelete,
  IPC_CHANNELS.messagesList,
  IPC_CHANNELS.messagesSendToBot,
  IPC_CHANNELS.messagesAnswer,
]

/** 注册最小 IPC 面：一个意图一个通道，并把 daemon 事件/连接状态推给 renderer。 */
export function registerIpcHandlers({ client, getWindow, desktopInfo, onReconnect }: IpcDependencies): () => void {
  const send = (event: BridgeEvent) => {
    const window = getWindow()
    if (!window || window.isDestroyed()) return
    window.webContents.send(IPC_CHANNELS.bridgeEvent, event)
  }
  const offEvent = client.onEvent((event) => send({ type: 'daemon-event', event }))
  const offStatus = client.onConnectionStatus((status: DaemonConnectionState) =>
    send({ type: 'connection', status }),
  )

  ipcMain.handle(IPC_CHANNELS.desktopInfo, () => desktopInfo())
  ipcMain.handle(IPC_CHANNELS.connectionStatus, () => client.getConnectionStatus())
  ipcMain.handle(IPC_CHANNELS.reconnect, () => {
    try {
      onReconnect?.()
      client.reconnect()
      return ok(null)
    } catch (error) {
      return failure(error)
    }
  })
  ipcMain.handle(IPC_CHANNELS.configGet, () => toResult(() => client.configGet()))
  ipcMain.handle(IPC_CHANNELS.botsList, () => toResult(() => client.listBots()))
  ipcMain.handle(IPC_CHANNELS.botsSuggest, (_event, raw: unknown) => {
    const color = optionalText(asRecord(raw), 'color')
    return toResult(() => client.suggestBot({ color }))
  })
  ipcMain.handle(IPC_CHANNELS.botsCreate, (_event, raw: unknown) => {
    const record = asRecord(raw)
    const name = optionalText(record, 'name')
    const color = optionalText(record, 'color')
    return toResult(() => client.createBot({ name, color }))
  })
  ipcMain.handle(IPC_CHANNELS.botsDelete, (_event, rawId: unknown) =>
    toResult(async () => {
      if (typeof rawId !== 'string' || !rawId) throw new DaemonRpcError('缺少要删除的 Bot', -32602)
      await client.deleteBot(rawId)
      return null
    }),
  )
  ipcMain.handle(IPC_CHANNELS.messagesList, (_event, raw: unknown) => {
    const record = asRecord(raw)
    const botId = requiredText(record, 'botId', ' Bot')
    const after = optionalText(record, 'after')
    const limit = typeof record.limit === 'number' ? record.limit : undefined
    return toResult(() => client.listMessages({ botId, after, limit }))
  })
  ipcMain.handle(IPC_CHANNELS.messagesSendToBot, (_event, raw: unknown) => {
    const record = asRecord(raw)
    const botId = requiredText(record, 'botId', ' Bot')
    const text = requiredText(record, 'text', '消息内容')
    return toResult(() => client.sendToBot({ botId, text }))
  })
  ipcMain.handle(IPC_CHANNELS.messagesAnswer, (_event, raw: unknown) => {
    const record = asRecord(raw)
    const botId = requiredText(record, 'botId', ' Bot')
    const messageId = requiredText(record, 'messageId', '问题消息')
    const text = requiredText(record, 'text', '回复内容')
    return toResult(() => client.answer({ botId, messageId, text }))
  })

  return () => {
    offEvent()
    offStatus()
    for (const channel of handledChannels) ipcMain.removeHandler(channel)
  }
}
