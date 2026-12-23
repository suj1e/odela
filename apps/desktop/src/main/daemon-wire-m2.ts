import type {
  Attachment,
  AttachmentReadResult,
  MarkReadResult,
  Message,
  SearchHit,
  SearchResult,
} from '@shared/protocol'
import { parseAttachment } from './attachment-wire'
import { parseBot, parseMessage } from './daemon-wire'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseMarkReadResult(value: unknown): MarkReadResult | null {
  if (!isRecord(value)) return null
  if (typeof value.botId !== 'string' || !value.botId) return null
  if (value.last_read_message_id !== null && typeof value.last_read_message_id !== 'string') {
    return null
  }
  if (
    typeof value.unread_count !== 'number' ||
    !Number.isInteger(value.unread_count) ||
    value.unread_count < 0
  ) {
    return null
  }
  return {
    botId: value.botId,
    last_read_message_id: value.last_read_message_id as string | null,
    unread_count: value.unread_count,
  }
}

export function parseContextMessages(value: unknown): Message[] | null {
  if (!isRecord(value) || !Array.isArray(value.messages)) return null
  const messages: Message[] = []
  for (const item of value.messages) {
    const message = parseMessage(item)
    if (!message) return null
    messages.push(message)
  }
  return messages
}

function parseSearchHit(value: unknown): SearchHit | null {
  if (!isRecord(value)) return null
  if (typeof value.botId !== 'string' || !value.botId) return null
  const message = parseMessage(value.message)
  if (!message || typeof value.snippet !== 'string') return null
  return { botId: value.botId, message, snippet: value.snippet }
}

export function parseSearchResult(value: unknown): SearchResult | null {
  if (!isRecord(value) || !Array.isArray(value.bots) || !Array.isArray(value.messages)) return null
  const bots = []
  for (const item of value.bots) {
    const bot = parseBot(item)
    if (!bot) return null
    bots.push(bot)
    if (bots.length > 20) return null
  }
  const messages: SearchHit[] = []
  for (const item of value.messages) {
    const hit = parseSearchHit(item)
    if (!hit) return null
    messages.push(hit)
    if (messages.length > 100) return null
  }
  return { bots, messages }
}

export function parseAttachmentImportResult(value: unknown): Attachment | null {
  if (!isRecord(value)) return null
  return parseAttachment(value.attachment)
}

export function parseAttachmentReadResult(value: unknown): AttachmentReadResult | null {
  if (!isRecord(value)) return null
  if (typeof value.data !== 'string') return null
  if (typeof value.mime !== 'string' || !value.mime) return null
  if (
    typeof value.offset !== 'number' ||
    !Number.isInteger(value.offset) ||
    value.offset < 0 ||
    typeof value.size !== 'number' ||
    !Number.isInteger(value.size) ||
    value.size < 0
  ) {
    return null
  }
  if (typeof value.eof !== 'boolean') return null
  return {
    data: value.data,
    offset: value.offset,
    size: value.size,
    eof: value.eof,
    mime: value.mime,
  }
}

export function parseDiscardResult(value: unknown): boolean {
  return isRecord(value) && value.discarded === true
}
