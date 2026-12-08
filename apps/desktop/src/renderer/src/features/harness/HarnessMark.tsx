import type { SessionSummary } from '@shared/ipc'

export function HarnessMark({
  className
}: {
  harness: SessionSummary['harnessId']
  className?: string
}): React.JSX.Element {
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
