import type { SessionSummary } from '@shared/ipc'

const now = Date.now()

export const sessions: SessionSummary[] = [
  {
    id: 's-payments',
    harnessId: 'omp',
    cwd: '/Users/you/Projects/payments-api',
    model: 'opus-4.6',
    title: 'Review the payments API migration',
    status: 'working',
    connected: true,
    createdAt: new Date(now - 1000 * 60 * 33).toISOString(),
    lastSeq: 884,
    completionSeq: 3,
    seenSeq: 3,
    approvalMode: 'auto'
  },
  {
    id: 's-checkout',
    harnessId: 'omp',
    cwd: '/Users/you/Projects/checkout-web',
    model: 'gpt-5.2-codex',
    title: 'Add retry handling to checkout',
    status: 'idle',
    connected: true,
    createdAt: new Date(now - 1000 * 60 * 60 * 3).toISOString(),
    lastSeq: 120,
    completionSeq: 2,
    seenSeq: 2,
    approvalMode: 'ask'
  },
  {
    id: 's-mobile',
    harnessId: 'pi',
    cwd: '/Users/you/Projects/mobile-app',
    model: 'claude-sonnet-4.6',
    title: 'Investigate iOS share sheet',
    status: 'idle',
    connected: true,
    createdAt: new Date(now - 1000 * 60 * 60 * 27).toISOString(),
    lastSeq: 62,
    completionSeq: 3,
    seenSeq: 3
  },
  {
    id: 's-docs',
    harnessId: 'omp',
    cwd: '/Users/you/Projects/docs',
    model: 'gemini-3-pro',
    title: 'Fix broken documentation links',
    status: 'error',
    connected: false,
    createdAt: new Date(now - 1000 * 60 * 60 * 52).toISOString(),
    lastSeq: 44,
    completionSeq: 5,
    seenSeq: 4,
    error: {
      code: 'harness_crashed',
      message: 'the harness process exited before finishing the turn',
      retryable: true
    }
  }
]
