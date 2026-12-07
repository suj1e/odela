import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, parseSettings } from './settings'

describe('parseSettings', () => {
  it('defaults to English with research grouping off', () => {
    expect(DEFAULT_SETTINGS.language).toBe('en')
    expect(DEFAULT_SETTINGS.groupResearch).toBe(false)
    expect(DEFAULT_SETTINGS.fontLigatures).toBe(true)
    expect(DEFAULT_SETTINGS.islandSpacing).toBe(1.2)
    expect(DEFAULT_SETTINGS.sidebarIsland).toBe(false)
  })

  it('accepts valid values', () => {
    expect(
      parseSettings(
        JSON.stringify({
          language: 'en',
          harness: 'pi',
          turnAlerts: false,
          approvalAlerts: false,
          groupResearch: true,
          uiFont: 'inter',
          uiFontCustom: 'IBM Plex Sans',
          monoFont: 'custom',
          monoFontCustom: 'JetBrains Mono',
          fontLigatures: true,
          emptySessionEffect: 'none',
          accentColor: '#14b8a6'
        })
      )
    ).toEqual({
      language: 'en',
      harness: 'pi',
      turnAlerts: false,
      approvalAlerts: false,
      groupResearch: true,
      reasoningShortcut: 'Shift+Tab',
      uiFont: 'inter',
      uiFontCustom: 'IBM Plex Sans',
      monoFont: 'custom',
      monoFontCustom: 'JetBrains Mono',
      fontLigatures: true,
      emptySessionEffect: 'none',
      accentColor: '#14b8a6',
      islandSpacing: 1.2,
      sidebarIsland: false
    })
  })

  it('falls back for malformed and wrongly typed values', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('{bad')).toEqual(DEFAULT_SETTINGS)
    expect(
      parseSettings(
        JSON.stringify({ language: 'fr', harness: 'other', groupResearch: 'yes', turnAlerts: 1 })
      )
    ).toEqual(DEFAULT_SETTINGS)
  })

  it('clamps island spacing to 0.5–4px and rounds to 0.1px', () => {
    expect(parseSettings(JSON.stringify({ islandSpacing: 0.1 })).islandSpacing).toBe(0.5)
    expect(parseSettings(JSON.stringify({ islandSpacing: 9 })).islandSpacing).toBe(4)
    expect(parseSettings(JSON.stringify({ islandSpacing: 1.26 })).islandSpacing).toBe(1.3)
    expect(parseSettings(JSON.stringify({ islandSpacing: '1.2' })).islandSpacing).toBe(1.2)
  })

  it('only enables the sidebar island when explicitly set', () => {
    expect(parseSettings(JSON.stringify({ sidebarIsland: true })).sidebarIsland).toBe(true)
    expect(parseSettings(JSON.stringify({ sidebarIsland: false })).sidebarIsland).toBe(false)
    expect(parseSettings(JSON.stringify({ sidebarIsland: 'yes' })).sidebarIsland).toBe(false)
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

describe('empty session effect', () => {
  it('accepts each mode and defaults unknown values to skip', () => {
    expect(parseSettings(JSON.stringify({ emptySessionEffect: 'ripple' })).emptySessionEffect).toBe('ripple')
    expect(parseSettings(JSON.stringify({ emptySessionEffect: 'none' })).emptySessionEffect).toBe('none')
    expect(parseSettings(JSON.stringify({ emptySessionEffect: 'skip' })).emptySessionEffect).toBe('skip')
    expect(parseSettings(JSON.stringify({ emptySessionEffect: 'splash' })).emptySessionEffect).toBe('skip')
    expect(parseSettings(null).emptySessionEffect).toBe('skip')
    expect(parseSettings(JSON.stringify({ accentColor: '#12ab34' })).accentColor).toBe('#12ab34')
    expect(parseSettings(JSON.stringify({ accentColor: 'mint' })).accentColor).toBe('#14b8a6')
  })
})
