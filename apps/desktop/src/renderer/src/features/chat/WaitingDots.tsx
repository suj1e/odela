export function WaitingDots({
  label = '等待下一步'
}: {
  label?: string
}): React.JSX.Element {
  return (
    <div
      className="flex min-h-4 items-center py-1"
      data-waiting="true"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <span className="session-wait-dots" aria-hidden>
        <i />
        <i />
        <i />
        <span className="session-wait-sweep" />
      </span>
    </div>
  )
}
