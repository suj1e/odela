import { readAccentColor, resolvePalette } from '@/features/settings/palette'
import type { ThumbParticle } from './effort-thumb'

export const ORBIT_RX = 7.6
export const ORBIT_RY = 3

export function rgba(color: number, alpha: number): string {
  return `rgba(${(color >> 16) & 255}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`
}

function tint(color: number, amount: number): number {
  const mix = (channel: number): number => Math.round(channel + (255 - channel) * amount)
  return (mix((color >> 16) & 255) << 16) | (mix((color >> 8) & 255) << 8) | mix(color & 255)
}

export interface ThumbPalette {
  accent: number
  accent2: number
  white: number
}

export function readThumbPalette(): ThumbPalette {
  const dark = document.documentElement.classList.contains('dark')
  const palette = resolvePalette(readAccentColor(), dark)
  return {
    accent: tint(palette.brand1Hex, dark ? 0.28 : 0.58),
    accent2: tint(palette.brand2Hex, dark ? 0.22 : 0.5),
    white: 0xffffff
  }
}

export function drawRing(
  context: CanvasRenderingContext2D,
  center: number,
  rx: number,
  ry: number,
  tilt: number,
  color: number,
  alpha: number,
  width: number
): void {
  context.save()
  context.translate(center, center)
  context.rotate(tilt)
  context.beginPath()
  context.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
  context.strokeStyle = rgba(color, alpha)
  context.lineWidth = width
  context.stroke()
  context.restore()
}

export function drawParticle(
  context: CanvasRenderingContext2D,
  palette: ThumbPalette,
  center: number,
  particle: ThumbParticle,
  angle: number,
  tilt: number,
  strength: number,
  stretchX: number,
  stretchY: number,
  back: boolean
): void {
  const depth = Math.sin(angle)
  if ((depth < 0) !== back) return
  const radius = ORBIT_RX * particle.orbit * stretchX
  const squash = ORBIT_RY * particle.orbit * stretchY
  const cos = Math.cos(tilt)
  const sin = Math.sin(tilt)
  const front = (depth + 1) / 2
  const baseAlpha = particle.alpha * (0.35 + 0.65 * strength)
  const baseSize = Math.max(0.3, particle.size * (0.7 + 0.4 * strength) * (0.65 + 0.35 * front))

  for (let trail = 2; trail >= 0; trail -= 1) {
    const trailAngle = angle - trail * 0.07 * (1 + strength * 0.2)
    const x = Math.cos(trailAngle) * radius
    const y = Math.sin(trailAngle) * squash
    const px = center + x * cos - y * sin
    const py = center + x * sin + y * cos
    const alpha = (baseAlpha / (trail === 0 ? 1 : 3)) * (0.45 + 0.55 * front)
    const size = baseSize * (trail === 0 ? 1 : 0.7)

    context.fillStyle = rgba(palette.accent, alpha * 0.28)
    context.beginPath()
    context.arc(px, py, size * 1.9, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = rgba(palette.white, alpha)
    context.beginPath()
    context.arc(px, py, size, 0, Math.PI * 2)
    context.fill()
  }
}

