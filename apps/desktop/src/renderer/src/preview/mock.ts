import type { OmpApi, SessionSummary } from '@shared/ipc'
import type { WorkspaceSnapshot } from '@shared/protocol'
import type { FileEntry } from '@shared/files'
import { filesFor, previewImage, searchFiles } from './files'
import { previewCapabilities } from './capabilities'
import { sessionQueryMock } from './sessionQueryMock'

const now = Date.now()
const sessions: SessionSummary[] = [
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
    lastSeq: 62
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
    lastSeq: 44
  }
]

function snapshotFor(session: SessionSummary): WorkspaceSnapshot {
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
      { name: 'review', source: 'omp', description: 'Review the current diff' },
      { name: 'test', source: 'omp', description: 'Run the relevant tests' },
      { name: 'commit', source: 'omp', description: 'Create a commit' }
    ]
  }
}
const noop = async (): Promise<void> => {}
const noopOff = (): (() => void) => () => {}

export function installPreviewMock(): void {
  if (!import.meta.env.DEV || window.odela) return
  localStorage.setItem('odela.onboarded', '1')

  const api: OmpApi = {
    platform: 'darwin',
    app: {
      getStatus: async () => ({ core: 'connected', version: '0.1.0' }),
      setTheme: async () => {},
      onStatus: noopOff
    },
    core: {
      listSessions: async () => sessions,
      openSession: async (session) => snapshotFor(session),
      deleteSession: noop,
      archiveSession: noop,
      markSeen: async (sessionId) => {
        const session = sessions.find((item) => item.id === sessionId)
        if (session?.status === 'done') session.status = 'idle'
      },
      createSession: async (harnessId, cwd, model) => ({
        id: `new-${Date.now()}`,
        harnessId,
        cwd,
        model,
        title: cwd.split('/').filter(Boolean).pop() ?? 'New session',
        status: 'idle',
        connected: true,
        createdAt: new Date().toISOString(),
        lastSeq: 0,
        approvalMode: 'always-ask'
      }),
      snapshot: async (sessionId) =>
        snapshotFor(sessions.find((session) => session.id === sessionId) ?? sessions[0]),
      prompt: noop,
      setTodos: noop,
      abort: noop,
      modelPicker: async () => ({
        rows: [
          {
            provider: 'magpie',
            id: 'auto/deepseek-v4.1-flash',
            name: 'DeepSeek V4.1 Flash · routing group',
            role: 'Fast general work',
            current: true
          },
          {
            provider: 'magpie',
            id: 'auto/opus-4.6',
            name: 'Opus 4.6',
            role: 'Deep code review'
          },
          {
            provider: 'magpie',
            id: 'auto/gpt-5.2-codex',
            name: 'GPT-5.2 Codex',
            role: 'Code and tools'
          }
        ],
        recent: 1,
        total: 3,
        thinkingLevels: ['off', 'low', 'medium', 'high', 'xhigh'],
        thinkingLevel: 'high',
        auto: false
      }),
      setModel: noop,
      setThinking: noop,
      tree: async () => ({
        leafId: 'entry-3',
        entries: [
          { id: 'entry-1', kind: 'user', label: 'Review migration', timestamp: new Date().toISOString() },
          { id: 'entry-2', parentId: 'entry-1', kind: 'assistant', label: 'Refund path analysis' },
          { id: 'entry-3', parentId: 'entry-2', kind: 'assistant', label: 'Patch prepared' }
        ]
      }),
      navigate: noop,
      branch: noop,
      fork: noop,
      label: noop,
      rename: noop,
      setApproval: noop,
      compact: noop,
      sessionControl: noop,
      sessionShell: async (_sessionId: string, op: string, command?: string) =>
        op === 'abort'
          ? {}
          : { output: `$ ${command ?? ''}\nok`, exitCode: 0, cancelled: false, truncated: false },
      sessionQuery: sessionQueryMock,
      goal: noop,
      btwAsk: noop,
      btwCancel: noop,
      btwHistory: async () => [],
      authProviders: async () => [],
      authLogin: noop,
      authAccounts: async () => [],
      authLogout: noop,
      predictWord: async () => '',
      subagentControl: noop,
      subagentMessages: async (sessionId: string, subagentId: string) => ({
        messages: [{
          id: `${subagentId}-report`,
          sessionId,
          role: 'assistant',
          parts: [
            {
              id: 'sub-part-0',
              type: 'tool',
              toolCallId: 'child-call-1',
              toolName: 'bash',
              toolArgs: '{"command":"grep -rn cacheKey scripts"}'
            },
            {
              id: 'sub-part-1',
              type: 'text',
              text: 'The image cache key is built from COMMIT_SHA in scripts/optimize-images.ts. It changes on every deploy, so the cache never hits.'
            }
          ],
          createdAt: new Date(now - 1000 * 4).toISOString()
        }],
        nextByte: 0
      }),
      queueRemove: noop,
      queuePromote: noop,
      queueClear: noop,
      respondUi: noop,
      onEvent: noopOff
    },
    browser: {
      create: async () => [
        {
          id: 'b1',
          title: 'Design reference',
          url: 'https://example.com',
          loading: false,
          canGoBack: false,
          canGoForward: false,
          active: true
        }
      ],
      close: async () => [],
      select: async () => [],
      setBounds: noop, setVisible: noop, setTabBounds: noop, setTabVisible: noop,
      navigate: noop,
      back: noop,
      forward: noop,
      reload: noop,
      history: async () => [],
      clearHistory: noop,
      downloads: async () => [],
      clearDownloads: noop,
      openDownload: noop,
      find: async () => ({ matches: [], activeMatch: -1 }),
      stopFind: noop,
      getZoom: async () => 1,
      setZoom: async () => 1,
      screenshot: async () => ({ path: '', width: 0, height: 0 }),
      click: noop,
      fill: noop,
      type: noop,
      press: noop,
      snapshot: async () => ({ url: '', title: '', elements: [] }),
      evaluate: async () => ({ value: null }),
      content: noop,
      onUpdated: noopOff,
      onDownloads: noopOff
    },
    files: {
      list: async (_root, path) => filesFor(path),
      read: async (_root, path) => ({
        path,
        content:
          path.endsWith('refund.ts')
            ? 'export function refund(payment, ledger) {\n  const currency = ledger.currencyFor(payment.id)\n  return charge(payment.amount, currency)\n}\n'
            : 'export function charge(amount, currency) {\n  return ledger.post({ amount, currency })\n}\n'
      }),
      write: noop,
      readImage: async (_root, path) => previewImage(path),
      openExternal: noop,
      metadata: async (_root, path) => ({
        path,
        name: path.split('/').pop() ?? path,
        type: 'file',
        size: 128,
        modifiedAt: now,
        createdAt: now
      }),
      createFile: noop,
      createDirectory: noop,
      rename: noop,
      remove: noop,
      search: async (_root, query) => searchFiles(query),
      reveal: noop,
      gitStatus: async () => ({
        isRepo: true,
        branch: 'feature/payments-migration',
        detached: false,
        initial: false,
        ahead: 2,
        behind: 0,
        files: [
          {
            path: 'src/payments/refund.ts',
            index: '.',
            worktree: 'M',
            kind: 'modified',
            staged: false,
            unstaged: true,
            untracked: false
          }
        ]
      }),
      gitDiff: async () => ({
        path: 'src/payments/refund.ts',
        staged: false,
        text: '@@ -40,4 +40,4 @@\n-  const currency = payment.currency_code\n+  const currency = ledger.currencyFor(payment.id)\n',
        truncated: false,
        untracked: false
      })
    },
    terminal: {
      create: async () => 'term-1',
      input: noop,
      resize: noop,
      close: noop,
      onData: noopOff,
      onExit: noopOff
    },
    pane: { onOpen: noopOff, onClose: noopOff },
    spaces: {
      list: async () => [
        {
          id: 'space-payments',
          name: 'Payments',
          folder: '/Users/you/Projects/payments-api',
          harness: 'omp',
          createdAt: new Date(now - 1000 * 60 * 60 * 24 * 20).toISOString(),
          lastSessionId: 's-payments'
        }
      ],
      pickFolder: async () => '/Users/you/Projects/payments-api',
      create: async (input) => ({
        id: 'space-new',
        name: input.name,
        folder: input.folder ?? '/Users/you/Projects/payments-api',
        harness: input.harness,
        createdAt: new Date().toISOString(),
        lastSessionId: null
      }),
      update: async (id, patch) => ({
        ...(await api.spaces.list())[0],
        id,
        ...patch
      }),
      delete: async () => [],
      select: async (id) => (await api.spaces.list())[0]
    },
    updater: {
      getStatus: async () => ({ status: 'idle', version: '0.1.0' }),
      check: noop,
      download: noop,
      install: noop,
      onStatus: noopOff
    }
  }

  window.odela = api
}
