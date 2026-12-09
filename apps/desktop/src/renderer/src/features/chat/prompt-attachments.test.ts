import { describe, expect, it } from 'vitest'
import {
  attachmentSizeError,
  isSupportedImageMime,
  promptAttachmentKind
} from '../../../../shared/attachments'
import { splitPromptAttachments, attachmentErrorKey } from './prompt-attachments'

describe('splitPromptAttachments', () => {
  it('separates text and file blocks while preserving order', () => {
    const text = [
      'Please review these.',
      '',
      '<file name="a.ts" mime="text/typescript" size="12">',
      'const x = 1',
      '</file>',
      '<file name="b.pdf" mime="application/pdf" size="99">',
      'PDF text',
      '</file>'
    ].join('\n')

    const parsed = splitPromptAttachments(text)

    expect(parsed.text).toBe('Please review these.')
    expect(parsed.attachments).toEqual([
      { name: 'a.ts', mimeType: 'text/typescript', size: 12, content: 'const x = 1' },
      { name: 'b.pdf', mimeType: 'application/pdf', size: 99, content: 'PDF text' }
    ])
  })

  it('leaves messages without file blocks untouched', () => {
    const parsed = splitPromptAttachments('Just a normal prompt')
    expect(parsed.text).toBe('Just a normal prompt')
    expect(parsed.attachments).toEqual([])
  })

  it('decodes entity-escaped names', () => {
    const parsed = splitPromptAttachments(
      '<file name="a&quot;b.txt" mime="text/plain" size="1">x</file>'
    )
    expect(parsed.attachments[0].name).toBe('a"b.txt')
  })
})

describe('attachment classification', () => {
  it('classifies images, PDFs, text, and unsupported files', () => {
    expect(promptAttachmentKind('photo.PNG', '')).toBe('image')
    expect(promptAttachmentKind('report.pdf', '')).toBe('pdf')
    expect(promptAttachmentKind('notes.md', '')).toBe('text')
    expect(promptAttachmentKind('notes', 'text/markdown')).toBe('text')
    expect(promptAttachmentKind('.npmrc', '')).toBe('text')
    expect(promptAttachmentKind('archive.zip', '')).toBe('unsupported')
    expect(promptAttachmentKind('unknown', 'image/svg+xml')).toBe('unsupported')
  })

  it('keeps the image MIME allowlist in one place', () => {
    expect(isSupportedImageMime('image/png')).toBe(true)
    expect(isSupportedImageMime('IMAGE/JPEG')).toBe(true)
    expect(isSupportedImageMime('image/svg+xml')).toBe(false)
  })

  it('returns the shared limit error codes', () => {
    expect(attachmentSizeError('text', 1024)).toBeUndefined()
    expect(attachmentSizeError('text', 600 * 1024)).toBe('text-too-large')
    expect(attachmentSizeError('image', 11 * 1024 * 1024)).toBe('image-too-large')
    expect(attachmentSizeError('pdf', 26 * 1024 * 1024)).toBe('pdf-too-large')
    expect(attachmentSizeError('unsupported', 1)).toBe('unsupported')
  })

  it('builds attachment error keys for the UI', () => {
    expect(attachmentErrorKey('missing-path')).toBe('chat.attachments.errors.missing-path')
  })
})
