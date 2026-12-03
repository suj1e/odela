import { ArrowUp, ListOrdered, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'

export function QueueBar({
  steering,
  followUp,
  canRemove,
  canPromote,
  canClear,
  onRemove,
  onPromote,
  onClear
}: {
  steering: string[]
  followUp: string[]
  canRemove: boolean
  canPromote: boolean
  canClear: boolean
  onRemove: (queue: 'steering' | 'followUp', message: string) => void
  onPromote: (message: string) => void
  onClear: () => void
}): React.JSX.Element | null {
  const { t } = useTranslation()
  const total = steering.length + followUp.length
  if (total === 0) return null

  return (
    <Trace className="mx-5 mb-1">
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <ListOrdered />
            </TraceIcon>
            <TraceTitle>{t('chat.queue.title')}</TraceTitle>
            <TraceDescription>{total}</TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {(['steering', 'followUp'] as const).map((queue) => {
              const messages = queue === 'steering' ? steering : followUp
              return messages.map((message) => (
                <TraceLine key={`${queue}-${message}`}>
                  <TraceTitle>
                    <span className="text-muted-foreground">
                      {queue === 'steering' ? t('chat.queue.steering') : t('chat.queue.followUp')}
                    </span>{' '}
                    {message}
                  </TraceTitle>
                  {queue === 'followUp' && canPromote ? (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={t('chat.queue.promote')}
                      onClick={() => onPromote(message)}
                    >
                      <ArrowUp />
                    </Button>
                  ) : null}
                  {canRemove ? (
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={t('chat.queue.remove')}
                      onClick={() => onRemove(queue, message)}
                    >
                      <X />
                    </Button>
                  ) : null}
                </TraceLine>
              ))
            })}
          </Trace>
          {canClear ? (
            <Button variant="ghost" size="xs" className="mt-1 gap-1" onClick={onClear}>
              <Trash2 />
              {t('chat.actions.clear')}
            </Button>
          ) : null}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
