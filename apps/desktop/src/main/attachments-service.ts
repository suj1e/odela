import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve, sep } from 'node:path'
import type { Attachment } from '@shared/protocol'
import { DaemonRpcError } from './daemon-errors'

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024
export const READ_CHUNK_BYTES = 512 * 1024
const ATTACHMENT_ID = /^a_[0-9a-f]{12}$/
const BOT_ID = /^[a-z0-9][a-z0-9_-]{0,31}$/

export function parseAttachmentUrl(rawUrl: string): { botId: string; attachmentId: string } | null {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return null
  }
  if (url.protocol !== 'odela-attachment:') return null
  if (url.search || url.hash) return null
  if (!BOT_ID.test(url.hostname)) return null
  const match = /^\/(a_[0-9a-f]{12})$/.exec(url.pathname)
  if (!match) return null
  return { botId: url.hostname, attachmentId: match[1] }
}

export function attachmentUrl(botId: string, attachmentId: string): string {
  return `odela-attachment://${encodeURIComponent(botId)}/${encodeURIComponent(attachmentId)}`
}

/** 仅作临时副本展示名：强制 basename、去控制字符、限制长度，不参与存储路径。 */
export function sanitizeAttachmentFileName(name: string): string {
  const flat = name.replace(/\\/g, '/')
  const base = basename(flat)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
  const cleaned = base.replace(/^\.+/, '').slice(0, 200) || 'attachment'
  return cleaned
}

export function tempAttachmentPath(
  tempRoot: string,
  attachmentId: string,
  name: string,
): { dir: string; file: string } {
  if (!ATTACHMENT_ID.test(attachmentId)) {
    throw new DaemonRpcError('附件不存在', -32010, 'attachment_not_found')
  }
  const dir = resolve(tempRoot, 'odela-attachments', attachmentId)
  const file = resolve(dir, sanitizeAttachmentFileName(name))
  if (!file.startsWith(`${dir}${sep}`)) {
    throw new DaemonRpcError('无法读取附件文件', -32015, 'attachment_invalid')
  }
  return { dir, file }
}

export interface AttachmentReadClient {
  readAttachment(input: {
    botId: string
    attachmentId: string
    offset?: number
    limit?: number
  }): Promise<{ data: string; offset: number; size: number; eof: boolean; mime: string }>
}

/** 通过 daemon attachments.read 分块读取完整附件（不把主机路径暴露给 renderer）。 */
export async function readAllAttachment(
  client: AttachmentReadClient,
  botId: string,
  attachmentId: string,
): Promise<{ buffer: Buffer; mime: string }> {
  const chunks: Buffer[] = []
  let offset = 0
  let mime = ''
  let totalSize = -1
  for (let round = 0; round < 64; round += 1) {
    const result = await client.readAttachment({
      botId,
      attachmentId,
      offset,
      limit: READ_CHUNK_BYTES,
    })
    if (result.offset !== offset) throw new DaemonRpcError('附件读取偏移异常', -32010, 'attachment_not_found')
    if (mime && result.mime !== mime) throw new DaemonRpcError('附件类型不一致', -32015, 'attachment_invalid')
    mime = result.mime
    if (totalSize === -1) totalSize = result.size
    if (totalSize > MAX_ATTACHMENT_BYTES) {
      throw new DaemonRpcError('附件超过 20MB', -32012, 'attachment_too_large')
    }
    const chunk = Buffer.from(result.data, 'base64')
    chunks.push(chunk)
    offset += chunk.length
    if (result.eof) {
      if (offset !== result.size) throw new DaemonRpcError('附件内容不完整', -32015, 'attachment_invalid')
      return { buffer: Buffer.concat(chunks), mime }
    }
    if (chunk.length === 0) throw new DaemonRpcError('附件读取失败', -32010, 'attachment_not_found')
  }
  throw new DaemonRpcError('附件读取失败', -32010, 'attachment_not_found')
}

export interface AttachmentsServiceClient extends AttachmentReadClient {
  importAttachment(input: { botId: string; path: string }): Promise<Attachment>
  discardAttachment(botId: string, attachmentId: string): Promise<void>
}

export interface AttachmentsServiceDeps {
  client: AttachmentsServiceClient
  showOpenDialog: () => Promise<string[] | null>
  openPath: (path: string) => Promise<string>
  showItemInFolder: (path: string) => void
  tempRoot: string
}

export class AttachmentsService {
  constructor(private readonly deps: AttachmentsServiceDeps) {}

  async pick(botId: string, maxCount: number): Promise<Attachment[]> {
    const paths = await this.deps.showOpenDialog()
    if (!paths || paths.length === 0) return []
    const allowed = Math.max(0, Math.min(10, Math.floor(maxCount)))
    if (allowed < 1 || paths.length > allowed || paths.length > 10) {
      throw new DaemonRpcError('单条消息最多 10 个附件', -32013, 'too_many_attachments')
    }
    for (const path of paths) {
      let size = 0
      let isFile = false
      try {
        const stat = statSync(path)
        size = stat.size
        isFile = stat.isFile()
      } catch {
        throw new DaemonRpcError('无法读取附件文件', -32015, 'attachment_invalid')
      }
      if (!isFile || size < 1) throw new DaemonRpcError('无法读取附件文件', -32015, 'attachment_invalid')
      if (size > MAX_ATTACHMENT_BYTES) {
        throw new DaemonRpcError('附件超过 20MB', -32012, 'attachment_too_large')
      }
    }
    const imported: Attachment[] = []
    try {
      for (const path of paths) {
        imported.push(await this.deps.client.importAttachment({ botId, path }))
      }
      return imported
    } catch (error) {
      for (const attachment of imported) {
        await this.deps.client.discardAttachment(botId, attachment.id).catch(() => undefined)
      }
      throw error
    }
  }

  async discard(botId: string, attachmentId: string): Promise<void> {
    await this.deps.client.discardAttachment(botId, attachmentId)
  }

  async open(botId: string, attachmentId: string, name: string): Promise<void> {
    const file = await this.materialize(botId, attachmentId, name)
    const failure = await this.deps.openPath(file)
    if (failure) throw new DaemonRpcError('无法打开附件，请重试', -32603, 'attachment_open_failed')
  }

  async reveal(botId: string, attachmentId: string, name: string): Promise<void> {
    const file = await this.materialize(botId, attachmentId, name)
    this.deps.showItemInFolder(file)
  }

  async readForProtocol(botId: string, attachmentId: string): Promise<{ buffer: Buffer; mime: string }> {
    return readAllAttachment(this.deps.client, botId, attachmentId)
  }

  private async materialize(botId: string, attachmentId: string, name: string): Promise<string> {
    const { dir, file } = tempAttachmentPath(this.deps.tempRoot, attachmentId, name)
    const { buffer } = await readAllAttachment(this.deps.client, botId, attachmentId)
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, buffer)
    return file
  }
}

export function attachmentTempRoot(tempRoot: string): string {
  return join(tempRoot, 'odela-attachments')
}
