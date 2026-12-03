import { useEffect, useMemo, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  WrapText,
  X
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import type { GitDiff, GitFileStatus } from '@shared/files'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Hint } from '@/features/hints/Hint'
import { DiffView } from './DiffView'
import { gitBadge } from './git-display'

interface ChangeDiffDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  root: string
  files: GitFileStatus[]
  selectedPath: string | null
  onSelectPath: (path: string) => void
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function basename(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

function diffStats(text: string | undefined): { added: number; removed: number } | null {
  if (!text) return null
  let added = 0
  let removed = 0
  for (const line of text.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) continue
    if (line.startsWith('+')) added += 1
    else if (line.startsWith('-')) removed += 1
  }
  return { added, removed }
}

export function ChangeDiffDialog({
  open,
  onOpenChange,
  root,
  files,
  selectedPath,
  onSelectPath
}: ChangeDiffDialogProps): React.JSX.Element | null {
  const { t } = useTranslation()
  const [staged, setStaged] = useState(false)
  const [wrap, setWrap] = useState(false)
  const [diff, setDiff] = useState<GitDiff | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectedIndex = files.findIndex((file) => file.path === selectedPath)
  const selectedFile = selectedIndex >= 0 ? files[selectedIndex] : null
  const badge = selectedFile ? gitBadge(selectedFile.kind) : null
  const stats = useMemo(() => diffStats(diff?.text), [diff?.text])
  const hasPrevious = selectedIndex > 0
  const hasNext = selectedIndex >= 0 && selectedIndex < files.length - 1

  useEffect(() => {
    setStaged(false)
  }, [selectedPath])

  useEffect(() => {
    if (!open || !root || !selectedFile) {
      setDiff(null)
      setError(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setDiff(null)
    setError(null)
    window.odela.files
      .gitDiff(root, {
        path: selectedFile.path,
        staged: staged && !selectedFile.untracked,
        untracked: selectedFile.untracked
      })
      .then((next) => {
        if (!cancelled) setDiff(next)
      })
      .catch((diffError: unknown) => {
        if (!cancelled) setError(errorMessage(diffError, t('panes.files.unableToReadDiff')))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, root, selectedFile, staged, t])

  if (!selectedFile || !badge) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[min(80vh,760px)] w-[min(92vw,960px)] max-w-[min(92vw,960px)] flex-col gap-0 overflow-hidden bg-surface p-0 sm:max-w-[min(92vw,960px)]"
      >
        <DialogHeader className="shrink-0 gap-0 border-b border-border bg-surface px-4 py-3 text-left">
          <div className="flex min-w-0 items-center gap-2">
            <Badge variant="outline" className={cn('w-5 justify-center px-0 font-mono', badge.tone)}>
              {badge.letter}
            </Badge>
            <DialogTitle className="min-w-0 flex-1 truncate text-sm font-semibold">
              {basename(selectedFile.path)}
            </DialogTitle>
            {loading ? (
              <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
            ) : stats ? (
              <Badge variant="secondary" className="shrink-0 gap-1 font-mono text-[10px]">
                <span className="text-chart-2">+{stats.added}</span>
                <span className="text-destructive">−{stats.removed}</span>
              </Badge>
            ) : null}
            <Hint label={t('panes.files.previousFile')}>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('panes.files.previousFile')}
                disabled={!hasPrevious}
                onClick={() => onSelectPath(files[selectedIndex - 1]?.path ?? selectedFile.path)}
              >
                <ChevronLeft />
              </Button>
            </Hint>
            <Hint label={t('panes.files.nextFile')}>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('panes.files.nextFile')}
                disabled={!hasNext}
                onClick={() => onSelectPath(files[selectedIndex + 1]?.path ?? selectedFile.path)}
              >
                <ChevronRight />
              </Button>
            </Hint>
            <Hint label={wrap ? t('panes.files.wrapOff') : t('panes.files.wrapOn')}>
              <Button
                variant={wrap ? 'secondary' : 'ghost'}
                size="icon-sm"
                aria-label={wrap ? t('panes.files.wrapOff') : t('panes.files.wrapOn')}
                aria-pressed={wrap}
                onClick={() => setWrap((current) => !current)}
              >
                <WrapText />
              </Button>
            </Hint>
            <DialogClose asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t('panes.files.closeDiff')}>
                <X />
              </Button>
            </DialogClose>
          </div>
          <div className="mt-1 flex min-w-0 items-center gap-2">
            <Hint label={selectedFile.path}>
              <DialogDescription className="min-w-0 flex-1 truncate font-mono text-[11px] select-text">
                {selectedFile.path}
              </DialogDescription>
            </Hint>
            {selectedFile.untracked ? (
              <Badge variant="outline" className="shrink-0 text-[10px]">
                {t('panes.files.untracked')}
              </Badge>
            ) : selectedFile.staged ? (
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                spacing={0}
                value={staged ? 'staged' : 'all'}
                onValueChange={(value) => {
                  if (value) setStaged(value === 'staged')
                }}
              >
                <ToggleGroupItem value="all">{t('panes.files.all')}</ToggleGroupItem>
                <ToggleGroupItem value="staged">{t('panes.files.staged')}</ToggleGroupItem>
              </ToggleGroup>
            ) : null}
          </div>
        </DialogHeader>

        {error ? (
          <Alert variant="destructive" className="m-3 shrink-0">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {diff?.truncated ? (
          <div className="shrink-0 border-b border-border px-4 py-1 text-[10px] text-muted-foreground">
            {t('panes.files.diffTruncated')}
          </div>
        ) : null}
        {loading ? (
          <div className="flex min-h-0 flex-1 items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {t('panes.files.readingDiff')}
          </div>
        ) : diff?.text ? (
          <DiffView text={diff.text} wrap={wrap} />
        ) : (
          <div className="flex min-h-0 flex-1 items-center justify-center p-4 text-center text-xs text-muted-foreground">
            {t('panes.files.noDiff')}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
