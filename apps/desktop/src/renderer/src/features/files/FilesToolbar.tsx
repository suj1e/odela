import { useTranslation } from 'react-i18next'
import { Code2, Eye, Folder, PanelRight, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from 'cn'
import { Hint } from '@/features/hints/Hint'

interface BreadcrumbPart {
  name: string
  path: string
}

function pathParts(path: string): BreadcrumbPart[] {
  if (!path) return []
  const segments = path.split('/').filter(Boolean)
  return segments.map((name, index) => ({
    name,
    path: segments.slice(0, index + 1).join('/')
  }))
}

interface FilesToolbarProps {
  rootName: string
  path: string
  previewKind: import('./file-preview').PreviewKind | null
  viewMode: import('./file-preview').FileViewMode
  onViewModeChange: (mode: import('./file-preview').FileViewMode) => void
  treeOpen: boolean
  refreshing: boolean
  onRoot: () => void
  onNavigate: (path: string) => void
  onToggleTree: () => void
  onRefresh: () => void
  onReveal: () => void
}

export function FilesToolbar({
  rootName,
  path,
  previewKind,
  viewMode,
  onViewModeChange,
  treeOpen,
  refreshing,
  onRoot,
  onNavigate,
  onToggleTree,
  onRefresh,
  onReveal
}: FilesToolbarProps): React.JSX.Element {
  const { t } = useTranslation()
  const parts = pathParts(path)

  return (
    <header className="flex h-[58px] flex-[0_0_58px] items-center gap-[10px] border-b border-border pr-[14px] pl-[22px]">
      <nav
        aria-label={t('panes.files.filePath')}
        className="flex min-w-0 flex-1 items-center gap-[7px] overflow-x-auto text-sm [scrollbar-width:none]"
      >
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="h-auto shrink-0 p-0 text-sm font-normal text-foreground hover:bg-transparent"
          onClick={onRoot}
        >
          <span className="truncate">{rootName}</span>
        </Button>
        {parts.map((part, index) => {
          const last = index === parts.length - 1
          return (
            <span key={part.path} className="flex shrink-0 items-center gap-[7px]">
              <span className="text-muted-foreground/60">›</span>
              {last ? (
                <span className="max-w-48 truncate text-foreground">{part.name}</span>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="h-auto max-w-48 truncate p-0 text-sm font-normal text-muted-foreground hover:bg-transparent hover:text-foreground"
                  onClick={() => onNavigate(part.path)}
                >
                  {part.name}
                </Button>
              )}
            </span>
          )
        })}
      </nav>

      <div className="flex shrink-0 items-center gap-1">
        {previewKind ? (
          <ToggleGroup
            type="single"
            value={viewMode}
            onValueChange={(value) => {
              if (value === 'source' || value === 'preview') onViewModeChange(value)
            }}
            spacing={0}
            variant="outline"
            size="sm"
            aria-label={t('panes.files.fileView')}
            className="h-[30px] rounded-full border border-input bg-muted/20 p-0.5"
          >
            <Hint label={t('panes.files.preview')}>
              <span className="inline-flex">
                <ToggleGroupItem
                  value="preview"
                  aria-label={t('panes.files.preview')}
                  className="h-[24px] w-7 rounded-full p-0 data-[state=on]:bg-surface"
                >
                  <Eye />
                </ToggleGroupItem>
              </span>
            </Hint>
            <Hint label={t('panes.files.source')}>
              <span className="inline-flex">
                <ToggleGroupItem
                  value="source"
                  aria-label={t('panes.files.source')}
                  className="h-[24px] w-7 rounded-full p-0 data-[state=on]:bg-surface"
                >
                  <Code2 />
                </ToggleGroupItem>
              </span>
            </Hint>
          </ToggleGroup>
        ) : null}
        <Hint label={t('panes.files.refreshTree')}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="h-[30px] w-8 rounded-lg"
            aria-label={t('panes.files.refreshTree')}
            onClick={onRefresh}
          >
            <RefreshCw className={cn(refreshing && 'animate-spin')} />
          </Button>
        </Hint>
        <Hint label={treeOpen ? t('panes.files.hideTree') : t('panes.files.showTree')}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="h-[30px] w-8 rounded-lg"
            aria-label={treeOpen ? t('panes.files.hideTree') : t('panes.files.showTree')}
            onClick={onToggleTree}
          >
            <PanelRight />
          </Button>
        </Hint>
        <Hint label={t('panes.files.revealInFileManager')}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-[7px] rounded-[9px] border-border bg-surface px-[11px] text-[13px]"
            onClick={onReveal}
          >
            <Folder data-icon="inline-start" />
            {t('panes.files.open')}
          </Button>
        </Hint>
      </div>
    </header>
  )
}
