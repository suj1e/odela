import { describe, expect, it } from 'vitest'
import { decideWindowClose, isWindowUsable } from './window-behavior'

describe('window close behavior (ADR-0028)', () => {
  it('intercepts close to tray when enabled and tray is available (Windows/Linux)', () => {
    expect(
      decideWindowClose({ platform: 'win32', isQuitting: false, closeToTray: true, trayAvailable: true }),
    ).toBe('hide')
    expect(
      decideWindowClose({ platform: 'linux', isQuitting: false, closeToTray: true, trayAvailable: true }),
    ).toBe('hide')
  })

  it('closes/quit when closeToTray disabled or tray unavailable', () => {
    expect(
      decideWindowClose({ platform: 'win32', isQuitting: false, closeToTray: false, trayAvailable: true }),
    ).toBe('close')
    expect(
      decideWindowClose({ platform: 'linux', isQuitting: false, closeToTray: true, trayAvailable: false }),
    ).toBe('close')
  })

  it('always hides on macOS close (Dock restore) and closes when quitting', () => {
    expect(
      decideWindowClose({ platform: 'darwin', isQuitting: false, closeToTray: false, trayAvailable: false }),
    ).toBe('hide')
    expect(
      decideWindowClose({ platform: 'darwin', isQuitting: true, closeToTray: true, trayAvailable: true }),
    ).toBe('close')
    expect(
      decideWindowClose({ platform: 'win32', isQuitting: true, closeToTray: true, trayAvailable: true }),
    ).toBe('close')
  })

  it('detects usable window visibility', () => {
    expect(isWindowUsable(null)).toBe(false)
    expect(isWindowUsable({ isVisible: () => true, isMinimized: () => false })).toBe(true)
    expect(isWindowUsable({ isVisible: () => true, isMinimized: () => true })).toBe(false)
    expect(isWindowUsable({ isVisible: () => false, isMinimized: () => false })).toBe(false)
  })
})
