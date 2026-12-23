import type { AvatarId } from '@shared/protocol'
import type { PreferencesPatch } from '@shared/preferences'
import { DaemonRpcError } from './daemon-errors'
import { sanitizePreferencesPatch } from './preferences'
import type {
  AnswerInput,
  ContextInput,
  CreateBotInput,
  ListMessagesInput,
  MarkReadInput,
  SearchInput,
  SendToBotInput,
  SuggestBotInput,
  UpdateBotInput,
} from '@shared/protocol'
import type { OpenAttachmentInput, PickAttachmentsInput, UiReportState } from '@shared/bridge'

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

export function requiredText(record: Record<string, unknown>, key: string, label: string): string {
  const value = record[key]
  if (typeof value !== 'string' || !value) throw new DaemonRpcError(`缺少${label}`, -32602, 'invalid_params')
  return value
}

export function optionalText(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

function optionalNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function optionalIdArray(record: Record<string, unknown>, key: string): string[] | undefined {
  const value = record[key]
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || !item)) {
    throw new DaemonRpcError('附件参数无效', -32602, 'invalid_params')
  }
  return [...value] as string[]
}

export function parseSuggestInput(raw: unknown): SuggestBotInput {
  return { color: optionalText(asRecord(raw), 'color') }
}

export function parseCreateBotInput(raw: unknown): CreateBotInput {
  const record = asRecord(raw)
  return {
    name: optionalText(record, 'name'),
    color: optionalText(record, 'color'),
    avatar: optionalText(record, 'avatar') as AvatarId | undefined,
  }
}

export function parseUpdateBotInput(raw: unknown): UpdateBotInput {
  const record = asRecord(raw)
  return {
    id: requiredText(record, 'id', '要更新的 Bot'),
    name: optionalText(record, 'name'),
    color: optionalText(record, 'color'),
    avatar: optionalText(record, 'avatar') as AvatarId | undefined,
  }
}

export function parseListMessagesInput(raw: unknown): ListMessagesInput {
  const record = asRecord(raw)
  return {
    botId: requiredText(record, 'botId', ' Bot'),
    after: optionalText(record, 'after'),
    limit: optionalNumber(record, 'limit'),
  }
}

export function parseSendToBotInput(raw: unknown): SendToBotInput {
  const record = asRecord(raw)
  const text = optionalText(record, 'text')
  return {
    botId: requiredText(record, 'botId', ' Bot'),
    ...(text !== undefined ? { text } : {}),
    ...(optionalIdArray(record, 'attachments') ? { attachments: optionalIdArray(record, 'attachments') } : {}),
  }
}

export function parseAnswerInput(raw: unknown): AnswerInput {
  const record = asRecord(raw)
  const text = optionalText(record, 'text')
  const attachments = optionalIdArray(record, 'attachments')
  return {
    botId: requiredText(record, 'botId', ' Bot'),
    messageId: requiredText(record, 'messageId', '问题消息'),
    ...(text !== undefined ? { text } : {}),
    ...(attachments ? { attachments } : {}),
  }
}

export function parseMarkReadInput(raw: unknown): MarkReadInput {
  const record = asRecord(raw)
  return {
    botId: requiredText(record, 'botId', ' Bot'),
    upToMessageId: optionalText(record, 'upToMessageId'),
  }
}

export function parseContextInput(raw: unknown): ContextInput {
  const record = asRecord(raw)
  return {
    botId: requiredText(record, 'botId', ' Bot'),
    messageId: requiredText(record, 'messageId', '消息'),
    limit: optionalNumber(record, 'limit'),
  }
}

export function parseSearchInput(raw: unknown): SearchInput {
  const record = asRecord(raw)
  if (typeof record.query !== 'string') throw new DaemonRpcError('缺少搜索内容', -32602, 'invalid_params')
  return {
    query: record.query,
    botId: optionalText(record, 'botId'),
    limit: optionalNumber(record, 'limit'),
  }
}

export function parsePickAttachmentsInput(raw: unknown): PickAttachmentsInput {
  const record = asRecord(raw)
  const maxCount = optionalNumber(record, 'maxCount')
  return {
    botId: requiredText(record, 'botId', ' Bot'),
    maxCount: maxCount ?? 10,
  }
}

export function parseOpenAttachmentInput(raw: unknown): OpenAttachmentInput {
  const record = asRecord(raw)
  return {
    botId: requiredText(record, 'botId', ' Bot'),
    attachmentId: requiredText(record, 'attachmentId', '附件'),
    name: requiredText(record, 'name', '附件名'),
  }
}

export function parseDiscardAttachmentInput(raw: unknown): { botId: string; attachmentId: string } {
  const record = asRecord(raw)
  return {
    botId: requiredText(record, 'botId', ' Bot'),
    attachmentId: requiredText(record, 'attachmentId', '附件'),
  }
}

export function parsePreferencesPatch(raw: unknown): PreferencesPatch {
  return sanitizePreferencesPatch(raw)
}

export function parseUiReportState(raw: unknown): UiReportState | null {
  const record = asRecord(raw)
  const selected = record.selectedBotId
  if (selected !== null && typeof selected !== 'string') return null
  const unread = record.unreadTotal
  if (typeof unread !== 'number' || !Number.isFinite(unread) || unread < 0) return null
  return { selectedBotId: selected, unreadTotal: Math.floor(unread) }
}
