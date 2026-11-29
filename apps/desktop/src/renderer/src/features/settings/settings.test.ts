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
          approvalAlerts: false
        })
      )
    ).toEqual({
      harness: 'pi',
      reduceMotion: true,
      compact: true,
      turnAlerts: false,
      approvalAlerts: false
    })
  })

  it('falls back for malformed and wrongly typed values', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('{bad')).toEqual(DEFAULT_SETTINGS)
    expect(
      parseSettings(JSON.stringify({ harness: 'other', reduceMotion: 'yes', turnAlerts: 1 }))
    ).toEqual(DEFAULT_SETTINGS)
  })
})
