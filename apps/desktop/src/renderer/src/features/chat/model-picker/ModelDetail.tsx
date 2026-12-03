import { Grid3X3, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ModelPickerRow } from '@shared/chat'
import { Badge } from '@/components/ui/badge'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Separator } from '@/components/ui/separator'
import { EffortSlider } from './EffortSlider'
import { type LevelSource, levelLabelKey } from './levels'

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
  onLevelCommit: (level: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  if (!row) {
    return (
      <div className="model-picker-detail model-picker-detail-empty">
        <Empty className="min-h-0 gap-3 border-0 p-4 md:p-4">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Grid3X3 />
            </EmptyMedia>
            <EmptyTitle>{t('chat.modelPicker.detail.emptyTitle')}</EmptyTitle>
            <EmptyDescription>{t('chat.modelPicker.detail.emptyDescription')}</EmptyDescription>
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
              {selected ? <Badge variant="secondary">{t('chat.modelPicker.detail.selected')}</Badge> : null}
            </div>
            <p className="truncate text-[10.5px] text-muted-foreground">
              {row.provider}/{row.id}
            </p>
          </div>
        </div>
        <div className="model-picker-detail-tags">
          <Badge variant="outline" className="model-picker-level-badge">
            {levels.length > 0 ? t(levelLabelKey(level)) : t('chat.modelPicker.detail.noLevels')}
          </Badge>
          {selected && contextLabel ? (
            <Badge variant="outline">
              {t('chat.modelPicker.detail.context', { context: contextLabel })}
            </Badge>
          ) : null}
          {roles.map((role) => (
            <Badge key={`${role.role}-${role.label}`} variant="secondary">
              {role.label}
              {role.auto ? <span className="opacity-60">{t('chat.modelPicker.detail.auto')}</span> : null}
            </Badge>
          ))}
        </div>
        {row.overContext ? (
          <p className="model-picker-detail-warning">
            <TriangleAlert />
            {t('chat.modelPicker.detail.overContext')}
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
          onCommit={onLevelCommit}
        />
      </div>
    </div>
  )
}
