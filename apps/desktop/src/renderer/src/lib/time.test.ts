import { describe, expect, it } from 'vitest'
import { timeAgo } from './time'

describe('timeAgo', () => {
  const now = Date.parse('2026-01-01T01:00:00Z')

  it('formats compact relative times', () => {
    expect(timeAgo('2026-01-01T00:27:00Z', now)).toBe('33m ago')
    expect(timeAgo('2025-12-31T22:00:00Z', now)).toBe('3h ago')
    expect(timeAgo('2026-01-01T01:00:00Z', now)).toBe('now')
  })

  it('handles future and invalid timestamps', () => {
    expect(timeAgo('2026-01-01T01:02:00Z', now)).toBe('in 2m')
    expect(timeAgo('not-a-date', now)).toBe('')
  })
})
