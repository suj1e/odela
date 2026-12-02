import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import type { UpdaterState } from '@shared/updater'

export function UpdateDialog({
  open,
  onOpenChange,
  state,
  onConfirm,
  onRetry
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  state: UpdaterState
  onConfirm: () => void
  onRetry: () => void
}): React.JSX.Element {
  const available = state.status === 'available'
  const downloading = state.status === 'downloading'
  const downloaded = state.status === 'downloaded'
  const failed = state.status === 'error'
  const version = state.availableVersion ? ` ${state.availableVersion}` : ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {downloaded ? '更新已准备好' : downloading ? '正在下载更新' : failed ? '更新失败' : '发现新版本'}
          </DialogTitle>
          <DialogDescription>
            {available
              ? `odela${version} 可用。确认后会自动下载、静默安装并重启。`
              : downloading
                ? `正在下载 odela${version}，完成后会自动安装并重启。`
                : downloaded
                  ? `odela${version} 已下载完成，现在重启安装。`
                  : failed
                    ? (state.error ?? '检查更新失败，请稍后重试。')
                    : '正在检查更新。'}
          </DialogDescription>
        </DialogHeader>

        {downloading ? (
          <div className="flex flex-col gap-2">
            <Progress value={state.percent ?? 0} />
            <span className="text-right text-xs text-muted-foreground">
              {Math.round(state.percent ?? 0)}%
            </span>
          </div>
        ) : null}

        <DialogFooter>
          {available ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                稍后
              </Button>
              <Button onClick={onConfirm}>下载并安装</Button>
            </>
          ) : null}
          {downloaded ? <Button onClick={onConfirm}>立即重启安装</Button> : null}
          {downloading ? (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              后台下载
            </Button>
          ) : null}
          {failed ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                关闭
              </Button>
              <Button onClick={onRetry}>重试</Button>
            </>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
