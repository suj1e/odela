import { useTranslation } from 'react-i18next'
import type { UpdaterState } from '@shared/updater'
import { Progress } from '@/components/ui/progress'

export function SidebarStatus({
  updateState
}: {
  updateState: UpdaterState
}): React.JSX.Element | null {
  const { t } = useTranslation()
  if (updateState.status !== 'downloading') return null
  return (
    <div className="flex flex-col gap-1 pb-1">
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span>{t('shell.updateDownloading')}</span>
        <span className="tabular-nums">{Math.round(updateState.percent ?? 0)}%</span>
      </div>
      <Progress value={updateState.percent ?? 0} className="h-1" />
    </div>
  )
}
