import type { DaemonConnectionState, DesktopInfo } from '@shared/bridge'
import type {
  AnswerInput,
  AnswerResult,
  Bot,
  BotSuggestion,
  CreateBotInput,
  DaemonConfig,
  DaemonEvent,
  Message,
  SendToBotInput,
  SuggestBotInput,
} from '@shared/protocol'
import {
  BridgeCallError,
  describeBridgeError,
  isBridgeErrorCode,
  type DesktopBridge,
} from '@/bridge/desktop-bridge'
import { appReducer, initialAppState, type AppAction, type AppState } from './app-reducer'

export type AnswerOutcome =
  | { status: 'answered'; delivered: boolean }
  | { status: 'already_answered' }
  | { status: 'stale'; notice: string }

export type DeleteOutcome = 'deleted' | 'not_found'

/** 轻量外部 store（useSyncExternalStore）：daemon 数据与本地加载/错误状态。 */
export class AppStore {
  private state: AppState = initialAppState
  private listeners = new Set<() => void>()
  private unsubscribeBridge: (() => void) | null = null
  private started = false
  private loadGeneration = 0
  private configRequest: Promise<void> | null = null

  constructor(private readonly bridge: DesktopBridge) {}

  getSnapshot = (): AppState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private dispatch(action: AppAction): void {
    const next = appReducer(this.state, action)
    if (next === this.state) return
    this.state = next
    for (const listener of this.listeners) listener()
  }

  start = (): void => {
    if (this.started) return
    this.started = true
    this.unsubscribeBridge = this.bridge.subscribe((event) => this.onBridgeEvent(event))
    void this.bridge
      .connectionStatus()
      .then((status) => this.applyConnection(status))
      .catch((error: unknown) => {
        const message = describeBridgeError(error)
        this.dispatch({ type: 'connection/changed', connection: { state: 'disconnected', error: message } })
        this.dispatch({ type: 'load/failed', error: message })
      })
  }

  stop = (): void => {
    this.started = false
    this.unsubscribeBridge?.()
    this.unsubscribeBridge = null
  }

  private onBridgeEvent(event: { type: 'daemon-event'; event: DaemonEvent } | { type: 'connection'; status: DaemonConnectionState }): void {
    if (event.type === 'connection') {
      this.applyConnection(event.status)
      return
    }
    this.handleDaemonEvent(event.event)
  }

  private applyConnection(status: DaemonConnectionState): void {
    const previous = this.state.connection.state
    this.dispatch({ type: 'connection/changed', connection: status })
    if (status.state === 'connected') {
      if (previous !== 'connected' || !this.state.loaded) void this.refreshAll()
    } else if (status.state === 'reconnecting' || status.state === 'disconnected') {
      if (!this.state.loaded) {
        this.dispatch({ type: 'load/failed', error: status.error ?? '无法连接 odela daemon' })
      }
    }
  }

  private handleDaemonEvent(event: DaemonEvent): void {
    if (event.type === 'message.created') {
      if (!this.state.bots.some((bot) => bot.id === event.botId)) {
        void this.refreshAll()
        return
      }
      this.dispatch({
        type: 'message/received',
        botId: event.botId,
        message: event.message,
        questionId: event.questionId,
      })
      const list = this.state.messages[event.botId] ?? []
      if (event.questionId && !list.some((item) => item.id === event.questionId)) {
        void this.refreshMessages(event.botId)
      }
      return
    }
    if (event.type === 'bot.created') {
      this.dispatch({ type: 'bot/created', bot: event.bot })
      if (!(event.bot.id in this.state.messages)) void this.refreshMessages(event.bot.id)
      return
    }
    if (event.type === 'bot.deleted') {
      this.dispatch({ type: 'bot/deleted', botId: event.botId })
      return
    }
    this.dispatch({ type: 'bot/status', botId: event.botId, status: event.status })
  }

  async refreshAll(): Promise<void> {
    const generation = ++this.loadGeneration
    this.dispatch({ type: 'load/started' })
    try {
      const bots = await this.bridge.listBots()
      if (generation !== this.loadGeneration) return
      this.dispatch({ type: 'load/succeeded', bots })
      await Promise.all(bots.map((bot) => this.refreshMessagesForGeneration(bot.id, generation)))
    } catch (error) {
      if (generation !== this.loadGeneration) return
      this.dispatch({ type: 'load/failed', error: describeBridgeError(error) })
    }
  }

  private async refreshMessagesForGeneration(botId: string, generation: number): Promise<void> {
    this.dispatch({ type: 'messages/loading', botId })
    try {
      const messages = await this.bridge.listMessages({ botId })
      if (generation !== this.loadGeneration) return
      this.dispatch({ type: 'messages/loaded', botId, messages })
    } catch (error) {
      if (generation !== this.loadGeneration) return
      this.dispatch({ type: 'messages/failed', botId, error: describeBridgeError(error) })
    }
  }

  async refreshMessages(botId: string): Promise<void> {
    this.dispatch({ type: 'messages/loading', botId })
    try {
      const messages = await this.bridge.listMessages({ botId })
      this.dispatch({ type: 'messages/loaded', botId, messages })
    } catch (error) {
      this.dispatch({ type: 'messages/failed', botId, error: describeBridgeError(error) })
    }
  }

  selectBot(botId: string): void {
    if (!this.state.bots.some((bot) => bot.id === botId)) return
    this.dispatch({ type: 'bot/selected', botId })
    if (!(botId in this.state.messages) && !this.state.messagesLoading[botId]) {
      void this.refreshMessages(botId)
    }
  }

  async sendMessage(botId: string, text: string): Promise<void> {
    const input: SendToBotInput = { botId, text }
    const result = await this.bridge.sendToBot(input)
    this.dispatch({ type: 'message/received', botId, message: result.message })
    if (result.notice) this.dispatch({ type: 'message/received', botId, message: result.notice })
  }

  async answerQuestion(botId: string, messageId: string, text: string): Promise<AnswerOutcome> {
    const input: AnswerInput = { botId, messageId, text }
    try {
      const result: AnswerResult = await this.bridge.answer(input)
      this.dispatch({ type: 'question/updated', botId, question: result.question })
      this.dispatch({
        type: 'message/received',
        botId,
        message: result.message,
        questionId: messageId,
      })
      if (result.notice) {
        this.dispatch({ type: 'message/received', botId, message: result.notice })
      }
      return { status: 'answered', delivered: result.delivered }
    } catch (error) {
      if (isBridgeErrorCode(error, -32006)) {
        await this.refreshMessages(botId)
        return { status: 'already_answered' }
      }
      if (isBridgeErrorCode(error, -32002) || isBridgeErrorCode(error, -32001) || isBridgeErrorCode(error, -32005)) {
        const code = error instanceof BridgeCallError ? error.code : undefined
        if (code === -32001) await this.refreshAll()
        else await this.refreshMessages(botId)
        return {
          status: 'stale',
          notice: code === -32002 ? '消息不存在，已刷新对话。' : '消息已更新。',
        }
      }
      throw error
    }
  }

  async createBot(input: CreateBotInput): Promise<Bot> {
    const bot = await this.bridge.createBot(input)
    this.dispatch({ type: 'bot/created', bot })
    this.dispatch({ type: 'bot/selected', botId: bot.id })
    if (!(bot.id in this.state.messages)) void this.refreshMessages(bot.id)
    return bot
  }

  async deleteBot(id: string): Promise<DeleteOutcome> {
    try {
      await this.bridge.deleteBot(id)
      this.dispatch({ type: 'bot/deleted', botId: id })
      return 'deleted'
    } catch (error) {
      if (isBridgeErrorCode(error, -32001)) {
        await this.refreshAll()
        return 'not_found'
      }
      throw error
    }
  }

  async suggestBot(input: SuggestBotInput): Promise<BotSuggestion> {
    return this.bridge.suggestBot(input)
  }

  async reconnect(): Promise<void> {
    try {
      await this.bridge.reconnect()
    } catch (error) {
      const message = describeBridgeError(error)
      this.dispatch({ type: 'connection/changed', connection: { state: 'disconnected', error: message } })
      if (!this.state.loaded) this.dispatch({ type: 'load/failed', error: message })
      throw error
    }
  }

  loadConfig = async (force = false): Promise<void> => {
    if (!force && this.state.config) return
    if (this.configRequest && !force) return this.configRequest
    this.dispatch({ type: 'config/loading' })
    const request = this.bridge
      .configGet()
      .then((config: DaemonConfig) => this.dispatch({ type: 'config/loaded', config }))
      .catch((error: unknown) => this.dispatch({ type: 'config/failed', error: describeBridgeError(error) }))
      .finally(() => {
        if (this.configRequest === request) this.configRequest = null
      })
    this.configRequest = request
    return request
  }

  desktopInfo = (): Promise<DesktopInfo> => this.bridge.desktopInfo()
}
