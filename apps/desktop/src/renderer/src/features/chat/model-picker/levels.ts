import type { ModelPickerRow } from '@shared/chat'

const LEVEL_LABEL_KEYS: Record<string, string> = {
  auto: 'chat.modelPicker.levels.auto',
  off: 'chat.modelPicker.levels.off',
  minimal: 'chat.modelPicker.levels.minimal',
  low: 'chat.modelPicker.levels.low',
  medium: 'chat.modelPicker.levels.medium',
  high: 'chat.modelPicker.levels.high',
  xhigh: 'chat.modelPicker.levels.xhigh',
  max: 'chat.modelPicker.levels.max'
}

export type LevelSource = 'remembered' | 'session' | 'default' | 'none'

export function modelKey(row: ModelPickerRow | undefined): string | undefined {
  return row ? `${row.provider}/${row.id}` : undefined
}

export function levelsFor(row: ModelPickerRow | undefined): string[] {
  return Array.isArray(row?.thinking) ? row.thinking : []
}

export function levelLabelKey(level: string | undefined): string {
  return level ? (LEVEL_LABEL_KEYS[level] ?? level) : '—'
}

export function levelIndex(levels: string[], level: string | undefined): number {
  if (!level) return 0
  const index = levels.indexOf(level)
  return index < 0 ? 0 : index
}

const LEVEL_RANK = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

/** The highest reasoning tier a model advertises, for compact row summaries. */
export function highestLevel(row: ModelPickerRow | undefined): string | undefined {
  const levels = levelsFor(row)
  if (levels.length === 0) return undefined
  return levels.reduce((best, level) => {
    const bestRank = LEVEL_RANK.indexOf(best)
    const nextRank = LEVEL_RANK.indexOf(level)
    return nextRank > bestRank ? level : best
  }, levels[0])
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

export function levelSource(
  row: ModelPickerRow | undefined,
  remembered?: string
): { level: string | undefined; source: LevelSource } {
  const levels = levelsFor(row)
  if (levels.length === 0) return { level: undefined, source: 'none' }
  if (remembered && levels.includes(remembered)) {
    return { level: remembered, source: 'remembered' }
  }
  if (row?.thinkingLevel && levels.includes(row.thinkingLevel)) {
    return { level: row.thinkingLevel, source: 'session' }
  }
  return { level: levels[0], source: 'default' }
}

/** An in-flight override is session state unless the user explicitly picked it. */
export function levelView(
  row: ModelPickerRow | undefined,
  override: string | undefined,
  remembered: boolean
): { level: string | undefined; source: LevelSource } {
  const levels = levelsFor(row)
  if (levels.length === 0) return { level: undefined, source: 'none' }
  if (override && levels.includes(override)) {
    return { level: override, source: remembered ? 'remembered' : 'session' }
  }
  return levelSource(row, undefined)
}


export function levelSourceLabelKey(source: LevelSource): string {
  switch (source) {
    case 'remembered':
      return 'chat.modelPicker.sources.remembered'
    case 'session':
      return 'chat.modelPicker.sources.session'
    case 'default':
      return 'chat.modelPicker.sources.default'
    default:
      return 'chat.modelPicker.sources.none'
  }
}
