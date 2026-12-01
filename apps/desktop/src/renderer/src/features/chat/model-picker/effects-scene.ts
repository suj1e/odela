import type * as Pixi from 'pixi.js'
import type { EffectsScene } from '../effects/pixi-host'
import { resolvePalette } from '../../settings/palette'

export interface ModelPickerEffectsApi {
  pointer: (x: number, y: number, color: number) => void
  clearPointer: () => void
  select: (x: number, y: number, color: number) => void
}

const MAX_PARTICLES = 120
const MAX_TRAILS = 10
const MAX_WAVES = 4

interface Particle {
  sprite: Pixi.Sprite
  vx: number
  vy: number
  life: number
  maxLife: number
  baseScale: number
}

interface Wave {
  sprite: Pixi.Sprite
  life: number
  maxLife: number
}

interface Trail {
  sprite: Pixi.Sprite
  life: number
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

function ringTexture(pixi: typeof Pixi): Pixi.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return pixi.Texture.WHITE
  context.strokeStyle = 'rgba(255,255,255,.95)'
  context.lineWidth = 2.5
  context.beginPath()
  context.arc(64, 64, 58, 0, Math.PI * 2)
  context.stroke()
  return pixi.Texture.from(canvas)
}

export function createModelPickerScene(
  _app: Pixi.Application,
  pixi: typeof Pixi,
  { accent }: { accent: string }
): EffectsScene & ModelPickerEffectsApi {
  const light = !document.documentElement.classList.contains('dark')
  const palette = resolvePalette(accent, !light)
  const blend = light ? 'normal' : 'add'
  const container = new pixi.Container()
  const auroraLayer = new pixi.Container()
  const particleLayer = new pixi.Container()
  const waveLayer = new pixi.Container()
  const trailLayer = new pixi.Container()

  const glow = glowTexture(pixi, [
    [0, 'rgba(255,255,255,.95)'],
    [0.22, 'rgba(255,255,255,.42)'],
    [0.58, 'rgba(255,255,255,.09)'],
    [1, 'rgba(255,255,255,0)']
  ])
  const particleTexture = glowTexture(pixi, [
    [0, 'rgba(255,255,255,1)'],
    [0.42, 'rgba(255,255,255,.9)'],
    [1, 'rgba(255,255,255,0)']
  ])
  const ring = ringTexture(pixi)
  const textures = [glow, particleTexture, ring].filter((texture) => texture !== pixi.Texture.WHITE)

  const auroraSprites: Pixi.Sprite[] = [0, 1, 2].map((index) => {
    const sprite = new pixi.Sprite(glow)
    sprite.anchor.set(0.5)
    sprite.blendMode = blend
    sprite.alpha = light ? 0.035 + index * 0.012 : 0.1 + index * 0.035
    sprite.tint = [palette.brand1Hex, palette.brand2Hex, palette.aura[2]][index]
    auroraLayer.addChild(sprite)
    return sprite
  })

  const spotlight = new pixi.Sprite(glow)
  spotlight.anchor.set(0.5)
  spotlight.blendMode = blend
  spotlight.alpha = 0
  spotlight.tint = 0xffffff

  const particles: Particle[] = Array.from({ length: MAX_PARTICLES }, () => {
    const sprite = new pixi.Sprite(particleTexture)
    sprite.anchor.set(0.5)
    sprite.blendMode = blend
    sprite.visible = false
    particleLayer.addChild(sprite)
    return { sprite, vx: 0, vy: 0, life: 0, maxLife: 1, baseScale: 1 }
  })

  const waves: Wave[] = Array.from({ length: MAX_WAVES }, () => {
    const sprite = new pixi.Sprite(ring)
    sprite.anchor.set(0.5)
    sprite.blendMode = blend
    sprite.visible = false
    waveLayer.addChild(sprite)
    return { sprite, life: 0, maxLife: 1 }
  })

  const trails: Trail[] = Array.from({ length: MAX_TRAILS }, () => {
    const sprite = new pixi.Sprite(particleTexture)
    sprite.anchor.set(0.5)
    sprite.blendMode = blend
    sprite.visible = false
    trailLayer.addChild(sprite)
    return { sprite, life: 0 }
  })

  container.addChild(auroraLayer, spotlight, particleLayer, waveLayer, trailLayer)

  let width = 0
  let height = 0
  let elapsed = 0
  let targetX = 0
  let targetY = 0
  let targetAlpha = 0
  let particleCursor = 0
  let waveCursor = 0
  let trailCursor = 0
  let lastTrailX = 0
  let lastTrailY = 0

  function positionAurora(): void {
    const positions = [
      [0.2, 0.35],
      [0.72, 0.2],
      [0.55, 0.85]
    ]
    for (let index = 0; index < auroraSprites.length; index += 1) {
      const sprite = auroraSprites[index]
      const [x, y] = positions[index]
      sprite.position.set(width * x, height * y)
      const size = Math.max(width, height) * (0.85 + index * 0.18)
      sprite.width = size
      sprite.height = size
    }
  }

  function resize(nextWidth: number, nextHeight: number): void {
    width = nextWidth
    height = nextHeight
    positionAurora()
    spotlight.width = Math.min(width * 0.42, 360)
    spotlight.height = spotlight.width
    if (targetX === 0 && targetY === 0) {
      targetX = width / 2
      targetY = height / 2
    }
  }

  function spawnParticles(x: number, y: number, color: number, count: number, power: number): void {
    for (let index = 0; index < count; index += 1) {
      const particle = particles[particleCursor]
      particleCursor = (particleCursor + 1) % particles.length
      const angle = Math.random() * Math.PI * 2
      const speed = (40 + Math.random() * 90) * power
      particle.sprite.visible = true
      particle.sprite.position.set(x, y)
      particle.sprite.tint = color
      particle.vx = Math.cos(angle) * speed
      particle.vy = Math.sin(angle) * speed - 24 * power
      particle.maxLife = 360 + Math.random() * 520
      particle.life = particle.maxLife
      particle.baseScale = 0.1 + Math.random() * 0.16
      particle.sprite.scale.set(particle.baseScale)
      particle.sprite.alpha = 1
    }
  }

  function spawnWave(x: number, y: number, color: number): void {
    const wave = waves[waveCursor]
    waveCursor = (waveCursor + 1) % waves.length
    wave.sprite.visible = true
    wave.sprite.position.set(x, y)
    wave.sprite.tint = color
    wave.sprite.scale.set(0.12)
    wave.sprite.alpha = 0.9
    wave.maxLife = 360
    wave.life = wave.maxLife
  }

  function addTrail(x: number, y: number, color: number): void {
    if (Math.hypot(x - lastTrailX, y - lastTrailY) < 9) return
    lastTrailX = x
    lastTrailY = y
    const trail = trails[trailCursor]
    trailCursor = (trailCursor + 1) % trails.length
    trail.sprite.visible = true
    trail.sprite.position.set(x, y)
    trail.sprite.tint = color
    trail.sprite.scale.set(0.09)
    trail.sprite.alpha = 0.5
    trail.life = 340
  }

  function update(deltaMS: number): void {
    const dt = Math.min(deltaMS, 50)
    const seconds = dt / 1000
    elapsed += dt

    const ease = Math.min(1, seconds * 9)
    spotlight.x += (targetX - spotlight.x) * ease
    spotlight.y += (targetY - spotlight.y) * ease
    spotlight.alpha += (targetAlpha - spotlight.alpha) * Math.min(1, seconds * 12)

    for (let index = 0; index < auroraSprites.length; index += 1) {
      const sprite = auroraSprites[index]
      sprite.x += Math.sin(elapsed * 0.00012 + index * 2.1) * seconds * 5
      sprite.y += Math.cos(elapsed * 0.00009 + index * 1.7) * seconds * 4
      sprite.alpha = light
        ? 0.025 + (Math.sin(elapsed * 0.0004 + index) + 1) * 0.015
        : 0.08 + (Math.sin(elapsed * 0.0004 + index) + 1) * 0.035
    }

    for (const particle of particles) {
      if (!particle.sprite.visible) continue
      particle.life -= dt
      if (particle.life <= 0) {
        particle.sprite.visible = false
        continue
      }
      particle.sprite.x += particle.vx * seconds
      particle.sprite.y += particle.vy * seconds
      particle.vy += 46 * seconds
      const progress = particle.life / particle.maxLife
      particle.sprite.alpha = Math.min(1, progress * 1.5)
      particle.sprite.scale.set(particle.baseScale * (0.5 + progress * 0.8))
    }

    for (const wave of waves) {
      if (!wave.sprite.visible) continue
      wave.life -= dt
      if (wave.life <= 0) {
        wave.sprite.visible = false
        continue
      }
      const progress = 1 - wave.life / wave.maxLife
      wave.sprite.alpha = (1 - progress) * (light ? 0.55 : 0.85)
      wave.sprite.scale.set(0.12 + progress * 0.95)
    }

    for (const trail of trails) {
      if (!trail.sprite.visible) continue
      trail.life -= dt
      if (trail.life <= 0) {
        trail.sprite.visible = false
        continue
      }
      trail.sprite.alpha = (trail.life / 340) * (light ? 0.28 : 0.45)
      const scale = 0.05 + (trail.life / 340) * 0.08
      trail.sprite.scale.set(scale)
    }
  }

  function destroy(): void {
    container.destroy({ children: true })
    for (const texture of textures) texture.destroy(true)
  }

  return {
    container,
    resize,
    update,
    destroy,
    pointer(x, y, color) {
      targetX = x
      targetY = y
      targetAlpha = light ? 0.16 : 0.34
      spotlight.tint = color
      addTrail(x, y, color)
    },
    clearPointer() {
      targetAlpha = 0
    },
    select(x, y, color) {
      targetX = x
      targetY = y
      targetAlpha = light ? 0.26 : 0.55
      spawnParticles(x, y, color, 12, 1.2)
      spawnWave(x, y, color)
    }
  }
}
