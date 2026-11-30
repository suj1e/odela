import { Grid3X3, TriangleAlert } from 'lucide-react'
import type { ModelPickerRow } from '@shared/chat'
import { Badge } from '@/components/ui/badge'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Separator } from '@/components/ui/separator'
import { EffortSlider } from './EffortSlider'
import { type LevelSource, levelLabel } from './levels'

export function ModelDetail({
  row,
  code,
  color,
  selected,
  level,
  source,
  levels,
  contextLabel,
  busy,
  onLevelPulse,
  onLevelCommit
}: {
  row?: ModelPickerRow
  code?: string
  color?: { css: string; hex: number }
  selected: boolean
  level?: string
  source: LevelSource
  levels: string[]
  contextLabel?: string
  busy: boolean
  onLevelPulse?: (clientX: number, clientY: number) => void
  onLevelCommit: (level: string) => void
}): React.JSX.Element {
  if (!row) {
    return (
      <div className="model-picker-detail model-picker-detail-empty">
        <Empty className="min-h-0 gap-3 border-0 p-4 md:p-4">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Grid3X3 />
            </EmptyMedia>
            <EmptyTitle>没有可用模型</EmptyTitle>
            <EmptyDescription>连接 harness 后，模型会出现在周期表中。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    )
  }

  const roles = row.roles?.length ? row.roles : row.role ? [{ role: row.role, label: row.role, auto: false }] : []

  return (
    <div className="model-picker-detail">
      <div className="model-picker-detail-main">
        <div className="model-picker-detail-heading">
          <span
            className="model-picker-detail-code"
            style={{ '--cell-color': color?.css ?? 'var(--chart-1)' } as React.CSSProperties}
          >
            {code ?? '??'}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-[15px] font-semibold tracking-tight">{row.name}</h3>
              {selected ? <Badge variant="secondary">已选中</Badge> : null}
            </div>
            <p className="truncate text-[10.5px] text-muted-foreground">
              {row.provider}/{row.id}
            </p>
          </div>
        </div>
        <div className="model-picker-detail-tags">
          <Badge variant="outline" className="model-picker-level-badge">
            {levels.length > 0 ? levelLabel(level) : '无推理档位'}
          </Badge>
          {selected && contextLabel ? <Badge variant="outline">{contextLabel} 上下文</Badge> : null}
          {roles.map((role) => (
            <Badge key={`${role.role}-${role.label}`} variant="secondary">
              {role.label}
              {role.auto ? <span className="opacity-60">·自动</span> : null}
            </Badge>
          ))}
        </div>
        {row.overContext ? (
          <p className="model-picker-detail-warning">
            <TriangleAlert />
            当前上下文超过该模型窗口，切换前会先压缩。
          </p>
        ) : null}
      </div>
      <Separator orientation="vertical" className="model-picker-detail-separator" />
      <div className="model-picker-detail-effort">
        <EffortSlider
          levels={levels}
          value={level}
          source={source}
          busy={busy}
          editable={selected}
          onLevelPulse={onLevelPulse}
          onCommit={onLevelCommit}
        />
      </div>
    </div>
  )
}
