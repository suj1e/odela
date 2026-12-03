import { useTranslation } from 'react-i18next'

export function TypingWave({
  label,
  className
}: {
  label?: string
  className?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div
      className={`flex items-end ${className ?? 'py-2'}`}
      role="status"
      aria-live="polite"
      aria-label={label ?? t('chat.typing.label')}
    >
      <span className="session-typing-wave" aria-hidden>
        <i />
        <i />
        <i />
      </span>
    </div>
  )
}
