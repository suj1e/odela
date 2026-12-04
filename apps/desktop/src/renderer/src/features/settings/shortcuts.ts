export const DEFAULT_REASONING_SHORTCUT = 'Shift+Tab'

const MODIFIER_ORDER = ['Mod', 'Ctrl', 'Alt', 'Shift', 'Meta'] as const
const MODIFIER_ALIASES = new Map<string, (typeof MODIFIER_ORDER)[number]>([
  ['mod', 'Mod'],
  ['cmd', 'Mod'],
  ['command', 'Mod'],
  ['ctrl', 'Ctrl'],
  ['control', 'Ctrl'],
  ['alt', 'Alt'],
  ['option', 'Alt'],
  ['shift', 'Shift'],
  ['meta', 'Meta'],
  ['super', 'Meta'],
  ['win', 'Meta']
])

function isMac(): boolean {
  return typeof window !== 'undefined' && window.odela?.platform === 'darwin'
}

function keyName(key: string): string | null {
  if (!key || key === 'Unidentified' || key === 'Dead') return null
  if (key === ' ') return 'Space'
  const normalized = key.length === 1 ? key.toUpperCase() : key
  const lower = normalized.toLowerCase()
  if (lower === 'esc') return 'Escape'
  if (lower === 'tab') return 'Tab'
  if (lower === 'space') return 'Space'
  if (lower === 'enter' || lower === 'return') return 'Enter'
  if (lower === 'backspace') return 'Backspace'
  if (lower === 'delete') return 'Delete'
  if (lower === 'arrowup' || lower === 'up') return 'ArrowUp'
  if (lower === 'arrowdown' || lower === 'down') return 'ArrowDown'
  if (lower === 'arrowleft' || lower === 'left') return 'ArrowLeft'
  if (lower === 'arrowright' || lower === 'right') return 'ArrowRight'
  return normalized
}

function parseShortcut(value: string): { modifiers: Set<string>; key: string } | null {
  const parts = value.split('+').map((part) => part.trim())
  const key = parts.pop()
  if (!key || key === '+' || key === 'Escape') return null
  const modifiers = new Set<string>()
  for (const part of parts) {
    const modifier = MODIFIER_ALIASES.get(part.toLowerCase())
    if (!modifier) return null
    modifiers.add(modifier)
  }
  if (modifiers.size === 0) return null
  return { modifiers, key: keyName(key) ?? key }
}

export function normalizeShortcut(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_REASONING_SHORTCUT
  const parsed = parseShortcut(value)
  if (!parsed) return DEFAULT_REASONING_SHORTCUT
  return [...MODIFIER_ORDER.filter((modifier) => parsed.modifiers.has(modifier)), parsed.key].join('+')
}

export function shortcutFromEvent(event: KeyboardEvent): string | null {
  if (
    event.key === 'Shift' ||
    event.key === 'Control' ||
    event.key === 'Alt' ||
    event.key === 'Meta' ||
    event.isComposing
  ) {
    return null
  }
  const key = keyName(event.key)
  if (!key || key === 'Escape' || key === '+') return null

  const modifiers: string[] = []
  const primary = isMac() ? event.metaKey : event.ctrlKey
  const secondary = isMac() ? event.ctrlKey : event.metaKey
  if (primary) modifiers.push('Mod')
  if (secondary) modifiers.push(isMac() ? 'Ctrl' : 'Meta')
  if (event.altKey) modifiers.push('Alt')
  if (event.shiftKey) modifiers.push('Shift')
  if (modifiers.length === 0) return null
  return [...MODIFIER_ORDER.filter((modifier) => modifiers.includes(modifier)), key].join('+')
}

export function matchesShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const parsed = parseShortcut(shortcut)
  if (!parsed) return false
  if (keyName(event.key) !== parsed.key) return false
  const primary = isMac() ? event.metaKey : event.ctrlKey
  const secondary = isMac() ? event.ctrlKey : event.metaKey
  const expected = parsed.modifiers
  return (
    primary === expected.has('Mod') &&
    secondary === expected.has(isMac() ? 'Ctrl' : 'Meta') &&
    event.altKey === expected.has('Alt') &&
    event.shiftKey === expected.has('Shift')
  )
}

export function displayShortcut(shortcut: string): string {
  return shortcut.replace(/\bMod\b/g, isMac() ? '⌘' : 'Ctrl')
}
