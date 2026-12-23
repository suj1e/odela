export function attachmentUrl(botId: string, attachmentId: string): string {
  return `odela-attachment://${encodeURIComponent(botId)}/${encodeURIComponent(attachmentId)}`
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
