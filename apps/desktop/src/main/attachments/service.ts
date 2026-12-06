import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import {
  ATTACHMENT_LIMITS,
  attachmentMimeType,
  attachmentSizeError,
  promptAttachmentKind,
  type PreparedPromptAttachments,
  type PromptAttachmentError,
  type PromptAttachmentErrorCode,
  type PromptAttachmentInput
} from '../../shared/attachments'
import type { PromptImage } from '../../shared/protocol'
import { extractPdfText } from './pdf'

const IMAGE_MIMES: Record<string, true> = {
  'image/png': true,
  'image/jpeg': true,
  'image/gif': true,
  'image/webp': true,
  'image/avif': true
}

/** Reads dropped files once and turns them into prompt text plus inline images. */
export class AttachmentsService {
  async prepare(inputs: PromptAttachmentInput[]): Promise<PreparedPromptAttachments> {
    const textBlocks: string[] = []
    const images: PromptImage[] = []
    const errors: PromptAttachmentError[] = []

    for (const [index, input] of inputs.entries()) {
      if (index >= ATTACHMENT_LIMITS.maxFiles) {
        errors.push({
          id: input.id,
          name: input.name,
          code: 'too-many'
        })
        continue
      }

      try {
        const path = input.path
        if (!path) throw new AttachmentError('missing-path')
        const info = await stat(path)
        if (!info.isFile()) throw new AttachmentError('not-file')

        const name = input.name || basename(path)
        const kind = promptAttachmentKind(name, input.mimeType)
        const sizeError = attachmentSizeError(kind, info.size)
        if (sizeError) throw new AttachmentError(sizeError)

        if (kind === 'image') {
          const mimeType = attachmentMimeType(name, input.mimeType)
          if (!IMAGE_MIMES[mimeType]) throw new AttachmentError('unsupported')
          const data = await readFile(path)
          images.push({
            type: 'image',
            data: data.toString('base64'),
            mimeType,
            detail: 'auto'
          })
          continue
        }

        if (kind === 'pdf') {
          const data = await readFile(path)
          const text = await extractPdfText(new Uint8Array(data))
          if (!text.trim()) throw new AttachmentError('pdf-empty')
          textBlocks.push(fileBlock(name, 'application/pdf', info.size, clip(text)))
          continue
        }

        if (kind === 'text') {
          const data = await readFile(path)
          const text = decodeText(data)
          textBlocks.push(
            fileBlock(name, attachmentMimeType(name, input.mimeType), info.size, text)
          )
          continue
        }

        throw new AttachmentError('unsupported')
      } catch (error) {
        errors.push({
          id: input.id,
          name: input.name,
          code: error instanceof AttachmentError ? error.code : 'read-failed',
          ...(error instanceof Error && !(error instanceof AttachmentError)
            ? { detail: error.message }
            : {})
        })
      }
    }

    return { text: textBlocks.join('\n'), images, errors }
  }
}

function fileBlock(name: string, mimeType: string, size: number, content: string): string {
  const safeName = name.replaceAll('"', '&quot;')
  const safeMime = mimeType.replaceAll('"', '')
  const safeContent = content.replaceAll('</file>', '<\\/file>')
  return `<file name="${safeName}" mime="${safeMime}" size="${size}">\n${safeContent}\n</file>`
}

class AttachmentError extends Error {
  constructor(readonly code: PromptAttachmentErrorCode) {
    super(code)
  }
}

function decodeText(data: Uint8Array): string {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data).replace(/^\uFEFF/, '')
    if (text.includes('\u0000')) throw new AttachmentError('invalid-utf8')
    return text
  } catch (error) {
    if (error instanceof AttachmentError) throw error
    throw new AttachmentError('invalid-utf8')
  }
}

function clip(text: string): string {
  if (text.length <= ATTACHMENT_LIMITS.maxTextBytes) return text
  return `${text.slice(0, ATTACHMENT_LIMITS.maxTextBytes)}\n[Text truncated]`
}
