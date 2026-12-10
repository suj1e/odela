export const ORB_RADIUS = 1.1
export const ORB_CENTER_Y = 0.05
export const LIQUID_RADIUS = 1

export interface OrbLevel {
  percent: number
  level: number
  radius: number
  liquidVisible: boolean
  surfaceVisible: boolean
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

/** Maps a real usage percentage to the horizontal liquid plane inside the orb. */
export function orbLevel(percent: number): OrbLevel {
  const value = clampPercent(percent)
  const level = -LIQUID_RADIUS + (value / 100) * LIQUID_RADIUS * 2
  const radius = Math.sqrt(Math.max(0, LIQUID_RADIUS * LIQUID_RADIUS - level * level))
  return {
    percent: value,
    level,
    radius,
    liquidVisible: value > 0.3,
    surfaceVisible: value > 0.3 && radius > 0.012
  }
}
