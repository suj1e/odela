import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ACCENT,
  normalizeAccent,
  paletteVariables,
  resolvePalette
} from './palette'

describe('accent palette', () => {
  it('normalizes valid colors and falls back to mint for invalid input', () => {
    expect(normalizeAccent('#12AB34')).toBe('#12ab34')
    expect(normalizeAccent('12ab34')).toBe('#12ab34')
    expect(normalizeAccent('#fff')).toBe(DEFAULT_ACCENT)
    expect(normalizeAccent('mint')).toBe(DEFAULT_ACCENT)
    expect(normalizeAccent(null)).toBe(DEFAULT_ACCENT)
  })

  it('derives readable light and dark accents', () => {
    const light = resolvePalette('#14b8a6', false)
    const dark = resolvePalette('#14b8a6', true)
    for (const palette of [light, dark]) {
      expect(palette.brand1).toMatch(/^#[0-9a-f]{6}$/)
      expect(palette.brand2).toMatch(/^#[0-9a-f]{6}$/)
      expect(palette.soft).toMatch(/^#[0-9a-f]{6}$/)
      expect(palette.strong).toMatch(/^#[0-9a-f]{6}$/)
      expect(palette.glyph).toHaveLength(5)
    }
    expect(light.brand1).not.toBe(dark.brand1)
    expect(light.brand1Hex).toBe(Number.parseInt(light.brand1.slice(1), 16))
    expect(light.stone.glow).toBe(light.brand1Hex)
  })

  it('produces both theme variable sets', () => {
    const variables = paletteVariables('#2563eb')
    expect(variables['--brand-light-1']).not.toBe(variables['--brand-dark-1'])
    expect(Object.keys(variables)).toHaveLength(10)
  })
})
