import { useEffect, useRef } from 'react'
import { thumbEffect } from './effort-thumb'
import { readThumbPalette, renderThumb, THUMB_SIZE } from './effort-thumb-draw'

/**
 * Decorative interior of the effort thumb: a star core with an orbiting dust ring.
 * Radix owns the slider value; this layer only reads energy, drag and max state.
 */
export function EffortThumbFx({
  energy,
  dragging,
  atMax,
  enabled
}: {
  energy: number
  dragging: boolean
  atMax: boolean
  enabled: boolean
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const input = useRef({ energy, dragging, atMax })
  input.current = { energy, dragging, atMax }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(THUMB_SIZE * dpr)
    canvas.height = Math.round(THUMB_SIZE * dpr)
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    const palette = readThumbPalette()
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const initial = thumbEffect(input.current.energy, input.current.dragging, input.current.atMax)

    if (!enabled || reduced) {
      renderThumb(context, 0, initial, 0, palette)
      return
    }

    let energyNow = initial.energy
    let energyVelocity = 0
    let boost = 0
    let boostVelocity = 0
    let last = performance.now()
    let frame = 0

    const tick = (now: number): void => {
      const delta = Math.min(34, now - last)
      const dt = delta / 1000
      last = now

      energyVelocity += (input.current.energy - energyNow) * 180 * dt
      energyVelocity *= Math.exp(-20 * dt)
      energyNow += energyVelocity * dt
      if (energyNow < 0 || energyNow > 1) {
        energyNow = Math.max(0, Math.min(1, energyNow))
        energyVelocity = 0
      }

      boostVelocity += ((input.current.dragging ? 1 : 0) - boost) * 260 * dt
      boostVelocity *= Math.exp(-26 * dt)
      boost += boostVelocity * dt
      boost = Math.max(0, Math.min(1.1, boost))

      const effect = thumbEffect(energyNow, input.current.dragging, input.current.atMax)
      renderThumb(context, now / 1000, effect, boost, palette)
      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [enabled])

  return <canvas ref={canvasRef} aria-hidden="true" className="model-picker-slider-thumb-fx" />
}
