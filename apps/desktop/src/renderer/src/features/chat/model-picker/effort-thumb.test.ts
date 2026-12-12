import { describe, expect, it } from 'vitest'
import { THUMB_PARTICLES, THUMB_STARS, thumbEffect, thumbHole } from './effort-thumb'

describe('effort thumb scene', () => {
  it('keeps deterministic motes on the inner orbit', () => {
    expect(THUMB_PARTICLES.length).toBeGreaterThanOrEqual(12)
    expect(new Set(THUMB_PARTICLES.map((particle) => particle.id)).size).toBe(
      THUMB_PARTICLES.length
    )
    for (const particle of THUMB_PARTICLES) {
      expect(particle.orbit).toBeGreaterThanOrEqual(0.55)
      expect(particle.orbit).toBeLessThanOrEqual(1)
      expect(particle.speed).toBeGreaterThanOrEqual(0.65)
      expect(particle.speed).toBeLessThanOrEqual(1.35)
      expect(particle.size).toBeGreaterThanOrEqual(0.45)
      expect(particle.size).toBeLessThanOrEqual(1)
      expect(particle.alpha).toBeGreaterThanOrEqual(0.35)
      expect(particle.alpha).toBeLessThanOrEqual(1)
    }
  })

  it('keeps the fixed pinpricks inside the sphere', () => {
    expect(THUMB_STARS).toHaveLength(5)
    for (const star of THUMB_STARS) {
      expect(star.orbit).toBeGreaterThanOrEqual(0.35)
      expect(star.orbit).toBeLessThanOrEqual(0.9)
      expect(star.size).toBeGreaterThanOrEqual(0.28)
      expect(star.size).toBeLessThanOrEqual(0.52)
      expect(star.alpha).toBeGreaterThanOrEqual(0.22)
      expect(star.alpha).toBeLessThanOrEqual(0.54)
    }
  })

  it('ramps the scene from dormant to full', () => {
    const off = thumbEffect(0, false, false)
    const low = thumbEffect(0.4, false, false)
    const max = thumbEffect(1, false, true)

    expect(off.count).toBe(3)
    expect(low.count).toBeGreaterThan(off.count)
    expect(max.count).toBe(THUMB_PARTICLES.length)
    expect(low.speed).toBeGreaterThan(off.speed)
    expect(max.speed).toBeGreaterThan(low.speed)
    expect(low.glow).toBeGreaterThan(off.glow)
    expect(max.glow).toBe(1)
    expect(max.ring).toBeGreaterThan(low.ring)
    expect(max.flare).toBe(1)
    expect(off.flare).toBe(0)
  })

  it('speeds the orbit up while dragging and clamps out-of-range energy', () => {
    expect(thumbEffect(0.5, true, false).speed).toBeGreaterThan(
      thumbEffect(0.5, false, false).speed
    )
    expect(thumbEffect(-1, false, false).energy).toBe(0)
    expect(thumbEffect(2, false, false).energy).toBe(1)
  })

  it('only collapses the core near the top tier', () => {
    expect(thumbHole(0)).toBe(0)
    expect(thumbHole(0.5)).toBe(0)
    expect(thumbHole(0.7)).toBe(0)
    expect(thumbHole(0.9)).toBeGreaterThan(0)
    expect(thumbHole(0.9)).toBeLessThan(1)
    expect(thumbHole(1)).toBe(1)
  })
})
