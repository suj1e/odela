import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Archive, Check, LoaderCircle, TriangleAlert } from 'lucide-react'
import type { WorkspaceCompaction, WorkspaceCompactionRetry } from '@shared/protocol'
import { cn } from 'cn'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { formatCompactNumber } from '@/lib/format'

const REASON_LABEL_KEYS: Record<string, string> = {
  manual: 'chat.compaction.reasons.manual',
  threshold: 'chat.compaction.reasons.threshold',
  overflow: 'chat.compaction.reasons.overflow',
  incomplete: 'chat.compaction.reasons.incomplete',
  idle: 'chat.compaction.reasons.idle',
  unknown: 'chat.compaction.reasons.unknown'
}

function reasonLabel(reason: string | undefined, t: TFunction): string {
  return t(REASON_LABEL_KEYS[reason ?? 'unknown'] ?? REASON_LABEL_KEYS.unknown!)
}

function tokensText(compaction: WorkspaceCompaction, t: TFunction): string | null {
  const before = compaction.tokensBefore
  const after = compaction.tokensAfter ?? compaction.estimatedTokensAfter
  if (before === undefined && after === undefined) return null
  const beforeText = before === undefined ? '?' : formatCompactNumber(before)
  if (after === undefined) return `${beforeText} tokens`
  const afterText =
    compaction.tokensAfter === undefined
      ? t('chat.compaction.approx', { tokens: formatCompactNumber(after) })
      : formatCompactNumber(after)
  return `${beforeText} → ${afterText}`
}

export function CompactionNotice({
  phase,
  compaction,
  retry,
  timestamp
}: {
  phase: 'started' | 'ended'
  compaction: WorkspaceCompaction
  retry?: WorkspaceCompactionRetry | null
  timestamp?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const active = phase === 'started'
  const retryActive = retry?.phase === 'scheduled' || retry?.phase === 'attempt'
  const retryFailed = retry?.phase === 'finished' && Boolean(retry.error)
  const failed =
    retryFailed ||
    (!active && Boolean(compaction.errorMessage) && !compaction.aborted && !compaction.skipped)
  const skipped = Boolean(compaction.skipped) || Boolean(compaction.aborted)
  const tokens = tokensText(compaction, t)
  const summary = compaction.summary?.trim()
  const retrySeconds =
    retry?.delayMs === undefined ? null : Math.max(1, Math.ceil(retry.delayMs / 1000))
  const retryLabel =
    retry?.phase === 'scheduled'
      ? t('chat.compaction.retryScheduled', {
          attempt: retry.attempt ?? 1,
          max: retry.maxAttempts ?? retry.attempt ?? 1,
          seconds: retrySeconds ?? 1
        })
      : retry?.phase === 'attempt'
        ? retry.attempt === undefined
          ? t('chat.compaction.retryAttemptNoCount')
          : t('chat.compaction.retryAttempt', {
              attempt: retry.attempt,
              max: retry.maxAttempts ?? retry.attempt
            })
        : retry?.phase === 'finished'
          ? retryFailed
            ? t('chat.compaction.retryFailed')
            : t('chat.compaction.retryFinished')
          : null

  return (
    <>
      <div className="flex items-center gap-3 py-1.5" data-slot="compaction-notice">
        <span className="h-px flex-1 bg-border" />
        <button
          type="button"
          className={cn(
            'group inline-flex max-w-[min(100%,34rem)] items-center gap-2 rounded-full border surface-control px-3 py-1 text-[11px] text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground',
            failed && 'border-destructive/30 text-destructive hover:text-destructive'
          )}
          onClick={() => setOpen(true)}
          aria-label={active ? t('chat.compaction.ariaActive') : t('chat.compaction.aria')}
        >
          {retryActive || (active && !retryLabel) ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : failed ? (
            <TriangleAlert className="size-3.5" />
          ) : skipped ? (
            <Archive className="size-3.5" />
          ) : (
            <Check className="size-3.5" />
          )}
          <span className="truncate">
            {retryLabel
              ? retryLabel
              : active
                ? t('chat.compaction.active', { reason: reasonLabel(compaction.reason, t) })
                : failed
                  ? t('chat.compaction.failedShort')
                  : skipped
                    ? t('chat.compaction.skipped')
                    : t('chat.compaction.done', {
                        detail: tokens ?? reasonLabel(compaction.reason, t)
                      })}
          </span>
        </button>
        <span className="h-px flex-1 bg-border" />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[min(720px,90vh)] gap-3 sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('chat.compaction.title')}</DialogTitle>
            <DialogDescription>
              {reasonLabel(compaction.reason, t)}
              {timestamp ? ` · ${new Date(timestamp).toLocaleString()}` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 text-sm">
            {tokens ? (
              <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2">
                <span className="text-muted-foreground">{t('chat.compaction.usage')}</span>
                <span className="font-medium tabular-nums">{tokens}</span>
              </div>
            ) : null}
            {compaction.method || compaction.action ? (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{t('chat.compaction.method')}</span>
                <span>{compaction.method ?? compaction.action}</span>
              </div>
            ) : null}
            {failed ? (
              <Alert variant="destructive">
                <TriangleAlert />
                <AlertTitle>{t('chat.compaction.failed')}</AlertTitle>
                <AlertDescription>{compaction.errorMessage}</AlertDescription>
              </Alert>
            ) : null}
            {compaction.warning ? (
              <Alert>
                <TriangleAlert />
                <AlertTitle>{t('chat.compaction.warning')}</AlertTitle>
                <AlertDescription>{compaction.warning}</AlertDescription>
              </Alert>
            ) : null}
            {summary ? (
              <ScrollArea className="max-h-[min(48vh,420px)] rounded-lg border bg-muted/20 p-3">
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{summary}</p>
              </ScrollArea>
            ) : active ? (
              <p className="text-xs text-muted-foreground">{t('chat.compaction.summaryPending')}</p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
