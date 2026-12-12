export interface ThumbParticle {
  id: number
  orbit: number
  phase: number
  speed: number
  size: number
  alpha: number
}

const GOLDEN_RATIO = 0.6180339887498949
const PARTICLE_COUNT = 14

function hash(index: number, salt: number): number {
  const value = ((index + 1) * salt * 2654435761) % 4294967296
  return ((value >>> 8) % 1000) / 1000
}

/** Deterministic motes for the thumb's inner orbit; the thumb stays identical across renders. */
export const THUMB_PARTICLES: ThumbParticle[] = Array.from(
  { length: PARTICLE_COUNT },
  (_, id) => ({
    id,
    orbit: 0.68 + 0.32 * hash(id, 37),
    phase: ((id + 1) * GOLDEN_RATIO) % 1 * Math.PI * 2,
    speed: 0.65 + 0.7 * hash(id, 53),
    size: 0.45 + 0.55 * hash(id, 71),
    alpha: 0.35 + 0.65 * hash(id, 89)
  })
)


export interface ThumbStar {
  id: number
  angle: number
  orbit: number
  size: number
  alpha: number
  phase: number
}

/** Sparse fixed pinpricks; they sit still while the dust ring turns. */
export const THUMB_STARS: ThumbStar[] = Array.from({ length: 5 }, (_, id) => ({
  id,
  angle: ((id + 1) * GOLDEN_RATIO) % 1 * Math.PI * 2,
  orbit: 0.35 + 0.55 * hash(id, 101),
  size: 0.28 + 0.24 * hash(id, 113),
  alpha: 0.22 + 0.32 * hash(id, 127),
  phase: hash(id, 139) * Math.PI * 2
}))

export interface ThumbEffect {
  energy: number
  count: number
  speed: number
  glow: number
  ring: number
  flare: number
}

const DORMANT_COUNT = 3

/**
 * Maps a reasoning tier to the visible state inside the thumb.
 * The visual is decorative; it never carries the selected tier by itself.
 */
export function thumbEffect(energy: number, dragging: boolean, atMax: boolean): ThumbEffect {
  const clamped = Math.max(0, Math.min(1, energy))
  return {
    energy: clamped,
    count:
      clamped <= 0
        ? DORMANT_COUNT
        : DORMANT_COUNT + Math.round((PARTICLE_COUNT - DORMANT_COUNT) * clamped),
    speed: (0.3 + 1.65 * clamped) * (dragging ? 1.8 : 1),
    glow: 0.18 + 0.82 * clamped,
    ring: 0.12 + 0.58 * clamped,
    flare: atMax ? 1 : 0
  }
}

/** The highest tier collapses the star into a small photon ring. */
export function thumbHole(energy: number): number {
  const clamped = Math.max(0, Math.min(1, (energy - 0.78) / 0.22))
  return clamped * clamped * (3 - 2 * clamped)
}
