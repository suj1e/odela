import type { ModelPickerRow } from '@shared/chat'
import { readAccentColor, resolvePalette } from '../../settings/palette'
import { modelKey } from './levels'

function hash(value: string): number {
  let result = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index)
    result = Math.imul(result, 0x01000193)
  }
  return result >>> 0
}

function baseCode(row: ModelPickerRow): string {
  const provider = (row.provider.match(/[A-Za-z0-9]/)?.[0] ?? '?').toUpperCase()
  const family = (row.name.match(/[A-Za-z]/)?.[0] ?? row.id.match(/[A-Za-z]/)?.[0] ?? '?').toUpperCase()
  const digits = (row.name.match(/\d+/g)?.join('') ?? '').slice(0, 2)
  const stem = digits || row.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase()
  return (provider + family + stem).slice(0, 4).padEnd(2, '·')
}

/** Short, stable row labels; collisions get a numeric suffix. */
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
