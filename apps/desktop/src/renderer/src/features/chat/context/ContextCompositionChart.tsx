import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useTheme } from 'next-themes'
import { ChartColumn, ChartPie } from 'lucide-react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Hint } from '@/features/hints/Hint'
import { ContextCompositionList } from './ContextCompositionList'
import { drawContextChart } from './context-chart-draw'
import { contextCategoryIcon } from './context-chart-icons'
import type { ChartData, ContextChartMode, ContextChartRow } from './context-chart'

const SIZE = 226
const REVEAL_MS = 420

export function ContextCompositionChart({
  data,
  rows,
  percent,
  loading,
  hasComposition,
  mode,
  onModeChange,
  hovered,
  onHover
}: {
  data: ChartData
  rows: ContextChartRow[]
  percent: number
  loading: boolean
  hasComposition: boolean
  mode: ContextChartMode
  onModeChange: (mode: ContextChartMode) => void
  hovered: string | null
  onHover: (id: string | null) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const { resolvedTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hoveredRef = useRef(hovered)
  hoveredRef.current = hovered
  const revealRef = useRef(1)

  const paint = (reveal: number): void => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    drawContextChart(context, mode, SIZE, data, {
      hovered: hoveredRef.current,
      reveal,
      dark
    })
  }

  const signature = `${data.total}:${data.segments.map((segment) => `${segment.id}:${segment.tokens}`).join('|')}`

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(SIZE * dpr)
    canvas.height = Math.round(SIZE * dpr)
    const context = canvas.getContext('2d')
    if (!context) return
    context.setTransform(dpr, 0, 0, dpr, 0, 0)

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      revealRef.current = 1
      paint(1)
      return
    }

    let frame = 0
    let start = 0
    revealRef.current = 0
    const tick = (now: number): void => {
      if (start === 0) start = now
      const progress = Math.min(1, (now - start) / REVEAL_MS)
      const eased = 1 - (1 - progress) ** 3
      revealRef.current = eased
      paint(eased)
      if (progress < 1) frame = requestAnimationFrame(tick)
      else revealRef.current = 1
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // The signature covers every value that changes the drawing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, mode, dark])

  useEffect(() => {
    if (revealRef.current >= 1) paint(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hovered, dark, mode])

  const safePercent = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0))

  return (
    <section className="ctx-chart" aria-label={t('chat.context.detail.composition')}>
      <div className="ctx-chart-head">
        <span>{t('chat.context.detail.composition')}</span>
        <ToggleGroup
          type="single"
          value={mode}
          onValueChange={(value) => {
            if (value === 'radial' || value === 'bars') onModeChange(value)
          }}
          spacing={0}
          variant="outline"
          size="sm"
          aria-label={t('chat.context.detail.chartMode')}
          className="h-7 rounded-full border border-input bg-muted/20 p-0.5"
        >
          <ToggleGroupItem
            value="radial"
            aria-label={t('chat.context.detail.modes.radial')}
            title={t('chat.context.detail.modes.radial')}
            className="h-6 w-6 rounded-full p-0"
          >
            <ChartPie />
          </ToggleGroupItem>
          <ToggleGroupItem
            value="bars"
            aria-label={t('chat.context.detail.modes.bars')}
            title={t('chat.context.detail.modes.bars')}
            className="h-6 w-6 rounded-full p-0"
          >
            <ChartColumn />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="ctx-chart-body">
        <div className="ctx-chart-canvas">
          <canvas ref={canvasRef} aria-hidden="true" />
          {mode === 'radial' ? (
            <div className="ctx-chart-center" aria-hidden="true">
              <b>{Math.round(safePercent)}%</b>
              <span>{t('chat.context.detail.used')}</span>
            </div>
          ) : (
            <div
              className="ctx-chart-axis"
              aria-hidden="true"
              style={{ gridTemplateColumns: `repeat(${Math.max(1, data.segments.length)}, minmax(0, 1fr))` }}
            >
              {data.segments.map((segment) => {
                const Icon = contextCategoryIcon(segment.id)
                return (
                  <Hint key={segment.id} label={t(segment.label)}>
                    <span className="ctx-chart-axis-icon">
                      <Icon />
                    </span>
                  </Hint>
                )
              })}
            </div>
          )}
        </div>
        <ContextCompositionList rows={rows} hovered={hovered} onHover={onHover} />
      </div>

      <div className="ctx-chart-foot" data-loading={loading ? 'true' : undefined}>
        <i className="ctx-chart-status" aria-hidden="true" />
        <span>
          {loading
            ? t('chat.context.detail.reading')
            : hasComposition
              ? t('chat.context.detail.fromPi')
              : t('chat.context.detail.compositionUnavailable')}
        </span>
        {!loading && hasComposition ? (
          <span className="ctx-chart-hint">{t('chat.context.detail.hoverHint')}</span>
        ) : null}
      </div>
    </section>
  )
}
