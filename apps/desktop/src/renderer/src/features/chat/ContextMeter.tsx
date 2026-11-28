import { Button } from '@/components/ui/button'
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger
} from '@/components/ui/hover-card'
import { Progress } from '@/components/ui/progress'

export interface ContextBreakdown {
  inputTokens?: number
  outputTokens?: number
  reasoningTokens?: number
}

export function ContextMeter({
  percent,
  used,
  limit,
  breakdown
}: {
  percent: number
  used?: number
  limit?: number
  breakdown?: ContextBreakdown
}): React.JSX.Element {
  const value = Math.max(0, Math.min(100, percent))
  const rows = [
    { label: 'Input', value: breakdown?.inputTokens },
    { label: 'Output', value: breakdown?.outputTokens },
    { label: 'Reasoning', value: breakdown?.reasoningTokens }
  ].filter((row): row is { label: string; value: number } => row.value !== undefined)

  return (
    <HoverCard openDelay={10} closeDelay={100}>
      <HoverCardTrigger asChild>
        <Button
          variant="outline"
          size="xs"
          className="rounded-full text-[10px] text-muted-foreground tabular-nums"
        >
          {Math.round(value)}% context
        </Button>
      </HoverCardTrigger>
      <HoverCardContent align="end" className="w-64">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="font-medium">Context</span>
            <span className="text-muted-foreground tabular-nums">
              {formatTokens(used)} / {formatTokens(limit)}
            </span>
          </div>
          <Progress value={value} aria-label="Context used" />
          {rows.length ? (
            <div className="flex flex-col gap-1 text-sm">
              {rows.map((row) => (
                <div key={row.label} className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{row.label}</span>
                  <span className="tabular-nums">{formatTokens(row.value)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </HoverCardContent>
    </HoverCard>
  )
}

function formatTokens(value?: number): string {
  if (value === undefined) return '—'
  if (value < 1000) return String(value)
  return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`
}
