import type { CSSProperties } from 'react'

export function ContextVisualFallback({ percent }: { percent: number }): React.JSX.Element {
  const value = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0))
  return (
    <div
      className="context-visual-fallback"
      aria-hidden="true"
      style={{ '--ctx-fill': `${value}%` } as CSSProperties}
    >
      <div className="ctx-fallback-orb">
        <span className="ctx-fallback-liquid" />
        <span className="ctx-fallback-shine" />
      </div>
    </div>
  )
}
