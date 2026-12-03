import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Search } from 'lucide-react'
import {
  FILES_SEARCH_LIMIT,
  type FileEntry,
  type GitFileStatus
} from '@shared/files'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from 'cn'
import type { VscodeIconsApi } from './file-icons'
import { FileIcon } from './FileIcon'
import { gitBadge } from './git-display'

interface SearchNode extends FileEntry {
  children: SearchNode[]
}

interface FileSearchResultsProps {
  results: FileEntry[] | null
  searching: boolean
  selected: string | null
  iconApi: VscodeIconsApi | null
  statusByPath: Map<string, GitFileStatus>
  onOpen: (path: string) => void
}

function parentOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
}

function buildTree(results: FileEntry[]): SearchNode[] {
  const roots: SearchNode[] = []
  const directories = new Map<string, SearchNode>()

  function ensureDirectory(path: string): SearchNode[] {
    if (!path) return roots
    const existing = directories.get(path)
    if (existing) return existing.children

    const node: SearchNode = {
      name: path.slice(path.lastIndexOf('/') + 1),
      path,
      type: 'directory',
      children: []
    }
    directories.set(path, node)
    const siblings = ensureDirectory(parentOf(path))
    siblings.push(node)
    return node.children
  }

  for (const result of results) {
    if (result.type === 'directory') {
      ensureDirectory(result.path)
      continue
    }
    const siblings = ensureDirectory(parentOf(result.path))
    if (!siblings.some((node) => node.path === result.path)) {
      siblings.push({ ...result, children: [] })
    }
  }

  function sort(nodes: SearchNode[]): void {
    nodes.sort((left, right) => {
      if (left.type !== right.type) return left.type === 'directory' ? -1 : 1
      return left.name.localeCompare(right.name)
    })
    for (const node of nodes) sort(node.children)
  }
  sort(roots)
  return roots
}

interface SearchRowsProps {
  nodes: SearchNode[]
  depth: number
  selected: string | null
  iconApi: VscodeIconsApi | null
  statusByPath: Map<string, GitFileStatus>
  onOpen: (path: string) => void
}

function SearchRows({
  nodes,
  depth,
  selected,
  iconApi,
  statusByPath,
  onOpen
}: SearchRowsProps): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <>
      {nodes.map((node) => {
        const status = statusByPath.get(node.path)
        const badge = status ? gitBadge(status.kind) : null
        if (node.type === 'directory') {
          return (
            <SearchFolder
              key={node.path}
              node={node}
              depth={depth}
              selected={selected}
              iconApi={iconApi}
              statusByPath={statusByPath}
              onOpen={onOpen}
            />
          )
        }
        return (
          <Button
            key={node.path}
            type="button"
            variant="ghost"
            size="sm"
            data-compact-row
            aria-current={selected === node.path ? 'true' : undefined}
            className={cn(
              'h-[30px] w-full justify-start gap-2 rounded-[7px] px-2 text-left text-[13px] font-normal text-muted-foreground hover:bg-muted hover:text-foreground',
              selected === node.path && 'bg-accent text-accent-foreground'
            )}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            onClick={() => onOpen(node.path)}
          >
            <span className="flex size-4 shrink-0 items-center justify-center">
              <FileIcon name={node.name} iconApi={iconApi} />
            </span>
            <span className="min-w-0 flex-1 truncate">{node.name}</span>
            {badge ? (
              <span
                className={cn('shrink-0 font-mono text-[10px] font-semibold', badge.tone)}
                title={t(badge.labelKey)}
              >
                {badge.letter}
              </span>
            ) : null}
          </Button>
        )
      })}
    </>
  )
}

interface SearchFolderProps {
  node: SearchNode
  depth: number
  selected: string | null
  iconApi: VscodeIconsApi | null
  statusByPath: Map<string, GitFileStatus>
  onOpen: (path: string) => void
}

function SearchFolder({
  node,
  depth,
  selected,
  iconApi,
  statusByPath,
  onOpen
}: SearchFolderProps): React.JSX.Element {
  const [open, setOpen] = useState(true)
  return (
    <div className="group/folder">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-compact-row
        aria-expanded={open}
        className="h-[30px] w-full justify-start gap-2 rounded-[7px] px-2 text-left text-[13px] font-normal text-muted-foreground hover:bg-muted hover:text-foreground"
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onClick={() => setOpen((current) => !current)}
      >
        <ChevronRight
          data-icon="inline-start"
          className={cn('size-[13px] shrink-0 transition-transform', open && 'rotate-90')}
        />
        <span className="flex size-4 shrink-0 items-center justify-center">
          <FileIcon name={node.name} directory open={open} iconApi={iconApi} />
        </span>
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
      </Button>
      {open ? (
        <div className="ml-[14px]">
          <SearchRows
            nodes={node.children}
            depth={depth + 1}
            selected={selected}
            iconApi={iconApi}
            statusByPath={statusByPath}
            onOpen={onOpen}
          />
        </div>
      ) : null}
    </div>
  )
}

export function FileSearchResults({
  results,
  searching,
  selected,
  iconApi,
  statusByPath,
  onOpen
}: FileSearchResultsProps): React.JSX.Element {
  const { t } = useTranslation()
  if (searching) {
    return (
      <div className="flex flex-col gap-2 px-2 py-2">
        <Skeleton className="h-[30px] w-full" />
        <Skeleton className="h-[30px] w-4/5" />
        <Skeleton className="h-[30px] w-2/3" />
      </div>
    )
  }

  if (!results || results.length === 0) {
    return (
      <Empty className="gap-2 border-0 p-4 md:p-4">
        <EmptyHeader className="gap-1">
          <EmptyMedia variant="icon" className="mb-1 size-8">
            <Search />
          </EmptyMedia>
          <EmptyTitle className="text-xs font-normal">{t('panes.files.noMatchingFiles')}</EmptyTitle>
          <EmptyDescription className="text-[10px]">{t('panes.files.tryOtherKeywords')}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col">
      <SearchRows
        nodes={buildTree(results)}
        depth={0}
        selected={selected}
        iconApi={iconApi}
        statusByPath={statusByPath}
        onOpen={onOpen}
      />
      {results.length >= FILES_SEARCH_LIMIT ? (
        <p className="px-2 py-1 text-[10px] text-muted-foreground">
          {t('panes.files.searchLimit', { limit: FILES_SEARCH_LIMIT })}
        </p>
      ) : null}
    </div>
  )
}
