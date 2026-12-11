import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import { formatCompactNumber } from '@/lib/format'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { Hint } from '@/features/hints/Hint'
import { ContextDetailPanel } from './context/ContextDetailPanel'
import type { TokenUsage } from './context/context-usage'

export type ContextBreakdown = TokenUsage

export type ContextMeterProps = {
  percent: number
  used?: number
  limit?: number
  breakdown?: ContextBreakdown
  totals?: TokenUsage
  model?: string
  thinking?: string
  sessionId?: string
}

export function ContextMeter({
  percent,
  used,
  limit,
  breakdown,
  totals,
  model,
  thinking,
  sessionId
}: ContextMeterProps): React.JSX.Element {
  const { t } = useTranslation()
  const value = Math.max(0, Math.min(100, percent))
  const rounded = Math.round(value)
  const segments = 10
  const filled = value > 0 ? Math.max(1, Math.round((value / 100) * segments)) : 0
  const hover = t('chat.context.meter.hover', {
    percent: rounded,
    used: formatCompactNumber(used),
    limit: formatCompactNumber(limit)
  })

  return (
    <Dialog>
      <Hint label={hover}>
        <DialogTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-[3px] rounded-[var(--radius-control)] px-1.5 text-muted-foreground hover:bg-transparent"
            aria-label={t('chat.context.meter.aria', { percent: rounded })}
          >
            <span className="flex items-center gap-[3px]" aria-hidden="true">
              {Array.from({ length: segments }, (_, index) => (
                <span
                  key={index}
                  className={cn(
                    'h-3 w-[3px] rounded-[1px]',
                    index < filled ? 'bg-chart-1' : 'bg-border'
                  )}
                />
              ))}
            </span>
          </Button>
        </DialogTrigger>
      </Hint>
      <ContextDialogContent
        percent={percent}
        used={used}
        limit={limit}
        breakdown={breakdown}
        totals={totals}
        model={model}
        thinking={thinking}
        sessionId={sessionId}
      />
    </Dialog>
  )
}

export function ContextDialogContent({
  percent,
  used,
  limit,
  breakdown,
  totals,
  model,
  thinking,
  sessionId
}: ContextMeterProps): React.JSX.Element {
  const { t } = useTranslation()
  const value = Math.max(0, Math.min(100, percent))

  return (
    <DialogContent
      showCloseButton
      className="ctx-detail-dialog max-h-[calc(100vh-2rem)] max-w-[calc(100vw-2rem)] gap-0 overflow-hidden border-border p-0"
    >
      <DialogTitle className="sr-only">{t('chat.context.detail.title')}</DialogTitle>
      <DialogDescription className="sr-only">{t('chat.context.detail.description')}</DialogDescription>
      <ContextDetailPanel
        sessionId={sessionId}
        percent={value}
        used={used}
        limit={limit}
        latest={breakdown}
        totals={totals}
        model={model}
        thinking={thinking}
      />
    </DialogContent>
  )
}
