import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { ContextDetailPanel } from './context/ContextDetailPanel'
import type { TokenUsage } from './context/context-usage'

export type ContextBreakdown = TokenUsage

export function ContextMeter({
  percent,
  used,
  limit,
  breakdown,
  totals,
  model,
  thinking,
  sessionId
}: {
  percent: number
  used?: number
  limit?: number
  breakdown?: ContextBreakdown
  totals?: TokenUsage
  model?: string
  thinking?: string
  sessionId?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const value = Math.max(0, Math.min(100, percent))

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="xs"
          className="rounded-full text-[10px] text-muted-foreground tabular-nums"
          aria-label={t('chat.context.meter.aria', { percent: Math.round(value) })}
        >
          {t('chat.context.meter.chip', { percent: Math.round(value) })}
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton
        className="ctx-detail-dialog max-h-[calc(100vh-2rem)] w-[560px] max-w-[calc(100vw-2rem)] gap-0 overflow-y-auto border-border p-0 sm:max-w-[560px]"
      >
        <DialogTitle className="sr-only">{t('chat.context.detail.title')}</DialogTitle>
        <DialogDescription className="sr-only">
          {t('chat.context.detail.description')}
        </DialogDescription>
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
    </Dialog>
  )
}
