import { useEffect, useRef, useState } from 'react'
import { Slider as SliderPrimitive } from 'radix-ui'
import { cn } from 'cn'
import { type LevelSource, levelIndex, levelLabel, levelSourceLabel } from './levels'

export function EffortSlider({
  levels,
  value,
  source,
  busy,
  editable,
  compact,
  onLevelPulse,
  onCommit
}: {
  levels: string[]
  value?: string
  source: LevelSource
  busy: boolean
  editable: boolean
  compact?: boolean
  onLevelPulse?: (clientX: number, clientY: number) => void
  onCommit: (level: string) => void
}): React.JSX.Element {
  const selectedIndex = levelIndex(levels, value)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const trackRef = useRef<HTMLDivElement>(null)
  const lastPulse = useRef<number | null>(null)

  useEffect(() => {
    setDragIndex(null)
    setDragging(false)
    lastPulse.current = null
  }, [value, levels])

  if (levels.length === 0) {
    return (
      <div className={cn('model-picker-effort', compact && 'is-compact')} data-disabled="true">
        <div className="model-picker-effort-head">
          <span className="model-picker-effort-label">推理等级</span>
          <span className="model-picker-effort-value">不可调</span>
        </div>
        <div className="model-picker-effort-empty">
          该模型不支持调节推理等级
        </div>
        <div className="model-picker-effort-meta">
          <span>{levelSourceLabel(source)}</span>
          <span>0 档</span>
        </div>
      </div>
    )
  }

  const max = Math.max(0, levels.length - 1)
  const shownIndex = dragIndex ?? selectedIndex
  const shownLevel = levels[shownIndex]
  const fraction = max === 0 ? 1 : shownIndex / max
  const fractionFor = (index: number, limit: number): number => (limit === 0 ? 1 : index / limit)
  const inactive = !editable || levels.length < 2
  const disabled = busy || inactive

  return (
    <div className={cn('model-picker-effort', compact && 'is-compact')} data-disabled={disabled ? 'true' : undefined}>
      <div className="model-picker-effort-head">
        <span className="model-picker-effort-label">推理等级</span>
        <span key={shownLevel} className="model-picker-effort-value">
          {levelLabel(shownLevel)}
        </span>
      </div>
      <div ref={trackRef} className="relative">
        <SliderPrimitive.Root
          value={[shownIndex]}
          min={0}
          max={max}
          step={1}
          disabled={inactive}
          aria-disabled={busy || undefined}
          onValueChange={([next]) => {
            if (busy) return
            setDragIndex(next)
            if (lastPulse.current !== next) {
              lastPulse.current = next
              const rect = trackRef.current?.getBoundingClientRect()
              if (rect) {
                onLevelPulse?.(rect.left + fractionFor(next, max) * rect.width, rect.top + rect.height / 2)
              }
            }
          }}
          onValueCommit={([next]) => {
            if (busy) return
            setDragIndex(null)
            const level = levels[next]
            if (level) onCommit(level)
          }}
          aria-label="推理等级"
          aria-valuetext={levelLabel(shownLevel)}
          className={cn('model-picker-slider', dragging && 'is-dragging')}
          onPointerDown={() => setDragging(true)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onLostPointerCapture={() => setDragging(false)}
        >
          <SliderPrimitive.Track className="model-picker-slider-track">
            <span
              className="model-picker-slider-fill"
              style={{ width: `${fraction * 100}%` }}
              aria-hidden="true"
            />
            <span className="model-picker-slider-stops" aria-hidden="true">
              {levels.map((level, index) => (
                <span
                  key={level}
                  className={cn(
                    'model-picker-slider-stop',
                    index === shownIndex && 'is-active'
                  )}
                  style={{
                    left: max === 0 ? '50%' : `${(index / max) * 100}%`
                  }}
                />
              ))}
            </span>
            <SliderPrimitive.Range className="hidden" />
          </SliderPrimitive.Track>
          <SliderPrimitive.Thumb
            aria-label={`推理等级：${levelLabel(shownLevel)}`}
            aria-valuetext={levelLabel(shownLevel)}
            className="model-picker-slider-thumb"
          />
        </SliderPrimitive.Root>
      </div>
      <div className="model-picker-effort-meta">
        <span>{editable ? levelSourceLabel(source) : '选中后可调'}</span>
        <span>{levels.length} 档</span>
      </div>
    </div>
  )
}
