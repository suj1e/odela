import { useEffect, useRef } from 'react'
import { useTheme } from 'next-themes'

const GLYPHS =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz{}[]()<>/\\|=+-*;:._'
const CELL_WIDTH = 8
const CELL_HEIGHT = 16
const FONT_SIZE = 10
const IDLE_TICK_MS = 520
const RIPPLE_MS = 1650

const DARK_COLORS = ['#4d82c4', '#5bb8ef', '#70c9ff', '#426b9f', '#9ad8ff']
const LIGHT_COLORS = ['#345f92', '#2563eb', '#4b7ca8', '#64748b', '#1d4ed8']

type Ripple = { x: number; y: number; startedAt: number }

function hash(x: number, y: number): number {
  let value = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

export function SessionEmptyBackdrop(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { resolvedTheme } = useTheme()

  useEffect(() => {
    const canvas = canvasRef.current
    const backdrop = canvas?.parentElement
    const host = backdrop?.parentElement
    if (!canvas || !backdrop || !host) return
    const context = canvas.getContext('2d')
    if (!context) return

    const dark = resolvedTheme === 'dark'
    const reducedMotion =
      document.documentElement.dataset.reduceMotion === 'true' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const palette = dark ? DARK_COLORS : LIGHT_COLORS
    const litColor = dark ? '#b8e8ff' : '#1e40af'
    const glyphs: number[] = []
    const colors: number[] = []
    const tones: number[] = []
    const ripples: Ripple[] = []
    let width = 1
    let height = 1
    let dpr = 1
    let columns = 0
    let rows = 0
    let tick = 0
    let frame = 0
    let idleTimer = 0

    const refreshGlyphs = (): void => {
      tick += 1
      for (let index = 0; index < glyphs.length; index += 1) {
        glyphs[index] = Math.floor(hash(index, tick) * GLYPHS.length)
      }
    }

    const resize = (): void => {
      const rect = backdrop.getBoundingClientRect()
      width = Math.max(1, Math.round(rect.width))
      height = Math.max(1, Math.round(rect.height))
      dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      const nextColumns = Math.ceil(width / CELL_WIDTH)
      const nextRows = Math.ceil(height / CELL_HEIGHT)
      if (nextColumns !== columns || nextRows !== rows) {
        columns = nextColumns
        rows = nextRows
        const cells = columns * rows
        glyphs.length = 0
        colors.length = 0
        tones.length = 0
        for (let index = 0; index < cells; index += 1) {
          glyphs.push(0)
          colors.push(Math.floor(hash(index, 11) * palette.length))
          tones.push(hash(index, 29))
        }
        refreshGlyphs()
      }
      draw(performance.now())
    }

    const draw = (now: number): void => {
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, width, height)
      context.font = `${FONT_SIZE}px ui-monospace, "Geist Mono", Menlo, Consolas, monospace`
      context.textAlign = 'left'
      context.textBaseline = 'top'
      const activeRipples = ripples.filter((ripple) => now - ripple.startedAt < RIPPLE_MS)
      ripples.length = 0
      ripples.push(...activeRipples)
      for (let row = 0; row < rows; row += 1) {
        const y = row * CELL_HEIGHT + 2
        for (let column = 0; column < columns; column += 1) {
          const index = row * columns + column
          const x = column * CELL_WIDTH
          const nx = Math.abs((column + 0.5) / Math.max(1, columns) - 0.5) * 2
          const ny = Math.abs((row + 0.5) / Math.max(1, rows) - 0.5) * 2
          const center = Math.min(1, Math.hypot(nx * 0.74, ny * 0.60))
          const calm = 0.22 + 0.78 * smoothstep(0.12, 0.63, center)
          const edge =
            smoothstep(0, 0.055, (column + 0.5) / Math.max(1, columns)) *
            smoothstep(1, 0.945, (column + 0.5) / Math.max(1, columns)) *
            smoothstep(0, 0.09, (row + 0.5) / Math.max(1, rows)) *
            smoothstep(1, 0.91, (row + 0.5) / Math.max(1, rows))
          let lift = 0
          let lit = 0
          for (const ripple of activeRipples) {
            const age = (now - ripple.startedAt) / 1000
            const distance = Math.hypot(x - ripple.x, y - ripple.y)
            const radius = age * 470
            const band = Math.exp(-Math.pow((distance - radius) / 42, 2)) * Math.exp(-age * 1.55)
            lift += Math.sin((distance - radius) / 19) * band * 6.5
            lit += band
          }
          const alpha = ((dark ? 0.09 : 0.11) + tones[index] * (dark ? 0.27 : 0.21) + lit * 0.68) * calm * edge
          if (alpha < 0.004) continue
          context.globalAlpha = Math.min(0.92, alpha)
          context.fillStyle = lit > 0.16 ? litColor : palette[colors[index] % palette.length]
          context.fillText(GLYPHS[glyphs[index] % GLYPHS.length], x, y + lift)
        }
      }
      context.globalAlpha = 1
    }

    const animate = (now: number): void => {
      frame = 0
      draw(now)
      if (ripples.length > 0) {
        frame = requestAnimationFrame(animate)
      } else if (!reducedMotion) {
        scheduleIdle()
      }
    }

    const scheduleIdle = (): void => {
      if (reducedMotion || idleTimer) return
      idleTimer = window.setTimeout(() => {
        idleTimer = 0
        refreshGlyphs()
        draw(performance.now())
        scheduleIdle()
      }, IDLE_TICK_MS)
    }

    const pulse = (event: PointerEvent): void => {
      if (reducedMotion) return
      const target = event.target
      if (target instanceof Element && target.closest('button,a,input,textarea,select,[contenteditable="true"]')) {
        return
      }
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return
      ripples.push({ x, y, startedAt: performance.now() })
      if (ripples.length > 4) ripples.shift()
      if (idleTimer) {
        clearTimeout(idleTimer)
        idleTimer = 0
      }
      if (!frame) frame = requestAnimationFrame(animate)
    }

    const observer = new ResizeObserver(resize)
    observer.observe(backdrop)
    host.addEventListener('pointerdown', pulse, true)
    resize()
    if (reducedMotion) draw(0)
    else scheduleIdle()

    return () => {
      observer.disconnect()
      host.removeEventListener('pointerdown', pulse, true)
      if (frame) cancelAnimationFrame(frame)
      clearTimeout(idleTimer)
    }
  }, [resolvedTheme])

  return (
    <div className="session-empty-backdrop" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  )
}
