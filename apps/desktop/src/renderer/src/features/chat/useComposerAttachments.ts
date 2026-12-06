import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  ATTACHMENT_LIMITS,
  attachmentMimeType,
  attachmentSizeError,
  promptAttachmentKind,
  type PromptAttachmentError
} from '@shared/attachments'
import type { PromptImage } from '@shared/protocol'
import { type ComposerAttachment } from './prompt-attachments'

/** Owns the composer's dropped-file chips and pasted inline images. */
export function useComposerAttachments(): {
  attachments: ComposerAttachment[]
  images: PromptImage[]
  addFiles: (files: FileList | File[]) => Promise<void>
  removeAttachment: (id: string) => void
  removeImage: (index: number) => void
  clear: () => void
  markErrors: (errors: PromptAttachmentError[]) => void
} {
  const { t } = useTranslation()
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([])
  const [images, setImages] = useState<PromptImage[]>([])
  const attachmentsRef = useRef<ComposerAttachment[]>([])
  attachmentsRef.current = attachments

  useEffect(() => {
    return () => {
      for (const attachment of attachmentsRef.current) {
        if (attachment.previewUrl) URL.revokeObjectURL(attachment.previewUrl)
      }
    }
  }, [])

  const addFiles = useCallback(
    async (files: FileList | File[]): Promise<void> => {
      const list = Array.from(files)
      if (!list.length) return
      const slots = ATTACHMENT_LIMITS.maxFiles - attachments.length - images.length
      if (slots <= 0) {
        toast.error(t('chat.composer.tooManyFiles', { count: ATTACHMENT_LIMITS.maxFiles }))
        return
      }
      if (list.length > slots) {
        toast.message(t('chat.composer.filesSkipped', { count: list.length - slots }))
      }

      const nextAttachments: ComposerAttachment[] = []
      const nextImages: PromptImage[] = []
      for (const file of list.slice(0, slots)) {
        const duplicate =
          attachments.some((item) => item.name === file.name && item.size === file.size) ||
          nextAttachments.some((item) => item.name === file.name && item.size === file.size)
        if (duplicate) continue

        let path = ''
        try {
          path = window.odela.files.getPathForFile(file)
        } catch {
          path = ''
        }
        const kind = promptAttachmentKind(file.name, file.type)
        const mimeType = attachmentMimeType(file.name, file.type)

        if (kind === 'image' && !path) {
          try {
            nextImages.push(await readInlineImage(file, mimeType))
          } catch {
            toast.error(t('chat.composer.unreadableFile'))
          }
          continue
        }

        if (!path) {
          nextAttachments.push({
            id: attachmentID(),
            name: file.name,
            path,
            size: file.size,
            mimeType,
            kind,
            error: 'missing-path'
          })
          continue
        }

        const error = attachmentSizeError(kind, file.size)
        nextAttachments.push({
          id: attachmentID(),
          name: file.name,
          path,
          size: file.size,
          mimeType,
          kind,
          ...(kind === 'image' ? { previewUrl: URL.createObjectURL(file) } : {}),
          ...(error ? { error } : {})
        })
      }

      if (nextImages.length) {
        setImages((current) => [...current, ...nextImages].slice(0, ATTACHMENT_LIMITS.maxFiles))
      }
      if (nextAttachments.length) {
        setAttachments((current) =>
          [...current, ...nextAttachments].slice(0, ATTACHMENT_LIMITS.maxFiles)
        )
      }
    },
    [attachments, images, t]
  )

  const removeAttachment = useCallback((id: string): void => {
    setAttachments((current) => {
      const target = current.find((item) => item.id === id)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return current.filter((item) => item.id !== id)
    })
  }, [])

  const removeImage = useCallback((index: number): void => {
    setImages((current) => current.filter((_, imageIndex) => imageIndex !== index))
  }, [])

  const clear = useCallback((): void => {
    setAttachments((current) => {
      for (const attachment of current) {
        if (attachment.previewUrl) URL.revokeObjectURL(attachment.previewUrl)
      }
      return []
    })
    setImages([])
  }, [])

  const markErrors = useCallback((errors: PromptAttachmentError[]): void => {
    const codes = new Map(errors.map((error) => [error.id, error.code]))
    setAttachments((current) =>
      current.map((attachment) =>
        codes.has(attachment.id)
          ? { ...attachment, error: codes.get(attachment.id) }
          : attachment
      )
    )
  }, [])

  return { attachments, images, addFiles, removeAttachment, removeImage, clear, markErrors }
}

async function readInlineImage(file: File, mimeType: string): Promise<PromptImage> {
  const { promise, resolve, reject } = Promise.withResolvers<string>()
  const reader = new FileReader()
  reader.onload = () => {
    const result = String(reader.result)
    resolve(result.slice(result.indexOf(',') + 1))
  }
  reader.onerror = () => reject(reader.error ?? new Error('read image failed'))
  reader.readAsDataURL(file)
  return { type: 'image', data: await promise, mimeType, detail: 'auto' }
}

function attachmentID(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)
}
