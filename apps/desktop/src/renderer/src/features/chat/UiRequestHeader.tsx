import {
  Clock3,
  ListChecks,
  MessageSquareText,
  ShieldCheck,
  SquarePen,
  X
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { WorkspaceUiRequest } from '@shared/protocol'
import { cn } from 'cn'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { requestKind } from './ui-request'

export function UiRequestHeader({
  request,
  titleId,
  total,
  index,
  timerLabel,
  timerLabelFull,
  warning,
  expired,
  onCancel
}: {
  request: WorkspaceUiRequest
  titleId: string
  total: number
  index: number
  timerLabel: string | null
  timerLabelFull: string | null
  warning: boolean
  expired: boolean
  onCancel: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const kind = requestKind(request)
  const Icon =
    kind === 'approval'
      ? ShieldCheck
      : request.method === 'editor'
        ? SquarePen
        : request.method === 'input'
          ? MessageSquareText
          : ListChecks
  const eyebrow =
    request.method === 'editor'
      ? t('chat.uiRequest.eyebrow.editor')
      : t(`chat.uiRequest.eyebrow.${kind}`)

  return (
    <div className="flex items-start gap-2.5 p-3.5 pb-0">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-[color-mix(in_oklab,var(--brand-1)_18%,transparent)] bg-[var(--brand-soft)] text-[var(--brand-strong)]">
        <Icon className="size-3.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[9px] font-semibold tracking-[0.08em] text-muted-foreground">
          {eyebrow}
        </p>
        <h3 id={titleId} className="mt-0.5 text-[13px] leading-5 font-semibold break-words">
          {request.title}
        </h3>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
        {total > 1 ? (
          <Badge
            variant="outline"
            className="h-5 px-1.5 font-mono text-[9px] tabular-nums text-muted-foreground"
          >
            {index + 1} / {total}
          </Badge>
        ) : null}
        {timerLabel && timerLabelFull ? (
          <Badge
            variant="outline"
            aria-label={timerLabelFull}
            className={cn(
              'h-5 gap-1 px-1.5 font-mono text-[9px] tabular-nums',
              warning || expired
                ? 'border-destructive/30 text-destructive'
                : 'text-muted-foreground'
            )}
          >
            <Clock3 aria-hidden />
            {timerLabel}
          </Badge>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground focus-visible:ring-0"
          aria-label={t('chat.actions.cancel')}
          title={t('chat.actions.cancel')}
          disabled={expired}
          onClick={onCancel}
        >
          <X />
        </Button>
      </div>
    </div>
  )
}
