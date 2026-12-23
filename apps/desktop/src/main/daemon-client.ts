import type { DaemonConnectionState } from '@shared/bridge'
import type {
  AnswerInput,
  AnswerResult,
  Bot,
  BotSuggestion,
  CreateBotInput,
  DaemonConfig,
  DaemonEvent,
  ListMessagesInput,
  Message,
  SendToBotInput,
  SendToBotResult,
  SuggestBotInput,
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
    const result = await this.rpc.request('bots.create', params)
    const bot = parseBotResult(result)
    if (!bot) throw protocolError('daemon 返回的新建 Bot 格式无法识别')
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
    const result = await this.rpc.request(
      'messages.sendToBot',
      { botId: input.botId, text: input.text },
      LONG_REQUEST_TIMEOUT_MS,
    )
    const parsed = parseSendToBotResult(result)
    if (!parsed) throw protocolError('daemon 返回的发送结果格式无法识别')
    return parsed
  }

  async answer(input: AnswerInput): Promise<AnswerResult> {
    const result = await this.rpc.request(
      'messages.answer',
      { botId: input.botId, messageId: input.messageId, text: input.text },
      LONG_REQUEST_TIMEOUT_MS,
    )
    const parsed = parseAnswerResult(result)
    if (!parsed) throw protocolError('daemon 返回的回答结果格式无法识别')
    return parsed
  }
}
