import type { ModelPickerRow } from '@shared/chat'

const LEVEL_LABELS: Record<string, string> = {
  auto: '自动',
  off: '关闭',
  minimal: '极低',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '极高',
  max: '最高'
}

export function modelKey(row: ModelPickerRow | undefined): string | undefined {
  return row ? `${row.provider}/${row.id}` : undefined
}

export function levelsFor(row: ModelPickerRow | undefined): string[] {
  return Array.isArray(row?.thinking) ? row.thinking : []
}

export function levelLabel(level: string | undefined): string {
  return level ? (LEVEL_LABELS[level] ?? level) : '—'
}

export function levelIndex(levels: string[], level: string | undefined): number {
  if (!level) return 0
  const index = levels.indexOf(level)
  return index < 0 ? 0 : index
}

/** Prefer an in-session choice, then the harness value, then the first stop. */
export function preferredLevel(
  row: ModelPickerRow | undefined,
  remembered?: string
): string | undefined {
  const levels = levelsFor(row)
  if (levels.length === 0) return undefined
  if (remembered && levels.includes(remembered)) return remembered
  if (row?.thinkingLevel && levels.includes(row.thinkingLevel)) return row.thinkingLevel
  return levels[0]
}

export function ringFraction(levels: string[], level: string | undefined): number {
  if (levels.length <= 1) return 1
  return levelIndex(levels, level) / (levels.length - 1)
}
