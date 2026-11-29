import { describe, expect, it } from 'vitest'
import { formatBytes, formatCompactNumber } from './format'

describe('formatBytes', () => {
  it('uses binary units and handles empty values', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1024)).toBe('1 KiB')
    expect(formatBytes(1536)).toBe('1.5 KiB')
    expect(formatBytes(undefined)).toBe('0 B')
    expect(formatBytes(Number.NaN)).toBe('0 B')
  })
})

describe('formatCompactNumber', () => {
  it('uses compact notation with a fallback', () => {
    expect(formatCompactNumber(999)).toBe('999')
    expect(formatCompactNumber(1200)).toBe('1.2K')
    expect(formatCompactNumber(undefined)).toBe('—')
  })
})
