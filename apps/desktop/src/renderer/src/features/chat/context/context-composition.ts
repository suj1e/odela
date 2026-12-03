export interface ContextCompositionRow {
  id: string
  label: string
  tokens: number
  percent: number
  depth: number
}

export interface ContextComposition {
  categories: ContextCompositionRow[]
  contextWindow?: number
}

const LABEL_KEYS: Record<string, string> = {
  'system prompt': 'chat.context.composition.systemPrompt',
  'system tools': 'chat.context.composition.systemTools',
  'system context': 'chat.context.composition.systemContext',
  'instruction files': 'chat.context.composition.instructionFiles',
  skills: 'chat.context.composition.skills',
  messages: 'chat.context.composition.messages',
  'built-in tools': 'chat.context.composition.builtInTools',
  'custom tools': 'chat.context.composition.customTools',
  'user / developer messages': 'chat.context.composition.userDeveloperMessages',
  'assistant messages': 'chat.context.composition.assistantMessages',
  'assistant thinking': 'chat.context.composition.assistantThinking',
  'tool calls': 'chat.context.composition.toolCalls',
  'tool output': 'chat.context.composition.toolOutput',
  'auto-compact buf': 'chat.context.composition.autoCompactBuffer',
  'auto compact buffer': 'chat.context.composition.autoCompactBuffer',
  'auto-compact buffer': 'chat.context.composition.autoCompactBuffer',
  free: 'chat.context.composition.freeSpace',
  'free space': 'chat.context.composition.freeSpace'
}

function idFor(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function labelFor(label: string): string | undefined {
  return LABEL_KEYS[label.trim().toLowerCase()]
}

function parseTokens(value: string): number | undefined {
  const match = /^([\d.]+)\s*([KMB])?$/i.exec(value.replace(/,/g, '').trim())
  if (!match) return undefined
  const base = Number(match[1])
  if (!Number.isFinite(base)) return undefined
  const unit = match[2]?.toUpperCase()
  return base * (unit === 'K' ? 1e3 : unit === 'M' ? 1e6 : unit === 'B' ? 1e9 : 1)
}

function parsePercent(value: string): number {
  if (value.startsWith('<')) return 0.05
  const parsed = Number(value.replace('%', ''))
  return Number.isFinite(parsed) ? parsed : 0
}

const SUMMARY_ROW =
  /^\s*([^\[\]]+?)\s+\[[^\]]*]\s+([\d.]+%|<0\.1%)\s+([\d.,]+[KMB]?)\s+tokens\s*$/i
const TUI_ROW = /^\s*(.*?)\s+([\d.,]+[KMB]?)\s*[·•]\s*([\d.]+%|<0\.1%)\s*$/i
const WINDOW = /^Context window:\s*([\d,]+)\s+tokens/i

export function parseContextComposition(raw: string | undefined): ContextComposition | undefined {
  if (!raw) return undefined
  const text = raw.replace(/\x1b\[[0-9;]*m/g, '')
  let contextWindow: number | undefined
  const rows: Array<Omit<ContextCompositionRow, 'depth'> & { indent: number }> = []
  for (const line of text.split(/\r?\n/)) {
    const windowMatch = WINDOW.exec(line.trim())
    if (windowMatch) {
      const parsed = Number(windowMatch[1].replace(/,/g, ''))
      if (Number.isFinite(parsed) && parsed > 0) contextWindow = parsed
      continue
    }
    const summary = SUMMARY_ROW.exec(line)
    const tui = summary ? null : TUI_ROW.exec(line)
    const match = summary ?? tui
    if (!match) continue
    const label = summary ? match[1] : match[1]
    const percentText = summary ? match[2] : match[3]
    const tokenText = summary ? match[3] : match[2]
    const known = labelFor(label)
    if (!known && !tui) continue
    const tokens = parseTokens(tokenText)
    if (tokens === undefined || tokens < 0) continue
    const indent = /^\s*/.exec(line)?.[0].length ?? 0
    rows.push({
      id: idFor(label),
      label: known ?? label.trim(),
      tokens,
      percent: parsePercent(percentText),
      indent
    })
  }
  if (rows.length === 0) return undefined
  const minIndent = Math.min(...rows.map((row) => row.indent))
  for (const row of rows) {
    if (!row.percent && contextWindow !== undefined) row.percent = (row.tokens / contextWindow) * 100
  }
  return {
    contextWindow,
    categories: rows.map(({ indent, ...row }) => ({ ...row, depth: indent > minIndent ? 1 : 0 }))
  }
}
