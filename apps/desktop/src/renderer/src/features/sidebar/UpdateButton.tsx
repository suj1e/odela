import { ArrowUpCircle } from 'lucide-react'
import type { UpdaterState } from '@shared/updater'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export function UpdateButton({
  state,
  onClick
}: {
  state: UpdaterState
  onClick: () => void
}): React.JSX.Element | null {
  const visible =
    state.status === 'available' || state.status === 'downloading' || state.status === 'downloaded'

  if (!visible) return null

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="查看更新"
          className="shrink-0 text-primary hover:bg-transparent hover:text-primary"
          onClick={onClick}
        >
          <ArrowUpCircle className="size-5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {state.status === 'available'
          ? `发现新版本 ${state.availableVersion ?? ''}`.trim()
          : state.status === 'downloading'
            ? `正在下载更新 ${Math.round(state.percent ?? 0)}%`
            : '更新已准备好，点击重启安装'}
      </TooltipContent>
    </Tooltip>
  )
}
