export async function sessionQueryMock(
  _sessionId: string,
  op: string
): Promise<Record<string, unknown>> {
  if (op === 'stats') {
    return {
      messageCount: 18,
      toolCallCount: 4,
      contextUsage: { tokens: 124000, contextWindow: 200000, percent: 62 },
      model: 'opus-4.6',
      harness: 'omp'
    }
  }
  if (op === 'context') {
    return {
      text: [
        'Context window: 100000 tokens (62% used)',
        '  System prompt    [░░░░] 4%  4000 tokens',
        '  System tools     [░░░░] 3%  3000 tokens',
        '  System context   [░░░░] 6%  6000 tokens',
        '  Instruction files [░░░░] 1%  1000 tokens',
        '  Skills           [░░░░] 0%  455 tokens',
        '  Messages         [░░░░] 41%  41000 tokens',
        '  Auto-compact buf [░░░░] 16%  16000 tokens',
        '  Free             [░░░░] 29%  29000 tokens'
      ].join('\n')
    }
  }
  if (op === 'handoff') {
    return { text: '已完成退款账本迁移；剩余：补齐多币种测试。' }
  }
  if (op === 'export') {
    return { path: '/tmp/odela-session.html' }
  }
  return {}
}
