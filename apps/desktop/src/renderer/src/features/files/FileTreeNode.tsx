import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Loader2 } from 'lucide-react'
import type { FileEntry } from '@shared/files'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@/components/ui/collapsible'
import { cn } from 'cn'
import { Hint } from '@/features/hints/Hint'
import type { FileTreeProps } from './FileTree'
import { FileIcon } from './FileIcon'
import { gitBadge } from './git-display'
import type { VscodeIconsApi } from './file-icons'

interface TreeNodeProps extends FileTreeProps {
  entry: FileEntry
  iconApi: VscodeIconsApi | null
}

export function TreeNode({
  root,
  selected,
  statusByPath,
  refreshToken,
  searchReset,
  reveal,
  onOpen,
  onDirectory,
  onError,
  entry,
  iconApi
}: TreeNodeProps): React.JSX.Element {
  const { t } = useTranslation()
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
        if (!cancelled) onError(loadError instanceof Error ? loadError.message : t('panes.files.unableToReadDirectory'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, isDirectory, root, entry.path, refreshToken, onError, t])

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
          'h-[30px] w-full justify-start gap-2 rounded-[7px] px-2 text-left text-[13px] font-normal text-muted-foreground hover:bg-muted hover:text-foreground',
          selected === entry.path && 'bg-accent text-accent-foreground'
        )}
        onClick={() => onOpen(entry.path)}
      >
        <span className="flex size-4 shrink-0 items-center justify-center">
          <FileIcon name={entry.name} iconApi={iconApi} />
        </span>
        <span className="min-w-0 flex-1 truncate">{entry.name}</span>
        {badge ? (
          <Hint label={t(badge.labelKey)}>
            <span className={cn('w-3 shrink-0 text-center font-mono text-[10px] font-semibold', badge.tone)}>
              {badge.letter}
            </span>
          </Hint>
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
    >
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(
            'h-[30px] w-full justify-start gap-2 rounded-[7px] px-2 text-left text-[13px] font-normal text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-transparent aria-expanded:hover:bg-muted',
            activeDirectory && 'text-foreground'
          )}
        >
          <ChevronRight
            data-icon="inline-start"
            className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-90')}
          />
          <span className="flex size-4 shrink-0 items-center justify-center">
            <FileIcon name={entry.name} directory open={open} iconApi={iconApi} />
          </span>
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
          {loading ? <Loader2 className="size-3.5 shrink-0 animate-spin" /> : null}
          {badge ? (
            <Hint label={t(badge.labelKey)}>
              <span className={cn('w-3 shrink-0 text-center font-mono text-[10px] font-semibold', badge.tone)}>
                {badge.letter}
              </span>
            </Hint>
          ) : null}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="ml-[14px] flex flex-col">
          {children === null ? null : children.length === 0 ? (
            <p className="py-1 text-[10px] text-muted-foreground">{t('panes.files.emptyDirectory')}</p>
          ) : (
            children.map((child) => (
              <TreeNode
                key={child.path}
                root={root}
                selected={selected}
                statusByPath={statusByPath}
                refreshToken={refreshToken}
                searchReset={searchReset}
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

