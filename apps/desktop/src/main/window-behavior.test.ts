import { describe, expect, it } from 'vitest'
import { decideWindowClose, isWindowUsable } from './window-behavior'

const platforms = ['darwin', 'win32', 'linux'] as const

describe('window close behavior (ADR-0028)', () => {
  it.each(platforms)('honors closeToTray on %s', (platform) => {
    expect(
      decideWindowClose({ platform, isQuitting: false, closeToTray: true, trayAvailable: true }),
    ).toBe('hide')
    expect(
      decideWindowClose({ platform, isQuitting: false, closeToTray: false, trayAvailable: true }),
    ).toBe('close')
  })

  it.each(platforms)('closes when tray is unavailable or app is quitting on %s', (platform) => {
    expect(
      decideWindowClose({ platform, isQuitting: false, closeToTray: true, trayAvailable: false }),
    ).toBe('close')
    expect(
      decideWindowClose({ platform, isQuitting: true, closeToTray: true, trayAvailable: true }),
    ).toBe('close')
  })

  it('detects usable window visibility', () => {
    expect(isWindowUsable(null)).toBe(false)
    expect(isWindowUsable({ isVisible: () => true, isMinimized: () => false })).toBe(true)
    expect(isWindowUsable({ isVisible: () => true, isMinimized: () => true })).toBe(false)
    expect(isWindowUsable({ isVisible: () => false, isMinimized: () => false })).toBe(false)
  })
})
