import type {
  BridgeEvent,
  DaemonConnectionState,
  DesktopInfo,
  IpcError,
  OdelaBridge,
} from '@shared/bridge'
import type {
  AnswerInput,
  AnswerResult,
  Bot,
  BotSuggestion,
  CreateBotInput,
  DaemonConfig,
  ListMessagesInput,
  Message,
  SendToBotInput,
  SendToBotResult,
  SuggestBotInput,
} from '@shared/protocol'

export interface DesktopBridge {
  desktopInfo(): Promise<DesktopInfo>
  connectionStatus(): Promise<DaemonConnectionState>
  reconnect(): Promise<void>
  configGet(): Promise<DaemonConfig>
  listBots(): Promise<Bot[]>
  suggestBot(input: SuggestBotInput): Promise<BotSuggestion>
  createBot(input: CreateBotInput): Promise<Bot>
  deleteBot(id: string): Promise<void>
  listMessages(input: ListMessagesInput): Promise<Message[]>
  sendToBot(input: SendToBotInput): Promise<SendToBotResult>
  answer(input: AnswerInput): Promise<AnswerResult>
  subscribe(listener: (event: BridgeEvent) => void): () => void
}

export class BridgeCallError extends Error {
  readonly code?: number
  readonly kind?: string

  constructor(payload: IpcError) {
    super(payload.message)
    this.name = 'BridgeCallError'
    this.code = payload.code
    this.kind = payload.kind
  }
}

export function isBridgeErrorCode(error: unknown, code: number): boolean {
  return error instanceof BridgeCallError && error.code === code
}

/** 把 RPC/传输错误映射为固定中文原因（不直接展示 daemon 英文 message）。 */
export function describeBridgeError(error: unknown): string {
  if (error instanceof BridgeCallError) {
    switch (error.code) {
      case -32001:
        return 'Bot 不存在'
      case -32002:
        return '消息不存在'
      case -32005:
        return '消息不是提问'
      case -32602:
        return '内容无效'
      case -32006:
        return '该问题已被回复'
      default:
        break
    }
    if (error.kind === 'transport' || error.code === undefined) return '无法连接 odela'
    return '操作失败，请重试'
  }
  if (error instanceof Error && /超时|timeout|connect|socket|daemon/i.test(error.message)) {
    return '无法连接 odela'
  }
  return '操作失败，请重试'
}

function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: IpcError }): T {
  if (result.ok) return result.value
  throw new BridgeCallError(result.error)
}

export function createDesktopBridge(raw: OdelaBridge): DesktopBridge {
  return {
    desktopInfo: () => raw.desktopInfo(),
    connectionStatus: () => raw.connectionStatus(),
    reconnect: async () => {
      unwrap(await raw.reconnect())
    },
    configGet: async () => unwrap(await raw.config.get()),
    listBots: async () => unwrap(await raw.bots.list()),
    suggestBot: async (input) => unwrap(await raw.bots.suggest(input)),
    createBot: async (input) => unwrap(await raw.bots.create(input)),
    deleteBot: async (id) => {
      unwrap(await raw.bots.delete(id))
    },
    listMessages: async (input) => unwrap(await raw.messages.list(input)),
    sendToBot: async (input) => unwrap(await raw.messages.sendToBot(input)),
    answer: async (input) => unwrap(await raw.messages.answer(input)),
    subscribe: (listener) => raw.subscribe(listener),
  }
}
