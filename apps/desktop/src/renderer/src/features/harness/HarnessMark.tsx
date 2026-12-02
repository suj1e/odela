import { useId } from 'react'
import type { SessionSummary } from '@shared/ipc'

export function HarnessMark({
  harness,
  className
}: {
  harness: SessionSummary['harnessId']
  className?: string
}): React.JSX.Element {
  const gradientId = `omp-${useId().replace(/:/g, '')}`

  if (harness === 'pi') {
    return (
      <svg viewBox="0 0 800 800" className={className} aria-hidden="true">
        <path fill="#F09082" d="M165.29 165.29H517.36V400H400V282.65H165.29Z" />
        <path
          fill="#4D9ABF"
          d="M165.29 282.65H282.65V400H400V517.36H282.65V634.72H165.29Z"
        />
        <path fill="#F1BE58" d="M517.36 400H634.72V634.72H517.36Z" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f84fcc" />
          <stop offset=".5" stopColor="#9362f4" />
          <stop offset="1" stopColor="#00dbe4" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="12" fill="#0f0a14" />
      <path fill={`url(#${gradientId})`} d="M10 14h45v9h-9v33h-9V23h-9v22h-9V23h-9z" />
    </svg>
  )
}
