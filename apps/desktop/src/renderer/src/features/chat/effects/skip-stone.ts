import type * as Pixi from 'pixi.js'
import { createSkipPlan, type SkipContact } from './skip-plan'

export interface SkipStoneLayer {
  container: Pixi.Container
  resize: (width: number, height: number) => void
  throwStone: (x: number, y: number) => void
  update: (deltaMS: number) => boolean
  destroy: () => void
}

export interface SkipStoneOptions {
  dark: boolean
  random?: () => number
  onImpact: (x: number, y: number, strength: number, final: boolean) => void
}

const MAX_STONES = 2
const SINK_MS = 380
const TRAIL_COUNT = 4
const RING_BASE = 22
const GRAVITY = 280

type Droplet = {
  graphic: Pixi.Graphics
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
}

type Ring = {
  graphic: Pixi.Graphics
  age: number
  delay: number
  duration: number
  endX: number
  endY: number
  alpha: number
}

type Splash = {
  group: Pixi.Container
  spikes: Pixi.Graphics | null
  droplets: Droplet[]
  rings: Ring[]
  age: number
}

type Stone = {
  contacts: SkipContact[]
  elapsed: number
  next: number
  graphic: Pixi.Graphics
  trail: Pixi.Graphics[]
  history: Array<{ x: number; y: number }>
}

export function createSkipStoneLayer(
  pixi: typeof Pixi,
  options: SkipStoneOptions
): SkipStoneLayer {
  const random = options.random ?? Math.random
  const dark = options.dark
  const coreColor = dark ? 0xf4ffff : 0x0f2f5e
  const glowColor = dark ? 0x6fdcff : 0x2563eb
  const splashColor = dark ? 0xc8f4ff : 0x1d4ed8
  const ringColor = dark ? 0x8fecff : 0x3b82f6
  const blendMode = dark ? 'add' : 'normal'
  const container = new pixi.Container()
  const splashLayer = new pixi.Container()
  const trailLayer = new pixi.Container()
  const stoneLayer = new pixi.Container()
  container.addChild(splashLayer, trailLayer, stoneLayer)

  const stones: Stone[] = []
  const splashes: Splash[] = []
  let width = 0
  let height = 0

  function createSplash(contact: SkipContact): void {
    const group = new pixi.Container()
    group.position.set(contact.x, contact.y)
    splashLayer.addChild(group)

    const spikes = new pixi.Graphics()
    const spikeCount = contact.final ? 9 : 5
    for (let index = 0; index < spikeCount; index += 1) {
      const angle = -Math.PI / 2 + (index - (spikeCount - 1) / 2) * 0.24
      const length = (contact.final ? 14 : 9) * contact.strength + random() * 8
      spikes
        .moveTo(0, 0)
        .lineTo(Math.cos(angle) * length, Math.sin(angle) * length)
        .stroke({ width: 1.7, color: splashColor, alpha: 0.9 })
    }
    spikes.blendMode = blendMode
    group.addChild(spikes)

    const rings: Ring[] = []
    const ringCount = contact.final ? 2 : 1
    for (let index = 0; index < ringCount; index += 1) {
      const graphic = new pixi.Graphics()
      graphic
        .circle(0, 0, RING_BASE)
        .stroke({ width: 1.5, color: ringColor, alpha: 1 })
      graphic.blendMode = blendMode
      graphic.visible = false
      group.addChild(graphic)
      rings.push({
        graphic,
        age: 0,
        delay: index * 0.1,
        duration: contact.final ? 0.48 : 0.38,
        endX: contact.final ? 2.9 : 2.1,
        endY: contact.final ? 0.82 : 0.58,
        alpha: contact.final ? 0.82 : 0.7
      })
    }

    const droplets: Droplet[] = []
    const dropletCount = (contact.final ? 12 : 6) + Math.floor(random() * 4)
    for (let index = 0; index < dropletCount; index += 1) {
      const size = 1.4 + random() * 2.1
      const graphic = new pixi.Graphics()
      graphic
        .circle(0, 0, size)
        .fill({ color: index % 3 === 0 ? coreColor : splashColor, alpha: 0.95 })
      graphic.blendMode = blendMode
      group.addChild(graphic)
      const angle = -Math.PI / 2 + (random() - 0.5) * (contact.final ? 1.9 : 1.5)
      const speed = (contact.final ? 100 : 62) + random() * (contact.final ? 150 : 110)
      droplets.push({
        graphic,
        x: (random() - 0.5) * 7,
        y: -random() * 3,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: 0.38 + random() * (contact.final ? 0.44 : 0.3)
      })
    }

    splashes.push({ group, spikes, droplets, rings, age: 0 })
  }

  function createStone(x: number, y: number): Stone {
    const graphic = new pixi.Graphics()
    graphic.circle(0, 0, 2.8).fill({ color: coreColor, alpha: 1 })
    graphic.circle(0, 0, 10).fill({ color: glowColor, alpha: 0.24 })
    graphic.circle(0, 0, 20).fill({ color: glowColor, alpha: 0.08 })
    graphic.blendMode = blendMode
    graphic.position.set(x, y)
    stoneLayer.addChild(graphic)

    const trail: Pixi.Graphics[] = []
    for (let index = 0; index < TRAIL_COUNT; index += 1) {
      const dot = new pixi.Graphics()
      dot.circle(0, 0, 1.8).fill({ color: coreColor, alpha: 0.5 })
      dot.blendMode = blendMode
      dot.visible = false
      trailLayer.addChild(dot)
      trail.push(dot)
    }

    return { contacts: [], elapsed: 0, next: 1, graphic, trail, history: [] }
  }

  function destroyStone(stone: Stone): void {
    stone.graphic.destroy()
    for (const dot of stone.trail) dot.destroy()
  }

  function destroySplash(splash: Splash): void {
    splash.group.destroy({ children: true })
  }

  function updateSplash(splash: Splash, dt: number): boolean {
    const seconds = dt / 1000
    splash.age += seconds
    let alive = false
    for (const ring of splash.rings) {
      ring.age += seconds
      const progress = (ring.age - ring.delay) / ring.duration
      if (progress < 0) {
        alive = true
        continue
      }
      if (progress >= 1) {
        ring.graphic.visible = false
        continue
      }
      alive = true
      ring.graphic.visible = true
      ring.graphic.scale.set(
        0.32 + progress * ring.endX,
        0.12 + progress * ring.endY
      )
      ring.graphic.alpha = (1 - progress) * ring.alpha
    }
    for (const drop of splash.droplets) {
      drop.age += seconds
      if (drop.age >= drop.life) {
        drop.graphic.visible = false
        continue
      }
      alive = true
      drop.vy += GRAVITY * seconds
      drop.x += drop.vx * seconds
      drop.y += drop.vy * seconds
      drop.graphic.visible = true
      drop.graphic.position.set(drop.x, drop.y)
      const progress = drop.age / drop.life
      drop.graphic.alpha = (1 - progress) * 0.9
      drop.graphic.scale.set(1 + progress * 0.5)
    }
    if (splash.spikes) {
      const progress = Math.min(1, splash.age / 0.34)
      splash.spikes.alpha = (1 - progress) * 0.72
    }
    return alive
  }

  function throwStone(x: number, y: number): void {
    if (width <= 0 || height <= 0) return
    const plan = createSkipPlan(width, height, x, y, random)
    const first = plan.contacts[0]
    const stone = createStone(first.x, first.y)
    stone.contacts = plan.contacts
    stones.push(stone)
    createSplash(first)
    options.onImpact(first.x, first.y, first.strength, false)
    if (stones.length > MAX_STONES) {
      destroyStone(stones.shift()!)
    }
  }

  function updateStone(stone: Stone, dt: number): boolean {
    stone.elapsed += dt / 1000
    const contacts = stone.contacts
    while (stone.next < contacts.length && stone.elapsed >= contacts[stone.next].at) {
      const contact = contacts[stone.next]
      createSplash(contact)
      options.onImpact(contact.x, contact.y, contact.strength, contact.final)
      stone.next += 1
    }

    const previous = contacts[Math.max(0, stone.next - 1)]
    const next = contacts[stone.next]
    if (next) {
      const progress = Math.min(
        1,
        Math.max(0, (stone.elapsed - previous.at) / (next.at - previous.at))
      )
      const x = previous.x + (next.x - previous.x) * progress
      const y =
        previous.y +
        (next.y - previous.y) * progress -
        Math.sin(Math.PI * progress) * next.height
      stone.graphic.position.set(x, y)
      stone.graphic.scale.set(1 + Math.sin(Math.PI * progress) * 0.16)
      stone.graphic.alpha = 1
      stone.history.unshift({ x, y })
    } else {
      const last = contacts[contacts.length - 1]
      const since = stone.elapsed - last.at
      if (since >= SINK_MS / 1000) return false
      const progress = since / (SINK_MS / 1000)
      stone.graphic.position.set(last.x, last.y + progress * 5)
      stone.graphic.alpha = 1 - progress
      stone.history.unshift({ x: last.x, y: last.y })
    }
    if (stone.history.length > TRAIL_COUNT * 3) stone.history.pop()
    for (let index = 0; index < stone.trail.length; index += 1) {
      const point = stone.history[(index + 1) * 2]
      const dot = stone.trail[index]
      if (!point) {
        dot.visible = false
        continue
      }
      dot.visible = true
      dot.position.set(point.x, point.y)
      dot.alpha = 0.34 * (1 - index / stone.trail.length) * stone.graphic.alpha
    }
    return true
  }

  return {
    container,
    resize(nextWidth, nextHeight) {
      width = Math.max(1, Math.round(nextWidth))
      height = Math.max(1, Math.round(nextHeight))
    },
    throwStone,
    update(deltaMS) {
      const dt = Math.min(50, deltaMS)
      let active = false
      for (let index = stones.length - 1; index >= 0; index -= 1) {
        const stone = stones[index]
        if (!updateStone(stone, dt)) {
          destroyStone(stone)
          stones.splice(index, 1)
        } else {
          active = true
        }
      }
      for (let index = splashes.length - 1; index >= 0; index -= 1) {
        const splash = splashes[index]
        if (!updateSplash(splash, dt)) {
          destroySplash(splash)
          splashes.splice(index, 1)
        } else {
          active = true
        }
      }
      return active
    },
    destroy() {
      stones.length = 0
      splashes.length = 0
      container.destroy({ children: true })
    }
  }
}
