import { useEffect, useRef } from 'react'

interface Dust {
  kind: 'dust'
  x: number
  y: number
  vx: number
  vy: number
  life: number
  ttl: number
  size: number
  alpha: number
}

interface Spark {
  kind: 'spark'
  x: number
  y: number
  px: number
  py: number
  vx: number
  vy: number
  life: number
  ttl: number
  alpha: number
}

type Particle = Dust | Spark

interface Ring {
  x: number
  y: number
  radius: number
  life: number
  ttl: number
}

function particleSprite(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 32
  const context = canvas.getContext('2d')
  if (context) {
    const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16)
    gradient.addColorStop(0, 'rgba(255,255,255,.95)')
    gradient.addColorStop(.18, 'rgba(255,255,255,.78)')
    gradient.addColorStop(.48, 'rgba(215,225,255,.24)')
    gradient.addColorStop(1, 'rgba(175,190,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 32, 32)
  }
  return canvas
}

/**
 * Decorative particle trail for the effort slider. The Radix slider remains the
 * only source of value and keyboard behavior; this layer only reads its state.
 */
export function EffortSliderFx({
  fraction,
  dragging,
  atMax
}: {
  fraction: number
  dragging: boolean
  atMax: boolean
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const state = useRef({ fraction, dragging, atMax, wasMax: false, emitAt: 0, lastFraction: fraction })
  state.current.fraction = fraction
  state.current.dragging = dragging
  state.current.atMax = atMax

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let width = 0
    let height = 0
    let frame = 0
    let last = performance.now()
    const particles: Particle[] = []
    const rings: Ring[] = []
    const sprite = particleSprite()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    const resize = (): void => {
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    function pushDust(x: number, y: number, count: number): void {
      for (let index = 0; index < count; index += 1) {
        const size = .55 + Math.random() * 1.45
        particles.push({
          kind: 'dust',
          x: x + (Math.random() - .5) * 7,
          y: y + (Math.random() - .5) * 9,
          vx: -8 - Math.random() * 20,
          vy: (Math.random() - .5) * 12,
          life: 520 + Math.random() * 620,
          ttl: 520 + Math.random() * 620,
          size,
          alpha: .22 + Math.random() * .48
        })
      }
      if (particles.length > 190) particles.splice(0, particles.length - 190)
    }

    function pushTrail(fromX: number, toX: number, y: number): void {
      const distance = Math.abs(toX - fromX)
      const count = Math.min(22, 4 + Math.round(distance / 3))
      for (let index = 0; index < count; index += 1) {
        const position = Math.random()
        const size = .45 + Math.random() * 1.2
        particles.push({
          kind: 'dust',
          x: fromX + (toX - fromX) * position + (Math.random() - .5) * 4,
          y: y + (Math.random() - .5) * 7,
          vx: -14 - Math.random() * 24,
          vy: (Math.random() - .5) * 10,
          life: 380 + Math.random() * 480,
          ttl: 380 + Math.random() * 480,
          size,
          alpha: .18 + Math.random() * .38
        })
      }
    }

    function burst(x: number, y: number): void {
      for (let index = 0; index < 64; index += 1) {
        const angle = Math.random() * Math.PI * 2
        const speed = 26 + Math.random() * 88
        particles.push({
          kind: 'spark',
          x,
          y,
          px: x,
          py: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 340 + Math.random() * 460,
          ttl: 340 + Math.random() * 460,
          alpha: .35 + Math.random() * .55
        })
      }
      rings.push({ x, y, radius: 5, life: 420, ttl: 420 })
    }

    const tick = (now: number): void => {
      const delta = Math.min(34, now - last)
      last = now
      const current = state.current
      const centerX = 14 + Math.max(0, width - 28) * current.fraction
      const centerY = height / 2

      if (current.dragging) {
        current.emitAt += delta
        if (current.emitAt >= 24) {
          current.emitAt = 0
          pushDust(centerX, centerY, current.atMax ? 2 : 1)
        }
        if (current.fraction !== current.lastFraction) {
          const previousX = 14 + Math.max(0, width - 28) * current.lastFraction
          pushTrail(previousX, centerX, centerY)
          current.lastFraction = current.fraction
        }
        if (current.atMax && !current.wasMax) burst(centerX, centerY)
        current.wasMax = current.atMax
      } else {
        current.wasMax = false
        current.emitAt = 0
        current.lastFraction = current.fraction
      }

      context.clearRect(0, 0, width, height)
      context.save()
      context.globalCompositeOperation = 'lighter'
      if (current.dragging) {
        context.globalAlpha = current.atMax ? .22 : .16
        context.drawImage(sprite, centerX - 34, centerY - 34, 68, 68)
      }
      for (let index = particles.length - 1; index >= 0; index -= 1) {
        const particle = particles[index]
        particle.life -= delta
        if (particle.life <= 0) {
          particles.splice(index, 1)
          continue
        }
        const progress = 1 - particle.life / particle.ttl
        if (particle.kind === 'dust') {
          particle.x += particle.vx * (delta / 1000)
          particle.y += particle.vy * (delta / 1000)
          particle.vy += 4 * (delta / 1000)
          const size = particle.size * (1 + progress * 1.8)
          context.globalAlpha = particle.alpha * Math.sin(progress * Math.PI)
          context.drawImage(sprite, particle.x - size * 2, particle.y - size * 2, size * 4, size * 4)
        } else {
          particle.px = particle.x
          particle.py = particle.y
          particle.x += particle.vx * (delta / 1000)
          particle.y += particle.vy * (delta / 1000)
          particle.vy += 18 * (delta / 1000)
          context.globalAlpha = particle.alpha * (1 - progress)
          context.strokeStyle = 'rgba(255,255,255,.9)'
          context.lineWidth = .7
          context.beginPath()
          context.moveTo(particle.px, particle.py)
          context.lineTo(particle.x, particle.y)
          context.stroke()
          context.globalAlpha = particle.alpha * (1 - progress) * .55
          context.drawImage(sprite, particle.x - 2.2, particle.y - 2.2, 4.4, 4.4)
        }
      }
      for (let index = rings.length - 1; index >= 0; index -= 1) {
        const ring = rings[index]
        ring.life -= delta
        if (ring.life <= 0) {
          rings.splice(index, 1)
          continue
        }
        const progress = 1 - ring.life / ring.ttl
        ring.radius += delta * .12
        context.globalAlpha = (1 - progress) * .28
        context.strokeStyle = 'rgba(255,255,255,.9)'
        context.lineWidth = 1
        context.beginPath()
        context.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2)
        context.stroke()
      }
      context.restore()
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      particles.length = 0
      rings.length = 0
    }
  }, [])

  return <canvas ref={canvasRef} className="model-picker-slider-fx" aria-hidden="true" />
}
