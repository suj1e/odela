import {
  THUMB_PARTICLES,
  THUMB_STARS,
  thumbHole,
  type ThumbEffect
} from './effort-thumb'
import {
  drawParticle,
  drawRing,
  rgba,
  type ThumbPalette
} from './effort-thumb-paint'

export { readThumbPalette } from './effort-thumb-paint'

export const THUMB_SIZE = 28
const TILT = -0.34

/** Draws one frame of the thumb interior; the caller owns the canvas and ticker. */
export function renderThumb(
  context: CanvasRenderingContext2D,
  time: number,
  effect: ThumbEffect,
  stretch: number,
  palette: ThumbPalette
): void {
  const center = THUMB_SIZE / 2
  const tilt = TILT + Math.sin(time * 0.28) * 0.05
  const hole = thumbHole(effect.energy)
  const stretchX = 1 + 0.12 * stretch
  const stretchY = 1 - 0.04 * stretch

  context.clearRect(0, 0, THUMB_SIZE, THUMB_SIZE)
  context.save()
  context.globalCompositeOperation = 'lighter'

  const halo = context.createRadialGradient(
    center,
    center,
    1,
    center,
    center,
    9.5 + 2.5 * effect.energy
  )
  halo.addColorStop(0, rgba(palette.accent, 0.12 + 0.14 * effect.energy))
  halo.addColorStop(0.55, rgba(palette.accent2, 0.05 + 0.1 * effect.energy))
  halo.addColorStop(1, rgba(palette.accent2, 0))
  context.fillStyle = halo
  context.fillRect(0, 0, THUMB_SIZE, THUMB_SIZE)

  const nebula = context.createRadialGradient(
    center + 3,
    center + 4,
    0,
    center + 3,
    center + 4,
    10
  )
  nebula.addColorStop(0, rgba(palette.accent2, 0.04 + 0.05 * effect.energy))
  nebula.addColorStop(0.6, rgba(palette.accent, 0.02 + 0.03 * effect.energy))
  nebula.addColorStop(1, rgba(palette.accent, 0))
  context.fillStyle = nebula
  context.fillRect(0, 0, THUMB_SIZE, THUMB_SIZE)

  for (const star of THUMB_STARS) {
    const radius = star.orbit * 10
    const twinkle = 0.7 + 0.3 * Math.sin(time * 1.7 + star.phase)
    context.fillStyle = rgba(
      palette.white,
      star.alpha * (0.35 + 0.65 * effect.energy) * twinkle
    )
    context.beginPath()
    context.arc(
      center + Math.cos(star.angle) * radius,
      center + Math.sin(star.angle) * radius * 0.72,
      star.size,
      0,
      Math.PI * 2
    )
    context.fill()
  }

  drawRing(
    context,
    center,
    8.4 * stretchX,
    3.4 * stretchY,
    tilt + 0.24,
    palette.accent2,
    0.08 + 0.2 * effect.ring,
    0.55
  )
  drawRing(
    context,
    center,
    7.6 * stretchX,
    3 * stretchY,
    tilt,
    palette.accent,
    0.15 + 0.32 * effect.ring,
    0.6
  )

  const visible = THUMB_PARTICLES.slice(0, effect.count)
  for (const particle of visible) {
    const angle = particle.phase + time * effect.speed * particle.speed
    drawParticle(
      context,
      palette,
      center,
      particle,
      angle,
      tilt,
      effect.energy,
      stretchX,
      stretchY,
      true
    )
  }

  const coreRadius = 1.6 + 1.6 * effect.energy
  const coreStrength = 1 - 0.82 * hole
  const core = context.createRadialGradient(
    center - 0.5,
    center - 0.7,
    0,
    center,
    center,
    coreRadius * 2.2
  )
  core.addColorStop(0, rgba(palette.white, (0.3 + 0.62 * effect.energy) * coreStrength))
  core.addColorStop(0.18, rgba(palette.white, (0.24 + 0.5 * effect.energy) * coreStrength))
  core.addColorStop(0.42, rgba(palette.accent, (0.2 + 0.32 * effect.energy) * coreStrength))
  core.addColorStop(1, rgba(palette.accent, 0))
  context.fillStyle = core
  context.beginPath()
  context.arc(center, center, coreRadius * 2.2, 0, Math.PI * 2)
  context.fill()

  const rayAlpha = (0.04 + 0.1 * effect.energy) * (1 - 0.7 * hole)
  if (rayAlpha > 0.01) {
    const rayLength = 8 + 4 * effect.energy
    const horizontal = context.createLinearGradient(
      center - rayLength,
      center,
      center + rayLength,
      center
    )
    horizontal.addColorStop(0, rgba(palette.accent, 0))
    horizontal.addColorStop(0.5, rgba(palette.white, rayAlpha))
    horizontal.addColorStop(1, rgba(palette.accent, 0))
    context.fillStyle = horizontal
    context.fillRect(center - rayLength, center - 0.3, rayLength * 2, 0.6)

    const rayHeight = 3 + 2 * effect.energy
    const vertical = context.createLinearGradient(
      center,
      center - rayHeight,
      center,
      center + rayHeight
    )
    vertical.addColorStop(0, rgba(palette.accent, 0))
    vertical.addColorStop(0.5, rgba(palette.white, rayAlpha * 0.65))
    vertical.addColorStop(1, rgba(palette.accent, 0))
    context.fillStyle = vertical
    context.fillRect(center - 0.3, center - rayHeight, 0.6, rayHeight * 2)
  }

  if (hole > 0.01) {
    context.globalCompositeOperation = 'source-over'
    context.globalAlpha = hole
    context.fillStyle = 'rgb(5, 8, 16)'
    context.beginPath()
    context.arc(center, center, 2.4 + 0.5 * hole, 0, Math.PI * 2)
    context.fill()
    context.globalAlpha = 1
    context.globalCompositeOperation = 'lighter'

    const photon = 2.8 + 0.6 * hole
    drawRing(context, center, photon, photon, 0, palette.white, 0.3 * hole, 0.45)
    context.save()
    context.translate(center, center)
    context.beginPath()
    context.arc(0, 0, photon, -0.9, 1.7)
    context.strokeStyle = rgba(palette.white, 0.6 * hole)
    context.lineWidth = 0.7
    context.stroke()
    context.restore()
    drawRing(
      context,
      center,
      4.2 * stretchX,
      2.1 * stretchY,
      tilt + 0.9,
      palette.accent,
      0.32 * hole,
      0.45
    )
  }

  if (effect.flare > 0) {
    drawRing(
      context,
      center,
      10.4 * stretchX,
      4.1 * stretchY,
      tilt + 0.9,
      palette.white,
      0.18 * effect.flare,
      0.5
    )
    const flare = context.createLinearGradient(center - 12, center, center + 12, center)
    flare.addColorStop(0, rgba(palette.accent, 0))
    flare.addColorStop(0.5, rgba(palette.white, 0.26 * effect.flare))
    flare.addColorStop(1, rgba(palette.accent, 0))
    context.fillStyle = flare
    context.fillRect(center - 12, center - 0.5, 24, 1)
  }

  drawRing(
    context,
    center,
    7.9 * stretchX,
    3.1 * stretchY,
    tilt - 0.06,
    palette.white,
    0.06 + 0.14 * effect.energy,
    0.45
  )
  drawRing(
    context,
    center,
    8.9 * stretchX,
    3.6 * stretchY,
    tilt + 0.5,
    palette.accent2,
    0.05 + 0.14 * effect.energy,
    0.4
  )

  for (const particle of visible) {
    const angle = particle.phase + time * effect.speed * particle.speed
    drawParticle(
      context,
      palette,
      center,
      particle,
      angle,
      tilt,
      effect.energy,
      stretchX,
      stretchY,
      false
    )
  }

  context.restore()
}
