import {
  AVATAR_IDS,
  BOT_STATUSES,
  DAEMON_EVENTS,
  type AnswerResult,
  type AvatarId,
  type Bot,
  type BotSuggestion,
  type BotStatus,
  type BotStatusReason,
  type DaemonConfig,
  type DaemonEvent,
  type Message,
  type MessageKind,
  type MessageRole,
  type SendToBotResult,
} from '@shared/protocol'
import { parseAttachments } from './attachment-wire'

// 按 contracts/{openrpc.json,schemas/*.schema.json,examples} 严格解析 daemon 回执；
// 字段名固定 snake_case / 契约原名，缺字段返回 null，不臆造默认值。

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function validTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null
  return Number.isFinite(Date.parse(value)) ? value : null
}

function parseStatus(value: unknown): BotStatus | null | undefined {
  if (value === null) return null
  if (typeof value === 'string' && (BOT_STATUSES as readonly string[]).includes(value)) {
    return value as BotStatus
  }
  return undefined
}

function parseAvatar(value: unknown): AvatarId | null {
  return typeof value === 'string' && (AVATAR_IDS as readonly string[]).includes(value)
    ? (value as AvatarId)
    : null
}

export function parseMessage(value: unknown): Message | null {
  if (!isRecord(value)) return null
  const id = nonEmptyString(value.id)
  const ts = validTimestamp(value.ts)
  const role = value.role
  const kind = value.kind
  if (!id || !ts) return null
  if (role !== 'user' && role !== 'bot' && role !== 'system') return null
  if (kind !== 'text' && kind !== 'question') return null
  if (kind === 'question' && role !== 'bot') return null
  if (typeof value.text !== 'string') return null
  const attachments = parseAttachments(value.attachments)
  if (attachments === null) return null
  if (!attachments && value.text.length === 0) return null
  const message: Message = {
    id,
    ts,
    role: role as MessageRole,
    kind: kind as MessageKind,
    text: value.text,
  }
  if (attachments) message.attachments = attachments
  if (kind !== 'question' && (value.options !== undefined || value.answered !== undefined)) {
    return null
  }
  if (value.options !== undefined) {
    if (
      !Array.isArray(value.options) ||
      value.options.length === 0 ||
      value.options.length > 20 ||
      value.options.some((option) => typeof option !== 'string' || option.length === 0)
    ) {
      return null
    }
    message.options = [...value.options] as string[]
  }
  if (value.answered !== undefined && typeof value.answered !== 'boolean') return null
  if (kind === 'question') message.answered = value.answered === true
  return message
}

export function parseBot(value: unknown): Bot | null {
  if (!isRecord(value)) return null
  const id = nonEmptyString(value.id)
  const name = nonEmptyString(value.name)
  const color = nonEmptyString(value.color)
  const avatar = parseAvatar(value.avatar)
  const workspace = nonEmptyString(value.workspace)
  const agent = nonEmptyString(value.agent)
  const created_at = validTimestamp(value.created_at)
  if (!id || !name || !color || !avatar || !workspace || !agent || !created_at) return null
  if (typeof value.terminal_ref !== 'string') return null
  const status = parseStatus(value.status)
  if (status === undefined) return null
  if (
    typeof value.unread_count !== 'number' ||
    !Number.isInteger(value.unread_count) ||
    value.unread_count < 0
  ) {
    return null
  }
  if (value.last_read_message_id !== null && !nonEmptyString(value.last_read_message_id)) {
    return null
  }
  const lastMessage = value.last_message === null ? null : parseMessage(value.last_message)
  if (value.last_message !== null && !lastMessage) return null
  return {
    id,
    name,
    color,
    avatar,
    workspace,
    agent,
    terminal_ref: value.terminal_ref,
    created_at,
    status,
    last_message: lastMessage,
    unread_count: value.unread_count,
    last_read_message_id: value.last_read_message_id as string | null,
  }
}

export function parseBotsList(value: unknown): Bot[] | null {
  if (!isRecord(value) || !Array.isArray(value.bots)) return null
  const bots: Bot[] = []
  for (const item of value.bots) {
    const bot = parseBot(item)
    if (!bot) return null
    bots.push(bot)
  }
  return bots
}

export function parseBotResult(value: unknown): Bot | null {
  return isRecord(value) ? parseBot(value.bot) : null
}

export function parseDeleteResult(value: unknown): string | null {
  if (!isRecord(value) || value.deleted !== true) return null
  return nonEmptyString(value.id)
}

export function parseMessagesList(value: unknown): Message[] | null {
  if (!isRecord(value) || !Array.isArray(value.messages)) return null
  const messages: Message[] = []
  for (const item of value.messages) {
    const message = parseMessage(item)
    if (!message) return null
    messages.push(message)
  }
  return messages
}

function parseNotice(value: UnknownRecord): { ok: boolean; notice?: Message } {
  if (value.notice === undefined) return { ok: true }
  const notice = parseMessage(value.notice)
  if (!notice) return { ok: false }
  return { ok: true, notice }
}

export function parseSendToBotResult(value: unknown): SendToBotResult | null {
  if (!isRecord(value)) return null
  const message = parseMessage(value.message)
  if (!message || typeof value.delivered !== 'boolean') return null
  const notice = parseNotice(value)
  if (!notice.ok) return null
  return { message, delivered: value.delivered, ...(notice.notice ? { notice: notice.notice } : {}) }
}

export function parseAnswerResult(value: unknown): AnswerResult | null {
  if (!isRecord(value)) return null
  const question = parseMessage(value.question)
  const message = parseMessage(value.message)
  if (!question || !message || typeof value.delivered !== 'boolean') return null
  const notice = parseNotice(value)
  if (!notice.ok) return null
  return {
    question,
    message,
    delivered: value.delivered,
    ...(notice.notice ? { notice: notice.notice } : {}),
  }
}

export function parseConfig(value: unknown): DaemonConfig | null {
  if (!isRecord(value)) return null
  const default_agent = nonEmptyString(value.default_agent)
  const workspace_root = nonEmptyString(value.workspace_root)
  const data_dir = nonEmptyString(value.data_dir)
  if (!default_agent || !workspace_root || !data_dir) return null
  return { default_agent, workspace_root, data_dir }
}

export function parseBotSuggestion(value: unknown): BotSuggestion | null {
  if (!isRecord(value)) return null
  const name = nonEmptyString(value.name)
  const color = nonEmptyString(value.color)
  const avatar = parseAvatar(value.avatar)
  const workspace = nonEmptyString(value.workspace)
  if (!name || !color || !avatar || !workspace) return null
  return { name, color, avatar, workspace }
}

function parseStatusReason(value: unknown): BotStatusReason | undefined {
  return value === 'no_status' || value === 'terminal_missing' ? value : undefined
}

/** 解析 events.subscribe 之后的单行 NDJSON 事件（contracts/events.md）。 */
export function parseDaemonEventLine(line: string): DaemonEvent | null {
  let value: unknown
  try {
    value = JSON.parse(line)
  } catch {
    return null
  }
  if (!isRecord(value)) return null
  const type = value.type
  if (typeof type !== 'string' || !(DAEMON_EVENTS as readonly string[]).includes(type)) return null
  const ts = validTimestamp(value.ts)
  if (!ts) return null
  if (type === 'message.created') {
    const botId = nonEmptyString(value.botId)
    const message = parseMessage(value.message)
    if (!botId || !message) return null
    if (value.questionId !== undefined && !nonEmptyString(value.questionId)) return null
    return {
      type: 'message.created',
      ts,
      botId,
      message,
      ...(typeof value.questionId === 'string' ? { questionId: value.questionId } : {}),
    }
  }
  if (type === 'bot.created') {
    const bot = parseBot(value.bot)
    return bot ? { type: 'bot.created', ts, bot } : null
  }
  if (type === 'bot.updated') {
    const bot = parseBot(value.bot)
    return bot ? { type: 'bot.updated', ts, bot } : null
  }
  if (type === 'bot.deleted') {
    const botId = nonEmptyString(value.botId)
    return botId ? { type: 'bot.deleted', ts, botId } : null
  }
  if (type === 'bot.unread') {
    const botId = nonEmptyString(value.botId)
    if (!botId) return null
    if (
      typeof value.unreadCount !== 'number' ||
      !Number.isInteger(value.unreadCount) ||
      value.unreadCount < 0
    ) {
      return null
    }
    if (value.lastReadMessageId !== null && !nonEmptyString(value.lastReadMessageId)) return null
    return {
      type: 'bot.unread',
      ts,
      botId,
      unreadCount: value.unreadCount,
      lastReadMessageId: value.lastReadMessageId as string | null,
    }
  }
  const botId = nonEmptyString(value.botId)
  const status = parseStatus(value.status)
  if (!botId || status === undefined || !('status' in value)) return null
  const reason = parseStatusReason(value.reason)
  return {
    type: 'bot.status',
    ts,
    botId,
    status,
    ...(status === null && reason ? { reason } : {}),
  }
}
