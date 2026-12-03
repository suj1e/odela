import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import type { ModelPickerRow } from '@shared/chat'
import { Hint } from '@/features/hints/Hint'
import { GRID_COLUMNS } from './slots'

export function ModelCell({
  slot,
  row,
  code,
  color,
  selected,
  hovered,
  dimmed,
  busy,
  focusable,
  staggerIndex,
  onFocus,
  onHover,
  onSelect,
  onKeyDown
}: {
  slot: number
  row?: ModelPickerRow
  code?: string
  color?: { css: string; hex: number }
  selected: boolean
  hovered: boolean
  dimmed: boolean
  busy: boolean
  focusable: boolean
  staggerIndex: number
  onFocus: (row: ModelPickerRow) => void
  onHover: (row: ModelPickerRow, event: React.PointerEvent<HTMLElement>) => void
  onSelect: (row: ModelPickerRow, event: React.MouseEvent<HTMLElement>) => void
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>, slot: number) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  if (!row) {
    return (
      <div
        className="model-picker-cell model-picker-cell-blind"
        data-grid-slot={slot}
        aria-hidden="true"
      />
    )
  }

  const rowIndex = Math.floor(slot / GRID_COLUMNS) + 1
  const columnIndex = (slot % GRID_COLUMNS) + 1

  return (
    <Hint label={`${row.name} · ${row.provider}/${row.id}`}>
      <button
        type="button"
        role="gridcell"
        data-grid-slot={slot}
        data-selected={selected ? 'true' : undefined}
        data-hovered={hovered ? 'true' : undefined}
        data-dimmed={dimmed ? 'true' : undefined}
        data-over-context={row.overContext ? 'true' : undefined}
        aria-selected={selected}
        aria-disabled={busy || undefined}
        aria-rowindex={rowIndex}
        aria-colindex={columnIndex}
        aria-label={t('chat.modelPicker.cell.aria', {
          name: row.name,
          provider: row.provider,
          overContext: row.overContext ? t('chat.modelPicker.cell.overContext') : ''
        })}
        tabIndex={focusable ? 0 : -1}
        className={cn('model-picker-cell', selected && 'is-selected', busy && 'is-busy')}
        style={
          {
            '--cell-color': color?.css ?? 'var(--chart-1)',
            '--cell-delay': `${Math.min(72, staggerIndex * 24)}ms`
          } as React.CSSProperties
        }
        onFocus={() => onFocus(row)}
        onPointerEnter={(event) => onHover(row, event)}
        onPointerMove={(event) => onHover(row, event)}
        onClick={(event) => {
          if (!busy) onSelect(row, event)
        }}
        onKeyDown={(event) => onKeyDown(event, slot)}
      >
        <span className="model-picker-cell-code">{code}</span>
        {row.overContext ? <span className="model-picker-cell-flag">!</span> : null}
        {selected ? <Check className="model-picker-cell-check" aria-hidden="true" /> : null}
      </button>
    </Hint>
  )
}
