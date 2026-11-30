export interface TokenUsage {
  inputTokens?: number
  outputTokens?: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  totalTokens?: number
  reasoningTokens?: number
  cost?: number
}

export interface UsageSummary {
  latest?: TokenUsage
  totals: TokenUsage
  cacheHitRate?: number
  latestCacheHitRate?: number
}

function add(target: TokenUsage, key: keyof TokenUsage, value: number | undefined): void {
  if (value === undefined || !Number.isFinite(value)) return
  target[key] = (target[key] ?? 0) + value
}

export function cacheHitRate(usage: TokenUsage | undefined): number | undefined {
  if (!usage) return undefined
  const cacheRead = usage.cacheReadTokens ?? 0
  const cacheWrite = usage.cacheWriteTokens ?? 0
  const input = usage.inputTokens ?? 0
  const totalInput = input + cacheRead + cacheWrite
  return totalInput > 0 ? cacheRead / totalInput : undefined
}

export function summarizeUsage(messages: Array<{ role?: string; usage?: TokenUsage }>): UsageSummary {
  const totals: TokenUsage = {}
  let latest: TokenUsage | undefined
  for (const message of messages) {
    const usage = message.usage
    if (!usage) continue
    if (!message.role || message.role === 'assistant') latest = usage
    add(totals, 'inputTokens', usage.inputTokens)
    add(totals, 'outputTokens', usage.outputTokens)
    add(totals, 'cacheReadTokens', usage.cacheReadTokens)
    add(totals, 'cacheWriteTokens', usage.cacheWriteTokens)
    add(totals, 'reasoningTokens', usage.reasoningTokens)
    add(totals, 'totalTokens', usage.totalTokens)
    add(totals, 'cost', usage.cost)
  }
  return {
    latest,
    totals,
    cacheHitRate: cacheHitRate(totals),
    latestCacheHitRate: cacheHitRate(latest)
  }
}
