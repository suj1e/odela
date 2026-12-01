import { useState } from 'react'
import { Archive, Check, LoaderCircle, TriangleAlert } from 'lucide-react'
import type { WorkspaceCompaction } from '@shared/protocol'
import { cn } from 'cn'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { formatCompactNumber } from '@/lib/format'

const REASON_LABELS: Record<string, string> = {
  manual: '手动压缩',
  threshold: '上下文接近上限',
  overflow: '上下文溢出',
  incomplete: '输出不完整',
  idle: '空闲整理',
  unknown: '压缩'
}

function reasonLabel(reason: string | undefined): string {
  return REASON_LABELS[reason ?? 'unknown'] ?? '压缩'
}

function tokensText(compaction: WorkspaceCompaction): string | null {
  const before = compaction.tokensBefore
  const after = compaction.tokensAfter ?? compaction.estimatedTokensAfter
  if (before === undefined && after === undefined) return null
  const beforeText = before === undefined ? '?' : formatCompactNumber(before)
  if (after === undefined) return `${beforeText} tokens`
  const afterText =
    compaction.tokensAfter === undefined
      ? `约 ${formatCompactNumber(after)}`
      : formatCompactNumber(after)
  return `${beforeText} → ${afterText}`
}

export function CompactionNotice({
  phase,
  compaction,
  timestamp
}: {
  phase: 'started' | 'ended'
  compaction: WorkspaceCompaction
  timestamp?: string
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const active = phase === 'started'
  const failed = !active && Boolean(compaction.errorMessage) && !compaction.aborted && !compaction.skipped
  const skipped = Boolean(compaction.skipped) || Boolean(compaction.aborted)
  const tokens = tokensText(compaction)
  const summary = compaction.summary?.trim()

  return (
    <>
      <div className="flex items-center gap-3 py-1.5" data-slot="compaction-notice">
        <span className="h-px flex-1 bg-border" />
        <button
          type="button"
          className={cn(
            'group inline-flex max-w-[min(100%,34rem)] items-center gap-2 rounded-full border bg-surface px-3 py-1 text-[11px] text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground',
            failed && 'border-destructive/30 text-destructive hover:text-destructive'
          )}
          onClick={() => setOpen(true)}
          aria-label={active ? '正在压缩上下文，查看详情' : '上下文压缩详情'}
        >
          {active ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : failed ? (
            <TriangleAlert className="size-3.5" />
          ) : skipped ? (
            <Archive className="size-3.5" />
          ) : (
            <Check className="size-3.5" />
          )}
          <span className="truncate">
            {active
              ? `正在压缩上下文 · ${reasonLabel(compaction.reason)}`
              : failed
                ? '压缩失败，点击查看'
                : skipped
                  ? '已跳过上下文压缩'
                  : `上下文已压缩 · ${tokens ?? reasonLabel(compaction.reason)}`}
          </span>
        </button>
        <span className="h-px flex-1 bg-border" />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[min(720px,90vh)] gap-3 sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>上下文压缩</DialogTitle>
            <DialogDescription>
              {reasonLabel(compaction.reason)}
              {timestamp ? ` · ${new Date(timestamp).toLocaleString()}` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 text-sm">
            {tokens ? (
              <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2">
                <span className="text-muted-foreground">上下文用量</span>
                <span className="font-medium tabular-nums">{tokens}</span>
              </div>
            ) : null}
            {compaction.method || compaction.action ? (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>压缩方式</span>
                <span>{compaction.method ?? compaction.action}</span>
              </div>
            ) : null}
            {failed ? (
              <Alert variant="destructive">
                <TriangleAlert />
                <AlertTitle>压缩失败</AlertTitle>
                <AlertDescription>{compaction.errorMessage}</AlertDescription>
              </Alert>
            ) : null}
            {compaction.warning ? (
              <Alert>
                <TriangleAlert />
                <AlertTitle>警告</AlertTitle>
                <AlertDescription>{compaction.warning}</AlertDescription>
              </Alert>
            ) : null}
            {summary ? (
              <ScrollArea className="max-h-[min(48vh,420px)] rounded-lg border bg-muted/20 p-3">
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{summary}</p>
              </ScrollArea>
            ) : active ? (
              <p className="text-xs text-muted-foreground">压缩完成后会在这里显示摘要。</p>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
