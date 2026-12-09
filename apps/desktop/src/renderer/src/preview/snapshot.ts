import type { SessionSummary } from '@shared/ipc'
import type { WorkspaceSnapshot } from '@shared/protocol'
import { previewCapabilities } from './capabilities'

const now = Date.now()

export function snapshotFor(session: SessionSummary): WorkspaceSnapshot {
  return {
    session,
    seq: session.lastSeq,
    messages: [
      {
        id: 'm1',
        sessionId: session.id,
        role: 'user',
        parts: [
          {
            id: 'p1',
            type: 'text',
            text: 'Can you review the migration and check whether refunds still use the old currency path?'
          }
        ],
        createdAt: new Date(now - 1000 * 120).toISOString()
      },
      {
        id: 'm2',
        sessionId: session.id,
        role: 'assistant',
        parts: [
          {
            id: 'p2',
            type: 'thinking',
            text: 'I should inspect the checkout and refund paths first, then compare the currency conversion points. The migration moved conversion into the charge service, so refunds may still read the legacy field.'
          },
          {
            id: 'p3',
            type: 'text',
            text: 'I found the migration point. Refunds still read `currency_code` from the legacy payment row, while charges now read `currency` from the new ledger entry.'
          },
          { id: 'p4', type: 'tool', toolCallId: 'tool-read' },
          { id: 'p4b', type: 'tool', toolCallId: 'tool-edit' }
        ],
        sources: [
          { url: 'https://example.com/ledger', title: 'Ledger conversion notes' },
          { url: 'https://example.com/payments', title: 'Payments migration' }
        ],
        createdAt: new Date(now - 1000 * 100).toISOString()
      },
      {
        id: 'm3',
        sessionId: session.id,
        role: 'assistant',
        parts: [
          {
            id: 'p5',
            type: 'text',
            text: 'The safest fix is to make refunds use the same ledger conversion helper. I prepared a small patch; no schema change is needed.'
          },
          { id: 'p6', type: 'tool', toolCallId: 'tool-todo' },
          { id: 'p7', type: 'tool', toolCallId: 'tool-subagent' },
          { id: 'p8', type: 'tool', toolCallId: 'tool-terminal' }
        ],
        usage: { inputTokens: 12594, outputTokens: 121, reasoningTokens: 29 },
        createdAt: new Date(now - 1000 * 60).toISOString()
      }
    ],
    tools: [
      {
        id: 'tool-read',
        sessionId: session.id,
        name: 'bash',
        status: 'completed',
        input: { command: 'rg -n "currency_code|currency" src/payments' },
        result: { stdout: 'src/payments/refund.ts: 42: currency_code\nsrc/payments/charge.ts: 18: currency' },
        testResults: [
          { name: 'refund conversion', suite: 'refund.test.ts', status: 'passed', durationMs: 42 },
          { name: 'legacy currency fallback', suite: 'currency.test.ts', status: 'failed', message: 'currency_code is undefined' }
        ],
        stack: 'TypeError: currency_code is undefined\n    at refund.ts:42:18\n    at charge.ts:18:9',
        intent: 'Find currency reads in the payment flow',
        startedAt: new Date(now - 1000 * 90).toISOString(),
        completedAt: new Date(now - 1000 * 80).toISOString()
      },
      {
        id: 'tool-terminal',
        sessionId: session.id,
        name: 'bash',
        status: 'running',
        input: { command: 'pnpm test' },
        partialResult: {
          content: [{ type: 'text', text: ' ✓ lib/ai.test.ts (6 tests) 41ms\n ✓ components/chat.test.tsx (9 tests) 212ms' }]
        },
        intent: 'Run payment tests',
        startedAt: new Date(now - 1000 * 2).toISOString()
      },
      {
        id: 'tool-subagent',
        sessionId: session.id,
        name: 'task',
        status: 'running',
        input: { task: 'Trace how the image cache key is built' },
        intent: 'Trace how the image cache key is built',
        startedAt: new Date(now - 1000 * 15).toISOString()
      },
      {
        id: 'tool-todo',
        sessionId: session.id,
        name: 'todo',
        status: 'completed',
        input: {
          op: 'init',
          items: ['Trace legacy currency reads', 'Patch refund conversion', 'Run payment tests']
        },
        result: {
          details: {
            phases: [{
              name: 'Currency migration',
              tasks: [
                { content: 'Trace legacy currency reads', status: 'completed' },
                { content: 'Patch refund conversion', status: 'in_progress' },
                { content: 'Run payment tests', status: 'pending' }
              ]
            }]
          }
        },
        intent: 'Track the currency migration',
        startedAt: new Date(now - 1000 * 30).toISOString(),
        completedAt: new Date(now - 1000 * 20).toISOString()
      },
      {
        id: 'tool-edit',
        sessionId: session.id,
        name: 'edit',
        status: 'completed',
        input: { path: 'src/payments/refund.ts' },
        result: {
          diff: '@@ -40,4 +40,4 @@\n-  const currency = payment.currency_code\n+  const currency = ledger.currencyFor(payment.id)\n'
        },
        intent: 'Use the ledger conversion helper',
        startedAt: new Date(now - 1000 * 50).toISOString(),
        completedAt: new Date(now - 1000 * 40).toISOString()
      }
    ],
    uiRequests: [],
    capabilities: previewCapabilities,
    subagents: [{
      id: 'sa-1',
      index: 0,
      agent: 'explore',
      status: 'running',
      task: 'Trace how the image cache key is built',
      sessionFile: '/tmp/child.jsonl',
      parentToolId: 'tool-subagent',
      currentTool: 'grep',
      currentToolIntent: 'Finding cacheKey',
      tokens: 8240,
      contextTokens: 18000,
      contextWindow: 100000,
      updatedAt: new Date(now - 1000 * 5).toISOString()
    }],
    activeTurnId: session.status === 'working' ? 'turn-1' : undefined,
    state: {
      model: session.model,
      thinkingLevel: 'high',
      contextUsage: { tokens: 62000, contextWindow: 100000, percent: 62 },
      todoPhases: ['Trace legacy currency reads', 'Patch refund conversion', 'Run payment tests'],
      suggestions: [
        { text: 'Add the ledger conversion test', label: 'Test' },
        { text: 'Review the remaining currency reads', label: 'Review' }
      ]
    },
    commands: [
      { name: 'review', source: 'builtin', description: 'Review the current diff' },
      { name: 'test', source: 'builtin', description: 'Run the relevant tests' },
      { name: 'commit', source: 'builtin', description: 'Create a commit' }
    ]
  }
}
