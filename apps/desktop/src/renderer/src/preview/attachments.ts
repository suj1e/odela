import type { AttachmentsApi } from '@shared/attachments'

const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n0sAAAAASUVORK5CYII='

export const previewAttachments: AttachmentsApi = {
  prepare: async (items) => ({
    text: items
      .filter((item) => !item.mimeType.startsWith('image/'))
      .map(
        (item) =>
          `<file name="${item.name}" mime="${item.mimeType}" size="${item.size}">\nPreview attachment\n</file>`
      )
      .join('\n'),
    images: items
      .filter((item) => item.mimeType.startsWith('image/'))
      .map((item) => ({
        type: 'image' as const,
        data: PIXEL,
        mimeType: item.mimeType
      })),
    errors: []
  })
}

export function previewPathForFile(file: unknown): string {
  const name = (file as { name?: string } | null)?.name
  return name ? `/mock/${name}` : ''
}
