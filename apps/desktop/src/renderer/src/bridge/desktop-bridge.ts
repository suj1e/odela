import type {
  BridgeEvent,
  DaemonConnectionState,
  DesktopCapabilities,
  DesktopInfo,
  IpcError,
  OdelaBridge,
  OpenAttachmentInput,
  PickAttachmentsInput,
  UiReportState,
} from '@shared/bridge'
import type {
  AnswerInput,
  AnswerResult,
  Attachment,
  Bot,
  BotSuggestion,
  ContextInput,
  CreateBotInput,
  DaemonConfig,
  ListMessagesInput,
  MarkReadInput,
  MarkReadResult,
  Message,
  SearchInput,
  SearchResult,
  SendToBotInput,
  SendToBotResult,
  SuggestBotInput,
  UpdateBotInput,
} from '@shared/protocol'
import type { Preferences, PreferencesPatch } from '@shared/preferences'
import type { UpdaterState } from '@shared/updater'

export interface DesktopBridge {
  desktopInfo(): Promise<DesktopInfo>
  desktopCapabilities(): Promise<DesktopCapabilities>
  openNotificationSettings(): Promise<void>
  connectionStatus(): Promise<DaemonConnectionState>
  reconnect(): Promise<void>
  uiReportState(state: UiReportState): void
  preferencesGet(): Promise<Preferences>
  preferencesUpdate(patch: PreferencesPatch): Promise<Preferences>
  configGet(): Promise<DaemonConfig>
  listBots(): Promise<Bot[]>
  suggestBot(input: SuggestBotInput): Promise<BotSuggestion>
  createBot(input: CreateBotInput): Promise<Bot>
  updateBot(input: UpdateBotInput): Promise<Bot>
  deleteBot(id: string): Promise<void>
  listMessages(input: ListMessagesInput): Promise<Message[]>
  sendToBot(input: SendToBotInput): Promise<SendToBotResult>
  answer(input: AnswerInput): Promise<AnswerResult>
  markRead(input: MarkReadInput): Promise<MarkReadResult>
  context(input: ContextInput): Promise<Message[]>
  searchQuery(input: SearchInput): Promise<SearchResult>
  pickAttachments(input: PickAttachmentsInput): Promise<Attachment[]>
  discardAttachment(input: { botId: string; attachmentId: string }): Promise<void>
  openAttachment(input: OpenAttachmentInput): Promise<void>
  revealAttachment(input: OpenAttachmentInput): Promise<void>
  updaterGetState(): Promise<UpdaterState>
  updaterCheck(): Promise<UpdaterState>
  updaterDownload(): Promise<UpdaterState>
  updaterInstall(): Promise<void>
  updaterOpenDownloadPage(): Promise<void>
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
      case -32003:
        return '名字不合法'
      case -32004:
        return '头像颜色无效'
      case -32010:
        return '附件不存在或已删除'
      case -32011:
        return '不支持的附件类型'
      case -32012:
        return '附件超过 20MB'
      case -32013:
        return '单条消息最多 10 个附件'
      case -32014:
        return '附件已被使用'
      case -32015:
        return '无法读取附件文件'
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
    desktopCapabilities: () => raw.desktopCapabilities(),
    openNotificationSettings: async () => {
      unwrap(await raw.openNotificationSettings())
    },
    connectionStatus: () => raw.connectionStatus(),
    reconnect: async () => {
      unwrap(await raw.reconnect())
    },
    uiReportState: (state) => raw.uiReportState(state),
    preferencesGet: async () => unwrap(await raw.preferences.get()),
    preferencesUpdate: async (patch) => unwrap(await raw.preferences.update(patch)),
    configGet: async () => unwrap(await raw.config.get()),
    listBots: async () => unwrap(await raw.bots.list()),
    suggestBot: async (input) => unwrap(await raw.bots.suggest(input)),
    createBot: async (input) => unwrap(await raw.bots.create(input)),
    updateBot: async (input) => unwrap(await raw.bots.update(input)),
    deleteBot: async (id) => {
      unwrap(await raw.bots.delete(id))
    },
    listMessages: async (input) => unwrap(await raw.messages.list(input)),
    sendToBot: async (input) => unwrap(await raw.messages.sendToBot(input)),
    answer: async (input) => unwrap(await raw.messages.answer(input)),
    markRead: async (input) => unwrap(await raw.messages.markRead(input)),
    context: async (input) => unwrap(await raw.messages.context(input)),
    searchQuery: async (input) => unwrap(await raw.search.query(input)),
    pickAttachments: async (input) => unwrap(await raw.attachments.pick(input)),
    discardAttachment: async (input) => {
      unwrap(await raw.attachments.discard(input))
    },
    openAttachment: async (input) => {
      unwrap(await raw.attachments.open(input))
    },
    revealAttachment: async (input) => {
      unwrap(await raw.attachments.reveal(input))
    },
    updaterGetState: async () => unwrap(await raw.updater.getState()),
    updaterCheck: async () => unwrap(await raw.updater.check()),
    updaterDownload: async () => unwrap(await raw.updater.download()),
    updaterInstall: async () => {
      unwrap(await raw.updater.install())
    },
    updaterOpenDownloadPage: async () => {
      unwrap(await raw.updater.openDownloadPage())
    },
    subscribe: (listener) => raw.subscribe(listener),
  }
}
