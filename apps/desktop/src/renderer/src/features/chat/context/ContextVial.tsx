import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { formatCompactNumber } from '@/lib/format'
import { HALF_H, RADIUS, createProgram } from './context-vial-shader'

export interface ContextVialHandle {
  pulse: (strength?: number) => void
}

const WAVE_NODES = 24
const MAX_BUBBLES = 8
const FIXED_DT = 1 / 120
const MAX_FRAME_DT = 0.05
const MAX_SUBSTEPS = 8

function drawFallback(canvas: HTMLCanvasElement, fill: number, dark: boolean): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const width = canvas.width
  const height = canvas.height
  ctx.clearRect(0, 0, width, height)
  const x = width * 0.5
  const top = height * 0.07
  const bottom = height * 0.93
  const tubeWidth = width * 0.44
  const level = bottom - (bottom - top) * Math.max(0.02, Math.min(1, fill))
  const glass = dark ? '#9bcaf2' : '#315c86'
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x - tubeWidth / 2, top, tubeWidth, bottom - top, tubeWidth / 2)
  ctx.strokeStyle = glass
  ctx.globalAlpha = 0.7
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.clip()
  const gradient = ctx.createLinearGradient(0, level, 0, bottom)
  gradient.addColorStop(0, dark ? '#5bc8ff' : '#2f9be0')
  gradient.addColorStop(1, dark ? '#123a8c' : '#164c99')
  ctx.globalAlpha = 0.9
  ctx.fillStyle = gradient
  ctx.fillRect(x - tubeWidth / 2, level, tubeWidth, bottom - level)
  ctx.restore()
}

type Bubble = {
  x: number
  y: number
  r: number
  vy: number
  phase: number
  alpha: number
  aspect: number
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value))

export const ContextVial = forwardRef<ContextVialHandle, {
  percent: number
  limit: number
  dark: boolean
  reducedMotion: boolean
}>(function ContextVial({ percent, limit, dark, reducedMotion }, ref): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stateRef = useRef({ percent, dark, reducedMotion })
  const pulseRef = useRef<(strength?: number) => void>(() => {})
  const [unsupported, setUnsupported] = useState(false)
  const [webglLost, setWebglLost] = useState(false)

  useEffect(() => {
    stateRef.current = { percent, dark, reducedMotion }
  }, [percent, dark, reducedMotion])

  useImperativeHandle(ref, () => ({
    pulse(strength = 1) {
      pulseRef.current(strength)
    }
  }), [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false
    })
    if (!gl) {
      setUnsupported(true)
      return
    }
    const program = createProgram(gl)
    if (!program) {
      setUnsupported(true)
      return
    }

    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'a_pos')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
    gl.useProgram(program)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)

    const uniform = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name)
    const uRes = uniform('u_res')
    const uTime = uniform('u_time')
    const uFill = uniform('u_fill')
    const uDark = uniform('u_dark')
    const uCritical = uniform('u_critical')
    const uTilt = uniform('u_tilt')
    const uPointer = uniform('u_pointer')
    const uHover = uniform('u_hover')
    const uWave = uniform('u_wave[0]')
    const uBubbles = uniform('u_bubbles[0]')
    const uBubbleShape = uniform('u_bub_shape[0]')

    const wave = new Float32Array(WAVE_NODES)
    const velocity = new Float32Array(WAVE_NODES)
    const bubbleData = new Float32Array(MAX_BUBBLES * 4)
    const bubbleShape = new Float32Array(MAX_BUBBLES * 2)
    const bubbles: Bubble[] = []
    let fill = clamp(stateRef.current.percent / 100, 0.012, 0.988)
    let tilt = 0
    let tiltVelocity = 0
    let pointerNx = 0
    let pointerPx = 0
    let lastPointerX = 0
    let hovering = false
    let simTime = 0
    let accumulator = 0
    let nextBubbleAt = 0.28
    let lastTime = 0
    let frame = 0
    let running = true

    const resize = (): void => {
      const dpr = 2
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr))
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
        gl.viewport(0, 0, width, height)
      }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    const onLost = (event: Event): void => {
      event.preventDefault()
      setWebglLost(true)
      running = false
      cancelAnimationFrame(frame)
    }
    canvas.addEventListener('webglcontextlost', onLost)

    const inject = (at: number, strength: number): void => {
      if (stateRef.current.reducedMotion) return
      const center = Math.round(((at + 1) * 0.5) * (WAVE_NODES - 1))
      for (let offset = -3; offset <= 3; offset += 1) {
        const index = center + offset
        if (index < 0 || index >= WAVE_NODES) continue
        velocity[index] = clamp(velocity[index] + strength * (1 - Math.abs(offset) / 4) * 0.16, -0.55, 0.55)
      }
    }
    const spawnBubble = (at = (Math.random() - 0.5) * 0.8, strength = 1): void => {
      if (bubbles.length >= MAX_BUBBLES) bubbles.shift()
      bubbles.push({
        x: clamp(at * RADIUS, -RADIUS * 0.66, RADIUS * 0.66),
        y: -HALF_H + 0.018 + Math.random() * 0.012,
        r: 0.0050 + Math.random() * 0.0080,
        vy: (0.032 + Math.random() * 0.038) * strength,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.62 + Math.random() * 0.30,
        aspect: 1
      })
    }
    const surfaceY = (): number => -HALF_H + fill * HALF_H * 2

    const fromPointer = (event: PointerEvent): { nx: number; px: number; ny: number } | null => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return null
      return {
        nx: ((event.clientX - rect.left) / rect.width) * 2 - 1,
        px: (event.clientX - rect.left - rect.width / 2) / rect.height,
        ny: ((event.clientY - rect.top) / rect.height) * 2 - 1
      }
    }
    const onPointerEnter = (event: PointerEvent): void => {
      const point = fromPointer(event)
      if (!point) return
      hovering = true
      pointerNx = point.nx
      pointerPx = point.px
      lastPointerX = event.clientX
      inject(point.nx, 0.65)
    }
    const onPointerMove = (event: PointerEvent): void => {
      const point = fromPointer(event)
      if (!point) return
      hovering = true
      pointerNx = point.nx
      pointerPx = point.px
      const dx = event.clientX - lastPointerX
      lastPointerX = event.clientX
      inject(point.nx, 0.10 + Math.min(0.65, Math.abs(dx) * 0.018))
    }
    const onPointerDown = (event: PointerEvent): void => {
      const point = fromPointer(event)
      if (!point) return
      hovering = true
      pointerNx = point.nx
      pointerPx = point.px
      inject(point.nx, 1.45)
      tiltVelocity += point.nx * 1.1
      spawnBubble(point.nx, 1.35)
      spawnBubble(point.nx * 0.7, 1.2)
    }
    const onPointerLeave = (): void => {
      hovering = false
      pointerNx = 0
      pointerPx = 0
    }
    canvas.addEventListener('pointerenter', onPointerEnter)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointerleave', onPointerLeave)

    pulseRef.current = (strength = 1) => inject(pointerNx, strength)

    const simulate = (dt: number): void => {
      const current = stateRef.current
      const targetFill = clamp(current.percent / 100, 0.012, 0.988)
      fill += (targetFill - fill) * Math.min(1, dt * 6.0)
      simTime += dt

      const ambient = Math.sin(simTime * 0.72) * 0.026 + Math.sin(simTime * 1.23 + 1.4) * 0.010
      const desiredTilt = hovering ? pointerNx * 0.17 : ambient
      const tiltAcceleration = (desiredTilt - tilt) * 34 - tiltVelocity * 8.4
      tiltVelocity += tiltAcceleration * dt
      tilt = clamp(tilt + tiltVelocity * dt, -0.26, 0.26)

      for (let index = 0; index < WAVE_NODES; index += 1) {
        const left = wave[Math.max(0, index - 1)]
        const right = wave[Math.min(WAVE_NODES - 1, index + 1)]
        const acceleration = (left + right - wave[index] * 2) * 68 - velocity[index] * 5.2 - wave[index] * 8
        velocity[index] = clamp(velocity[index] + acceleration * dt, -0.4, 0.4)
        wave[index] = clamp(wave[index] + velocity[index] * dt, -0.016, 0.016)
      }
      const mean = wave.reduce((sum, value) => sum + value, 0) / WAVE_NODES
      for (let index = 0; index < WAVE_NODES; index += 1) wave[index] -= mean * 0.02

      const surface = surfaceY()
      for (let index = bubbles.length - 1; index >= 0; index -= 1) {
        const bubble = bubbles[index]
        bubble.phase += dt * (2.6 + bubble.r * 90)
        bubble.y += bubble.vy * dt
        bubble.x += Math.sin(bubble.phase * 1.7) * 0.005 * dt
        bubble.aspect = 1 + Math.sin(bubble.phase * 2.1) * 0.11
        bubble.x = clamp(bubble.x, -RADIUS * 0.68, RADIUS * 0.68)
        if (bubble.y > surface - 0.014) {
          inject(bubble.x / RADIUS, 0.12)
          bubbles.splice(index, 1)
        }
      }
      if (fill > 0.14 && simTime >= nextBubbleAt) {
        spawnBubble((Math.random() - 0.5) * 1.1)
        nextBubbleAt = simTime + 0.72 + Math.random() * 0.7
      }
    }

    if (fill > 0.14) {
      spawnBubble(-0.45)
      spawnBubble(0.32)
      spawnBubble(0.05)
      spawnBubble(-0.72)
      spawnBubble(0.58)
    }

    const render = (now: number): void => {
      if (!running) return
      const frameDt = lastTime ? Math.min(MAX_FRAME_DT, (now - lastTime) / 1000) : 1 / 60
      lastTime = now
      const reduced = stateRef.current.reducedMotion
      if (!reduced) {
        accumulator += frameDt
        let steps = 0
        while (accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
          simulate(FIXED_DT)
          accumulator -= FIXED_DT
          steps += 1
        }
        if (steps >= MAX_SUBSTEPS) accumulator = 0
      } else {
        fill = clamp(stateRef.current.percent / 100, 0.012, 0.988)
        wave.fill(0)
        velocity.fill(0)
        tilt = 0
        bubbles.length = 0
        simTime = 0
      }

      resize()
      gl.useProgram(program)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(uRes, canvas.width, canvas.height)
      gl.uniform1f(uTime, reduced ? 0 : simTime)
      gl.uniform1f(uFill, fill)
      gl.uniform1f(uDark, stateRef.current.dark ? 1 : 0)
      gl.uniform1f(uCritical, stateRef.current.percent >= 85 ? 1 : 0)
      gl.uniform1f(uTilt, reduced ? 0 : tilt)
      gl.uniform1f(uPointer, pointerPx)
      gl.uniform1f(uHover, hovering && !reduced ? 1 : 0)
      gl.uniform1fv(uWave, wave)

      bubbleData.fill(0)
      bubbleShape.fill(0)
      for (let index = 0; index < Math.min(MAX_BUBBLES, bubbles.length); index += 1) {
        const bubble = bubbles[index]
        bubbleData[index * 4] = bubble.x
        bubbleData[index * 4 + 1] = bubble.y
        bubbleData[index * 4 + 2] = bubble.r
        bubbleData[index * 4 + 3] = bubble.alpha
        bubbleShape[index * 2] = bubble.aspect
      }
      gl.uniform4fv(uBubbles, bubbleData)
      gl.uniform2fv(uBubbleShape, bubbleShape)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)

    return () => {
      running = false
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('pointerenter', onPointerEnter)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    }
  }, [])

  useEffect(() => {
    if (!unsupported) return
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(96 * dpr)
    canvas.height = Math.round(196 * dpr)
    drawFallback(canvas, percent / 100, dark)
  }, [unsupported, percent, dark])

  return (
    <div className="ctx-vial" aria-hidden="true">
      <canvas ref={canvasRef} className="ctx-vial-canvas" />
      {unsupported || webglLost ? <div className="ctx-vial-css-fallback" style={{ '--ctx-fill': `${percent}%` } as React.CSSProperties} /> : null}
      <span className="ctx-vial-mark" style={{ top: '25%' }}>{formatCompactNumber(limit * 0.75)}</span>
      <span className="ctx-vial-mark" style={{ top: '50%' }}>{formatCompactNumber(limit * 0.5)}</span>
      <span className="ctx-vial-mark" style={{ top: '75%' }}>{formatCompactNumber(limit * 0.25)}</span>
    </div>
  )
})
