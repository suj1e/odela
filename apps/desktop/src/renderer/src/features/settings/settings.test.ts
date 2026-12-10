import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, parseSettings } from './settings'

describe('parseSettings', () => {
  it('defaults to English with tool grouping on', () => {
    expect(DEFAULT_SETTINGS.language).toBe('en')
    expect(DEFAULT_SETTINGS.groupResearch).toBe(true)
    expect(DEFAULT_SETTINGS.fontLigatures).toBe(true)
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
      background: DEFAULT_SETTINGS.background,
      projectOrder: [],
      pinnedProjects: []
    })
  })

  it('validates and clamps background settings', () => {
    expect(DEFAULT_SETTINGS.background).toMatchObject({
      mode: 'native',
      preset: 'frosted',
      surfaceOpacity: 66
    })
    const parsed = parseSettings(
      JSON.stringify({
        background: {
          mode: 'image',
          preset: 'cinematic',
          image: { id: 'bg_test', file: 'image.jpg', fit: 'contain', focal: 'top' },
          scrim: 999,
          blur: -5,
          surfaceOpacity: 42
        }
      })
    )
    expect(parsed.background).toMatchObject({
      mode: 'image',
      preset: 'cinematic',
      image: { id: 'bg_test', file: 'image.jpg', fit: 'contain', focal: 'top' },
      scrim: 70,
      blur: 0,
      surfaceOpacity: 42
    })
    expect(
      parseSettings(JSON.stringify({ background: { mode: 'image', image: { id: '../x' } } }))
        .background.mode
    ).toBe('native')
  })

  it('sanitizes project order arrays', () => {
    const parsed = parseSettings(
      JSON.stringify({
        projectOrder: ['/repo/a', '/repo/a', '', 3, '/repo/b'],
        pinnedProjects: ['/repo/b', null, '/repo/b']
      })
    )

    expect(parsed.projectOrder).toEqual(['/repo/a', '/repo/b'])
    expect(parsed.pinnedProjects).toEqual(['/repo/b'])
    expect(parseSettings('{}').projectOrder).toEqual([])
    expect(parseSettings('{}').pinnedProjects).toEqual([])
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
    expect(parseSettings(JSON.stringify({ emptySessionEffect: 'ripple' })).emptySessionEffect).toBe('skip')
    expect(parseSettings(JSON.stringify({ emptySessionEffect: 'none' })).emptySessionEffect).toBe('none')
    expect(parseSettings(JSON.stringify({ emptySessionEffect: 'skip' })).emptySessionEffect).toBe('skip')
    expect(parseSettings(JSON.stringify({ emptySessionEffect: 'splash' })).emptySessionEffect).toBe('skip')
    expect(parseSettings(null).emptySessionEffect).toBe('skip')
    expect(parseSettings(JSON.stringify({ accentColor: '#12ab34' })).accentColor).toBe('#12ab34')
    expect(parseSettings(JSON.stringify({ accentColor: 'mint' })).accentColor).toBe('#14b8a6')
  })
})

describe('tool grouping', () => {
  it('defaults on and keeps a stored false', () => {
    expect(parseSettings(null).groupResearch).toBe(true)
    expect(parseSettings('{}').groupResearch).toBe(true)
    expect(parseSettings(JSON.stringify({ groupResearch: false })).groupResearch).toBe(false)
    expect(parseSettings(JSON.stringify({ groupResearch: true })).groupResearch).toBe(true)
  })
})
