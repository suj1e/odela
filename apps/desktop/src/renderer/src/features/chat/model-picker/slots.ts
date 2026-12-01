import type { ModelPickerRow } from '@shared/chat'
import { readAccentColor, resolvePalette } from '../../settings/palette'
import { modelKey } from './levels'

export const GRID_COLUMNS = 18
export const GRID_ROWS = 7
export const GRID_SLOTS = GRID_COLUMNS * GRID_ROWS

export interface SlotTable {
  /** One entry per grid slot; undefined means a blind cell. */
  bySlot: Array<ModelPickerRow | undefined>
  slotByKey: Map<string, number>
  overflow: ModelPickerRow[]
}

function hash(value: string): number {
  let result = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index)
    result = Math.imul(result, 0x01000193)
  }
  return result >>> 0
}

export function slotHash(key: string): number {
  return hash(key) % GRID_SLOTS
}

/**
 * Stable slots: sort by provider/id, hash each key, then probe forward on
 * collision. A model keeps its cell as long as the visible model set is stable.
 */
export function buildSlotTable(rows: ModelPickerRow[]): SlotTable {
  const sorted = [...rows].sort((left, right) => {
    const leftKey = modelKey(left) ?? ''
    const rightKey = modelKey(right) ?? ''
    return leftKey.localeCompare(rightKey)
  })
  const bySlot: Array<ModelPickerRow | undefined> = Array.from({ length: GRID_SLOTS })
  const slotByKey = new Map<string, number>()
  const overflow: ModelPickerRow[] = []
  const seen = new Set<string>()

  for (const row of sorted) {
    const key = modelKey(row)
    if (!key || seen.has(key)) continue
    seen.add(key)
    if (slotByKey.size >= GRID_SLOTS) {
      overflow.push(row)
      continue
    }
    let slot = slotHash(key)
    let probes = 0
    while (bySlot[slot] && probes < GRID_SLOTS) {
      slot = (slot + 1) % GRID_SLOTS
      probes += 1
    }
    if (bySlot[slot]) {
      overflow.push(row)
      continue
    }
    bySlot[slot] = row
    slotByKey.set(key, slot)
  }

  return { bySlot, slotByKey, overflow }
}

function baseCode(row: ModelPickerRow): string {
  const provider = (row.provider.match(/[A-Za-z0-9]/)?.[0] ?? '?').toUpperCase()
  const family = (row.name.match(/[A-Za-z]/)?.[0] ?? row.id.match(/[A-Za-z]/)?.[0] ?? '?').toUpperCase()
  const digits = (row.name.match(/\d+/g)?.join('') ?? '').slice(0, 2)
  const stem = digits || row.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase()
  return (provider + family + stem).slice(0, 4).padEnd(2, '·')
}

/** Short, stable cell labels; collisions get a numeric suffix. */
export function shortCodes(rows: ModelPickerRow[]): Map<string, string> {
  const codes = new Map<string, string>()
  const used = new Set<string>()
  for (const row of rows) {
    const key = modelKey(row)
    if (!key || codes.has(key)) continue
    const base = baseCode(row)
    let code = base
    let suffix = 2
    while (used.has(code)) {
      code = `${base.slice(0, 3)}${suffix}`
      suffix += 1
    }
    used.add(code)
    codes.set(key, code)
  }
  return codes
}

export function matchesQuery(row: ModelPickerRow, query: string): boolean {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return true
  return `${row.provider}/${row.id} ${row.name} ${row.role ?? ''}`
    .toLowerCase()
    .includes(normalized)
}

const PROVIDER_CSS = [
  'var(--brand-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--brand-2)',
  'var(--chart-5)'
]

export function providerColor(provider: string): { css: string; hex: number } {
  const index = hash(provider) % PROVIDER_CSS.length
  const dark = document.documentElement.classList.contains('dark')
  const palette = resolvePalette(readAccentColor(), dark)
  const hex = [palette.brand1Hex, 0x2f7d67, 0xc68a3d, palette.brand2Hex, 0xc25b54][index]
  return { css: PROVIDER_CSS[index], hex }
}
