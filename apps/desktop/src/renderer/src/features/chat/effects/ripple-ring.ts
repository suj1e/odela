import type * as Pixi from 'pixi.js'

export interface RippleLayer {
  container: Pixi.Container
  pulse: (x: number, y: number) => void
  update: (deltaMS: number) => boolean
  destroy: () => void
}

type Ring = {
  graphic: Pixi.Graphics
  age: number
  duration: number
}

const MAX_RINGS = 3

export function createRippleLayer(
  pixi: typeof Pixi,
  { dark }: { dark: boolean }
): RippleLayer {
  const container = new pixi.Container()
  const rings: Ring[] = []
  const color = dark ? 0x8fecff : 0x3b82f6
  const blendMode = dark ? 'add' : 'normal'

  function release(ring: Ring): void {
    ring.graphic.destroy()
  }

  return {
    container,
    pulse(x, y) {
      if (rings.length >= MAX_RINGS) {
        release(rings.shift()!)
      }
      const graphic = new pixi.Graphics()
      graphic
        .circle(0, 0, 26)
        .stroke({ width: 1.35, color, alpha: 1 })
      graphic.position.set(x, y)
      graphic.scale.set(0.28, 0.1)
      graphic.blendMode = blendMode
      container.addChild(graphic)
      rings.push({ graphic, age: 0, duration: 0.9 })
    },
    update(deltaMS) {
      const seconds = Math.min(50, deltaMS) / 1000
      for (let index = rings.length - 1; index >= 0; index -= 1) {
        const ring = rings[index]
        ring.age += seconds
        const progress = ring.age / ring.duration
        if (progress >= 1) {
          release(ring)
          rings.splice(index, 1)
          continue
        }
        ring.graphic.scale.set(
          0.28 + progress * 3.1,
          0.1 + progress * 0.4
        )
        ring.graphic.alpha = (1 - progress) * 0.58
      }
      return rings.length > 0
    },
    destroy() {
      for (const ring of rings) release(ring)
      rings.length = 0
      container.destroy({ children: true })
    }
  }
}
