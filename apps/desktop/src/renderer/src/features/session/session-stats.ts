export interface SessionStatsTokens {
  input?: number
  output?: number
  cacheRead?: number
  cacheWrite?: number
  total?: number
}

export interface SessionStatsContextUsage {
  tokens?: number
  contextWindow?: number
  percent?: number
}

export interface SessionStats {
  sessionFile?: string
  sessionId?: string
  userMessages?: number
  assistantMessages?: number
  toolCalls?: number
  toolResults?: number
  totalMessages?: number
  tokens: SessionStatsTokens
  cost?: number
  /**
   * Pi reports null right after compaction. A missing or null value means the
   * context window cannot be described yet and must stay unavailable.
   */
  contextUsage: SessionStatsContextUsage | null
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

export function parseSessionStats(raw: Record<string, unknown>): SessionStats {
  const tokens = record(raw.tokens)
  const usage = record(raw.contextUsage)
  const contextUsage: SessionStatsContextUsage | null = usage
    ? {
        tokens: finite(usage.tokens),
        contextWindow: finite(usage.contextWindow),
        percent: finite(usage.percent)
      }
    : null

  return {
    sessionFile: text(raw.sessionFile),
    sessionId: text(raw.sessionId),
    userMessages: finite(raw.userMessages),
    assistantMessages: finite(raw.assistantMessages),
    toolCalls: finite(raw.toolCalls),
    toolResults: finite(raw.toolResults),
    totalMessages: finite(raw.totalMessages),
    tokens: {
      input: finite(tokens?.input),
      output: finite(tokens?.output),
      cacheRead: finite(tokens?.cacheRead),
      cacheWrite: finite(tokens?.cacheWrite),
      total: finite(tokens?.total)
    },
    cost: finite(raw.cost),
    contextUsage:
      contextUsage &&
      (contextUsage.tokens !== undefined ||
        contextUsage.contextWindow !== undefined ||
        contextUsage.percent !== undefined)
        ? contextUsage
        : null
  }
}
