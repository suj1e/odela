import { describe, expect, it } from 'vitest'
import { parseSessionStats } from './session-stats'

describe('parseSessionStats', () => {
  it('keeps Pi session counters, tokens, and cost', () => {
    const stats = parseSessionStats({
      sessionFile: '/tmp/session.jsonl',
      sessionId: 'session-1',
      userMessages: 4,
      assistantMessages: 3,
      toolCalls: 2,
      toolResults: 1,
      totalMessages: 7,
      tokens: { input: 1200, output: 300, cacheRead: 400, cacheWrite: 50, total: 1950 },
      cost: 0.12,
      contextUsage: { tokens: 150000, contextWindow: 200000, percent: 75 }
    })

    expect(stats.sessionFile).toBe('/tmp/session.jsonl')
    expect(stats.totalMessages).toBe(7)
    expect(stats.tokens.total).toBe(1950)
    expect(stats.cost).toBe(0.12)
    expect(stats.contextUsage).toEqual({ tokens: 150000, contextWindow: 200000, percent: 75 })
  })

  it('treats a null or missing context usage as unavailable', () => {
    expect(parseSessionStats({ contextUsage: null }).contextUsage).toBeNull()
    expect(parseSessionStats({}).contextUsage).toBeNull()
    expect(parseSessionStats({ contextUsage: {} }).contextUsage).toBeNull()
  })

  it('leaves an absent cost undefined instead of zero', () => {
    expect(parseSessionStats({}).cost).toBeUndefined()
    expect(parseSessionStats({ cost: null }).cost).toBeUndefined()
  })
})
