import { useTranslation } from 'react-i18next'

export function ChatActivity({ label }: { label?: string }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div
      className="flex min-h-4 items-center py-1"
      data-activity="true"
      role="status"
      aria-live="polite"
      aria-label={label ?? t('chat.activity.label')}
    >
      <span className="chat-activity" aria-hidden>
        <i />
        <i />
        <i />
        <span className="chat-activity-sweep" />
      </span>
    </div>
  )
}
