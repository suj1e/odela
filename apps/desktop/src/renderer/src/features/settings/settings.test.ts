import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, parseSettings } from './settings'

describe('parseSettings', () => {
  it('accepts valid values', () => {
    expect(
      parseSettings(
        JSON.stringify({
          harness: 'pi',
          reduceMotion: true,
          compact: true,
          turnAlerts: false,
          approvalAlerts: false,
          uiFont: 'inter',
          uiFontCustom: 'IBM Plex Sans',
          monoFont: 'custom',
          monoFontCustom: 'JetBrains Mono',
          fontLigatures: true
        })
      )
    ).toEqual({
      harness: 'pi',
      reduceMotion: true,
      compact: true,
      turnAlerts: false,
      approvalAlerts: false,
      uiFont: 'inter',
      uiFontCustom: 'IBM Plex Sans',
      monoFont: 'custom',
      monoFontCustom: 'JetBrains Mono',
      fontLigatures: true
    })
  })

  it('falls back for malformed and wrongly typed values', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('{bad')).toEqual(DEFAULT_SETTINGS)
    expect(
      parseSettings(JSON.stringify({ harness: 'other', reduceMotion: 'yes', turnAlerts: 1 }))
    ).toEqual(DEFAULT_SETTINGS)
  })

  it('sanitizes custom font names and rejects unknown presets', () => {
    const parsed = parseSettings(
      JSON.stringify({
        uiFont: 'comic',
        uiFontCustom: 'Fira; Sans',
        monoFont: 'nope',
        monoFontCustom: 'JetBrains Mono'
      })
    )

    expect(parsed.uiFont).toBe(DEFAULT_SETTINGS.uiFont)
    expect(parsed.uiFontCustom).toBe('Fira Sans')
    expect(parsed.monoFont).toBe(DEFAULT_SETTINGS.monoFont)
    expect(parsed.monoFontCustom).toBe('JetBrains Mono')
  })
})
