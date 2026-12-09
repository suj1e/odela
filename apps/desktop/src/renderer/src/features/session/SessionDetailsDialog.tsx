import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Download, LoaderCircle } from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { parseSessionStats, type SessionStats, type SessionStatsContextUsage } from './session-stats'

function StatRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <Field
      orientation="horizontal"
      className="justify-between gap-3 rounded-md border border-border/60 px-3 py-2"
    >
      <span className="min-w-0 truncate text-sm text-muted-foreground">{label}</span>
      <Badge variant="secondary" className="font-mono text-[13px] tabular-nums">
        {value}
      </Badge>
    </Field>
  )
}

function IdentityRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm text-muted-foreground">{label}</span>
      <code className="text-xs break-all text-foreground select-all">{value}</code>
    </div>
  )
}

function ContextRow({
  usage,
  unavailable,
  format
}: {
  usage: SessionStatsContextUsage | null
  unavailable: string
  format: (value: number) => string
}): React.JSX.Element {
  const { t } = useTranslation()
  const percent =
    usage?.percent === undefined
      ? undefined
      : Math.max(0, Math.min(100, Math.round(usage.percent)))
  const tokens = usage?.tokens === undefined ? undefined : format(usage.tokens)
  const window =
    usage?.contextWindow === undefined ? undefined : format(usage.contextWindow)
  const detail = tokens !== undefined && window !== undefined

  return (
    <div className="flex flex-col gap-1">
      <Field
        orientation="horizontal"
        className="justify-between gap-3 rounded-md border border-border/60 px-3 py-2"
      >
        <span className="text-sm text-muted-foreground">{t('session.details.contextUsage')}</span>
        {!usage ? (
          <Badge variant="outline" className="text-muted-foreground">
            {unavailable}
          </Badge>
        ) : (
          <Badge variant="secondary" className="font-mono text-[13px] tabular-nums">
            {percent !== undefined
              ? t('session.details.contextPercent', { percent })
              : detail
                ? t('session.details.contextTokens', { tokens, window })
                : unavailable}
          </Badge>
        )}
      </Field>
      {usage && percent !== undefined && detail ? (
        <span className="px-3 text-xs text-muted-foreground tabular-nums">
          {t('session.details.contextTokens', { tokens, window })}
        </span>
      ) : null}
    </div>
  )
}

export function SessionDetailsDialog({
  open,
  session,
  exporting,
  onOpenChange,
  onExport,
  onCopyLastReply
}: {
  open: boolean
  session: SessionSummary | null
  exporting: boolean
  onOpenChange: (open: boolean) => void
  onExport: () => void
  onCopyLastReply: () => void
}): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const [stats, setStats] = useState<SessionStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const sessionId = session?.id

  const numberFormat = useMemo(() => new Intl.NumberFormat(i18n.language), [i18n.language])
  const costFormat = useMemo(
    () =>
      new Intl.NumberFormat(i18n.language, {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 6
      }),
    [i18n.language]
  )

  useEffect(() => {
    if (!open) {
      setStats(null)
      setFailed(false)
      setLoading(true)
      return
    }
    if (!sessionId) {
      setLoading(false)
      return
    }
    let live = true
    setStats(null)
    setFailed(false)
    setLoading(true)
    void window.odela.core
      .sessionQuery(sessionId, 'stats')
      .then((data) => {
        if (live) setStats(parseSessionStats(data))
      })
      .catch(() => {
        if (live) setFailed(true)
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [open, sessionId])

  const unavailable = t('session.details.unavailable')
  const stat = (value: number | undefined): string =>
    value === undefined ? unavailable : numberFormat.format(value)
  const title = session?.title || session?.cwd || t('session.details.title')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('session.details.title')}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" />
            {t('session.details.loading')}
          </div>
        ) : failed || !stats ? (
          <p className="py-6 text-sm text-destructive">{t('session.details.failed')}</p>
        ) : (
          <div className="flex flex-col gap-5">
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-[0.01em] text-muted-foreground">
                {t('session.details.messages')}
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <StatRow label={t('session.details.userMessages')} value={stat(stats.userMessages)} />
                <StatRow
                  label={t('session.details.assistantMessages')}
                  value={stat(stats.assistantMessages)}
                />
                <StatRow label={t('session.details.toolCalls')} value={stat(stats.toolCalls)} />
                <StatRow label={t('session.details.toolResults')} value={stat(stats.toolResults)} />
                <StatRow
                  label={t('session.details.totalMessages')}
                  value={stat(stats.totalMessages)}
                />
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-[0.01em] text-muted-foreground">
                {t('session.details.tokens')}
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <StatRow label={t('session.details.inputTokens')} value={stat(stats.tokens.input)} />
                <StatRow
                  label={t('session.details.outputTokens')}
                  value={stat(stats.tokens.output)}
                />
                <StatRow
                  label={t('session.details.cacheReadTokens')}
                  value={stat(stats.tokens.cacheRead)}
                />
                <StatRow
                  label={t('session.details.cacheWriteTokens')}
                  value={stat(stats.tokens.cacheWrite)}
                />
                <StatRow label={t('session.details.totalTokens')} value={stat(stats.tokens.total)} />
                {stats.cost === undefined ? null : (
                  <StatRow label={t('session.details.cost')} value={costFormat.format(stats.cost)} />
                )}
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-[0.01em] text-muted-foreground">
                {t('session.details.context')}
              </h3>
              <ContextRow
                usage={stats.contextUsage}
                unavailable={unavailable}
                format={(value) => numberFormat.format(value)}
              />
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold tracking-[0.01em] text-muted-foreground">
                {t('session.details.identity')}
              </h3>
              <IdentityRow
                label={t('session.details.sessionFile')}
                value={stats.sessionFile ?? unavailable}
              />
              <IdentityRow
                label={t('session.details.sessionId')}
                value={stats.sessionId ?? unavailable}
              />
            </section>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="outline" onClick={onCopyLastReply}>
            <Copy data-icon="inline-start" />
            {t('session.details.copyLastReply')}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('session.details.close')}
            </Button>
            <Button onClick={onExport} disabled={exporting}>
              {exporting ? (
                <LoaderCircle data-icon="inline-start" className="animate-spin motion-reduce:animate-none" />
              ) : (
                <Download data-icon="inline-start" />
              )}
              {exporting ? t('session.details.exporting') : t('session.details.export')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
