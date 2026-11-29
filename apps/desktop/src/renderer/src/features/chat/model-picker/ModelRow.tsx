import { Check } from 'lucide-react'
import type { ModelPickerRow } from '@shared/chat'
import { cn } from 'cn'
import { CommandItem } from '@/components/ui/command'
import { levelLabel } from './levels'

export function ModelRow({
  row,
  levels,
  level,
  selected,
  busy,
  onSelect
}: {
  row: ModelPickerRow
  levels: string[]
  level?: string
  selected: boolean
  busy: boolean
  onSelect: () => void
}): React.JSX.Element {
  return (
    <CommandItem
      value={`${row.provider}/${row.id}`}
      disabled={busy}
      onSelect={onSelect}
      aria-current={selected ? 'true' : undefined}
      className={cn(
        'h-[37px] gap-2.5 rounded-lg px-2.5 text-[13px]',
        selected && 'bg-accent/70'
      )}
    >
      <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
      {levels.length > 0 ? (
        <span className="shrink-0 text-[11px] font-semibold text-chart-1">
          {levelLabel(level)}
        </span>
      ) : null}
      {row.overContext ? (
        <span
          className="shrink-0 text-[9.5px] text-muted-foreground"
          title="当前上下文超过该模型窗口，切换前会先压缩"
        >
          上下文超限
        </span>
      ) : null}
      {selected ? <Check className="size-3.5 shrink-0" /> : null}
    </CommandItem>
  )
}
