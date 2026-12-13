import { LoaderCircle, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { WorkspaceRetryState } from '@shared/protocol'
import { Button } from '@/components/ui/button'

export function RetryBar({
  sessionId,
  retry
}: {
  sessionId: string
  retry: WorkspaceRetryState | null | undefined
}): React.JSX.Element | null {
  const { t } = useTranslation()
  if (!retry?.active) return null

  const stop = (): void => {
    void window.odela.core.sessionControl(sessionId, 'abort-retry').catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : t('chat.errors.retryAbortFailed'))
    })
  }

  const attempt = retry.attempt ?? 1
  const maxAttempts = retry.maxAttempts ?? attempt
  const seconds = retry.delayMs === undefined ? null : Math.max(1, Math.ceil(retry.delayMs / 1000))
  const label =
    retry.status === 'retrying'
      ? t('chat.retry.retrying', { attempt, max: maxAttempts })
      : seconds !== null
        ? t('chat.retry.waiting', { attempt, max: maxAttempts, seconds })
        : t('chat.retry.waitingNoDelay', { attempt, max: maxAttempts })

  return (
    <div className="chat-rail mb-1 flex items-center gap-2 rounded-lg border border-border/60 surface-control px-2.5 py-1.5">
      <LoaderCircle className="size-3.5 shrink-0 animate-spin text-[var(--brand-1)] motion-reduce:animate-none" aria-hidden />
      <p className="min-w-0 flex-1 truncate text-[10.5px] text-muted-foreground" aria-live="polite">
        {label}
      </p>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="shrink-0 focus-visible:ring-0"
        onClick={stop}
      >
        <Square data-icon="inline-start" />
        {t('chat.retry.stop')}
      </Button>
    </div>
  )
}
