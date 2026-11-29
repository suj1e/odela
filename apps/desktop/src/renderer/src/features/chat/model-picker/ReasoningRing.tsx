import { ringFraction } from './levels'

const RADIUS = 5.3
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

export function ReasoningRing({
  levels,
  level,
  className
}: {
  levels: string[]
  level?: string
  className?: string
}): React.JSX.Element | null {
  if (levels.length === 0) return null
  const fraction = ringFraction(levels, level)
  return (
    <svg
      viewBox="0 0 16 16"
      className={className ?? 'size-3.5 shrink-0 text-chart-1'}
      aria-hidden="true"
    >
      <circle
        cx="8"
        cy="8"
        r={RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.15"
        opacity="0.22"
      />
      <circle
        cx="8"
        cy="8"
        r={RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray={`${Math.max(0.02, fraction) * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
        transform="rotate(-90 8 8)"
      />
      <circle cx="8" cy="8" r="1.4" fill="currentColor" />
    </svg>
  )
}
