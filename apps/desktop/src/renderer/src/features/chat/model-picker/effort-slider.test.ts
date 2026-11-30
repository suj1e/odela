import { describe, expect, it } from 'vitest'
import { STAR_COUNT, STARS, starfieldFor, starTiming } from './effort-slider'

describe('effort slider starfield', () => {
  it('keeps the deterministic 22-star field inside the track', () => {
    expect(STARS).toHaveLength(STAR_COUNT)
    expect(new Set(STARS.map((star) => star.y)).size).toBe(STAR_COUNT)
    for (const star of STARS) {
      expect(star.y).toBeGreaterThanOrEqual(8)
      expect(star.y).toBeLessThanOrEqual(92)
      expect(star.brightness).toBeGreaterThanOrEqual(0.5)
      expect(star.brightness).toBeLessThanOrEqual(1)
    }
  })

  it('ramps energy after the off stop', () => {
    expect(starfieldFor(['off', 'low', 'medium', 'high'], 0).energy).toBe(0)
    expect(starfieldFor(['off', 'low', 'medium', 'high'], 1).energy).toBe(0)
    expect(starfieldFor(['off', 'low', 'medium', 'high'], 2).energy).toBeCloseTo(0.5)
    expect(starfieldFor(['off', 'low', 'medium', 'high'], 3)).toMatchObject({
      energy: 1,
      count: STAR_COUNT,
      opacity: 1,
      speed: 2
    })
  })

  it('starts stars at the beginning when there is no off stop', () => {
    expect(starfieldFor(['low', 'medium', 'high'], 0).energy).toBe(0)
    expect(starfieldFor(['low', 'medium', 'high'], 1).energy).toBe(0.5)
  })

  it('derives finite staggered animation timing', () => {
    const timing = starTiming(STARS[0], 2)
    expect(Number.isFinite(timing.duration)).toBe(true)
    expect(timing.duration).toBeGreaterThan(0)
    expect(timing.delay).toBeLessThanOrEqual(0)
  })
})
