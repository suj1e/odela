import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { GitBranch, GitFork, History, RefreshCw, RotateCcw, Tag } from 'lucide-react'
import type { WorkspaceSessionEntry, WorkspaceSessionTree } from '@shared/protocol'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from 'cn'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

export function HistoryPane({
  sessionId,
  onChanged
}: {
  sessionId: string
  onChanged: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [tree, setTree] = useState<WorkspaceSessionTree | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [labelEntry, setLabelEntry] = useState<WorkspaceSessionEntry | null>(null)
  const [label, setLabel] = useState('')
  const [canBranch, setCanBranch] = useState(true)
  const [canFork, setCanFork] = useState(true)
  const [harnessId, setHarnessId] = useState<string>('')

  async function load(): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      const [nextTree, snapshot] = await Promise.all([
        window.odela.core.tree(sessionId),
        window.odela.core.snapshot(sessionId)
      ])
      setTree(nextTree)
      setCanBranch(snapshot.capabilities?.branch ?? true)
      setCanFork(snapshot.capabilities?.fork ?? true)
      setHarnessId(snapshot.session.harnessId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('session.history.readFailed'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  async function act(action: 'restore' | 'branch' | 'fork', entry: WorkspaceSessionEntry): Promise<void> {
    setBusy(true)
    setError(null)
    try {
      if (action === 'restore') await window.odela.core.navigate(sessionId, entry.id)
      else if (action === 'branch') await window.odela.core.branch(sessionId, entry.id)
      else await window.odela.core.fork(sessionId, entry.id)
      await load()
      onChanged()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('session.history.actionFailed'))
    } finally {
      setBusy(false)
    }
  }

  async function saveLabel(): Promise<void> {
    if (!labelEntry) return
    setBusy(true)
    setError(null)
    try {
      await window.odela.core.label(sessionId, labelEntry.id, label.trim())
      setLabelEntry(null)
      await load()
      onChanged()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('session.history.labelSaveFailed'))
    } finally {
      setBusy(false)
    }
  }

  const entries = tree?.entries ?? []
  const depth = new Map<string, number>()
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  for (const entry of entries) {
    let level = 0
    let parent = entry.parentId ? byId.get(entry.parentId) : undefined
    while (parent && level < entries.length) {
      level += 1
      parent = parent.parentId ? byId.get(parent.parentId) : undefined
    }
    depth.set(entry.id, level)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3">
        <History className="size-3.5 text-muted-foreground" />
        <span className="text-xs font-medium">{t('session.history.header')}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto"
          aria-label={t('session.history.refresh')}
          onClick={() => void load()}
        >
          <RefreshCw className={cn(loading && 'animate-spin')} />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {error ? (
          <Alert variant="destructive" className="mb-2">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {loading && !tree ? (
          <div className="flex flex-col gap-2 px-2 py-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-4 w-32" />
          </div>
        ) : null}
        {!loading && entries.length === 0 ? (
          <Empty className="border-0 p-4 md:p-4">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <History />
              </EmptyMedia>
              <EmptyTitle className="text-sm">{t('session.history.empty')}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : null}
        {entries.map((entry) => (
          <div
            key={entry.id}
            className="group flex min-h-8 items-center gap-1 rounded-md pr-1 text-xs hover:bg-muted"
            style={{ paddingLeft: 6 + (depth.get(entry.id) ?? 0) * 14 }}
          >
            <span className="min-w-0 flex-1 truncate">
              <span className="text-muted-foreground">{entry.kind}</span>
              {entry.label ? ` · ${entry.label}` : entry.text ? ` · ${entry.text}` : ''}
            </span>
            {entry.id === tree?.leafId ? (
              <Badge variant="secondary" className="shrink-0 px-1 text-[10px] font-normal">
                leaf
              </Badge>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="opacity-0 group-hover:opacity-100"
                  aria-label={t('session.history.actionsAria')}
                  disabled={busy}
                >
                  <RotateCcw />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    disabled={entry.id === tree?.leafId}
                    onSelect={() => void act('restore', entry)}
                  >
                    <RotateCcw />
                    {t('session.history.restore')}
                  </DropdownMenuItem>
                  {canBranch ? (
                    <DropdownMenuItem
                      disabled={entry.id === tree?.leafId}
                      onSelect={() => void act('branch', entry)}
                    >
                      <GitBranch />
                      {t('session.history.branch')}
                    </DropdownMenuItem>
                  ) : null}
                  {canFork && (harnessId !== 'pi' || entry.kind === 'user') ? (
                    <DropdownMenuItem onSelect={() => void act('fork', entry)}>
                      <GitFork />
                      {t('session.history.fork')}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuGroup>
                {canBranch ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuItem onSelect={() => {
                        setLabelEntry(entry)
                        setLabel(entry.label ?? '')
                      }}>
                        <Tag />
                        {t('session.history.setLabel')}
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
      </div>

      <Dialog open={Boolean(labelEntry)} onOpenChange={(next) => !next && setLabelEntry(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('session.history.labelDialogTitle')}</DialogTitle>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="history-label" className="sr-only">
                {t('session.history.label')}
              </FieldLabel>
              <Input
                id="history-label"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                placeholder={t('session.history.labelPlaceholder')}
                autoFocus
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLabelEntry(null)}>{t('session.history.cancel')}</Button>
            <Button disabled={busy} onClick={() => void saveLabel()}>{t('session.history.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
