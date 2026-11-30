import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { ContextDetailPanel } from './context/ContextDetailPanel'
import type { TokenUsage } from './context/context-usage'

export type ContextBreakdown = TokenUsage

export function ContextMeter({
  percent,
  used,
  limit,
  breakdown,
  totals,
  model,
  thinking
}: {
  percent: number
  used?: number
  limit?: number
  breakdown?: ContextBreakdown
  totals?: TokenUsage
  model?: string
  thinking?: string
}): React.JSX.Element {
  const value = Math.max(0, Math.min(100, percent))

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="xs"
          className="rounded-full text-[10px] text-muted-foreground tabular-nums"
          aria-label={`上下文用量 ${Math.round(value)}%`}
        >
          {Math.round(value)}% context
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton
        className="ctx-detail-dialog w-[560px] max-w-[calc(100vw-2rem)] gap-0 overflow-hidden border-border p-0 sm:max-w-[560px]"
      >
        <DialogTitle className="sr-only">上下文详情</DialogTitle>
        <DialogDescription className="sr-only">
          当前会话的上下文窗口、模型与用量。
        </DialogDescription>
        <ContextDetailPanel
          percent={value}
          used={used}
          limit={limit}
          latest={breakdown}
          totals={totals}
          model={model}
          thinking={thinking}
        />
      </DialogContent>
    </Dialog>
  )
}
