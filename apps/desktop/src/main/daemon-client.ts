import type { DaemonConnectionState } from '@shared/bridge'
import type {
  AnswerInput,
  AnswerResult,
  Attachment,
  AttachmentReadResult,
  Bot,
  BotSuggestion,
  ContextInput,
  CreateBotInput,
  DaemonConfig,
  DaemonEvent,
  ImportAttachmentInput,
  ListMessagesInput,
  MarkReadInput,
  MarkReadResult,
  Message,
  ReadAttachmentInput,
  SearchInput,
  SearchResult,
  SendToBotInput,
  SendToBotResult,
  SuggestBotInput,
  UpdateBotInput,
} from '@shared/protocol'
import { DaemonEventStream } from './daemon-events'
import { DaemonRpcError } from './daemon-errors'
import { DaemonRpc, LONG_REQUEST_TIMEOUT_MS } from './daemon-rpc'
import {
  parseAnswerResult,
  parseBotResult,
  parseBotsList,
  parseBotSuggestion,
  parseConfig,
  parseDeleteResult,
  parseMessagesList,
  parseSendToBotResult,
} from './daemon-wire'
import {
  parseAttachmentImportResult,
  parseAttachmentReadResult,
  parseContextMessages,
  parseDiscardResult,
  parseMarkReadResult,
  parseSearchResult,
} from './daemon-wire-m2'

function protocolError(message: string): DaemonRpcError {
  return new DaemonRpcError(message, -32603)
}

/**
 * desktop 对 daemon 的客户端：JSON-RPC 请求 + 事件流订阅，
 * 结果按 contracts/ 契约严格解析后交给 IPC 层。
 */
export class DaemonClient {
  private readonly rpc: DaemonRpc
  private readonly events: DaemonEventStream
  private readonly eventListeners = new Set<(event: DaemonEvent) => void>()
  private readonly statusListeners = new Set<(status: DaemonConnectionState) => void>()
  private readonly connectFailureListeners = new Set<() => void>()

  constructor(endpoint: string) {
    this.rpc = new DaemonRpc(endpoint)
    this.events = new DaemonEventStream(
      endpoint,
      (event) => {
        for (const listener of this.eventListeners) listener(event)
      },
      (status) => {
        for (const listener of this.statusListeners) listener(status)
      },
      () => {
        for (const listener of this.connectFailureListeners) listener()
      },
    )
  }

  start(): void {
    this.events.start()
  }

  stop(): void {
    this.events.stop()
    this.rpc.close()
  }

  reconnect(): void {
    this.rpc.close()
    this.events.reconnectNow()
  }

  setConnectionHint(hint: string | null): void {
    this.events.setHint(hint)
  }

  getConnectionStatus(): DaemonConnectionState {
    return this.events.getStatus()
  }

  onEvent(listener: (event: DaemonEvent) => void): () => void {
    this.eventListeners.add(listener)
    return () => this.eventListeners.delete(listener)
  }

  onConnectionStatus(listener: (status: DaemonConnectionState) => void): () => void {
    this.statusListeners.add(listener)
    return () => this.statusListeners.delete(listener)
  }

  /** 仅在首次连接失败（ECONNREFUSED/ENOENT）时触发，用于按需自动拉起 odelad。 */
  onConnectFailure(listener: () => void): () => void {
    this.connectFailureListeners.add(listener)
    return () => this.connectFailureListeners.delete(listener)
  }

  async configGet(): Promise<DaemonConfig> {
    const result = await this.rpc.request('config.get', {})
    const config = parseConfig(result)
    if (!config) throw protocolError('daemon 返回的配置格式无法识别')
    return config
  }

  async listBots(): Promise<Bot[]> {
    const result = await this.rpc.request('bots.list', {})
    const bots = parseBotsList(result)
    if (!bots) throw protocolError('daemon 返回的 Bot 列表格式无法识别')
    return bots
  }

  async suggestBot(input: SuggestBotInput): Promise<BotSuggestion> {
    const params = input.color !== undefined ? { color: input.color } : {}
    const result = await this.rpc.request('bots.suggest', params)
    const suggestion = parseBotSuggestion(result)
    if (!suggestion) throw protocolError('daemon 返回的 Bot 建议格式无法识别')
    return suggestion
  }

  async createBot(input: CreateBotInput): Promise<Bot> {
    const params: Record<string, string> = {}
    if (input.name !== undefined) params.name = input.name
    if (input.color !== undefined) params.color = input.color
    if (input.avatar !== undefined) params.avatar = input.avatar
    const result = await this.rpc.request('bots.create', params)
    const bot = parseBotResult(result)
    if (!bot) throw protocolError('daemon 返回的新建 Bot 格式无法识别')
    return bot
  }

  async updateBot(input: UpdateBotInput): Promise<Bot> {
    const params: Record<string, string> = { id: input.id }
    if (input.name !== undefined) params.name = input.name
    if (input.color !== undefined) params.color = input.color
    if (input.avatar !== undefined) params.avatar = input.avatar
    const result = await this.rpc.request('bots.update', params)
    const bot = parseBotResult(result)
    if (!bot) throw protocolError('daemon 返回的更新 Bot 格式无法识别')
    return bot
  }

  async deleteBot(id: string): Promise<void> {
    const result = await this.rpc.request('bots.delete', { id })
    if (!parseDeleteResult(result)) throw protocolError('daemon 返回的删除结果格式无法识别')
  }

  async listMessages(input: ListMessagesInput): Promise<Message[]> {
    const params: Record<string, unknown> = { botId: input.botId }
    if (input.after !== undefined) params.after = input.after
    if (input.limit !== undefined) params.limit = input.limit
    const result = await this.rpc.request('messages.list', params)
    const messages = parseMessagesList(result)
    if (!messages) throw protocolError('daemon 返回的消息列表格式无法识别')
    return messages
  }

  async sendToBot(input: SendToBotInput): Promise<SendToBotResult> {
    const params: Record<string, unknown> = { botId: input.botId, text: input.text ?? '' }
    if (input.attachments !== undefined) params.attachments = input.attachments
    const result = await this.rpc.request('messages.sendToBot', params, LONG_REQUEST_TIMEOUT_MS)
    const parsed = parseSendToBotResult(result)
    if (!parsed) throw protocolError('daemon 返回的发送结果格式无法识别')
    return parsed
  }

  async answer(input: AnswerInput): Promise<AnswerResult> {
    const params: Record<string, unknown> = {
      botId: input.botId,
      messageId: input.messageId,
      text: input.text ?? '',
    }
    if (input.attachments !== undefined) params.attachments = input.attachments
    const result = await this.rpc.request('messages.answer', params, LONG_REQUEST_TIMEOUT_MS)
    const parsed = parseAnswerResult(result)
    if (!parsed) throw protocolError('daemon 返回的回答结果格式无法识别')
    return parsed
  }

  async markRead(input: MarkReadInput): Promise<MarkReadResult> {
    const params: Record<string, string> = { botId: input.botId }
    if (input.upToMessageId !== undefined) params.upToMessageId = input.upToMessageId
    const result = await this.rpc.request('messages.markRead', params)
    const parsed = parseMarkReadResult(result)
    if (!parsed) throw protocolError('daemon 返回的已读结果格式无法识别')
    return parsed
  }

  async context(input: ContextInput): Promise<Message[]> {
    const params: Record<string, unknown> = { botId: input.botId, messageId: input.messageId }
    if (input.limit !== undefined) params.limit = input.limit
    const result = await this.rpc.request('messages.context', params)
    const messages = parseContextMessages(result)
    if (!messages) throw protocolError('daemon 返回的消息上下文格式无法识别')
    return messages
  }

  async search(input: SearchInput): Promise<SearchResult> {
    const params: Record<string, unknown> = { query: input.query }
    if (input.botId !== undefined) params.botId = input.botId
    if (input.limit !== undefined) params.limit = input.limit
    const result = await this.rpc.request('search.query', params)
    const parsed = parseSearchResult(result)
    if (!parsed) throw protocolError('daemon 返回的搜索结果格式无法识别')
    return parsed
  }

  async importAttachment(input: ImportAttachmentInput): Promise<Attachment> {
    const result = await this.rpc.request(
      'attachments.import',
      { botId: input.botId, path: input.path },
      LONG_REQUEST_TIMEOUT_MS,
    )
    const attachment = parseAttachmentImportResult(result)
    if (!attachment) throw protocolError('daemon 返回的附件元数据格式无法识别')
    return attachment
  }

  async readAttachment(input: ReadAttachmentInput): Promise<AttachmentReadResult> {
    const params: Record<string, unknown> = {
      botId: input.botId,
      attachmentId: input.attachmentId,
    }
    if (input.offset !== undefined) params.offset = input.offset
    if (input.limit !== undefined) params.limit = input.limit
    const result = await this.rpc.request('attachments.read', params, LONG_REQUEST_TIMEOUT_MS)
    const parsed = parseAttachmentReadResult(result)
    if (!parsed) throw protocolError('daemon 返回的附件读取结果格式无法识别')
    return parsed
  }

  async discardAttachment(botId: string, attachmentId: string): Promise<void> {
    const result = await this.rpc.request(
      'attachments.discard',
      { botId, attachmentId },
      LONG_REQUEST_TIMEOUT_MS,
    )
    if (!parseDiscardResult(result)) throw protocolError('daemon 返回的附件丢弃结果格式无法识别')
  }
}
