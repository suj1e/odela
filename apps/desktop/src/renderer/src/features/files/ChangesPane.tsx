import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  GitBranch,
  Loader2,
  RefreshCw
} from 'lucide-react'
import { cn } from 'cn'
import type { GitDiff, GitStatus } from '@shared/files'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { ChangesList } from './ChangesList'
import { DiffView } from './DiffView'

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export function ChangesPane({ root }: { root: string }): React.JSX.Element {
  const [status, setStatus] = useState<GitStatus | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [staged, setStaged] = useState(false)
  const [diff, setDiff] = useState<GitDiff | null>(null)
  const [loadingStatus, setLoadingStatus] = useState(false)
  const [loadingDiff, setLoadingDiff] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setStatus(null)
    setSelected(null)
    setStaged(false)
    setDiff(null)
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
        setError(errorMessage(loadError, '无法读取 git 状态'))
      })
      .finally(() => {
        if (!cancelled) setLoadingStatus(false)
      })
    return () => {
      cancelled = true
    }
  }, [root, reloadToken])

  const selectedFile = useMemo(
    () => status?.files.find((file) => file.path === selected) ?? null,
    [status, selected]
  )

  useEffect(() => {
    if (!status) return
    if (selected && status.files.some((file) => file.path === selected)) return
    setSelected(status.files[0]?.path ?? null)
  }, [status, selected])

  useEffect(() => {
    setStaged(false)
  }, [selected])

  useEffect(() => {
    if (!root || !selected || !selectedFile) {
      setDiff(null)
      return
    }
    let cancelled = false
    setLoadingDiff(true)
    window.odela.files
      .gitDiff(root, {
        path: selected,
        staged: staged && !selectedFile.untracked,
        untracked: selectedFile.untracked
      })
      .then((next) => {
        if (cancelled) return
        setDiff(next)
        setError(null)
      })
      .catch((diffError: unknown) => {
        if (cancelled) return
        setDiff(null)
        setError(errorMessage(diffError, '无法读取 diff'))
      })
      .finally(() => {
        if (!cancelled) setLoadingDiff(false)
      })
    return () => {
      cancelled = true
    }
  }, [root, selected, selectedFile, staged])

  const stats = useMemo(() => {
    if (!diff) return null
    let added = 0
    let removed = 0
    for (const line of diff.text.split('\n')) {
      if (line.startsWith('+++') || line.startsWith('---')) continue
      if (line.startsWith('+')) added += 1
      else if (line.startsWith('-')) removed += 1
    }
    return { added, removed }
  }, [diff])

  if (!root) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        先选择左侧一个会话，Changes 会使用该会话的 workspace。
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
              ? '读取 git…'
              : '不是 git 仓库'}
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
            {status.files.length} 个变更
          </Badge>
        ) : null}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="刷新变更"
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
          {loadingStatus ? '读取 git 状态…' : '没有 git 状态'}
        </div>
      ) : !status.isRepo ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-4 text-center text-xs text-muted-foreground">
          当前 workspace 不是 git 仓库，无法列出变更。
        </div>
      ) : status.files.length === 0 ? (
        <Empty className="min-h-0 flex-1 border-0">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Check />
            </EmptyMedia>
            <EmptyTitle className="text-sm">工作区没有未提交的变更</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex min-h-0 flex-1">
          <ChangesList
            files={status.files}
            selected={selected}
            onSelect={(path) => {
              setSelected(path)
              setStaged(false)
            }}
          />

          <div className="flex min-w-0 flex-1 flex-col">
            {selectedFile ? (
              <>
                <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border px-3">
                  <span className="min-w-0 flex-1 truncate text-xs">{selectedFile.path}</span>
                  {loadingDiff ? (
                    <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                  ) : null}
                  {stats ? (
                    <span className="shrink-0 font-mono text-[10px]">
                      <span className="text-chart-2">+{stats.added}</span>{' '}
                      <span className="text-destructive">−{stats.removed}</span>
                    </span>
                  ) : null}
                  {selectedFile.untracked ? (
                    <Badge variant="outline" className="text-[10px]">
                      未跟踪
                    </Badge>
                  ) : selectedFile.staged ? (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        size="xs"
                        variant={staged ? 'ghost' : 'secondary'}
                        onClick={() => setStaged(false)}
                      >
                        全部
                      </Button>
                      <Button
                        size="xs"
                        variant={staged ? 'secondary' : 'ghost'}
                        onClick={() => setStaged(true)}
                      >
                        已暂存
                      </Button>
                    </div>
                  ) : null}
                </div>
                {diff?.truncated ? (
                  <div className="border-b border-border px-3 py-1 text-[10px] text-muted-foreground">
                    diff 过长，已截断显示。
                  </div>
                ) : null}
                {diff && diff.text ? (
                  <DiffView text={diff.text} />
                ) : (
                  <div className="flex min-h-0 flex-1 items-center justify-center p-4 text-center text-xs text-muted-foreground">
                    {loadingDiff
                      ? '读取 diff…'
                      : '没有可显示的差异（二进制文件或内容未变化）。'}
                  </div>
                )}
              </>
            ) : (
              <div className="flex min-h-0 flex-1 items-center justify-center p-4 text-center text-xs text-muted-foreground">
                选择左侧文件查看 diff。
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
