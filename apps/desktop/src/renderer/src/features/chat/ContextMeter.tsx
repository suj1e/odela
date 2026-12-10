import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import type { ContextVisualId } from '@shared/settings'
import { formatCompactNumber } from '@/lib/format'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { getContextVisual } from '@/features/context-visuals/registry'
import { Hint } from '@/features/hints/Hint'
import { useSettings } from '@/features/settings/SettingsContext'
import { cn } from 'cn'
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
  const { settings } = useSettings()
  const visualId: ContextVisualId = settings.contextVisual
  const definition = getContextVisual(visualId)
  const value = Math.max(0, Math.min(100, percent))
  const rounded = Math.round(value)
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
            variant="outline"
            size="icon-xs"
            className="size-7 rounded-full p-0 text-muted-foreground"
            aria-label={t('chat.context.meter.aria', { percent: rounded })}
          >
            <svg viewBox="0 0 24 24" className="size-4 -rotate-90" aria-hidden="true">
              <circle
                cx="12"
                cy="12"
                r="9"
                fill="none"
                stroke="var(--border)"
                strokeWidth="2.4"
              />
              <circle
                cx="12"
                cy="12"
                r="9"
                fill="none"
                stroke="var(--chart-1)"
                strokeWidth="2.4"
                strokeLinecap="round"
                pathLength="100"
                strokeDasharray={`${value} 100`}
              />
            </svg>
          </Button>
        </DialogTrigger>
      </Hint>
      <DialogContent
        showCloseButton
        className={cn(
          'ctx-detail-dialog max-h-[calc(100vh-2rem)] max-w-[calc(100vw-2rem)] gap-0 overflow-hidden border-border p-0',
          definition && 'ctx-detail-dialog--visual'
        )}
        style={
          definition
            ? ({ '--ctx-dialog-width': `${definition.dialogWidth}px` } as CSSProperties)
            : undefined
        }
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
          visualId={visualId}
        />
      </DialogContent>
    </Dialog>
  )
}
