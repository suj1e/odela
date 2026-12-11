import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import type { FileEntry, GitFileStatus } from '@shared/files'
import { Empty, EmptyTitle } from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { FileSearchResults } from './FileSearchResults'
import { TreeNode } from './FileTreeNode'
import { loadFileIcons, type VscodeIconsApi } from './file-icons'

export interface RevealTarget {
  path: string
  token: number
}

export interface FileTreeProps {
  root: string
  selected: string | null
  statusByPath: Map<string, GitFileStatus>
  refreshToken: number
  searchReset: number
  reveal: RevealTarget | null
  onOpen: (path: string) => void
  onDirectory: (path: string) => void
  onError: (message: string) => void
}

export function FileTree(props: FileTreeProps): React.JSX.Element {
  const { t } = useTranslation()
  const { root, refreshToken, searchReset, onError } = props
  const [entries, setEntries] = useState<FileEntry[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [iconApi, setIconApi] = useState<VscodeIconsApi | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<FileEntry[] | null>(null)
  const [searching, setSearching] = useState(false)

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
    setQuery('')
    setResults(null)
  }, [root, searchReset])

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
        if (!cancelled) onError(loadError instanceof Error ? loadError.message : t('panes.files.unableToReadDirectory'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [root, refreshToken, onError, t])

  useEffect(() => {
    const needle = query.trim()
    if (!needle) {
      setResults(null)
      setSearching(false)
      return
    }

    let cancelled = false
    setResults(null)
    setSearching(true)
    const timer = setTimeout(() => {
      window.odela.files
        .search(root, needle)
        .then((next) => {
          if (!cancelled) setResults(next)
        })
        .catch((searchError: unknown) => {
          if (!cancelled) {
            setResults([])
            onError(searchError instanceof Error ? searchError.message : t('panes.files.unableToSearchFiles'))
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false)
        })
    }, 150)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [root, query, refreshToken, onError, t])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 px-3 pt-3 pb-2">
        <InputGroup className="h-[34px] rounded-lg border-border surface-control">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            aria-label={t('panes.files.searchFiles')}
            placeholder={t('panes.files.searchPlaceholder')}
            className="text-[13px]"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setQuery('')
            }}
          />
        </InputGroup>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-0.5 pb-4">
        {query.trim() ? (
          <FileSearchResults
            results={results}
            searching={searching}
            selected={props.selected}
            iconApi={iconApi}
            statusByPath={props.statusByPath}
            onOpen={props.onOpen}
          />
        ) : entries?.map((entry) => (
          <TreeNode key={entry.path} {...props} entry={entry} iconApi={iconApi} />
        ))}
        {!query.trim() && entries && entries.length === 0 && !loading ? (
          <Empty className="gap-1 border-0 p-3 md:p-3">
            <EmptyTitle className="text-xs font-normal text-muted-foreground">
              {t('panes.files.emptyDirectory')}
            </EmptyTitle>
          </Empty>
        ) : null}
        {!query.trim() && loading && !entries ? (
          <div className="flex flex-col gap-2 px-2 py-2">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        ) : null}
      </div>
    </div>
  )
}
