import { describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Attachment } from '@shared/protocol'
import { DaemonRpcError } from './daemon-errors'
import {
  AttachmentsService,
  MAX_ATTACHMENT_BYTES,
  parseAttachmentUrl,
  readAllAttachment,
  sanitizeAttachmentFileName,
  tempAttachmentPath,
} from './attachments-service'
import { createAttachmentProtocolHandler } from './attachment-protocol'

const attachment: Attachment = {
  id: 'a_0123456789ab',
  name: 'shot.png',
  mime: 'image/png',
  size: 6,
  sha256: 'a'.repeat(64),
  kind: 'image',
}

function chunkedClient(buffer: Buffer) {
  return {
    readAttachment: vi.fn(async (input: { offset?: number; limit?: number }) => {
      const offset = input.offset ?? 0
      const limit = input.limit ?? 3
      const slice = buffer.subarray(offset, offset + limit)
      return {
        data: slice.toString('base64'),
        offset,
        size: buffer.length,
        eof: offset + slice.length >= buffer.length,
        mime: 'image/png',
      }
    }),
  }
}

describe('attachment protocol helpers', () => {
  it('parses only odela-attachment URLs with valid bot/attachment ids', () => {
    expect(parseAttachmentUrl('odela-attachment://odela/a_0123456789ab')).toEqual({
      botId: 'odela',
      attachmentId: 'a_0123456789ab',
    })
    expect(parseAttachmentUrl('file:///etc/passwd')).toBeNull()
    expect(parseAttachmentUrl('odela-attachment://odela/../../etc')).toBeNull()
    expect(parseAttachmentUrl('odela-attachment://ODELA!/a_0123456789ab')).toBeNull()
    expect(parseAttachmentUrl('odela-attachment://odela/a_0123456789ab?path=/x')).toBeNull()
  })

  it('sanitizes temp file names and blocks traversal', () => {
    expect(sanitizeAttachmentFileName('../../evil\\name\u0000.png')).toBe('name.png')
    const root = mkdtempSync(join(tmpdir(), 'odela-att-'))
    const path = tempAttachmentPath(root, 'a_0123456789ab', '..\\..\\x.txt')
    expect(path.file.startsWith(path.dir + require('node:path').sep)).toBe(true)
    expect(() => tempAttachmentPath(root, '../bad', 'x')).toThrow(DaemonRpcError)
  })

  it('reads attachments in chunks and validates eof/offset', async () => {
    const buffer = Buffer.from('abcdef')
    const result = await readAllAttachment(chunkedClient(buffer), 'odela', 'a_0123456789ab')
    expect(result.buffer.toString()).toBe('abcdef')
    expect(result.mime).toBe('image/png')
    const bad = {
      readAttachment: vi.fn(async () => ({
        data: Buffer.from('a').toString('base64'),
        offset: 5,
        size: 10,
        eof: false,
        mime: 'image/png',
      })),
    }
    await expect(readAllAttachment(bad, 'odela', 'a_0123456789ab')).rejects.toBeInstanceOf(DaemonRpcError)
  })

  it('protocol handler returns MIME bytes for valid ids and 404 otherwise', async () => {
    const handler = createAttachmentProtocolHandler({
      readForProtocol: async (botId, id) => {
        if (botId !== 'odela' || id !== 'a_0123456789ab') throw new Error('missing')
        return { buffer: Buffer.from('abc'), mime: 'image/png' }
      },
    })
    const ok = await handler(new Request('odela-attachment://odela/a_0123456789ab'))
    expect(ok.status).toBe(200)
    expect(ok.headers.get('Content-Type')).toBe('image/png')
    expect(await ok.text()).toBe('abc')
    const notFound = await handler(new Request('odela-attachment://odela/a_ffffffffffff'))
    expect(notFound.status).toBe(404)
    const invalid = await handler(new Request('odela-attachment://odela/../../etc/passwd'))
    expect(invalid.status).toBe(404)
  })
})

describe('AttachmentsService', () => {
  function setup(options: { select?: string[] | null; importError?: Error; openResult?: string } = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'odela-pick-'))
    const file = join(dir, 'hello.txt')
    writeFileSync(file, 'hello')
    const discardAttachment = vi.fn(async () => undefined)
    const importAttachment = vi.fn(async () => attachment)
    if (options.importError) importAttachment.mockRejectedValueOnce(options.importError)
    const openPath = vi.fn(async () => options.openResult ?? '')
    const showItemInFolder = vi.fn()
    const showOpenDialog = vi.fn(async () =>
      options.select === undefined ? [file] : options.select,
    )
    const client = {
      ...chunkedClient(Buffer.from('abcdef')),
      importAttachment,
      discardAttachment,
    }
    const service = new AttachmentsService({
      client,
      showOpenDialog,
      openPath,
      showItemInFolder,
      tempRoot: dir,
    })
    return { dir, file, service, importAttachment, discardAttachment, openPath, showItemInFolder, showOpenDialog }
  }

  it('returns empty when dialog is canceled', async () => {
    const { service } = setup({ select: null })
    await expect(service.pick('odela', 10)).resolves.toEqual([])
  })

  it('pre-checks count/size before importing and discards imported attachments on failure', async () => {
    const tooMany = setup()
    await expect(tooMany.service.pick('odela', 0)).rejects.toMatchObject({ code: -32013 })
    expect(tooMany.importAttachment).not.toHaveBeenCalled()

    const big = setup()
    const bigFile = join(big.dir, 'big.bin')
    writeFileSync(bigFile, Buffer.alloc(MAX_ATTACHMENT_BYTES + 1))
    big.showOpenDialog.mockResolvedValue([bigFile])
    await expect(big.service.pick('odela', 10)).rejects.toMatchObject({ code: -32012 })
    expect(big.importAttachment).not.toHaveBeenCalled()

    const failing = setup()
    const dir = failing.dir
    const file2 = join(dir, 'second.txt')
    writeFileSync(file2, 'second')
    failing.showOpenDialog.mockResolvedValue([failing.file, file2])
    failing.importAttachment
      .mockResolvedValueOnce(attachment)
      .mockRejectedValueOnce(new DaemonRpcError('unsupported', -32011, 'unsupported_attachment_type'))
    await expect(failing.service.pick('odela', 10)).rejects.toMatchObject({ code: -32011 })
    expect(failing.discardAttachment).toHaveBeenCalledWith('odela', attachment.id)
  })

  it('materializes temp copy for open/reveal and surfaces shell.openPath errors', async () => {
    const { service, dir, openPath, showItemInFolder } = setup()
    await service.open('odela', attachment.id, '../../shot.png')
    const expected = join(dir, 'odela-attachments', attachment.id, 'shot.png')
    expect(existsSync(expected)).toBe(true)
    expect(readFileSync(expected).toString()).toBe('abcdef')
    expect(openPath).toHaveBeenCalledWith(expected)

    await service.reveal('odela', attachment.id, 'another.png')
    expect(showItemInFolder).toHaveBeenCalled()

    const failed = setup({ openResult: 'no handler' })
    await expect(failed.service.open('odela', attachment.id, 'shot.png')).rejects.toMatchObject({
      code: -32603,
    })
  })
})
