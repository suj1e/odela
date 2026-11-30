export const STAR_COUNT = 22

const GOLDEN_RATIO = 0.6180339887498949
const STAR_SLOTS = [10, 21, 1, 8, 19, 6, 17, 4, 15, 2, 13, 20, 0, 11, 18, 9, 16, 7, 14, 5, 12, 3]

function starHash(index: number, salt: number): number {
  const value = ((index + 1) * salt * 2654435761) % 4294967296
  return ((value >>> 8) % 1000) / 1000
}

function phaseOf(index: number): number {
  return ((index + 1) * GOLDEN_RATIO) % 1
}

const byPhase = Array.from({ length: STAR_COUNT }, (_, index) => index).sort(
  (left, right) => phaseOf(left) - phaseOf(right)
)

export const STARS = (() => {
  const stars = Array.from({ length: STAR_COUNT }, (_, id) => ({
    id,
    y: 0,
    phase: phaseOf(id),
    brightness: Math.round((0.5 + 0.5 * starHash(id, 61)) * 1000) / 1000
  }))
  for (let slot = 0; slot < STAR_COUNT; slot += 1) {
    stars[byPhase[slot]].y = Math.round((8 + (STAR_SLOTS[slot] / (STAR_COUNT - 1)) * 84) * 100) / 100
  }
  return stars
})()

export interface StarfieldState {
  energy: number
  count: number
  opacity: number
  speed: number
}

export function starfieldFor(levels: string[], index: number): StarfieldState {
  const count = levels.length
  if (count <= 1) return { energy: 0, count: 0, opacity: 0, speed: 0.35 }
  const first = levels[0]
  const start = first === 'off' ? 1 / (count - 1) : 0
  const pct = Math.max(0, Math.min(count - 1, index)) / (count - 1)
  const energy = pct <= start ? 0 : Math.min(1, (pct - start) / (1 - start))
  return {
    energy,
    count: Math.round(energy * STAR_COUNT),
    opacity: energy <= 0 ? 0 : Math.round((0.6 + 0.4 * energy) * 1000) / 1000,
    speed: Math.min(2, Math.max(0.35, 2 * energy))
  }
}

export function starTiming(star: (typeof STARS)[number], speed: number): { duration: number; delay: number } {
  if (speed <= 0) return { duration: 1.5, delay: 0 }
  const duration =
    ((1.5 * 2) / Math.min(2, Math.max(0.35, speed))) *
    (1 - 0.08 + 2 * 0.08 * starHash(star.id, 29))
  const delay = -((star.phase + starHash(star.id, 53) * 0.03) % 1) * duration
  return { duration, delay }
}
