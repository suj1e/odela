import { useEffect, useRef } from 'react'
import { useTheme } from 'next-themes'

const GLYPHS =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz{}[]()<>/\\|=+-*;:._'
const CELL_WIDTH = 7
const CELL_HEIGHT = 15
const FONT_SIZE = 10
const IDLE_TICK_MS = 520
const WAVE_STEP = 1 / 120
const WAVE_STEP_MS = WAVE_STEP * 1000
const WAVE_DURATION_MS = 2400
const WAVE_SPEED = 4800
const WAVE_DAMPING = 2.4

const DARK_COLORS = ['#4d82c4', '#5bb8ef', '#70c9ff', '#426b9f', '#9ad8ff']
const LIGHT_COLORS = ['#345f92', '#2563eb', '#4b7ca8', '#64748b', '#1d4ed8']

function hash(x: number, y: number): number {
  let value = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function valueNoise(x: number, y: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const top = hash(x0, y0) + (hash(x0 + 1, y0) - hash(x0, y0)) * sx
  const bottom = hash(x0, y0 + 1) + (hash(x0 + 1, y0 + 1) - hash(x0, y0 + 1)) * sx
  return top + (bottom - top) * sy
}

function fractalNoise(x: number, y: number): number {
  return (
    valueNoise(x, y) * 4 +
    valueNoise(x * 2.1 + 7, y * 2.1 + 3) * 2 +
    valueNoise(x * 4.3 + 13, y * 4.3 + 11)
  ) / 7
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
    let width = 1
    let height = 1
    let dpr = 1
    let columns = 0
    let rows = 0
    let cells = 0
    let tick = 0
    let clock = 0
    let activeUntil = 0
    let lastSimulatedAt = 0
    let frame = 0
    let idleTimer = 0
    let glyphs = new Uint8Array(0)
    let colors = new Uint8Array(0)
    let tones = new Float32Array(0)
    let phases = new Float32Array(0)
    let clouds = new Float32Array(0)
    let waveHeight = new Float32Array(0)
    let waveVelocity = new Float32Array(0)
    let waveGlow = new Float32Array(0)

    const refreshGlyphs = (): void => {
      tick += 1
      for (let index = 0; index < cells; index += 1) {
        glyphs[index] = Math.floor(hash(index, tick) * GLYPHS.length)
      }
    }

    const buildGrid = (nextColumns: number, nextRows: number): void => {
      columns = nextColumns
      rows = nextRows
      cells = columns * rows
      glyphs = new Uint8Array(cells)
      colors = new Uint8Array(cells)
      tones = new Float32Array(cells)
      phases = new Float32Array(cells)
      clouds = new Float32Array(cells)
      waveHeight = new Float32Array(cells)
      waveVelocity = new Float32Array(cells)
      waveGlow = new Float32Array(cells)
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const index = row * columns + column
          const x = column * CELL_WIDTH + CELL_WIDTH / 2
          const y = row * CELL_HEIGHT + CELL_HEIGHT / 2
          const cloud = fractalNoise(x / 100, y / 100) + (hash(column, 73) - 0.5) * 0.08
          colors[index] = Math.floor(hash(index, 11) * palette.length)
          tones[index] = hash(index, 29)
          phases[index] = hash(index, 41) * Math.PI * 2
          clouds[index] = 0.22 + 0.78 * smoothstep(0.48, 0.70, cloud)
        }
      }
      refreshGlyphs()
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
      if (nextColumns !== columns || nextRows !== rows) buildGrid(nextColumns, nextRows)
      draw(performance.now())
    }

    const injectWave = (x: number, y: number, now: number): void => {
      if (reducedMotion || columns <= 0 || rows <= 0) return
      const centerColumn = Math.max(0, Math.min(columns - 1, Math.floor(x / CELL_WIDTH)))
      const centerRow = Math.max(0, Math.min(rows - 1, Math.floor(y / CELL_HEIGHT)))
      for (let row = centerRow - 4; row <= centerRow + 4; row += 1) {
        if (row < 0 || row >= rows) continue
        for (let column = centerColumn - 4; column <= centerColumn + 4; column += 1) {
          if (column < 0 || column >= columns) continue
          const distance = (column - centerColumn) ** 2 + (row - centerRow) ** 2
          const force = Math.exp(-distance / 5.5)
          const index = row * columns + column
          waveVelocity[index] += 0.32 * force
          waveHeight[index] += 0.035 * force
        }
      }
      activeUntil = now + WAVE_DURATION_MS
      if (idleTimer) {
        clearTimeout(idleTimer)
        idleTimer = 0
      }
      if (!lastSimulatedAt) lastSimulatedAt = now - WAVE_STEP_MS
      if (!frame) frame = requestAnimationFrame(animate)
    }

    const simulate = (now: number): void => {
      if (!lastSimulatedAt) {
        lastSimulatedAt = now
        return
      }
      const elapsed = Math.min(50, now - lastSimulatedAt)
      lastSimulatedAt = now
      const steps = Math.min(6, Math.floor(elapsed / WAVE_STEP_MS))
      if (steps === 0) return
      for (let step = 0; step < steps; step += 1) {
        for (let row = 0; row < rows; row += 1) {
          for (let column = 0; column < columns; column += 1) {
            const index = row * columns + column
            const left = column > 0 ? waveHeight[index - 1] : waveHeight[index]
            const right = column < columns - 1 ? waveHeight[index + 1] : waveHeight[index]
            const above = row > 0 ? waveHeight[index - columns] : waveHeight[index]
            const below = row < rows - 1 ? waveHeight[index + columns] : waveHeight[index]
            const laplacian = left + right + above + below - waveHeight[index] * 4
            waveVelocity[index] += (laplacian * WAVE_SPEED - waveVelocity[index] * WAVE_DAMPING) * WAVE_STEP
            waveHeight[index] = (waveHeight[index] + waveVelocity[index] * WAVE_STEP) * 0.999
          }
        }
        for (let index = 0; index < cells; index += 1) {
          const magnitude = Math.abs(waveHeight[index])
          if (magnitude * 1.5 > waveGlow[index]) waveGlow[index] = magnitude * 1.5
          else waveGlow[index] *= 0.965
        }
      }
      clock += elapsed / 1000
    }

    const draw = (now: number): void => {
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, width, height)
      context.font = `${FONT_SIZE}px ui-monospace, "Geist Mono", Menlo, Consolas, monospace`
      context.textAlign = 'left'
      context.textBaseline = 'top'
      const breathWave = Math.sin((clock * Math.PI * 2) / 10.5)
      for (let row = 0; row < rows; row += 1) {
        const y = row * CELL_HEIGHT + 2
        for (let column = 0; column < columns; column += 1) {
          const index = row * columns + column
          const nx = Math.abs((column + 0.5) / Math.max(1, columns) - 0.5) * 2
          const ny = Math.abs((row + 0.5) / Math.max(1, rows) - 0.5) * 2
          const center = Math.min(1, Math.hypot(nx * 0.74, ny * 0.60))
          const calm = 0.22 + 0.78 * smoothstep(0.12, 0.63, center)
          const edge =
            smoothstep(0, 0.055, (column + 0.5) / Math.max(1, columns)) *
            (1 - smoothstep(0.945, 1, (column + 0.5) / Math.max(1, columns))) *
            smoothstep(0, 0.09, (row + 0.5) / Math.max(1, rows)) *
            (1 - smoothstep(0.91, 1, (row + 0.5) / Math.max(1, rows)))
          const breath = 1 - 0.09 * (1 + breathWave * Math.sin(phases[index] + now * 0.0004))
          const glow = Math.min(1, Math.max(waveGlow[index], Math.abs(waveHeight[index]) * 1.5) * 5.5)
          const base = (dark ? 0.09 : 0.11) + tones[index] * (dark ? 0.27 : 0.21)
          const alpha = (base + glow * 0.95) * clouds[index] * breath * calm * edge
          if (alpha < 0.004) continue
          context.globalAlpha = Math.min(0.94, alpha)
          context.fillStyle = glow > 0.12 ? litColor : palette[colors[index] % palette.length]
          context.fillText(GLYPHS[glyphs[index] % GLYPHS.length], column * CELL_WIDTH, y)
        }
      }
      context.globalAlpha = 1
    }

    const animate = (now: number): void => {
      frame = 0
      simulate(now)
      draw(now)
      const active = now < activeUntil || waveGlow.some((value) => value > 0.004)
      if (active) {
        frame = requestAnimationFrame(animate)
      } else {
        waveHeight.fill(0)
        waveVelocity.fill(0)
        waveGlow.fill(0)
        lastSimulatedAt = 0
        scheduleIdle()
      }
    }

    const scheduleIdle = (): void => {
      if (reducedMotion || idleTimer) return
      idleTimer = window.setTimeout(() => {
        idleTimer = 0
        refreshGlyphs()
        clock += IDLE_TICK_MS / 1000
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
      injectWave(x, y, performance.now())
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
