import type {
  PromptAttachmentErrorCode,
  PromptAttachmentInput,
  PromptAttachmentKind
} from '@shared/attachments'

export interface ComposerAttachment extends PromptAttachmentInput {
  kind: PromptAttachmentKind
  previewUrl?: string
  error?: PromptAttachmentErrorCode
}

export interface DisplayAttachment {
  name: string
  mimeType: string
  size?: number
  content: string
}

const FILE_BLOCK =
  /<file name="([^"]*)"(?: mime="([^"]*)")?(?: size="(\d+)")?>([\s\S]*?)<\/file>/g

/** Splits the harness-facing `<file>` blocks out of a user message for display. */
export function splitPromptAttachments(text: string): {
  text: string
  attachments: DisplayAttachment[]
} {
  const attachments: DisplayAttachment[] = []
  const remaining = text.replace(FILE_BLOCK, (_match, name, mimeType, size, content) => {
    attachments.push({
      name: decodeAttribute(name),
      mimeType: mimeType || 'application/octet-stream',
      size: size ? Number(size) : undefined,
      content: String(content).trim()
    })
    return ''
  })
  return {
    text: remaining.replace(/\n{3,}/g, '\n\n').trim(),
    attachments
  }
}

export function attachmentErrorKey(code: PromptAttachmentErrorCode): string {
  return `chat.attachments.errors.${code}`
}

export function formatAttachmentSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

export function attachmentKindLabel(name: string): string {
  const dot = name.lastIndexOf('.')
  if (dot === -1 || dot === name.length - 1) return 'FILE'
  return name.slice(dot + 1).slice(0, 4).toUpperCase()
}

function decodeAttribute(value: string): string {
  return value.replaceAll('&quot;', '"').replaceAll('&amp;', '&')
}
