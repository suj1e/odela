import { useTranslation } from 'react-i18next'
import type { UpdaterState } from '@shared/updater'
import { Progress } from '@/components/ui/progress'

export function SidebarStatus({
  projects,
  working,
  updateState
}: {
  projects: number
  working: number
  updateState: UpdaterState
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-1">
      <p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        <span className="size-1.5 shrink-0 rounded-full bg-chart-2" />
        <span className="truncate">
          {t('shell.statusSummary.projects', { count: projects })} ·{' '}
          {t('shell.statusSummary.working', { count: working })}
        </span>
      </p>
      {updateState.status === 'downloading' ? (
        <div className="flex flex-col gap-1 pt-1">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>{t('shell.updateDownloading')}</span>
            <span className="tabular-nums">{Math.round(updateState.percent ?? 0)}%</span>
          </div>
          <Progress value={updateState.percent ?? 0} className="h-1" />
        </div>
      ) : null}
    </div>
  )
}
