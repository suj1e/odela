import { describe, expect, it } from 'vitest'
import { formatContextWindow } from './format'

describe('formatContextWindow', () => {
  it('formats context windows without inventing precision', () => {
    expect(formatContextWindow(200_000)).toBe('200K')
    expect(formatContextWindow(128_500)).toBe('129K')
    expect(formatContextWindow(1_000_000)).toBe('1M')
    expect(formatContextWindow(1_500_000)).toBe('1.5M')
    expect(formatContextWindow(999)).toBe('999')
  })

  it('omits missing or invalid windows', () => {
    expect(formatContextWindow(undefined)).toBeUndefined()
    expect(formatContextWindow(0)).toBeUndefined()
    expect(formatContextWindow(-1)).toBeUndefined()
  })
})
