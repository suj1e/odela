// 与 contracts/{jsonrpc,events,storage}.md 手工对齐的桌面端协议类型。
// M1 不做代码生成；protocol.test.ts 用 contracts/examples 校验字段与示例一致。

export type MessageRole = 'user' | 'bot' | 'system'
export type MessageKind = 'text' | 'question'

export interface Message {
  id: string
  /** RFC3339 UTC，毫秒精度 */
  ts: string
  role: MessageRole
  kind: MessageKind
  text: string
  /** 仅 kind=question；非空字符串数组 */
  options?: string[]
  /** 仅 kind=question；回答前 false，回答后 true */
  answered?: boolean
}

export const BOT_STATUSES = ['idle', 'working', 'done', 'blocked', 'error'] as const
export type BotStatus = (typeof BOT_STATUSES)[number]

export type BotStatusReason = 'no_status' | 'terminal_missing'

export interface Bot {
  id: string
  name: string
  color: string
  workspace: string
  agent: string
  /** hc 终端地址；未成功拉起时为空字符串 */
  terminal_ref: string
  /** RFC3339 UTC，毫秒精度 */
  created_at: string
  /** OSC 7501 五态或 null（无报告/终端不可用） */
  status: BotStatus | null
  last_message: Message | null
}

export interface DaemonConfig {
  default_agent: string
  workspace_root: string
  data_dir: string
}

export interface BotSuggestion {
  name: string
  color: string
  workspace: string
}

export const RPC_METHODS = [
  'config.get',
  'bots.list',
  'bots.get',
  'bots.suggest',
  'bots.create',
  'bots.delete',
  'messages.list',
  'messages.sendToBot',
  'messages.sendToUser',
  'messages.askUser',
  'messages.answer',
  'events.subscribe',
] as const
export type RpcMethod = (typeof RPC_METHODS)[number]

export const DAEMON_EVENTS = [
  'message.created',
  'bot.created',
  'bot.deleted',
  'bot.status',
] as const
export type DaemonEventType = (typeof DAEMON_EVENTS)[number]

export type DaemonEvent =
  | { type: 'message.created'; ts: string; botId: string; message: Message; questionId?: string }
  | { type: 'bot.created'; ts: string; bot: Bot }
  | { type: 'bot.deleted'; ts: string; botId: string }
  | {
      type: 'bot.status'
      ts: string
      botId: string
      status: BotStatus | null
      reason?: BotStatusReason
    }

export interface BotsListResult {
  bots: Bot[]
}

export interface BotResult {
  bot: Bot
}

export interface DeleteBotResult {
  deleted: true
  id: string
}

export interface MessagesListResult {
  messages: Message[]
}

export interface SendToBotResult {
  message: Message
  delivered: boolean
  notice?: Message
}

export interface AnswerResult {
  question: Message
  message: Message
  delivered: boolean
  notice?: Message
}

export interface CreateBotInput {
  name?: string
  color?: string
}

export interface ListMessagesInput {
  botId: string
  after?: string
  limit?: number
}

export interface SendToBotInput {
  botId: string
  text: string
}

export interface AnswerInput {
  botId: string
  messageId: string
  text: string
}

export interface SuggestBotInput {
  color?: string
}
