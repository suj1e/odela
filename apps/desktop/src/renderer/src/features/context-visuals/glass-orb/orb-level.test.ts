import { describe, expect, it } from 'vitest'
import { LIQUID_RADIUS, orbLevel } from './orb-level'

describe('orbLevel', () => {
  it('clamps and maps empty, half, and full', () => {
    expect(orbLevel(-10).percent).toBe(0)
    expect(orbLevel(-10).liquidVisible).toBe(false)
    expect(orbLevel(50).level).toBeCloseTo(0)
    expect(orbLevel(50).radius).toBeCloseTo(LIQUID_RADIUS)
    expect(orbLevel(100).level).toBeCloseTo(LIQUID_RADIUS)
    expect(orbLevel(100).surfaceVisible).toBe(false)
  })

  it('keeps the surface radius inside the orb', () => {
    for (const percent of [0.4, 7, 25, 50, 92]) {
      const level = orbLevel(percent)
      expect(level.radius).toBeGreaterThanOrEqual(0)
      expect(level.radius).toBeLessThanOrEqual(LIQUID_RADIUS)
      expect(level.level).toBeGreaterThanOrEqual(-LIQUID_RADIUS)
      expect(level.level).toBeLessThanOrEqual(LIQUID_RADIUS)
    }
  })

  it('treats non-finite input as empty', () => {
    expect(orbLevel(Number.NaN).percent).toBe(0)
    expect(orbLevel(Number.POSITIVE_INFINITY).percent).toBe(0)
  })
})
