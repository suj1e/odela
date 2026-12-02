import { ArrowUpCircle } from 'lucide-react'
import type { UpdaterState } from '@shared/updater'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export function SidebarStatus({
  projects,
  working,
  updateState,
  onUpdateClick
}: {
  projects: number
  working: number
  updateState: UpdaterState
  onUpdateClick: () => void
}): React.JSX.Element {
  const visible =
    updateState.status === 'available' ||
    updateState.status === 'downloading' ||
    updateState.status === 'downloaded'

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <span className="size-1.5 shrink-0 rounded-full bg-chart-2" />
          <span className="truncate">
            {projects} projects · {working} working
          </span>
        </p>
        {visible ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="查看更新"
                className="shrink-0 text-primary hover:bg-transparent hover:text-primary"
                onClick={onUpdateClick}
              >
                <ArrowUpCircle className="size-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {updateState.status === 'available'
                ? `发现新版本 ${updateState.availableVersion ?? ''}`.trim()
                : updateState.status === 'downloading'
                  ? `正在下载更新 ${Math.round(updateState.percent ?? 0)}%`
                  : '更新已准备好，点击重启安装'}
            </TooltipContent>
          </Tooltip>
        ) : null}
      </div>
      {updateState.status === 'downloading' ? (
        <div className="flex flex-col gap-1 pt-1">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>下载更新</span>
            <span className="tabular-nums">{Math.round(updateState.percent ?? 0)}%</span>
          </div>
          <Progress value={updateState.percent ?? 0} className="h-1" />
        </div>
      ) : null}
    </div>
  )
}
