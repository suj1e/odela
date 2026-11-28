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
  if (op === 'handoff') {
    return { text: '已完成退款账本迁移；剩余：补齐多币种测试。' }
  }
  if (op === 'export') {
    return { path: '/tmp/odela-session.html' }
  }
  return {}
}
