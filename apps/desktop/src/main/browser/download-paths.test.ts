import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isInsideDirectory, sanitizeFilename, uniqueFilePath } from './download-paths'

describe('sanitizeFilename', () => {
  it('strips path components and unsafe characters', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd')
    expect(sanitizeFilename('C:\\Users\\me\\file:name?.pdf')).toBe('file_name_.pdf')
    expect(sanitizeFilename('.hidden')).toBe('hidden')
  })

  it('handles Windows reserved names and trailing characters', () => {
    expect(sanitizeFilename('CON')).toBe('CON_')
    expect(sanitizeFilename('aux.txt')).toBe('aux_.txt')
    expect(sanitizeFilename('foo.')).toBe('foo')
    expect(sanitizeFilename('foo ')).toBe('foo')
  })

  it('falls back for empty names and caps length', () => {
    expect(sanitizeFilename('')).toBe('download')
    expect(sanitizeFilename('///')).toBe('download')
    expect(sanitizeFilename(`${'a'.repeat(400)}.txt`).length).toBeLessThanOrEqual(120)
  })
})

describe('uniqueFilePath', () => {
  it('suffixes when the target already exists', () => {
    const existing = new Set([join('/tmp/dl', 'file.txt'), join('/tmp/dl', 'file (1).txt')])
    expect(uniqueFilePath('/tmp/dl', 'file.txt', (path) => existing.has(path))).toBe(
      join('/tmp/dl', 'file (2).txt')
    )
  })
})

describe('isInsideDirectory', () => {
  it('detects escapes', () => {
    expect(isInsideDirectory('/tmp/dl', '/tmp/dl/a/b.txt')).toBe(true)
    expect(isInsideDirectory('/tmp/dl', '/tmp/other.txt')).toBe(false)
    expect(isInsideDirectory('/tmp/dl', '/tmp/dl/../escape.txt')).toBe(false)
    expect(isInsideDirectory('/tmp/dl', '/tmp/dl')).toBe(false)
  })
})
