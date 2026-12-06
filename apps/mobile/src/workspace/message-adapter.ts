import type { FileUIPart, UIMessage } from 'ai'

import type { InlineImage, Message, Tool } from './types'

/** Data attached to a tool part so the transcript can render the live tool. */
export type ChatToolData = {
  name: string
  status: Tool['status']
  tool?: Tool
}

export type ChatMetadata = {
  createdAt?: string
  streaming?: boolean
}

export type ChatDataParts = {
  tool: ChatToolData
}

export type ChatUIMessage = UIMessage<ChatMetadata, ChatDataParts>

export type ChatDraftInput = {
  messageId: string
  text: string
  thinking: string
}

const toFilePart = (image: InlineImage, filename?: string): FileUIPart => ({
  type: 'file',
  mediaType: image.mimeType,
  url: image.data.startsWith('data:') ? image.data : `data:${image.mimeType};base64,${image.data}`,
  ...(filename ? { filename } : {}),
})

/**
 * Workspace transcripts are part-based; ChatAI renders `UIMessage` parts.
 * Keeping this conversion in one place means the protocol model never leaks
 * into presentation and the UI never invents transcript state.
 */
export const toChatMessage = (
  message: Message,
  toolsById: Map<string, Tool>,
): ChatUIMessage => {
  const parts: ChatUIMessage['parts'] = []

  if (message.role === 'system') {
    const text = message.parts
      .filter((part) => part.type === 'text')
      .map((part) => part.text ?? '')
      .join('\n')
    if (text) parts.push({ type: 'text', text, state: 'done' })
    return { id: message.id, role: 'system', metadata: { createdAt: message.createdAt }, parts }
  }

  for (const part of message.parts) {
    if (part.type === 'text') {
      if (part.text) parts.push({ type: 'text', text: part.text, state: 'done' })
      continue
    }
    if (part.type === 'thinking') {
      if (part.text) parts.push({ type: 'reasoning', text: part.text, state: 'done' })
      continue
    }
    if (part.type === 'image') {
      if (part.image) parts.push({ ...toFilePart(part.image), filename: part.image.alt || 'Image' })
      continue
    }
    const tool = part.toolCallId ? toolsById.get(part.toolCallId) : undefined
    parts.push({
      type: 'data-tool',
      id: part.id,
      data: {
        name: tool?.intent || tool?.name || part.toolName || 'Tool call',
        status: tool?.status ?? 'completed',
        ...(tool ? { tool } : {}),
      },
    })
  }

  return {
    id: message.id,
    role: message.role === 'user' ? 'user' : 'assistant',
    metadata: { createdAt: message.createdAt },
    parts,
  }
}

export const toChatMessages = (
  messages: Message[],
  toolsById: Map<string, Tool>,
): ChatUIMessage[] => messages.map((message) => toChatMessage(message, toolsById))

/** In-flight assistant text, rendered with the same primitives as settled rows. */
export const draftToChatMessage = (draft: ChatDraftInput): ChatUIMessage => {
  const parts: ChatUIMessage['parts'] = []
  if (draft.thinking) parts.push({ type: 'reasoning', text: draft.thinking, state: 'streaming' })
  if (draft.text) parts.push({ type: 'text', text: draft.text, state: 'streaming' })
  return {
    id: draft.messageId,
    role: 'assistant',
    metadata: { streaming: true },
    parts,
  }
}

/** Rebuild the inline image payload for the tap-to-zoom viewer. */
export const filePartToInlineImage = (part: FileUIPart): InlineImage | null => {
  if (!part.url.startsWith('data:')) return null
  const comma = part.url.indexOf(',')
  if (comma === -1) return null
  const meta = part.url.slice(5, comma)
  const mimeType = meta.split(';')[0] || part.mediaType
  return {
    data: part.url.slice(comma + 1),
    mimeType,
    ...(part.filename ? { alt: part.filename } : {}),
  }
}
