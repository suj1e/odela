export interface ContextChartRow {
  id: string
  label: string
  tokens: number
  percent: number
  depth: number
  color?: string
  free?: boolean
}

export interface ChartSegment extends ContextChartRow {
  color: string
  free: boolean
}

export interface ChartData {
  segments: ChartSegment[]
  total: number
}

export type ContextChartMode = 'radial' | 'bars'

const CATEGORY_COLORS: Record<string, string> = {
  'system-prompt': '#3b82f6',
  'system-tools': '#f59e0b',
  'system-context': '#8b5cf6',
  'instruction-files': '#94a3b8',
  skills: '#10b981',
  messages: '#ec4899',
  'auto-compact-buffer': '#f97316',
  'auto-compact-buf': '#f97316',
  'built-in-tools': '#f59e0b',
  'custom-tools': '#a3a3a3',
  'user-developer-messages': '#38bdf8',
  'assistant-messages': '#64748b',
  'assistant-thinking': '#d4a72c',
  'tool-calls': '#f97316',
  'tool-output': '#94a3b8',
  free: '#7b8494',
  'free-space': '#7b8494'
}

export function isFreeCategory(id: string): boolean {
  return id === 'free' || id === 'free-space'
}

export function categoryColor(id: string): string {
  return CATEGORY_COLORS[id] ?? '#94a3b8'
}

/**
 * Builds the chart from Pi's depth-0 composition rows. The free segment stays
 * part of the data; unaccounted tokens become an empty track rather than a
 * fabricated category. Without composition, only the real used/free split is
 * charted.
 */
export function buildChartData({
  categories,
  windowTokens,
  used,
  limit,
  accent
}: {
  categories?: ContextChartRow[]
  windowTokens: number
  used?: number
  limit?: number
  accent: string
}): ChartData {
  const rows = categories?.filter((row) => row.depth === 0 && row.tokens > 0) ?? []
  if (rows.length > 0) {
    const sum = rows.reduce((total, row) => total + row.tokens, 0)
    return {
      total: Math.max(windowTokens, sum),
      segments: rows.map((row) => ({
        ...row,
        color: categoryColor(row.id),
        free: isFreeCategory(row.id)
      }))
    }
  }

  if (used === undefined) return { segments: [], total: 0 }
  const cap = limit && limit > 0 ? limit : used > 0 ? used : 0
  if (cap <= 0) return { segments: [], total: 0 }
  const usedTokens = Math.max(0, Math.min(used, cap))
  const freeTokens = Math.max(0, cap - usedTokens)
  const segments: ChartSegment[] = [
    {
      id: 'used',
      label: 'chat.context.detail.usedSpace',
      tokens: usedTokens,
      percent: (usedTokens / cap) * 100,
      depth: 0,
      color: accent,
      free: false
    }
  ]
  if (freeTokens > 0) {
    segments.push({
      id: 'free',
      label: 'chat.context.composition.freeSpace',
      tokens: freeTokens,
      percent: (freeTokens / cap) * 100,
      depth: 0,
      color: categoryColor('free'),
      free: true
    })
  }
  return { segments, total: cap }
}
