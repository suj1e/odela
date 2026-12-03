import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ModelPickerRow } from '@shared/chat'
import type { ModelPickerEffectsHandle } from './ModelPickerEffects'
import { ModelCell } from './ModelCell'
import { GRID_COLUMNS, GRID_ROWS, GRID_SLOTS, matchesQuery, providerColor, shortCodes, type SlotTable } from './slots'
import { modelKey } from './levels'

const MOVES: Record<string, number> = {
  ArrowRight: 1,
  ArrowLeft: -1,
  ArrowDown: GRID_COLUMNS,
  ArrowUp: -GRID_COLUMNS
}

export function ModelGrid({
  table,
  rows,
  selectedKey,
  hoveredKey,
  query,
  busy,
  effectsRef,
  onHover,
  onSelect,
  onClose
}: {
  table: SlotTable
  rows: ModelPickerRow[]
  selectedKey?: string
  hoveredKey?: string
  query: string
  busy: boolean
  effectsRef: React.RefObject<ModelPickerEffectsHandle | null>
  onHover: (row: ModelPickerRow | undefined) => void
  onSelect: (row: ModelPickerRow) => void
  onClose: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const gridRef = useRef<HTMLDivElement>(null)
  const codes = useMemo(() => shortCodes(rows), [rows])
  const selectedSlot = selectedKey ? table.slotByKey.get(selectedKey) : undefined
  const firstSelectable = useMemo(() => {
    for (let slot = 0; slot < GRID_SLOTS; slot += 1) {
      const row = table.bySlot[slot]
      if (row && matchesQuery(row, query)) return slot
    }
    return undefined
  }, [table, query])
  const [focusSlot, setFocusSlot] = useState<number | undefined>(selectedSlot ?? firstSelectable)
  const staggerBySlot = useMemo(() => {
    const order = new Map<number, number>()
    let index = 0
    table.bySlot.forEach((row, slot) => {
      if (row) order.set(slot, index++)
    })
    return order
  }, [table])

  useEffect(() => {
    setFocusSlot(selectedSlot ?? firstSelectable)
  }, [selectedSlot, firstSelectable])

  function eligible(slot: number): ModelPickerRow | undefined {
    const row = table.bySlot[slot]
    return row && matchesQuery(row, query) ? row : undefined
  }

  function focusCell(slot: number): void {
    setFocusSlot(slot)
    gridRef.current?.querySelector<HTMLElement>(`[data-grid-slot="${slot}"]`)?.focus()
  }

  function focusFrom(slot: number, delta: number): number | undefined {
    let next = slot + delta
    while (next >= 0 && next < GRID_SLOTS) {
      if (eligible(next)) return next
      next += delta
    }
    return undefined
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLElement>, slot: number): void {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    const row = table.bySlot[slot]
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (row && !busy) onSelect(row)
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      const rowStart = slot - (slot % GRID_COLUMNS)
      const rowEnd = rowStart + GRID_COLUMNS - 1
      const step = event.key === 'Home' ? 1 : -1
      let next: number | undefined = event.key === 'Home' ? rowStart : rowEnd
      while (next >= rowStart && next <= rowEnd && !eligible(next)) next += step
      if (next >= rowStart && next <= rowEnd) focusCell(next)
      return
    }
    const delta = MOVES[event.key]
    if (!delta) return
    event.preventDefault()
    const next = focusFrom(slot, delta)
    if (next !== undefined) focusCell(next)
  }

  function showPointer(row: ModelPickerRow, event: React.PointerEvent<HTMLElement>): void {
    onHover(row)
    effectsRef.current?.pointer(event.clientX, event.clientY, providerColor(row.provider).hex)
  }

  return (
    <div
      ref={gridRef}
      role="grid"
      aria-label={t('chat.modelPicker.grid.label')}
      aria-rowcount={GRID_ROWS}
      aria-colcount={GRID_COLUMNS}
      aria-busy={busy || undefined}
      data-hovering={hoveredKey ? 'true' : undefined}
      className="model-picker-grid"
      onPointerLeave={() => {
        onHover(undefined)
        effectsRef.current?.clearPointer()
      }}
    >
      {Array.from({ length: GRID_ROWS }, (_, rowIndex) => (
        <div role="row" className="model-picker-row" key={rowIndex}>
          {table.bySlot.slice(rowIndex * GRID_COLUMNS, (rowIndex + 1) * GRID_COLUMNS).map((row, columnIndex) => {
            const slot = rowIndex * GRID_COLUMNS + columnIndex
            const key = modelKey(row)
            const selected = Boolean(key && key === selectedKey)
            const hovered = Boolean(key && key === hoveredKey)
            const staggerIndex = staggerBySlot.get(slot) ?? 0
            return (
              <ModelCell
                key={slot}
                slot={slot}
                row={row}
                code={key ? codes.get(key) : undefined}
                color={row ? providerColor(row.provider) : undefined}
                selected={selected}
                hovered={hovered}
                dimmed={Boolean(row && query && !matchesQuery(row, query))}
                busy={busy}
                focusable={focusSlot === slot}
                staggerIndex={staggerIndex}
                onFocus={(nextRow) => {
                  onHover(nextRow)
                  const rect = gridRef.current
                    ?.querySelector<HTMLElement>(`[data-grid-slot="${slot}"]`)
                    ?.getBoundingClientRect()
                  if (rect) {
                    effectsRef.current?.pointer(
                      rect.left + rect.width / 2,
                      rect.top + rect.height / 2,
                      providerColor(nextRow.provider).hex
                    )
                  }
                }}
                onHover={showPointer}
                onSelect={(nextRow, event) => {
                  effectsRef.current?.select(
                    event.clientX,
                    event.clientY,
                    providerColor(nextRow.provider).hex
                  )
                  onSelect(nextRow)
                }}
                onKeyDown={handleKeyDown}
              />
            )
          })}
        </div>
      ))}
    </div>
  )
}
