import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ATTACHMENT_LIMITS } from '../../shared/attachments'
import { AttachmentsService } from './service'

let tempRoot: string
let service: AttachmentsService

beforeEach(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), 'odela-attachments-test-'))
  service = new AttachmentsService()
})

afterEach(async () => {
  await rm(tempRoot, { recursive: true, force: true })
})

function input(name: string, path: string, mimeType: string) {
  return { id: name, name, path, size: 0, mimeType }
}

describe('attachment preparation', () => {
  it('turns text files into harness-readable file blocks', async () => {
    const path = join(tempRoot, 'notes.md')
    await writeFile(path, '# Notes\n\nReconnect twice after sleep.\n')

    const prepared = await service.prepare([input('notes.md', path, 'text/markdown')])

    expect(prepared.errors).toEqual([])
    expect(prepared.images).toEqual([])
    expect(prepared.text).toContain('<file name="notes.md" mime="text/markdown"')
    expect(prepared.text).toContain('Reconnect twice after sleep.')
    expect(prepared.text).toContain('</file>')
  })

  it('returns image bytes as inline prompt images', async () => {
    const path = join(tempRoot, 'pixel.png')
    await writeFile(
      path,
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n0sAAAAASUVORK5CYII=',
        'base64'
      )
    )

    const prepared = await service.prepare([input('pixel.png', path, 'image/png')])

    expect(prepared.errors).toEqual([])
    expect(prepared.text).toBe('')
    expect(prepared.images).toHaveLength(1)
    expect(prepared.images[0].mimeType).toBe('image/png')
    expect(prepared.images[0].data.length).toBeGreaterThan(10)
  })

  it('reports unsupported and oversized files per chip', async () => {
    const binary = join(tempRoot, 'archive.bin')
    const huge = join(tempRoot, 'huge.txt')
    await writeFile(binary, Buffer.from([0, 1, 2, 3]))
    await writeFile(huge, 'a'.repeat(ATTACHMENT_LIMITS.maxTextBytes + 1))

    const prepared = await service.prepare([
      input('archive.bin', binary, 'application/octet-stream'),
      input('huge.txt', huge, 'text/plain')
    ])

    expect(prepared.images).toEqual([])
    expect(prepared.text).toBe('')
    expect(prepared.errors.map((error) => error.code)).toEqual(['unsupported', 'text-too-large'])
  })

  it('extracts text from a PDF', async () => {
    const path = join(tempRoot, 'report.pdf')
    await writeFile(path, minimalPdf('Hello PDF attachment'))

    const prepared = await service.prepare([input('report.pdf', path, 'application/pdf')])

    expect(prepared.errors).toEqual([])
    expect(prepared.text).toContain('<file name="report.pdf" mime="application/pdf"')
    expect(prepared.text).toContain('Hello PDF attachment')
  })

  it('escapes a closing tag inside file content', async () => {
    const path = join(tempRoot, 'escape.txt')
    await writeFile(path, 'before </file> after')

    const prepared = await service.prepare([input('escape.txt', path, 'text/plain')])

    expect(prepared.errors).toEqual([])
    expect(prepared.text).toContain('before <\\/file> after')
  })
})

function minimalPdf(text: string): Buffer {
  const stream = `BT /F1 18 Tf 30 120 Td (${text}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ]
  let output = '%PDF-1.4\n'
  const offsets = [0]
  objects.forEach((object, index) => {
    offsets.push(output.length)
    output += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xref = output.length
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let index = 1; index <= objects.length; index += 1) {
    output += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`
  }
  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(output, 'latin1')
}
