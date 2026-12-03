import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import type { GitFileStatus } from '@shared/files'
import { Button } from '@/components/ui/button'
import { Hint } from '@/features/hints/Hint'
import { gitBadge } from './git-display'

interface ChangesListProps {
  files: GitFileStatus[]
  selected: string | null
  onSelect: (path: string) => void
}

export function ChangesList({ files, selected, onSelect }: ChangesListProps): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-1">
      {files.map((file) => {
        const badge = gitBadge(file.kind)
        const name = file.path.slice(file.path.lastIndexOf('/') + 1)
        const directory = file.path.includes('/')
          ? file.path.slice(0, file.path.lastIndexOf('/'))
          : ''
        return (
          <Hint key={file.path} label={`${file.path} · ${t(badge.labelKey)}`}>
            <Button
              type="button"
              variant="ghost"
              aria-haspopup="dialog"
              className={cn(
                'h-auto w-full justify-start gap-2 rounded-md px-2 py-1.5 text-left font-normal hover:bg-muted',
                selected === file.path && 'bg-muted'
              )}
              onClick={() => onSelect(file.path)}
            >
            <span
              className={cn(
                'w-3 shrink-0 text-center font-mono text-[10px] font-semibold',
                badge.tone
              )}
            >
              {badge.letter}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs text-foreground">{name}</span>
              <span className="block truncate text-[10px] text-muted-foreground">
                {file.origPath ? `${file.origPath} → ${file.path}` : directory || '.'}
              </span>
            </span>
              {file.staged && !file.untracked ? (
                <Hint label={t('panes.files.staged')}>
                <span className="size-1.5 shrink-0 rounded-full bg-chart-2" />
              </Hint>
              ) : null}
            </Button>
          </Hint>
        )
      })}
    </div>
  )
}
