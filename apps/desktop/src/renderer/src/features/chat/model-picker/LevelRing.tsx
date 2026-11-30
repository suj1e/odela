import { ringFraction } from './levels'

const RADIUS = 5.3
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

export function LevelRing({
  levels,
  level
}: {
  levels: string[]
  level?: string
}): React.JSX.Element | null {
  if (levels.length === 0 || !level) return null
  const fraction = ringFraction(levels, level)
  return (
    <svg viewBox="0 0 16 16" className="model-picker-level-ring" aria-hidden="true">
      <circle cx="8" cy="8" r={RADIUS} fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.22" />
      <circle
        cx="8"
        cy="8"
        r={RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeDasharray={`${Math.max(0.02, fraction) * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
        transform="rotate(-90 8 8)"
      />
      <circle cx="8" cy="8" r="1.3" fill="currentColor" />
    </svg>
  )
}
