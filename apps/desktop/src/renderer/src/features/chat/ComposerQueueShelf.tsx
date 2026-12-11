import { useEffect, useRef, useState } from 'react'
import { ArrowUp, ListOrdered, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { InputGroupAddon } from '@/components/ui/input-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Hint } from '@/features/hints/Hint'

export function ComposerQueueShelf({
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
  const items = [
    ...steering.map((message) => ({ queue: 'steering' as const, message })),
    ...followUp.map((message) => ({ queue: 'followUp' as const, message }))
  ]
  if (items.length === 0) return null

  return (
    <InputGroupAddon
      align="block-start"
      className="composer-queue w-full flex-col items-stretch gap-0"
    >
      <div className="composer-queue-head">
        <span className="composer-queue-title">
          <ListOrdered aria-hidden="true" />
          {t('chat.queue.title')}
          <span className="composer-queue-count">{items.length}</span>
        </span>
        {canClear ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-6 px-1.5 text-[10px] text-muted-foreground"
            onClick={onClear}
          >
            <Trash2 data-icon="inline-start" />
            {t('chat.actions.clear')}
          </Button>
        ) : null}
      </div>

      <div className="composer-queue-list">
        {items.map((item, index) => (
          <div
            key={`${item.queue}-${index}-${item.message}`}
            className="composer-queue-row"
          >
            <span className="composer-queue-index">{index + 1}</span>
            {item.queue === 'steering' ? (
              <span className="composer-queue-type is-steer">{t('chat.queue.steering')}</span>
            ) : null}
            <QueueMessage text={item.message} />
            {item.queue === 'followUp' && canPromote ? (
              <Hint label={t('chat.queue.promote')} side="top">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="composer-queue-action"
                  aria-label={t('chat.queue.promote')}
                  onClick={() => onPromote(item.message)}
                >
                  <ArrowUp />
                </Button>
              </Hint>
            ) : null}
            {canRemove && item.queue === 'followUp' ? (
              <Hint label={t('chat.queue.remove')} side="top">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="composer-queue-action"
                  aria-label={t('chat.queue.remove')}
                  onClick={() => onRemove(item.queue, item.message)}
                >
                  <X />
                </Button>
              </Hint>
            ) : null}
          </div>
        ))}
      </div>
    </InputGroupAddon>
  )
}


function QueueMessage({ text }: { text: string }): React.JSX.Element {
  const ref = useRef<HTMLSpanElement>(null)
  const [overflowing, setOverflowing] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = (): void => setOverflowing(element.scrollWidth > element.clientWidth + 1)
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [text])

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span ref={ref} className="composer-queue-text">
          {text}
        </span>
      </TooltipTrigger>
      {overflowing ? (
        <TooltipContent
          side="top"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="max-w-[min(420px,calc(100vw-32px))] rounded-2xl px-3 py-2 text-xs font-normal shadow-lg"
        >
          <span className="composer-queue-tooltip-text">{text}</span>
        </TooltipContent>
      ) : null}
    </Tooltip>
  )
}
