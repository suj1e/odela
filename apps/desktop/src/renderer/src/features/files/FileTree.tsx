import { useEffect, useState } from 'react'
import { ChevronRight, FileText, Folder, Loader2 } from 'lucide-react'
import { Icon } from '@iconify/react'
import { iconName, loadFileIcons, type VscodeIconsApi } from './file-icons'
import { cn } from 'cn'
import type { FileEntry, GitFileStatus } from '@shared/files'
import { Button } from '@/components/ui/button'
import { Empty, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { gitBadge } from './git-display'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@/components/ui/collapsible'

export interface RevealTarget {
  path: string
  token: number
}

interface FileTreeProps {
  root: string
  selected: string | null
  statusByPath: Map<string, GitFileStatus>
  refreshToken: number
  reveal: RevealTarget | null
  onOpen: (path: string) => void
  onDirectory: (path: string) => void
  onError: (message: string) => void
}

interface TreeNodeProps extends FileTreeProps {
  entry: FileEntry
  iconApi: VscodeIconsApi | null
}

function TreeNode({
  root,
  selected,
  statusByPath,
  refreshToken,
  reveal,
  onOpen,
  onDirectory,
  onError,
  entry,
  iconApi
}: TreeNodeProps): React.JSX.Element {
  const isDirectory = entry.type === 'directory'
  const [open, setOpen] = useState(false)
  const [children, setChildren] = useState<FileEntry[] | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!reveal || !isDirectory) return
    if (reveal.path === entry.path || reveal.path.startsWith(`${entry.path}/`)) setOpen(true)
  }, [reveal, isDirectory, entry.path])

  useEffect(() => {
    if (!open || !isDirectory) return
    let cancelled = false
    setLoading(true)
    window.odela.files
      .list(root, entry.path)
      .then((next) => {
        if (!cancelled) setChildren(next)
      })
      .catch((loadError: unknown) => {
        if (!cancelled) onError(loadError instanceof Error ? loadError.message : '无法读取目录')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, isDirectory, root, entry.path, refreshToken, onError])

  const status = statusByPath.get(entry.path)
  const badge = status ? gitBadge(status.kind) : null
  const activeDirectory = isDirectory && reveal?.path === entry.path

  if (!isDirectory) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-current={selected === entry.path ? 'true' : undefined}
        className={cn(
          'h-7 w-full justify-start gap-1.5 px-2 text-left text-xs font-normal text-muted-foreground hover:bg-muted hover:text-foreground',
          selected === entry.path && 'bg-accent text-accent-foreground'
        )}
        onClick={() => onOpen(entry.path)}
      >
        <span data-icon="inline-start" className="flex size-3.5 shrink-0 items-center justify-center">
          {iconApi ? (
            <Icon
              icon={iconName(iconApi.getIconForFile(entry.name) ?? iconApi.DEFAULT_FILE)}
              width={14}
              height={14}
              className="size-3.5"
            />
          ) : (
            <FileText className="size-3.5" />
          )}
        </span>
        <span className="min-w-0 flex-1 truncate">{entry.name}</span>
        {badge ? (
          <span
            className={cn('w-3 shrink-0 text-center font-mono text-[10px] font-semibold', badge.tone)}
            title={badge.label}
          >
            {badge.letter}
          </span>
        ) : null}
      </Button>
    )
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) onDirectory(entry.path)
      }}
      className="group/folder"
    >
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(
            'h-7 w-full justify-start gap-1.5 px-2 text-left text-xs font-normal text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-transparent aria-expanded:hover:bg-muted',
            activeDirectory && 'text-foreground'
          )}
        >
          <ChevronRight
            data-icon="inline-start"
            className="size-3.5 shrink-0 transition-transform group-data-[state=open]/folder:rotate-90"
          />
          <span className="flex size-3.5 shrink-0 items-center justify-center">
            {iconApi ? (
              <Icon
                icon={iconName(
                  open ? iconApi.getIconForOpenFolder(entry.name) : iconApi.getIconForFolder(entry.name)
                )}
                width={14}
                height={14}
                className="size-3.5"
              />
            ) : (
              <Folder className="size-3.5" />
            )}
          </span>
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
          {loading ? <Loader2 className="size-3.5 shrink-0 animate-spin" /> : null}
          {badge ? (
            <span
              className={cn('w-3 shrink-0 text-center font-mono text-[10px] font-semibold', badge.tone)}
              title={badge.label}
            >
              {badge.letter}
            </span>
          ) : null}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="ml-4 flex flex-col">
          {children === null ? null : children.length === 0 ? (
            <p className="py-1 text-[10px] text-muted-foreground">空目录</p>
          ) : (
            children.map((child) => (
              <TreeNode
                key={child.path}
                root={root}
                selected={selected}
                statusByPath={statusByPath}
                refreshToken={refreshToken}
                reveal={reveal}
                onOpen={onOpen}
                onDirectory={onDirectory}
                onError={onError}
                entry={child}
                iconApi={iconApi}
              />
            ))
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

export function FileTree(props: FileTreeProps): React.JSX.Element {
  const { root, refreshToken, onError } = props
  const [entries, setEntries] = useState<FileEntry[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [iconApi, setIconApi] = useState<VscodeIconsApi | null>(null)

  useEffect(() => {
    let cancelled = false
    void loadFileIcons()
      .then((api) => {
        if (!cancelled) setIconApi(api)
      })
      .catch(() => {
        // The generic file/folder fallback remains available.
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!root) {
      setEntries(null)
      return
    }
    let cancelled = false
    setLoading(true)
    window.odela.files
      .list(root, '')
      .then((next) => {
        if (!cancelled) setEntries(next)
      })
      .catch((loadError: unknown) => {
        if (!cancelled) onError(loadError instanceof Error ? loadError.message : '无法读取目录')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [root, refreshToken, onError])

  return (
    <div className="w-full text-left p-1">
      {entries?.map((entry) => (
        <TreeNode key={entry.path} {...props} entry={entry} iconApi={iconApi} />
      ))}
      {entries && entries.length === 0 && !loading ? (
        <Empty className="gap-1 border-0 p-3 md:p-3">
          <EmptyTitle className="text-xs font-normal text-muted-foreground">空目录</EmptyTitle>
        </Empty>
      ) : null}
      {loading && !entries ? (
        <div className="flex flex-col gap-2 px-2 py-2">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ) : null}
    </div>
  )
}
