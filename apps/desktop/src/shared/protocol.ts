// 与 contracts/{openrpc.json,schemas,examples} 手工对齐的桌面端协议类型（R2/M2 + auto-update）。
// M1 不做代码生成；protocol.test.ts 读 contracts/openrpc.json 与 examples 做对齐校验。

export const AVATAR_IDS = ['blob-0', 'blob-1', 'blob-2', 'blob-3', 'blob-4'] as const
export type AvatarId = (typeof AVATAR_IDS)[number]

export type MessageRole = 'user' | 'bot' | 'system'
export type MessageKind = 'text' | 'question'

export interface Attachment {
  id: string
  name: string
  mime: string
  size: number
  sha256: string
  kind: 'image' | 'file'
}

export interface Message {
  id: string
  /** RFC3339 UTC，毫秒精度 */
  ts: string
  role: MessageRole
  kind: MessageKind
  /** 允许空字符串（仅当 attachments 非空，且 askUser 仍要求非空） */
  text: string
  options?: string[]
  answered?: boolean
  attachments?: Attachment[]
}

export const BOT_STATUSES = ['idle', 'working', 'done', 'blocked', 'error'] as const
export type BotStatus = (typeof BOT_STATUSES)[number]

export type BotStatusReason = 'no_status' | 'terminal_missing'

export interface Bot {
  id: string
  name: string
  color: string
  avatar: AvatarId
  workspace: string
  agent: string
  terminal_ref: string
  created_at: string
  status: BotStatus | null
  last_message: Message | null
  unread_count: number
  last_read_message_id: string | null
}

export interface DaemonConfig {
  default_agent: string
  workspace_root: string
  data_dir: string
}

export interface BotSuggestion {
  name: string
  color: string
  avatar: AvatarId
  workspace: string
}

export const RPC_METHODS = [
  'config.get',
  'bots.list',
  'bots.get',
  'bots.suggest',
  'bots.create',
  'bots.update',
  'bots.delete',
  'messages.list',
  'messages.sendToBot',
  'messages.sendToUser',
  'messages.askUser',
  'messages.answer',
  'messages.markRead',
  'messages.context',
  'search.query',
  'attachments.import',
  'attachments.read',
  'attachments.discard',
  'events.subscribe',
] as const
export type RpcMethod = (typeof RPC_METHODS)[number]

export const DAEMON_EVENTS = [
  'message.created',
  'bot.created',
  'bot.updated',
  'bot.deleted',
  'bot.status',
  'bot.unread',
] as const
export type DaemonEventType = (typeof DAEMON_EVENTS)[number]

export type DaemonEvent =
  | { type: 'message.created'; ts: string; botId: string; message: Message; questionId?: string }
  | { type: 'bot.created'; ts: string; bot: Bot }
  | { type: 'bot.updated'; ts: string; bot: Bot }
  | { type: 'bot.deleted'; ts: string; botId: string }
  | {
      type: 'bot.status'
      ts: string
      botId: string
      status: BotStatus | null
      reason?: BotStatusReason
    }
  | {
      type: 'bot.unread'
      ts: string
      botId: string
      unreadCount: number
      lastReadMessageId: string | null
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

export interface MarkReadResult {
  botId: string
  last_read_message_id: string | null
  unread_count: number
}

export interface SearchHit {
  botId: string
  message: Message
  snippet: string
}

export interface SearchResult {
  bots: Bot[]
  messages: SearchHit[]
}

export interface AttachmentImportResult {
  attachment: Attachment
}

export interface AttachmentReadResult {
  data: string
  offset: number
  size: number
  eof: boolean
  mime: string
}

export interface AttachmentDiscardResult {
  discarded: true
}

export interface CreateBotInput {
  name?: string
  color?: string
  avatar?: AvatarId
}

export interface UpdateBotInput {
  id: string
  name?: string
  color?: string
  avatar?: AvatarId
}

export interface ListMessagesInput {
  botId: string
  after?: string
  limit?: number
}

export interface SendToBotInput {
  botId: string
  text?: string
  attachments?: string[]
}

export interface AnswerInput {
  botId: string
  messageId: string
  text?: string
  attachments?: string[]
}

export interface MarkReadInput {
  botId: string
  upToMessageId?: string
}

export interface SearchInput {
  query: string
  botId?: string
  limit?: number
}

export interface ContextInput {
  botId: string
  messageId: string
  limit?: number
}

export interface SuggestBotInput {
  color?: string
}

export interface ImportAttachmentInput {
  botId: string
  path: string
}

export interface ReadAttachmentInput {
  botId: string
  attachmentId: string
  offset?: number
  limit?: number
}

export interface DiscardAttachmentInput {
  botId: string
  attachmentId: string
}
