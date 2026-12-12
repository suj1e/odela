import type { ChartData, ChartSegment, ContextChartMode } from './context-chart'

const RADIAL_GAP = 0.018
const RADIAL_STEP = 5.2
const BAR_STEP = 4
const TAU = Math.PI * 2

export interface ChartPaintOptions {
  hovered: string | null
  reveal: number
  dark: boolean
}

function alphaFor(segment: ChartSegment, options: ChartPaintOptions): number {
  const dim = options.hovered !== null && options.hovered !== segment.id
  if (dim) return 0.14
  const base = options.dark ? 0.82 : 0.94
  const alpha = options.hovered === segment.id ? 0.98 : base
  return segment.free ? alpha * 0.62 : alpha
}

function drawTrackDot(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  dark: boolean
): void {
  context.fillStyle = dark ? 'rgba(255,255,255,.075)' : 'rgba(0,0,0,.08)'
  context.beginPath()
  context.arc(x, y, 1, 0, TAU)
  context.fill()
}

function drawRadial(
  context: CanvasRenderingContext2D,
  size: number,
  data: ChartData,
  options: ChartPaintOptions
): void {
  const center = size / 2
  const outer = center - 15
  const inner = outer - 34
  const dots: Array<{ x: number; y: number; radius: number; angle: number }> = []

  for (let x = center - outer; x <= center + outer; x += RADIAL_STEP) {
    for (let y = center - outer; y <= center + outer; y += RADIAL_STEP) {
      const distance = Math.hypot(x - center, y - center)
      if (distance < inner || distance > outer) continue
      const angle = Math.atan2(y - center, x - center)
      dots.push({ x, y, radius: distance, angle: angle < 0 ? angle + TAU : angle })
    }
  }

  for (const dot of dots) drawTrackDot(context, dot.x, dot.y, options.dark)
  if (data.total <= 0) return

  const top = -Math.PI / 2
  let offset = 0
  for (const segment of data.segments) {
    const span = (segment.tokens / data.total) * TAU
    const start = top + offset
    const end = start + span
    const dim = options.hovered !== null && options.hovered !== segment.id
    const alpha = alphaFor(segment, options)

    if (!dim && alpha > 0.2) {
      context.beginPath()
      context.arc(center, center, outer - 1, start, end)
      context.strokeStyle = segment.color
      context.globalAlpha = 0.1
      context.lineWidth = 2
      context.stroke()
    }

    for (const dot of dots) {
      const relative = (dot.angle - start + TAU) % TAU
      if (relative < RADIAL_GAP || relative > span - RADIAL_GAP) continue
      if (offset + relative > TAU * options.reveal) continue
      context.fillStyle = segment.color
      context.globalAlpha = alpha
      context.beginPath()
      context.arc(
        dot.x,
        dot.y,
        1.15 + ((dot.radius - inner) / (outer - inner)) * 0.3,
        0,
        TAU
      )
      context.fill()
    }
    offset += span
  }
  context.globalAlpha = 1
}

function drawBars(
  context: CanvasRenderingContext2D,
  size: number,
  data: ChartData,
  options: ChartPaintOptions
): void {
  if (data.segments.length === 0) return
  const slot = size / data.segments.length
  const width = Math.min(20, slot * 0.72)
  const top = 6
  const base = size - 26
  const usable = base - top
  const max = Math.max(...data.segments.map((segment) => segment.tokens))
  if (max <= 0) return
  const track = options.dark ? 'rgba(255,255,255,.055)' : 'rgba(0,0,0,.08)'

  data.segments.forEach((segment, index) => {
    const x = index * slot + (slot - width) / 2
    const height = (segment.tokens / max) * usable * options.reveal
    const y = base - height
    context.fillStyle = track
    context.beginPath()
    context.roundRect(x, top, width, usable, 4)
    context.fill()

    if (height <= 0) return
    const alpha = alphaFor(segment, options)
    context.save()
    context.beginPath()
    context.roundRect(x, top, width, usable, 4)
    context.clip()
    context.fillStyle = segment.color
    context.globalAlpha = segment.free ? 0.05 : 0.1
    context.beginPath()
    context.roundRect(x, y, width, base - y, 3)
    context.fill()
    context.globalAlpha = alpha
    for (let dotX = x + 2; dotX < x + width - 1; dotX += BAR_STEP) {
      for (let dotY = base - 2; dotY > y; dotY -= BAR_STEP) {
        context.beginPath()
        context.arc(dotX, dotY, 1.05, 0, TAU)
        context.fill()
      }
    }
    context.restore()
  })
  context.globalAlpha = 1
}

export function drawContextChart(
  context: CanvasRenderingContext2D,
  mode: ContextChartMode,
  size: number,
  data: ChartData,
  options: ChartPaintOptions
): void {
  context.clearRect(0, 0, size, size)
  context.save()
  if (mode === 'radial') drawRadial(context, size, data, options)
  else drawBars(context, size, data, options)
  context.restore()
}
