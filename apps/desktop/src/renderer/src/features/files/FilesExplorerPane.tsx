import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Folder, GitCompare, RefreshCw } from 'lucide-react'
import type { GitStatus } from '@shared/files'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from 'cn'
import { Hint } from '@/features/hints/Hint'
import { ChangesPane } from './ChangesPane'
import { FilesWorkspaceEmpty } from './FilesEmpty'
import { FileTree } from './FileTree'

export function FilesExplorerPane({
  root,
  sessionId,
  onOpenFile
}: {
  root: string
  sessionId?: string
  onOpenFile: (path: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [status, setStatus] = useState<GitStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [view, setView] = useState<'files' | 'changes'>('files')

  const statusByPath = useMemo(
    () =>
      new Map(
        (status?.isRepo ? status.files : []).map((file) => [file.path, file] as const)
      ),
    [status]
  )
  const rootName = root.split('/').filter(Boolean).pop() ?? root

  useEffect(() => {
    if (!root) {
      setStatus(null)
      return
    }
    let cancelled = false
    window.odela.files
      .gitStatus(root)
      .then((next) => {
        if (!cancelled) setStatus(next)
      })
      .catch(() => {
        if (!cancelled) setStatus(null)
      })
    return () => {
      cancelled = true
    }
  }, [root, refreshToken])

  function refresh(): void {
    setRefreshing(true)
    setRefreshToken((token) => token + 1)
    setTimeout(() => setRefreshing(false), 450)
  }

  async function revealRoot(): Promise<void> {
    try {
      await window.odela.files.reveal(root, '')
    } catch (revealError) {
      setError(
        revealError instanceof Error
          ? revealError.message
          : t('panes.files.unableToReveal')
      )
    }
  }

  if (!root) return <FilesWorkspaceEmpty />

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden">
      <header className="flex h-[58px] flex-[0_0_58px] items-center gap-3 border-b border-border px-[14px] pl-[22px]">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Folder className="size-4 shrink-0 text-chart-3" />
          <span className="truncate text-sm text-foreground" title={root}>
            {rootName}
          </span>
        </div>
        <div className="flex items-center rounded-lg border border-border p-0.5">
          <Button
            type="button"
            variant={view === 'files' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-6 px-2 text-[11px]"
            aria-pressed={view === 'files'}
            onClick={() => setView('files')}
          >
            {t('panes.files.viewFiles')}
          </Button>
          <Button
            type="button"
            variant={view === 'changes' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-6 px-2 text-[11px]"
            aria-pressed={view === 'changes'}
            onClick={() => setView('changes')}
          >
            <GitCompare data-icon="inline-start" />
            {t('panes.files.viewChanges')}
          </Button>
        </div>
        <Hint label={t('panes.files.refreshTree')}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="h-[30px] w-8 rounded-lg"
            aria-label={t('panes.files.refreshTree')}
            onClick={refresh}
          >
            <RefreshCw className={cn(refreshing && 'animate-spin')} />
          </Button>
        </Hint>
        <Hint label={t('panes.files.revealInFileManager')}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-[7px] rounded-[9px] border-border bg-surface px-[11px] text-[13px]"
            onClick={() => void revealRoot()}
          >
            <Folder data-icon="inline-start" />
            {t('panes.files.open')}
          </Button>
        </Hint>
      </header>

      {error ? (
        <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="min-h-0 flex-1">
        {view === 'files' ? (
          <FileTree
            root={root}
            selected={null}
            statusByPath={statusByPath}
            refreshToken={refreshToken}
            searchReset={refreshToken}
            reveal={null}
            onOpen={onOpenFile}
            onDirectory={() => undefined}
            onError={setError}
          />
        ) : (
          <ChangesPane root={root} active sessionId={sessionId} />
        )}
      </div>
    </div>
  )
}
