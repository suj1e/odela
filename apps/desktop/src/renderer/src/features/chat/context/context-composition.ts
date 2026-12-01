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

const LABELS: Record<string, string> = {
  'system prompt': '系统提示词',
  'system tools': '系统工具',
  'system context': '系统上下文',
  'instruction files': '指令文件',
  skills: '技能',
  messages: '消息',
  'built-in tools': '内置工具',
  'custom tools': '自定义工具',
  'user / developer messages': '用户/开发者消息',
  'assistant messages': '助手消息',
  'assistant thinking': '助手思考',
  'tool calls': '工具调用',
  'tool output': '工具输出',
  'auto-compact buf': '自动压缩缓冲',
  'auto compact buffer': '自动压缩缓冲',
  'auto-compact buffer': '自动压缩缓冲',
  free: '空闲空间',
  'free space': '空闲空间'
}

function idFor(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function labelFor(label: string): string | undefined {
  return LABELS[label.trim().toLowerCase()]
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
