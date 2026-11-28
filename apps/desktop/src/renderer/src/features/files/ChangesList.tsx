import { cn } from 'cn'
import type { GitFileStatus } from '@shared/files'
import { gitBadge } from './git-display'

interface ChangesListProps {
  files: GitFileStatus[]
  selected: string | null
  onSelect: (path: string) => void
}

export function ChangesList({ files, selected, onSelect }: ChangesListProps): React.JSX.Element {
  return (
    <div className="w-52 shrink-0 overflow-y-auto border-r border-border p-1">
      {files.map((file) => {
        const badge = gitBadge(file.kind)
        const name = file.path.slice(file.path.lastIndexOf('/') + 1)
        const directory = file.path.includes('/')
          ? file.path.slice(0, file.path.lastIndexOf('/'))
          : ''
        return (
          <button
            key={file.path}
            type="button"
            title={badge.label}
            className={cn(
              'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted',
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
              <span className="size-1.5 shrink-0 rounded-full bg-emerald-400" title="已暂存" />
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
