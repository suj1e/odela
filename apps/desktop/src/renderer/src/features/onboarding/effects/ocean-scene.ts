import type * as Pixi from 'pixi.js'
import type { EffectsScene } from '../../chat/effects/pixi-host'
import { createSkipStoneLayer } from '../../chat/effects/skip-stone'
import { resolvePalette } from '../../settings/palette'

export interface OceanScene extends EffectsScene {
  throwStone: (x: number, y: number) => void
}

interface OceanOptions {
  dark: boolean
  reducedMotion: boolean
  accent: string
}

interface WaterLayer {
  sprite: Pixi.Sprite
  phase: number
  baseX: number
  baseAlpha: number
  speed: number
}

interface Glint {
  sprite: Pixi.Sprite
  x: number
  y: number
  phase: number
  speed: number
  baseAlpha: number
}

interface Bubble {
  graphic: Pixi.Graphics
  x: number
  y: number
  speed: number
  phase: number
}

interface Star {
  graphic: Pixi.Graphics
  phase: number
  speed: number
}

const WATER_LAYERS = 3
const CAUSTICS = 4
const GLINTS = 20
const BUBBLES = 18
const STARS = 28

function cssColor(value: number, alpha = 1): string {
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

function textureFromCanvas(pixi: typeof Pixi, canvas: HTMLCanvasElement): Pixi.Texture {
  return pixi.Texture.from(canvas)
}

function backdropTexture(
  pixi: typeof Pixi,
  width: number,
  height: number,
  dark: boolean,
  accent: number
): Pixi.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const context = canvas.getContext('2d')
  if (!context) return pixi.Texture.WHITE
  const horizon = canvas.height * 0.38

  const sky = context.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, dark ? '#041019' : '#e9f8f4')
  sky.addColorStop(0.64, dark ? '#082530' : '#c9eeea')
  sky.addColorStop(1, dark ? '#123b46' : '#aee3df')
  context.fillStyle = sky
  context.fillRect(0, 0, canvas.width, horizon)

  const sea = context.createLinearGradient(0, horizon, 0, canvas.height)
  sea.addColorStop(0, dark ? '#0c3742' : '#86d4d8')
  sea.addColorStop(0.42, dark ? '#072b36' : '#4fb4bf')
  sea.addColorStop(1, dark ? '#011018' : '#218d9b')
  context.fillStyle = sea
  context.fillRect(0, horizon, canvas.width, canvas.height - horizon)

  const sun = context.createRadialGradient(
    canvas.width * 0.72,
    horizon * 0.22,
    0,
    canvas.width * 0.72,
    horizon * 0.22,
    Math.max(canvas.width, canvas.height) * 0.52
  )
  sun.addColorStop(0, cssColor(accent, dark ? 0.26 : 0.34))
  sun.addColorStop(0.36, cssColor(accent, dark ? 0.09 : 0.13))
  sun.addColorStop(1, cssColor(accent, 0))
  context.fillStyle = sun
  context.fillRect(0, 0, canvas.width, canvas.height)

  const haze = context.createLinearGradient(0, horizon - 4, 0, horizon + 42)
  haze.addColorStop(0, dark ? 'rgba(160, 240, 240, .2)' : 'rgba(255, 255, 255, .66)')
  haze.addColorStop(1, dark ? 'rgba(160, 240, 240, 0)' : 'rgba(255, 255, 255, 0)')
  context.fillStyle = haze
  context.fillRect(0, horizon - 4, canvas.width, 46)

  return textureFromCanvas(pixi, canvas)
}

function waterTexture(
  pixi: typeof Pixi,
  dark: boolean,
  accent: number,
  seed: number
): Pixi.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const context = canvas.getContext('2d')
  if (!context) return pixi.Texture.WHITE
  const random = (() => {
    let value = seed * 9301 + 49297
    return (): number => {
      value = (value * 9301 + 49297) % 233280
      return value / 233280
    }
  })()

  context.clearRect(0, 0, canvas.width, canvas.height)
  context.filter = 'blur(18px)'
  for (let band = 0; band < 7; band += 1) {
    const y = 48 + band * 62 + random() * 24
    const gradient = context.createLinearGradient(0, y - 38, 0, y + 38)
    gradient.addColorStop(0, 'rgba(255,255,255,0)')
    gradient.addColorStop(0.48, dark ? 'rgba(160, 240, 240, .26)' : 'rgba(255, 255, 255, .42)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, y - 38, canvas.width, 76)
  }
  for (let foam = 0; foam < 9; foam += 1) {
    const x = random() * canvas.width
    const y = 170 + random() * 300
    const rx = 38 + random() * 100
    const ry = 4 + random() * 9
    const gradient = context.createRadialGradient(x, y, 0, x, y, rx)
    gradient.addColorStop(0, dark ? 'rgba(180, 245, 242, .16)' : 'rgba(255, 255, 255, .3)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.save()
    context.translate(x, y)
    context.scale(1, ry / rx)
    context.fillStyle = gradient
    context.beginPath()
    context.arc(0, 0, rx, 0, Math.PI * 2)
    context.fill()
    context.restore()
  }
  for (let blob = 0; blob < 14; blob += 1) {
    const x = random() * canvas.width
    const y = 60 + random() * 420
    const radius = 22 + random() * 68
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius)
    gradient.addColorStop(0, cssColor(accent, dark ? 0.24 : 0.36))
    gradient.addColorStop(0.45, cssColor(accent, dark ? 0.1 : 0.16))
    gradient.addColorStop(1, cssColor(accent, 0))
    context.fillStyle = gradient
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }
  context.filter = 'none'
  return textureFromCanvas(pixi, canvas)
}

function glowTexture(pixi: typeof Pixi, color: number, strength = 1): Pixi.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return pixi.Texture.WHITE
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, cssColor(color, 0.7 * strength))
  gradient.addColorStop(0.32, cssColor(color, 0.18 * strength))
  gradient.addColorStop(1, cssColor(color, 0))
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return textureFromCanvas(pixi, canvas)
}

export function createOceanScene(
  _app: Pixi.Application,
  pixi: typeof Pixi,
  { dark, reducedMotion, accent }: OceanOptions
): OceanScene {
  const palette = resolvePalette(accent, dark)
  const root = new pixi.Container()
  const backdropLayer = new pixi.Container()
  const starLayer = new pixi.Container()
  const waterLayer = new pixi.Container()
  const lightLayer = new pixi.Container()
  const bubbleLayer = new pixi.Container()
  const stoneLayer = createSkipStoneLayer(pixi, {
    dark,
    colors: palette.stone,
    onImpact: () => undefined
  })
  root.addChild(
    backdropLayer,
    starLayer,
    waterLayer,
    lightLayer,
    bubbleLayer,
    stoneLayer.container
  )

  let width = 0
  let height = 0
  let elapsed = 0
  let backdrop: Pixi.Sprite | null = null
  let sun: Pixi.Sprite | null = null
  const water: WaterLayer[] = []
  const waterTextures: Pixi.Texture[] = []
  const bands: Pixi.Graphics[] = []
  const caustics: Pixi.Sprite[] = []
  const glints: Glint[] = []
  const bubbles: Bubble[] = []
  const stars: Star[] = []
  const causticTexture = glowTexture(pixi, palette.brand1Hex)
  const glintTexture = glowTexture(pixi, dark ? 0xd5ffff : 0xffffff, 0.9)

  function rebuild(): void {
    backdrop?.removeFromParent()
    backdrop?.destroy()
    sun?.removeFromParent()
    sun?.destroy()
    for (const layer of water) {
      layer.sprite.removeFromParent()
      layer.sprite.destroy()
    }
    water.length = 0
    for (const band of bands) {
      band.removeFromParent()
      band.destroy()
    }
    bands.length = 0
    for (const texture of waterTextures) texture.destroy(true)
    waterTextures.length = 0
    for (const sprite of caustics) {
      sprite.removeFromParent()
      sprite.destroy()
    }
    caustics.length = 0
    for (const glint of glints) {
      glint.sprite.removeFromParent()
      glint.sprite.destroy()
    }
    glints.length = 0
    for (const bubble of bubbles) {
      bubble.graphic.removeFromParent()
      bubble.graphic.destroy()
    }
    bubbles.length = 0
    for (const star of stars) {
      star.graphic.removeFromParent()
      star.graphic.destroy()
    }
    stars.length = 0

    const horizon = height * 0.38
    backdrop = new pixi.Sprite(backdropTexture(pixi, width, height, dark, palette.brand1Hex))
    backdrop.width = width
    backdrop.height = height
    backdropLayer.addChild(backdrop)

    sun = new pixi.Sprite(causticTexture)
    sun.anchor.set(0.5)
    sun.blendMode = dark ? 'add' : 'normal'
    sun.alpha = dark ? 0.34 : 0.28
    sun.position.set(width * 0.72, horizon * 0.38)
    sun.scale.set(Math.max(width, height) / 130)
    lightLayer.addChild(sun)

    for (let index = 0; index < WATER_LAYERS; index += 1) {
      const texture = waterTexture(pixi, dark, palette.brand1Hex, index + 3)
      waterTextures.push(texture)
      const sprite = new pixi.Sprite(texture)
      sprite.anchor.set(0.5)
      sprite.blendMode = dark ? 'add' : 'normal'
      sprite.width = width * 1.55
      sprite.height = height * 0.9
      const baseX = width * 0.5
      sprite.position.set(baseX, horizon + (height - horizon) * (0.34 + index * 0.22))
      const baseAlpha = (dark ? 0.64 : 0.78) - index * 0.08
      sprite.alpha = baseAlpha
      waterLayer.addChild(sprite)
      water.push({
        sprite,
        phase: index * 1.7,
        baseX,
        baseAlpha,
        speed: 0.022 + index * 0.006
      })
    }

    for (let index = 0; index < 4; index += 1) {
      const band = new pixi.Graphics()
      waterLayer.addChild(band)
      bands.push(band)
    }

    for (let index = 0; index < CAUSTICS; index += 1) {
      const sprite = new pixi.Sprite(causticTexture)
      sprite.anchor.set(0.5)
      sprite.blendMode = dark ? 'add' : 'normal'
      sprite.alpha = dark ? 0.3 : 0.22
      sprite.scale.set(1.8 + index * 0.55)
      caustics.push(sprite)
      lightLayer.addChild(sprite)
    }

    for (let index = 0; index < GLINTS; index += 1) {
      const sprite = new pixi.Sprite(glintTexture)
      sprite.anchor.set(0.5)
      sprite.blendMode = dark ? 'add' : 'normal'
      const scale = 0.12 + Math.random() * 0.3
      const reflection = index < 14
      sprite.scale.set(reflection ? scale * 0.7 : scale)
      sprite.alpha = (reflection ? 0.32 : 0.18) + Math.random() * 0.2
      const x = reflection
        ? width * (0.6 + Math.random() * 0.2)
        : Math.random() * width
      const y = horizon + 24 + Math.random() * (height - horizon - 20)
      sprite.position.set(x, y)
      lightLayer.addChild(sprite)
      glints.push({
        sprite,
        x,
        y,
        phase: Math.random() * Math.PI * 2,
        speed: 0.18 + Math.random() * 0.4,
        baseAlpha: sprite.alpha
      })
    }

    for (let index = 0; index < BUBBLES; index += 1) {
      const graphic = new pixi.Graphics()
      graphic.circle(0, 0, 0.6 + Math.random() * 1.5).fill({
        color: dark ? 0xc7fbf8 : 0xffffff,
        alpha: dark ? 0.24 : 0.42
      })
      bubbleLayer.addChild(graphic)
      bubbles.push({
        graphic,
        x: Math.random() * width,
        y: horizon + 20 + Math.random() * (height - horizon - 20),
        speed: 2 + Math.random() * 6,
        phase: Math.random() * Math.PI * 2
      })
    }

    if (dark) {
      for (let index = 0; index < STARS; index += 1) {
        const graphic = new pixi.Graphics()
        graphic.circle(0, 0, Math.random() > 0.82 ? 1 : 0.55).fill({
          color: 0xe2ffff,
          alpha: 0.3
        })
        graphic.position.set(Math.random() * width, Math.random() * height * 0.33)
        starLayer.addChild(graphic)
        stars.push({ graphic, phase: Math.random() * Math.PI * 2, speed: 0.2 + Math.random() * 0.7 })
      }
    }

    drawBands()
    stoneLayer.resize(width, height)
  }

  function drawBands(): void {
    const horizon = height * 0.38
    const colors = dark ? [0x0c4e59, 0x0a3b46, 0x082c36, 0x061f28] : [0x7bcbd1, 0x5cb6c0, 0x49aab5, 0x3b9aa6]
    for (let index = 0; index < bands.length; index += 1) {
      const graphic = bands[index]
      const base = horizon + (height - horizon) * (0.16 + index * 0.2)
      const amplitude = 7 + index * 4
      const speed = 0.18 + index * 0.035
      graphic.clear()
      graphic.moveTo(0, height)
      for (let point = 0; point <= 40; point += 1) {
        const x = (point / 40) * width
        const y =
          base +
          Math.sin(point * 0.33 + elapsed / 1000 * speed + index * 1.9) * amplitude +
          Math.sin(point * 0.13 - elapsed / 1000 * speed * 0.55 + index) * amplitude * 0.5
        graphic.lineTo(x, y)
      }
      graphic.lineTo(width, height)
      graphic.closePath()
      graphic.fill({ color: colors[index], alpha: dark ? 0.15 : 0.2 })
    }
  }

  const api: OceanScene = {
    container: root,
    resize(nextWidth, nextHeight) {
      const nextW = Math.max(1, Math.round(nextWidth))
      const nextH = Math.max(1, Math.round(nextHeight))
      if (nextW === width && nextH === height) return
      width = nextW
      height = nextH
      rebuild()
    },
    update(deltaMS) {
      if (reducedMotion) return
      const step = Math.min(50, deltaMS)
      elapsed += step
      const seconds = elapsed / 1000
      const horizon = height * 0.38

      drawBands()
      for (const layer of water) {
        layer.sprite.x = layer.baseX + Math.sin(seconds * layer.speed + layer.phase) * width * 0.035
        layer.sprite.alpha = layer.baseAlpha + Math.sin(seconds * 0.12 + layer.phase) * 0.018
      }
      if (sun) {
        sun.alpha = (dark ? 0.32 : 0.26) + Math.sin(seconds * 0.22) * 0.025
      }
      for (let index = 0; index < caustics.length; index += 1) {
        const sprite = caustics[index]
        sprite.position.set(
          width * (0.18 + index * 0.23) + Math.sin(seconds * 0.07 + index * 1.4) * width * 0.035,
          horizon + (height - horizon) * (0.32 + index * 0.13) + Math.cos(seconds * 0.1 + index) * 14
        )
        sprite.alpha = (dark ? 0.17 : 0.13) + Math.sin(seconds * 0.25 + index) * 0.025
      }
      for (const glint of glints) {
        glint.sprite.alpha = glint.baseAlpha + Math.sin(seconds * glint.speed + glint.phase) * 0.1
        glint.sprite.y = glint.y + Math.sin(seconds * 0.18 + glint.phase) * 1.5
      }
      for (const bubble of bubbles) {
        bubble.y -= bubble.speed * (step / 1000)
        if (bubble.y < horizon + 10) {
          bubble.y = height * (0.92 + Math.random() * 0.06)
          bubble.x = Math.random() * width
        }
        bubble.graphic.position.set(
          bubble.x + Math.sin(seconds * 0.6 + bubble.phase) * 2,
          bubble.y
        )
        bubble.graphic.alpha = 0.5 + Math.sin(seconds * 0.7 + bubble.phase) * 0.2
      }
      for (const star of stars) {
        star.graphic.alpha = 0.22 + Math.sin(seconds * star.speed + star.phase) * 0.16
      }
      stoneLayer.update(step)
    },
    throwStone(x, y) {
      if (reducedMotion) return
      stoneLayer.throwStone(x, y)
    },
    destroy() {
      stoneLayer.destroy()
      backdrop?.removeFromParent()
      backdrop?.destroy()
      sun?.removeFromParent()
      sun?.destroy()
      for (const band of bands) band.destroy()
      for (const layer of water) layer.sprite.destroy()
      for (const texture of waterTextures) texture.destroy(true)
      for (const sprite of caustics) sprite.destroy()
      for (const glint of glints) glint.sprite.destroy()
      for (const bubble of bubbles) bubble.graphic.destroy()
      for (const star of stars) star.graphic.destroy()
      causticTexture.destroy(true)
      glintTexture.destroy(true)
      root.destroy({ children: true })
    }
  }
  return api
}
