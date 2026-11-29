export function TypingWave({
  label = '正在思考',
  className
}: {
  label?: string
  className?: string
}): React.JSX.Element {
  return (
    <div
      className={`flex items-end ${className ?? 'py-2'}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <span className="session-typing-wave" aria-hidden>
        <i />
        <i />
        <i />
      </span>
    </div>
  )
}
