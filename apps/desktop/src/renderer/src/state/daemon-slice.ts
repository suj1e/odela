import type { DaemonEvent } from '@shared/protocol'
import type {
  AnswerInput,
  AnswerResult,
  Attachment,
  Bot,
  BotSuggestion,
  CreateBotInput,
  SendToBotInput,
  SendToBotResult,
  SuggestBotInput,
  UpdateBotInput,
} from '@shared/protocol'
import type { OpenAttachmentInput, PickAttachmentsInput } from '@shared/bridge'
import {
  BridgeCallError,
  describeBridgeError,
  isBridgeErrorCode,
  type DesktopBridge,
} from '@/bridge/desktop-bridge'
import type { AppAction, AppState } from './app-reducer'
import type { MarkReadScheduler } from './mark-read-scheduler'

export type AnswerOutcome =
  | { status: 'answered'; delivered: boolean }
  | { status: 'already_answered' }
  | { status: 'stale'; notice: string }

export type DeleteOutcome = 'deleted' | 'not_found'

/** daemon 数据读写/Bot/消息/附件动作（AppStore 的 daemon 切片）。 */
export class DaemonSlice {
  private loadGeneration = 0

  constructor(
    private readonly bridge: DesktopBridge,
    private readonly getState: () => AppState,
    private readonly dispatch: (action: AppAction) => void,
    private readonly markRead: MarkReadScheduler,
  ) {}

  handleDaemonEvent(event: DaemonEvent): void {
    if (event.type === 'message.created') {
      if (!this.getState().bots.some((bot) => bot.id === event.botId)) {
        void this.refreshAll()
        return
      }
      this.dispatch({
        type: 'message/received',
        botId: event.botId,
        message: event.message,
        questionId: event.questionId,
      })
      const list = this.getState().messages[event.botId] ?? []
      if (event.questionId && !list.some((item) => item.id === event.questionId)) {
        void this.refreshMessages(event.botId)
      }
      if (event.message.role === 'bot') this.markRead.schedule(event.botId)
      return
    }
    if (event.type === 'bot.created') {
      this.dispatch({ type: 'bot/created', bot: event.bot })
      if (!(event.bot.id in this.getState().messages)) void this.refreshMessages(event.bot.id)
      return
    }
    if (event.type === 'bot.updated') {
      this.dispatch({ type: 'bot/updated', bot: event.bot })
      return
    }
    if (event.type === 'bot.deleted') {
      this.markRead.cancel(event.botId)
      this.dispatch({ type: 'bot/deleted', botId: event.botId })
      return
    }
    if (event.type === 'bot.unread') {
      this.dispatch({
        type: 'bot/unread',
        botId: event.botId,
        unreadCount: event.unreadCount,
        lastReadMessageId: event.lastReadMessageId,
      })
      if (event.unreadCount > 0) this.markRead.schedule(event.botId)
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
      const selected = this.getState().selectedBotId
      if (selected) this.markRead.schedule(selected)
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
      this.markRead.schedule(botId)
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
      this.markRead.schedule(botId)
    } catch (error) {
      this.dispatch({ type: 'messages/failed', botId, error: describeBridgeError(error) })
    }
  }

  selectBot(botId: string): void {
    if (!this.getState().bots.some((bot) => bot.id === botId)) return
    this.dispatch({ type: 'bot/selected', botId })
    const state = this.getState()
    if (!(botId in state.messages) && !state.messagesLoading[botId]) {
      void this.refreshMessages(botId)
    }
    this.markRead.schedule(botId)
  }

  async sendMessage(botId: string, text: string, attachmentIds: string[] = []): Promise<void> {
    const input: SendToBotInput = {
      botId,
      text,
      ...(attachmentIds.length > 0 ? { attachments: attachmentIds } : {}),
    }
    const result: SendToBotResult = await this.bridge.sendToBot(input)
    this.dispatch({ type: 'message/received', botId, message: result.message })
    if (result.notice) this.dispatch({ type: 'message/received', botId, message: result.notice })
  }

  async answerQuestion(
    botId: string,
    messageId: string,
    text: string,
    attachmentIds: string[] = [],
  ): Promise<AnswerOutcome> {
    const input: AnswerInput = {
      botId,
      messageId,
      text,
      ...(attachmentIds.length > 0 ? { attachments: attachmentIds } : {}),
    }
    try {
      const result: AnswerResult = await this.bridge.answer(input)
      this.dispatch({ type: 'question/updated', botId, question: result.question })
      this.dispatch({ type: 'message/received', botId, message: result.message, questionId: messageId })
      if (result.notice) this.dispatch({ type: 'message/received', botId, message: result.notice })
      return { status: 'answered', delivered: result.delivered }
    } catch (error) {
      if (isBridgeErrorCode(error, -32006)) {
        await this.refreshMessages(botId)
        return { status: 'already_answered' }
      }
      if (
        isBridgeErrorCode(error, -32002) ||
        isBridgeErrorCode(error, -32001) ||
        isBridgeErrorCode(error, -32005)
      ) {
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
    if (!(bot.id in this.getState().messages)) void this.refreshMessages(bot.id)
    return bot
  }

  async updateBot(input: UpdateBotInput): Promise<Bot> {
    const bot = await this.bridge.updateBot(input)
    this.dispatch({ type: 'bot/updated', bot })
    return bot
  }

  async deleteBot(id: string): Promise<DeleteOutcome> {
    try {
      await this.bridge.deleteBot(id)
      this.markRead.cancel(id)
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
      if (!this.getState().loaded) this.dispatch({ type: 'load/failed', error: message })
      throw error
    }
  }

  async pickAttachments(botId: string, maxCount: number): Promise<Attachment[]> {
    const input: PickAttachmentsInput = { botId, maxCount }
    return this.bridge.pickAttachments(input)
  }

  async discardAttachment(botId: string, attachmentId: string): Promise<void> {
    await this.bridge.discardAttachment({ botId, attachmentId })
  }

  async openAttachment(input: OpenAttachmentInput): Promise<void> {
    await this.bridge.openAttachment(input)
  }

  async revealAttachment(input: OpenAttachmentInput): Promise<void> {
    await this.bridge.revealAttachment(input)
  }
}
