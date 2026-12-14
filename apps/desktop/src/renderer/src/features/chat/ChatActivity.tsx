import { LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MessageScrollerItem } from '@/components/ui/message-scroller'
import { TraceIcon, TraceLine, TraceTitle } from '@/components/ui/trace'
import type { ActivityPresence } from './useActivityPresence'

export function ChatActivity({ state }: { state: ActivityPresence }): React.JSX.Element {
  const { t } = useTranslation()
  const label = t('chat.activity.label')
  return (
    <MessageScrollerItem
      messageId="chat-activity"
      className="-mt-2"
      style={{ containIntrinsicSize: 'auto 20px' }}
    >
      <div
        className="chat-activity-line"
        data-state={state}
        data-slot="chat-activity"
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">{label}</span>
        <TraceLine status="running" aria-hidden>
          <TraceIcon>
            <LoaderCircle className="animate-spin" />
          </TraceIcon>
          <TraceTitle>{label}…</TraceTitle>
        </TraceLine>
      </div>
    </MessageScrollerItem>
  )
}
