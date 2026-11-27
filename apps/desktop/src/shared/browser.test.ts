import { describe, expect, it } from 'vitest'
import { isWebUrl, normalizeInputUrl } from './browser'

describe('isWebUrl', () => {
  it('accepts http and https only', () => {
    expect(isWebUrl('https://example.com')).toBe(true)
    expect(isWebUrl('http://localhost:3000/path')).toBe(true)
    expect(isWebUrl('ftp://example.com')).toBe(false)
    expect(isWebUrl('file:///etc/passwd')).toBe(false)
    expect(isWebUrl('javascript:alert(1)')).toBe(false)
    expect(isWebUrl('about:blank')).toBe(false)
    expect(isWebUrl('not a url')).toBe(false)
    expect(isWebUrl('')).toBe(false)
  })
})

describe('normalizeInputUrl', () => {
  it('prefixes bare hosts with https', () => {
    expect(normalizeInputUrl('example.com')).toBe('https://example.com')
    expect(normalizeInputUrl('  localhost:5173  ')).toBe('https://localhost:5173')
    expect(normalizeInputUrl('example.com:8080/path')).toBe('https://example.com:8080/path')
  })

  it('keeps existing web urls', () => {
    expect(normalizeInputUrl('http://example.com/a')).toBe('http://example.com/a')
  })

  it('rejects other schemes and empty input', () => {
    expect(normalizeInputUrl('file:///tmp/x')).toBeNull()
    expect(normalizeInputUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeInputUrl('mailto:someone@example.com')).toBeNull()
    expect(normalizeInputUrl('   ')).toBeNull()
  })
})
