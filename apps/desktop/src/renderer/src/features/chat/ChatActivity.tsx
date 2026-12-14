import { useTranslation } from 'react-i18next'
import type { ActivityPresence } from './useActivityPresence'

export function ChatActivity({ state }: { state: ActivityPresence }): React.JSX.Element {
  const { t } = useTranslation()
  const label = t('chat.activity.label')
  return (
    <div
      className="chat-activity-line flex min-h-4 items-center"
      data-state={state}
      data-slot="chat-activity"
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">{label}</span>
      <span
        className="shimmer text-xs whitespace-nowrap text-muted-foreground select-none"
        aria-hidden
      >
        {label}…
      </span>
    </div>
  )
}
