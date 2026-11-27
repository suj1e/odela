import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, FileText, Folder, FolderOpen, Loader2 } from 'lucide-react'
import { cn } from 'cn'
import type { FileEntry, GitFileStatus } from '@shared/files'
import { gitBadge } from './git-display'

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
  depth: number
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
  depth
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

  return (
    <div>
      <button
        type="button"
        aria-expanded={isDirectory ? open : undefined}
        className={cn(
          'flex h-7 w-full items-center gap-1.5 rounded-md pr-2 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground',
          !isDirectory && selected === entry.path && 'bg-muted text-foreground',
          activeDirectory && 'text-foreground'
        )}
        style={{ paddingLeft: 6 + depth * 12 }}
        onClick={() => {
          if (isDirectory) {
            onDirectory(entry.path)
            setOpen((value) => !value)
          } else {
            onOpen(entry.path)
          }
        }}
      >
        {isDirectory ? (
          open ? (
            <ChevronDown className="size-3 shrink-0" />
          ) : (
            <ChevronRight className="size-3 shrink-0" />
          )
        ) : (
          <span className="w-3 shrink-0" />
        )}
        {isDirectory ? (
          open ? (
            <FolderOpen className="size-3.5 shrink-0" />
          ) : (
            <Folder className="size-3.5 shrink-0" />
          )
        ) : (
          <FileText className="size-3.5 shrink-0" />
        )}
        <span className="min-w-0 flex-1 truncate">{entry.name}</span>
        {loading ? <Loader2 className="size-3 shrink-0 animate-spin" /> : null}
        {badge ? (
          <span
            className={cn('w-3 shrink-0 text-center font-mono text-[10px] font-semibold', badge.tone)}
            title={badge.label}
          >
            {badge.letter}
          </span>
        ) : null}
      </button>

      {isDirectory && open ? (
        children === null ? null : children.length === 0 ? (
          <p
            className="py-1 text-[10px] text-muted-foreground"
            style={{ paddingLeft: 24 + depth * 12 }}
          >
            空目录
          </p>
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
              depth={depth + 1}
            />
          ))
        )
      ) : null}
    </div>
  )
}

export function FileTree(props: FileTreeProps): React.JSX.Element {
  const { root, refreshToken, onError } = props
  const [entries, setEntries] = useState<FileEntry[] | null>(null)
  const [loading, setLoading] = useState(false)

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
    <div className="p-1">
      {entries?.map((entry) => (
        <TreeNode key={entry.path} {...props} entry={entry} depth={0} />
      ))}
      {entries && entries.length === 0 && !loading ? (
        <p className="px-2 py-2 text-xs text-muted-foreground">空目录</p>
      ) : null}
      {loading && !entries ? (
        <div className="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          读取文件…
        </div>
      ) : null}
    </div>
  )
}
