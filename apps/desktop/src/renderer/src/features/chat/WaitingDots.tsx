import { useTranslation } from 'react-i18next'

export function WaitingDots({
  label
}: {
  label?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div
      className="flex min-h-4 items-center py-1"
      data-waiting="true"
      role="status"
      aria-live="polite"
      aria-label={label ?? t('chat.waiting.label')}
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
