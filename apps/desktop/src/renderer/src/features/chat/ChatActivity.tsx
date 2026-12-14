import { LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import { MessageScrollerItem } from '@/components/ui/message-scroller'
import { TraceIcon, TraceLine, TraceTitle } from '@/components/ui/trace'
import type { ActivityPresence } from './useActivityPresence'

export function ChatActivity({
  state,
  className
}: {
  state: ActivityPresence
  className?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const label = t('chat.activity.label')
  return (
    <div
      className={cn('chat-activity-line', className)}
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
        <TraceTitle>{label}</TraceTitle>
      </TraceLine>
    </div>
  )
}

export function ChatActivityItem({ state }: { state: ActivityPresence }): React.JSX.Element {
  return (
    <MessageScrollerItem messageId="chat-activity" style={{ containIntrinsicSize: 'auto 20px' }}>
      <ChatActivity state={state} />
    </MessageScrollerItem>
  )
}
