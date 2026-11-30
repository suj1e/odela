import { describe, expect, it } from 'vitest'
import { cacheHitRate, summarizeUsage } from './context-usage'

describe('context usage summary', () => {
  it('uses the latest assistant usage and sums the session', () => {
    const summary = summarizeUsage([
      {
        role: 'assistant',
        usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 50, totalTokens: 170 }
      },
      {
        role: 'tool',
        usage: { inputTokens: 999, outputTokens: 999 }
      },
      {
        role: 'assistant',
        usage: { inputTokens: 200, outputTokens: 30, cacheWriteTokens: 10, totalTokens: 240 }
      }
    ])
    expect(summary.latest).toEqual({
      inputTokens: 200,
      outputTokens: 30,
      cacheWriteTokens: 10,
      totalTokens: 240
    })
    expect(summary.totals).toMatchObject({
      inputTokens: 1299,
      outputTokens: 1049,
      cacheReadTokens: 50,
      cacheWriteTokens: 10,
      totalTokens: 410
    })
  })

  it('derives cache hit rate only from real input/cache fields', () => {
    expect(cacheHitRate({ inputTokens: 50, cacheReadTokens: 50 })).toBe(0.5)
    expect(cacheHitRate({ inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeUndefined()
    expect(cacheHitRate(undefined)).toBeUndefined()
  })
})
