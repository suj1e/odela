import { describe, expect, it } from 'vitest'
import type { ModelPickerRow } from '@shared/chat'
import { levelLabelKey, levelSource, levelView, levelsFor, preferredLevel, ringFraction } from './levels'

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

  it('reports where the shown level came from', () => {
    expect(levelSource(row(['low', 'high']), 'high')).toEqual({ level: 'high', source: 'remembered' })
    expect(levelSource(row(['low', 'high'], 'low'), 'max')).toEqual({ level: 'low', source: 'session' })
    expect(levelSource(row(['low', 'high']), undefined)).toEqual({ level: 'low', source: 'default' })
    expect(levelSource(row(undefined), 'high')).toEqual({ level: undefined, source: 'none' })
  })

  it('distinguishes an in-flight session override from a remembered pick', () => {
    expect(levelView(row(['low', 'high']), 'high', false)).toEqual({ level: 'high', source: 'session' })
    expect(levelView(row(['low', 'high']), 'high', true)).toEqual({ level: 'high', source: 'remembered' })
    expect(levelView(row(['low', 'high']), 'max', true)).toEqual({ level: 'low', source: 'default' })
    expect(levelView(row(undefined), 'high', true)).toEqual({ level: undefined, source: 'none' })
  })

  it('scales the compact ring across arbitrary level counts', () => {
    expect(ringFraction(['off', 'low', 'medium', 'high'], 'off')).toBe(0)
    expect(ringFraction(['off', 'low', 'medium', 'high'], 'medium')).toBe(2 / 3)
    expect(ringFraction(['off', 'low', 'medium', 'high'], 'high')).toBe(1)
    expect(ringFraction(['low'], 'low')).toBe(1)
  })

  it('returns every supported level and labels known values', () => {
    expect(levelsFor(row(['auto', 'off', 'low', 'medium', 'high', 'xhigh', 'max']))).toHaveLength(7)
    expect(levelLabelKey('auto')).toBe('chat.modelPicker.levels.auto')
    expect(levelLabelKey('off')).toBe('chat.modelPicker.levels.off')
    expect(levelLabelKey('custom')).toBe('custom')
  })
})
