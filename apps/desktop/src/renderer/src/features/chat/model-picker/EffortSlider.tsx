import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Slider as SliderPrimitive } from 'radix-ui'
import { cn } from 'cn'
import { EffortSliderFx } from './EffortSliderFx'
import { EffortThumbFx } from './EffortThumbFx'
import { STARS, starfieldFor, starTiming } from './effort-slider'
import { type LevelSource, levelIndex, levelLabelKey, levelSourceLabelKey } from './levels'

export function EffortSlider({
  levels,
  value,
  source,
  busy,
  editable,
  compact,
  onCommit
}: {
  levels: string[]
  value?: string
  source: LevelSource
  busy: boolean
  editable: boolean
  compact?: boolean
  onCommit: (level: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const selectedIndex = levelIndex(levels, value)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const [pulse, setPulse] = useState(0)

  useEffect(() => {
    setDragIndex(null)
    setDragging(false)
  }, [value, levels])

  if (levels.length === 0) {
    return (
      <div className={cn('model-picker-effort', compact && 'is-compact')} data-disabled="true">
        <div className="model-picker-effort-head">
          <span className="model-picker-effort-label">{t('chat.modelPicker.effort.label')}</span>
          <span className="model-picker-effort-value">{t('chat.modelPicker.effort.notAdjustable')}</span>
        </div>
        <div className="model-picker-effort-empty">
          {t('chat.modelPicker.effort.unsupported')}
        </div>
        <div className="model-picker-effort-meta">
          <span>{t(levelSourceLabelKey(source))}</span>
          <span>{t('chat.modelPicker.effort.stops', { count: 0 })}</span>
        </div>
      </div>
    )
  }

  const max = Math.max(0, levels.length - 1)
  const shownIndex = dragIndex ?? selectedIndex
  const shownLevel = levels[shownIndex]
  const fraction = max === 0 ? 1 : shownIndex / max
  const inactive = !editable || levels.length < 2
  const disabled = busy || inactive
  const starfield = starfieldFor(levels, shownIndex)
  // The track goes flat at the first non-off stop; keep a faint ember in the thumb there.
  const thumbEnergy = shownLevel === 'off' ? 0 : Math.max(starfield.energy, 0.12)

  return (
    <div className={cn('model-picker-effort', compact && 'is-compact')} data-disabled={disabled ? 'true' : undefined}>
      <div className="model-picker-effort-head">
        <span className="model-picker-effort-label">{t('chat.modelPicker.effort.label')}</span>
        <span key={shownLevel} className="model-picker-effort-value">
          {t(levelLabelKey(shownLevel))}
        </span>
      </div>
      <div className="relative">
        <EffortSliderFx
          fraction={fraction}
          dragging={dragging}
          atMax={shownIndex === max}
        />
        <SliderPrimitive.Root
          value={[shownIndex]}
          min={0}
          max={max}
          step={1}
          disabled={inactive}
          aria-disabled={busy || undefined}
          onValueChange={([next]) => {
            if (busy) return
            if (next !== shownIndex) setPulse((value) => value + 1)
            setDragIndex(next)
          }}
          onValueCommit={([next]) => {
            if (busy) return
            setDragIndex(null)
            const level = levels[next]
            if (level) onCommit(level)
          }}
          aria-label={t('chat.modelPicker.effort.aria')}
          aria-valuetext={t(levelLabelKey(shownLevel))}
          className={cn('model-picker-slider', dragging && 'is-dragging')}
          onPointerDown={(event) => {
            setDragging(true)
            event.currentTarget.dataset.dragging = 'true'
          }}
          onPointerUp={(event) => {
            setDragging(false)
            delete event.currentTarget.dataset.dragging
          }}
          onPointerCancel={(event) => {
            setDragging(false)
            delete event.currentTarget.dataset.dragging
          }}
          onLostPointerCapture={(event) => {
            setDragging(false)
            delete event.currentTarget.dataset.dragging
          }}
        >
          <SliderPrimitive.Track
            className="model-picker-slider-track"
            data-energy={starfield.energy > 0 ? 'true' : undefined}
            style={{ '--slider-energy': starfield.energy } as React.CSSProperties}
          >
            <span
              className="model-picker-slider-fill"
              style={{
                width:
                  shownIndex === 0
                    ? 0
                    : `calc(${fraction * 100}% + ${28 * (1 - fraction)}px)`
              }}
              aria-hidden="true"
            >
              <span
                className="model-picker-slider-energy"
                style={{ opacity: starfield.energy }}
              />
              <span
                className="model-picker-slider-energy-sweep"
                style={{ opacity: starfield.energy }}
              />
              <span
                className="model-picker-slider-stars"
                style={{ opacity: starfield.opacity }}
              >
                {STARS.map((star, index) => {
                  const timing = starTiming(star, starfield.speed)
                  return (
                    <span
                      key={star.id}
                      className="model-picker-slider-star"
                      style={{
                        top: `${star.y}%`,
                        display: index < starfield.count ? undefined : 'none',
                        animationDuration: `${timing.duration}s`,
                        animationDelay: `${timing.delay}s`
                      }}
                    >
                      <span
                        className="model-picker-slider-star-dot"
                        style={{ '--star-b': star.brightness } as React.CSSProperties}
                      />
                    </span>
                  )
                })}
              </span>
            </span>
            <span className="model-picker-slider-stops" aria-hidden="true">
              {levels.map((level, index) =>
                index === 0 || index === max ? null : (
                  <span
                    key={level}
                    className={cn(
                      'model-picker-slider-stop',
                      index <= shownIndex && 'is-on'
                    )}
                    style={{ left: `${(index / max) * 100}%` }}
                  />
                )
              )}
            </span>
            <SliderPrimitive.Range className="hidden" />
          </SliderPrimitive.Track>
          <SliderPrimitive.Thumb
            aria-label={t('chat.modelPicker.effort.ariaLevel', {
              level: t(levelLabelKey(shownLevel))
            })}
            aria-valuetext={t(levelLabelKey(shownLevel))}
            data-at-start={shownIndex === 0 ? 'true' : undefined}
            data-at-end={shownIndex === max ? 'true' : undefined}
            className="model-picker-slider-thumb"
            style={{ '--thumb-energy': thumbEnergy } as React.CSSProperties}
          >
            <EffortThumbFx
              energy={thumbEnergy}
              dragging={dragging}
              atMax={shownIndex === max}
              enabled={!disabled}
            />
            {pulse > 0 ? (
              <span key={pulse} className="model-picker-slider-pulse" aria-hidden="true" />
            ) : null}
          </SliderPrimitive.Thumb>
        </SliderPrimitive.Root>
      </div>
      <div className="model-picker-effort-axis" aria-hidden="true">
        <span>{t('chat.modelPicker.effort.lighter')}</span>
        <span>{t('chat.modelPicker.effort.smarter')}</span>
      </div>
      <div className="model-picker-effort-meta">
        <span>
          {editable ? t(levelSourceLabelKey(source)) : t('chat.modelPicker.effort.adjustAfterSelect')}
        </span>
        <span>{t('chat.modelPicker.effort.stops', { count: levels.length })}</span>
      </div>
    </div>
  )
}
