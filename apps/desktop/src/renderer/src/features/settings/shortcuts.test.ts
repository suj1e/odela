import { describe, expect, it } from 'vitest'
import { displayShortcut, matchesShortcut, normalizeShortcut } from './shortcuts'

function key(init: Partial<KeyboardEvent> & { key: string }): KeyboardEvent {
  return {
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    isComposing: false,
    ...init
  } as KeyboardEvent
}

describe('reasoning shortcut', () => {
  it('normalizes and rejects malformed shortcuts', () => {
    expect(normalizeShortcut('shift+tab')).toBe('Shift+Tab')
    expect(normalizeShortcut('Mod+Shift+.')) .toBe('Mod+Shift+.')
    expect(normalizeShortcut('Tab')).toBe('Shift+Tab')
    expect(normalizeShortcut('')).toBe('Shift+Tab')
    expect(normalizeShortcut('none')).toBe('none')
  })

  it('matches the configured shortcut', () => {
    expect(matchesShortcut(key({ key: 'Tab', shiftKey: true }), 'Shift+Tab')).toBe(true)
    expect(matchesShortcut(key({ key: 'Tab' }), 'Shift+Tab')).toBe(false)
    expect(matchesShortcut(key({ key: 'Tab', shiftKey: true, ctrlKey: true }), 'Shift+Tab')).toBe(false)
  })

  it('formats the platform primary modifier', () => {
    expect(displayShortcut('Mod+Shift+.')).toContain('Shift')
    expect(displayShortcut('Shift+Tab')).toBe('Shift+Tab')
  })
})
