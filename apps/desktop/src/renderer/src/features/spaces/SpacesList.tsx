import { useEffect, useState } from 'react'
import {
  Boxes,
  ChevronRight,
  Folder,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X
} from 'lucide-react'
import type { WorkspaceSession } from '@shared/protocol'
import type { Space } from '@shared/spaces'
import { filterSessions } from '@shared/spaces'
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from 'cn'
import { AddSpaceDialog } from './AddSpaceDialog'

const STATUS_COLORS: Record<WorkspaceSession['status'], string> = {
  running: 'bg-emerald-400',
  idle: 'bg-muted-foreground/50',
  failed: 'bg-red-400',
  disconnected: 'bg-amber-400'
}

export function SpacesList({
  sessions = [],
  activeSpaceId = null,
  selectedSessionId = null,
  onSelectSpace,
  onSelectSession
}: {
  sessions?: readonly WorkspaceSession[]
  activeSpaceId?: string | null
  selectedSessionId?: string | null
  onSelectSpace?: (space: Space) => void
  onSelectSession?: (space: Space, session: WorkspaceSession) => void
}): React.JSX.Element {
  const [spaces, setSpaces] = useState<Space[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [expandedId, setExpandedId] = useState<string | null>(activeSpaceId)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Space | null>(null)
  const [deleting, setDeleting] = useState<Space | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    window.odela.spaces
      .list()
      .then((next: Space[]) => {
        if (!active) return
        setSpaces(next)
        setLoading(false)
      })
      .catch((error: unknown) => {
        if (!active) return
        setLoadError(error instanceof Error ? error.message : '无法读取本地 spaces')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadToken])

  useEffect(() => {
    if (activeSpaceId) setExpandedId(activeSpaceId)
  }, [activeSpaceId])

  async function openSpace(space: Space): Promise<void> {
    if (expandedId === space.id) {
      setExpandedId(null)
      return
    }
    setActionError(null)
    try {
      const selected = await window.odela.spaces.select(space.id)
      setSpaces((current) =>
        current.map((item) => (item.id === selected.id ? selected : item))
      )
      setExpandedId(selected.id)
      onSelectSpace?.(selected)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '无法打开 space')
    }
  }

  function handleSaved(saved: Space): void {
    const created = editing === null
    setSpaces((current) =>
      current.some((item) => item.id === saved.id)
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [...current, saved]
    )
    if (created) {
      setExpandedId(saved.id)
      onSelectSpace?.(saved)
    }
    setEditing(null)
    setActionError(null)
  }

  async function chooseSession(space: Space, session: WorkspaceSession): Promise<void> {
    setActionError(null)
    onSelectSession?.(space, session)
    try {
      const updated = await window.odela.spaces.update(space.id, {
        lastSessionId: session.id
      })
      setSpaces((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      )
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '无法记录上次会话')
    }
  }

  async function deleteSpace(): Promise<void> {
    if (!deleting) return
    setBusyId(deleting.id)
    setActionError(null)
    try {
      const next = await window.odela.spaces.delete(deleting.id)
      setSpaces(next)
      if (expandedId === deleting.id) setExpandedId(null)
      setDeleting(null)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '无法删除 space')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          <Boxes className="size-3" />
          Spaces
          <Badge variant="outline" className="text-[10px]">
            {spaces.length}
          </Badge>
        </div>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="添加 space"
          title="添加 space"
          onClick={() => {
            setEditing(null)
            setDialogOpen(true)
          }}
        >
          <Plus className="size-3.5" />
        </Button>
      </div>

      {loadError ? (
        <div className="grid gap-1.5 rounded-md border border-destructive/30 px-2 py-2">
          <p className="text-[11px] text-destructive">{loadError}</p>
          <Button
            size="xs"
            variant="outline"
            className="w-fit"
            onClick={() => setReloadToken((token) => token + 1)}
          >
            重试
          </Button>
        </div>
      ) : null}

      {actionError ? (
        <div className="flex items-start gap-1.5 rounded-md border border-destructive/30 px-2 py-1.5">
          <p className="min-w-0 flex-1 text-[11px] text-destructive">{actionError}</p>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="关闭错误提示"
            onClick={() => setActionError(null)}
          >
            <X className="size-3" />
          </Button>
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 px-2 py-3 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          加载 spaces…
        </div>
      ) : null}

      {!loading && !loadError && spaces.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-md border border-dashed border-border px-3 py-4 text-center">
          <Boxes className="size-4 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">还没有本地 space。</p>
          <Button
            size="xs"
            variant="outline"
            className="gap-1"
            onClick={() => {
              setEditing(null)
              setDialogOpen(true)
            }}
          >
            <Plus className="size-3" />
            添加文件夹
          </Button>
        </div>
      ) : null}

      {!loading
        ? spaces.map((space) => (
            <SpaceRow
              key={space.id}
              space={space}
              sessions={sessions}
              expanded={expandedId === space.id}
              selectedSessionId={selectedSessionId}
              busy={busyId === space.id}
              onToggle={(target) => void openSpace(target)}
              onEdit={(target) => {
                setEditing(target)
                setDialogOpen(true)
              }}
              onDelete={(target) => setDeleting(target)}
              onSelectSession={(target, session) => void chooseSession(target, session)}
            />
          ))
        : null}

      <AddSpaceDialog
        open={dialogOpen}
        space={editing}
        onOpenChange={(open) => {
          setDialogOpen(open)
          if (!open) setEditing(null)
        }}
        onSaved={handleSaved}
      />

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除 space</DialogTitle>
            <DialogDescription>
              移除「{deleting?.name ?? ''}」只会删除本地绑定，不会删除文件夹或任何会话。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={busyId !== null}
              onClick={() => setDeleting(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busyId !== null}
              onClick={() => void deleteSpace()}
            >
              {busyId !== null ? <Loader2 className="animate-spin" /> : <Trash2 />}
              删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function SpaceRow({
  space,
  sessions,
  expanded,
  selectedSessionId,
  busy,
  onToggle,
  onEdit,
  onDelete,
  onSelectSession
}: {
  space: Space
  sessions: readonly WorkspaceSession[]
  expanded: boolean
  selectedSessionId: string | null
  busy: boolean
  onToggle: (space: Space) => void
  onEdit: (space: Space) => void
  onDelete: (space: Space) => void
  onSelectSession: (space: Space, session: WorkspaceSession) => void
}): React.JSX.Element {
  const matches = filterSessions(space, sessions).sort((a, b) => b.lastSeq - a.lastSeq)
  const lastSessionVisible =
    space.lastSessionId !== null && matches.some((session) => session.id === space.lastSessionId)

  return (
    <div className="grid gap-0.5">
      <div
        className={cn(
          'group flex items-center gap-0.5 rounded-md pr-1',
          expanded && 'bg-secondary/40'
        )}
      >
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          aria-expanded={expanded}
          onClick={() => onToggle(space)}
        >
          <ChevronRight
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform',
              expanded && 'rotate-90'
            )}
          />
          <Folder className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-xs font-medium">{space.name}</span>
              <Badge
                variant={space.harness === 'omp' ? 'secondary' : 'outline'}
                className="px-1.5 text-[9px] uppercase"
              >
                {space.harness}
              </Badge>
            </span>
            <span
              className="block truncate text-[10px] text-muted-foreground"
              title={space.folder}
            >
              {space.folder}
            </span>
          </span>
          <Badge variant="outline" className="text-[9px] tabular-nums">
            {matches.length}
          </Badge>
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon-xs"
              variant="ghost"
              className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
              aria-label={`管理 ${space.name}`}
              disabled={busy}
            >
              <MoreHorizontal className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onEdit(space)}>
              <Pencil className="size-3.5" />
              编辑
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(space)}>
              <Trash2 className="size-3.5" />
              删除
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {expanded ? (
        <div className="ml-2 grid gap-0.5 border-l border-border pl-2">
          {matches.length === 0 ? (
            <p className="px-2 py-2 text-[11px] leading-relaxed text-muted-foreground">
              {sessions.length === 0
                ? '还没有可用的本地会话。'
                : `这个文件夹下还没有 ${space.harness} 会话。`}
            </p>
          ) : (
            matches.map((session) => (
              <button
                key={session.id}
                type="button"
                onClick={() => onSelectSession(space, session)}
                className={cn(
                  'flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
                  selectedSessionId === session.id && 'bg-secondary'
                )}
              >
                <MessageSquare className="size-3 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px]">
                    {session.title || session.cwd}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <span
                      className={cn('size-1.5 rounded-full', STATUS_COLORS[session.status])}
                    />
                    {session.status}
                    {session.id === space.lastSessionId ? ' · 上次' : ''}
                  </span>
                </span>
              </button>
            ))
          )}

          {space.lastSessionId && !lastSessionVisible ? (
            <p className="px-2 py-1 text-[10px] text-muted-foreground">上次会话已不在列表中。</p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
