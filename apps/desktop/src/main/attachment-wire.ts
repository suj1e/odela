import type { Attachment } from '@shared/protocol'

const ATTACHMENT_ID = /^a_[0-9a-f]{12}$/
const SHA256 = /^[0-9a-f]{64}$/
const MAX_SIZE = 20 * 1024 * 1024

export function parseAttachment(value: unknown): Attachment | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || !ATTACHMENT_ID.test(record.id)) return null
  if (typeof record.name !== 'string' || record.name.length < 1 || record.name.length > 255) return null
  if (typeof record.mime !== 'string' || !record.mime) return null
  if (
    typeof record.size !== 'number' ||
    !Number.isInteger(record.size) ||
    record.size < 1 ||
    record.size > MAX_SIZE
  ) {
    return null
  }
  if (typeof record.sha256 !== 'string' || !SHA256.test(record.sha256)) return null
  if (record.kind !== 'image' && record.kind !== 'file') return null
  return {
    id: record.id,
    name: record.name,
    mime: record.mime,
    size: record.size,
    sha256: record.sha256,
    kind: record.kind,
  }
}

export function parseAttachments(value: unknown): Attachment[] | null | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length < 1 || value.length > 10) return null
  const out: Attachment[] = []
  const ids = new Set<string>()
  for (const item of value) {
    const attachment = parseAttachment(item)
    if (!attachment || ids.has(attachment.id)) return null
    ids.add(attachment.id)
    out.push(attachment)
  }
  return out
}
