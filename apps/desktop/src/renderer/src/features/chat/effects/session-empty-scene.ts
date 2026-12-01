import type * as Pixi from 'pixi.js'
import type { EffectsScene } from './pixi-host'
import { createRippleLayer } from './ripple-ring'
import { createSkipStoneLayer } from './skip-stone'

const GLYPHS =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz{}[]()<>/\\|=+-*;:._'
const CELL_WIDTH = 7
const CELL_HEIGHT = 15
const FONT_SIZE = 10
const ATLAS_SCALE = 2
const GLYPH_TICK_MS = 520
const GLOW_DECAY = 0.9

const DARK_TINTS = [0x4d82c4, 0x5bb8ef, 0x70c9ff, 0x426b9f, 0x9ad8ff]
const LIGHT_TINTS = [0x345f92, 0x2563eb, 0x4b7ca8, 0x64748b, 0x1d4ed8]

type SessionEmptyScene = EffectsScene & {
  pulse: (x: number, y: number) => void
  throwStone: (x: number, y: number) => void
}

function hash(x: number, y: number): number {
  let value = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function glowTexture(pixi: typeof Pixi, stops: Array<[number, string]>): Pixi.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return pixi.Texture.WHITE
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [offset, color] of stops) gradient.addColorStop(offset, color)
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return pixi.Texture.from(canvas)
}

function glyphAtlas(pixi: typeof Pixi): { textures: Pixi.Texture[]; source: Pixi.Texture } {
  const cellWidth = CELL_WIDTH * ATLAS_SCALE
  const cellHeight = CELL_HEIGHT * ATLAS_SCALE
  const canvas = document.createElement('canvas')
  canvas.width = cellWidth * GLYPHS.length
  canvas.height = cellHeight
  const context = canvas.getContext('2d')
  if (!context) return { textures: [], source: pixi.Texture.WHITE }
  context.font = `${FONT_SIZE * ATLAS_SCALE}px ui-monospace, "Geist Mono", Menlo, Consolas, monospace`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = '#fff'
  for (let index = 0; index < GLYPHS.length; index += 1) {
    context.fillText(GLYPHS[index], index * cellWidth + cellWidth / 2, cellHeight / 2)
  }
  const source = pixi.Texture.from(canvas)
  const textures = GLYPHS.split('').map(
    (_, index) =>
      new pixi.Texture({
        source: source.source,
        frame: new pixi.Rectangle(index * cellWidth, 0, cellWidth, cellHeight)
      })
  )
  return { textures, source }
}

export function createSessionEmptyScene(
  _app: Pixi.Application,
  pixi: typeof Pixi,
  { dark, reducedMotion }: { dark: boolean; reducedMotion: boolean }
): SessionEmptyScene {
  const root = new pixi.Container()
  const auraLayer = new pixi.Container()
  const glyphLayer = new pixi.Container()
  root.addChild(auraLayer, glyphLayer)

  const palette = dark ? DARK_TINTS : LIGHT_TINTS
  const litTint = dark ? 0xb8e8ff : 0x1e40af
  const atlas = glyphAtlas(pixi)
  const glow = glowTexture(pixi, [
    [0, 'rgba(255,255,255,.9)'],
    [0.28, 'rgba(180,225,255,.32)'],
    [0.72, 'rgba(120,180,255,.06)'],
    [1, 'rgba(255,255,255,0)']
  ])
  const auraSprites = [0x2f6fc4, 0x7251b8, 0x1f7f96].map((tint, index) => {
    const sprite = new pixi.Sprite(glow)
    sprite.anchor.set(0.5)
    sprite.tint = tint
    sprite.alpha = dark ? 0.075 + index * 0.018 : 0.035 + index * 0.01
    sprite.blendMode = dark ? 'add' : 'normal'
    auraLayer.addChild(sprite)
    return sprite
  })

  const sprites: Pixi.Sprite[] = []
  const baseAlpha: number[] = []
  const baseTint: number[] = []
  const glyphIndex: number[] = []
  let glyphGlow = new Float32Array(0)
  let columns = 0
  let rows = 0
  let width = 0
  let height = 0
  let elapsed = 0
  let lastGlyphTick = 0

  const setGlyph = (index: number, tick: number): void => {
    if (atlas.textures.length === 0) return
    glyphIndex[index] = Math.floor(hash(index, tick) * atlas.textures.length)
    const sprite = sprites[index]
    if (sprite) sprite.texture = atlas.textures[glyphIndex[index]]
  }

  const rebuild = (): void => {
    for (const sprite of sprites) sprite.destroy()
    sprites.length = 0
    baseAlpha.length = 0
    baseTint.length = 0
    glyphIndex.length = 0
    if (width <= 0 || height <= 0) return
    columns = Math.ceil(width / CELL_WIDTH)
    rows = Math.ceil(height / CELL_HEIGHT)
    glyphGlow = new Float32Array(columns * rows)
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const index = row * columns + column
        const x = column * CELL_WIDTH
        const y = row * CELL_HEIGHT
        const nx = Math.abs((column + 0.5) / Math.max(1, columns) - 0.5) * 2
        const ny = Math.abs((row + 0.5) / Math.max(1, rows) - 0.5) * 2
        const center = Math.min(1, Math.hypot(nx * 0.74, ny * 0.60))
        const calm = 0.22 + 0.78 * smoothstep(0.12, 0.63, center)
        const edge =
          smoothstep(0, 0.055, (column + 0.5) / Math.max(1, columns)) *
          (1 - smoothstep(0.945, 1, (column + 0.5) / Math.max(1, columns))) *
          smoothstep(0, 0.09, (row + 0.5) / Math.max(1, rows)) *
          (1 - smoothstep(0.91, 1, (row + 0.5) / Math.max(1, rows)))
        const sprite = new pixi.Sprite(atlas.textures[0] ?? pixi.Texture.WHITE)
        sprite.anchor.set(0)
        sprite.scale.set(1 / ATLAS_SCALE)
        sprite.position.set(x, y)
        const alpha = ((dark ? 0.10 : 0.09) + hash(index, 29) * (dark ? 0.28 : 0.20)) * calm * edge
        const tint = palette[Math.floor(hash(index, 11) * palette.length)]
        sprite.alpha = alpha
        sprite.tint = tint
        glyphLayer.addChild(sprite)
        sprites.push(sprite)
        baseAlpha.push(alpha)
        baseTint.push(tint)
        glyphIndex.push(0)
        setGlyph(index, 0)
      }
    }
  }

  const resetSprite = (index: number): void => {
    const sprite = sprites[index]
    if (!sprite) return
    sprite.alpha = baseAlpha[index]
    sprite.tint = baseTint[index]
  }

  const glowAt = (x: number, y: number, strength = 1): void => {
    const column = Math.max(0, Math.min(columns - 1, Math.floor(x / CELL_WIDTH)))
    const row = Math.max(0, Math.min(rows - 1, Math.floor(y / CELL_HEIGHT)))
    const reach = strength > 1 ? 3 : 2
    for (let rowIndex = Math.max(0, row - reach); rowIndex <= Math.min(rows - 1, row + reach); rowIndex += 1) {
      for (let columnIndex = Math.max(0, column - reach); columnIndex <= Math.min(columns - 1, column + reach); columnIndex += 1) {
        if (Math.hypot(columnIndex - column, rowIndex - row) <= reach) {
          const index = rowIndex * columns + columnIndex
          glyphGlow[index] = Math.max(glyphGlow[index], 0.16 * strength)
        }
      }
    }
  }

  const updateGlow = (): boolean => {
    let active = false
    for (let index = 0; index < sprites.length; index += 1) {
      const value = glyphGlow[index]
      if (value > 0.002) {
        active = true
        const next = value * GLOW_DECAY
        glyphGlow[index] = next
        const sprite = sprites[index]
        if (!sprite) continue
        sprite.alpha = Math.min(0.9, baseAlpha[index] + Math.min(1, next) * 0.32)
        sprite.tint = next > 0.06 ? litTint : baseTint[index]
      } else if (value !== 0) {
        glyphGlow[index] = 0
        resetSprite(index)
      }
    }
    return active
  }

  const rippleLayer = createRippleLayer(pixi, { dark })
  const stoneLayer = createSkipStoneLayer(pixi, {
    dark,
    onImpact: (x, y, strength) => glowAt(x, y, strength)
  })
  root.addChild(rippleLayer.container, stoneLayer.container)

  const api: SessionEmptyScene = {
    container: root,
    resize(nextWidth, nextHeight) {
      const next = [Math.max(1, Math.round(nextWidth)), Math.max(1, Math.round(nextHeight))] as const
      if (next[0] === width && next[1] === height) return
      width = next[0]
      height = next[1]
      rebuild()
      stoneLayer.resize(width, height)
      for (let index = 0; index < auraSprites.length; index += 1) {
        auraSprites[index].position.set(width * (0.32 + index * 0.18), height * (0.42 + index * 0.08))
        auraSprites[index].scale.set(Math.max(width, height) / 80)
      }
    },
    update(deltaMS) {
      if (reducedMotion) return
      const step = Math.min(50, deltaMS)
      const stonesActive = stoneLayer.update(step)
      const ripplesActive = rippleLayer.update(step)
      const glowActive = updateGlow()
      if (!stonesActive && !ripplesActive && !glowActive) return
      if (!stonesActive) return
      elapsed += step
      const t = elapsed / 1000
      for (let index = 0; index < auraSprites.length; index += 1) {
        const sprite = auraSprites[index]
        sprite.x = width * (0.28 + 0.26 * Math.sin(t * 0.13 + index * 1.7))
        sprite.y = height * (0.42 + 0.22 * Math.cos(t * 0.11 + index * 1.3))
      }
      if (elapsed - lastGlyphTick >= GLYPH_TICK_MS) {
        lastGlyphTick = elapsed
        const tick = Math.floor(elapsed / GLYPH_TICK_MS)
        for (let index = 0; index < sprites.length; index += 1) setGlyph(index, tick)
      }
    },
    pulse(x, y) {
      if (reducedMotion) return
      rippleLayer.pulse(x, y)
      glowAt(x, y, 0.75)
    },
    throwStone(x, y) {
      if (reducedMotion) return
      stoneLayer.throwStone(x, y)
    },
    destroy() {
      rippleLayer.destroy()
      stoneLayer.destroy()
      for (const sprite of sprites) sprite.destroy()
      for (const sprite of auraSprites) sprite.destroy()
      for (const texture of atlas.textures) texture.destroy()
      atlas.source.destroy(true)
      glow.destroy(true)
      root.destroy({ children: true })
    }
  }
  return api
}
