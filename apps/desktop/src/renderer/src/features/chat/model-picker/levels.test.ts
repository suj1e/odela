import { describe, expect, it } from 'vitest'
import type { ModelPickerRow } from '@shared/chat'
import { levelLabel, levelsFor, preferredLevel, ringFraction } from './levels'

function row(thinking: string[] | undefined, thinkingLevel?: string): ModelPickerRow {
  return { provider: 'magpie', id: 'test', name: 'Test', thinking, thinkingLevel }
}

describe('model picker levels', () => {
  it('only advertises auto when the model supports it', () => {
    expect(preferredLevel(row(['off', 'low'], 'auto'))).toBe('off')
    expect(preferredLevel(row(['auto', 'off'], 'auto'))).toBe('auto')
  })

  it('falls back to the first supported level when the harness level is stale', () => {
    expect(preferredLevel(row(['low', 'high'], 'max'))).toBe('low')
    expect(preferredLevel(row(undefined))).toBeUndefined()
  })

  it('uses a remembered level only when the model supports it', () => {
    expect(preferredLevel(row(['low', 'high']), 'high')).toBe('high')
    expect(preferredLevel(row(['low', 'high']), 'max')).toBe('low')
  })

  it('scales the ring across arbitrary level counts', () => {
    expect(ringFraction(['a', 'b', 'c', 'd', 'e'], 'a')).toBe(0)
    expect(ringFraction(['a', 'b', 'c', 'd', 'e'], 'c')).toBe(0.5)
    expect(ringFraction(['a', 'b', 'c', 'd', 'e'], 'e')).toBe(1)
    expect(ringFraction(['a'], 'a')).toBe(1)
  })

  it('returns every supported level and labels known values', () => {
    expect(levelsFor(row(['auto', 'off', 'low', 'medium', 'high', 'xhigh', 'max']))).toHaveLength(7)
    expect(levelLabel('auto')).toBe('自动')
    expect(levelLabel('off')).toBe('关闭')
    expect(levelLabel('custom')).toBe('custom')
  })
})
