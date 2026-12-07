import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  GitBranch,
  GitCommit,
  Loader2,
  RefreshCw
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import type { GitStatus } from '@shared/files'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { ChangeDiffDialog } from './ChangeDiffDialog'
import { ChangesList } from './ChangesList'

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function ChangesPane({
  root,
  active = false,
  sessionId
}: {
  root: string
  active?: boolean
  sessionId?: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const [status, setStatus] = useState<GitStatus | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [loadingStatus, setLoadingStatus] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [commitOpen, setCommitOpen] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [commitError, setCommitError] = useState<string | null>(null)
  const previousActive = useRef(active)

  useEffect(() => {
    if (active && !previousActive.current) setReloadToken((token) => token + 1)
    previousActive.current = active
  }, [active])

  useEffect(() => {
    setStatus(null)
    setSelected(null)
    setDetailOpen(false)
    setError(null)
  }, [root])

  useEffect(() => {
    if (!root) return
    let cancelled = false
    setLoadingStatus(true)
    window.odela.files
      .gitStatus(root)
      .then((next) => {
        if (cancelled) return
        setStatus(next)
        setError(null)
      })
      .catch((loadError: unknown) => {
        if (cancelled) return
        setStatus(null)
        setError(errorMessage(loadError, t('panes.files.unableToReadGitStatus')))
      })
      .finally(() => {
        if (!cancelled) setLoadingStatus(false)
      })
    return () => {
      cancelled = true
    }
  }, [root, reloadToken, t])

  useEffect(() => {
    if (!status) return
    if (selected && status.files.some((file) => file.path === selected)) return
    setSelected(status.files[0]?.path ?? null)
  }, [selected, status])

  async function commit(): Promise<void> {
    if (!sessionId || committing) return
    setCommitting(true)
    setCommitError(null)
    try {
      await window.odela.core.prompt(sessionId, '/commit')
      setCommitOpen(false)
      setReloadToken((token) => token + 1)
    } catch (reason) {
      setCommitError(reason instanceof Error ? reason.message : t('panes.files.commitFailed'))
    } finally {
      setCommitting(false)
    }
  }

  useEffect(() => {
    if (status && (!status.isRepo || status.files.length === 0)) setDetailOpen(false)
  }, [status])

  if (!root) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        {t('panes.files.noWorkspace')}
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-2">
        <GitBranch className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate text-xs">
          {status?.isRepo
            ? (status.branch ?? (status.detached ? 'detached HEAD' : 'HEAD'))
            : loadingStatus
              ? t('panes.files.readingGit')
              : t('panes.files.notGitRepo')}
        </span>
        {status?.isRepo && (status.ahead > 0 || status.behind > 0) ? (
          <span className="flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
            {status.ahead > 0 ? (
              <span className="flex items-center gap-0.5">
                <ArrowUp className="size-3" />
                {status.ahead}
              </span>
            ) : null}
            {status.behind > 0 ? (
              <span className="flex items-center gap-0.5">
                <ArrowDown className="size-3" />
                {status.behind}
              </span>
            ) : null}
          </span>
        ) : null}
        <span className="flex-1" />
        {status?.isRepo && status.files.length > 0 ? (
          <Badge variant="secondary" className="text-[10px]">
            {t('panes.files.fileCount', { count: status.files.length })}
          </Badge>
        ) : null}
        {sessionId && status?.isRepo && status.files.length > 0 ? (
          <Button
            variant="outline"
            size="sm"
            className="h-7"
            onClick={() => {
              setCommitError(null)
              setCommitOpen(true)
            }}
          >
            <GitCommit data-icon="inline-start" />
            {t('panes.files.commit')}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('panes.files.refreshChanges')}
          onClick={() => setReloadToken((token) => token + 1)}
        >
          <RefreshCw className={cn(loadingStatus && 'animate-spin')} />
        </Button>
      </div>

      {error ? (
        <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {!status ? (
        <div className="flex min-h-0 flex-1 items-center justify-center gap-2 text-xs text-muted-foreground">
          {loadingStatus ? <Loader2 className="size-4 animate-spin" /> : null}
          {loadingStatus ? t('panes.files.readingGit') : t('panes.files.noGitStatus')}
        </div>
      ) : !status.isRepo ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-4 text-center text-xs text-muted-foreground">
          {t('panes.files.notRepoHint')}
        </div>
      ) : status.files.length === 0 ? (
        <Empty className="min-h-0 flex-1 border-0">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Check />
            </EmptyMedia>
            <EmptyTitle className="text-sm">{t('panes.files.noChanges')}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <ChangesList
            files={status.files}
            selected={selected}
            onSelect={(path) => {
              setSelected(path)
              setDetailOpen(true)
            }}
          />
          <ChangeDiffDialog
            open={detailOpen}
            onOpenChange={setDetailOpen}
            root={root}
            files={status.files}
            selectedPath={selected}
            onSelectPath={setSelected}
          />
        </div>
      )}

      <Dialog open={commitOpen} onOpenChange={(next) => !committing && setCommitOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('panes.files.commitTitle')}</DialogTitle>
            <DialogDescription>{t('panes.files.commitDescription')}</DialogDescription>
          </DialogHeader>
          {commitError ? (
            <Alert variant="destructive">
              <AlertDescription>{commitError}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button variant="outline" disabled={committing} onClick={() => setCommitOpen(false)}>
              {t('panes.files.commitCancel')}
            </Button>
            <Button disabled={committing} onClick={() => void commit()}>
              {committing ? (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              ) : (
                <GitCommit data-icon="inline-start" />
              )}
              {t('panes.files.commitConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
