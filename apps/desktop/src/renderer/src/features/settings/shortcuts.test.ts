import { describe, expect, it } from 'vitest'
import { displayShortcut, matchesShortcut, normalizeShortcut, shortcutFromEvent } from './shortcuts'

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
  })

  it('captures Shift+Tab and modifier combinations', () => {
    expect(shortcutFromEvent(key({ key: 'Tab', shiftKey: true }))).toBe('Shift+Tab')
    expect(shortcutFromEvent(key({ key: '.', ctrlKey: true, shiftKey: true }))).toBe('Mod+Shift+.')
    expect(shortcutFromEvent(key({ key: 'Tab' }))).toBeNull()
    expect(shortcutFromEvent(key({ key: 'Shift', shiftKey: true }))).toBeNull()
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
