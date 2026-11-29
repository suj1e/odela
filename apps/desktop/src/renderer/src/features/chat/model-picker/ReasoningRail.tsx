import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Slider as SliderPrimitive } from 'radix-ui'
import { levelIndex, levelLabel } from './levels'

const PARTICLES: Array<[number, number, number]> = [
  [5, 30, 1.5],
  [11, 66, 1.1],
  [17, 40, 1.8],
  [23, 74, 1.2],
  [29, 26, 1.4],
  [35, 58, 1.1],
  [41, 34, 1.7],
  [47, 70, 1.2],
  [53, 28, 1.5],
  [59, 62, 1.1],
  [65, 38, 1.6],
  [71, 72, 1.2],
  [77, 30, 1.4],
  [83, 58, 1.1],
  [89, 42, 1.6],
  [95, 68, 1.2]
]

export function ReasoningRail({
  levels,
  value,
  busy,
  onChange,
  onCommit
}: {
  levels: string[]
  value?: string
  busy: boolean
  onChange: (level: string) => void
  onCommit: (level: string) => void
}): React.JSX.Element {
  const index = Math.max(0, levelIndex(levels, value))
  const max = Math.max(0, levels.length - 1)
  const [pop, setPop] = useState(false)
  const previousIndex = useRef(index)

  useEffect(() => {
    if (previousIndex.current === index) return
    previousIndex.current = index
    setPop(true)
    const timer = setTimeout(() => setPop(false), 620)
    return () => clearTimeout(timer)
  }, [index])

  if (levels.length === 0) {
    return (
      <div className="mt-2">
        <div className="model-picker-rail-disabled h-[30px] rounded-[15px]" aria-hidden="true" />
        <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-muted-foreground">
          <span>该模型不支持调节推理等级</span>
          <span>不可调</span>
        </div>
      </div>
    )
  }

  return (
    <div className="mt-2">
      <SliderPrimitive.Root
        value={[index]}
        min={0}
        max={max}
        step={1}
        disabled={busy || levels.length < 2}
        onValueChange={([next]) => {
          const level = levels[next]
          if (level) onChange(level)
        }}
        onValueCommit={([next]) => {
          const level = levels[next]
          if (level) onCommit(level)
        }}
        aria-label="推理等级"
        className="relative flex h-[30px] w-full touch-none items-center select-none"
      >
        <SliderPrimitive.Track className="relative h-[30px] w-full overflow-hidden rounded-[15px] bg-transparent">
          <div className="model-picker-rail absolute inset-0" aria-hidden="true">
            {PARTICLES.map(([left, top, size], particleIndex) => (
              <span
                key={`${left}-${top}`}
                className="model-picker-particle"
                style={
                  {
                    '--particle-x': `${left}%`,
                    '--particle-y': `${top}%`,
                    '--particle-size': `${size}px`,
                    '--particle-delay': `${(particleIndex * 0.21).toFixed(2)}s`
                  } as CSSProperties
                }
              />
            ))}
            <span className="model-picker-comet" />
          </div>
          <SliderPrimitive.Range className="hidden" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={`推理等级：${levelLabel(value)}`}
          className="model-picker-knob block size-[30px] rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,.38)] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none"
        >
          {pop ? <span className="model-picker-knob-ring" aria-hidden="true" /> : null}
        </SliderPrimitive.Thumb>
      </SliderPrimitive.Root>
      <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-muted-foreground">
        <span>{levels.length === 0 ? '该模型不支持调节推理等级' : '推理等级'}</span>
        <span className="font-medium text-foreground/80">
          {levels.length === 0 ? '不可调' : levelLabel(value)}
        </span>
      </div>
    </div>
  )
}
