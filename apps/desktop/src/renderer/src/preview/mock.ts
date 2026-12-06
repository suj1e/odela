import type { OmpApi, SessionSummary } from '@shared/ipc'
import type { WorkspaceSnapshot } from '@shared/protocol'
import type { FileEntry } from '@shared/files'
import { filesFor, previewImage, searchFiles } from './files'
import { previewCapabilities } from './capabilities'
import { sessionQueryMock } from './sessionQueryMock'
import { previewModelPicker } from './models'
import { sessions } from './sessions'

const now = Date.now()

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
      setLanguage: async () => {},
      setNotifications: async () => {},
      toggleMaximize: noop,
      popupMenu: noop,
      onOpenSettings: noopOff,
      onNewSession: noopOff,
      onStatus: noopOff,
      onNotificationClick: noopOff,
      onInboxNotification: noopOff
    },
    core: {
      listSessions: async () => sessions,
      openSession: async (session) => snapshotFor(session),
      deleteSession: noop,
      archiveSession: noop,
      markSeen: async (sessionId, completionSeq) => {
        const session = sessions.find((item) => item.id === sessionId)
        if (!session) return
        session.seenSeq = Math.min(completionSeq, session.completionSeq)
        if (
          (session.status === 'done' || session.status === 'error') &&
          session.seenSeq >= session.completionSeq
        ) {
          session.status = 'idle'
          session.error = undefined
        }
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
        completionSeq: 0,
        seenSeq: 0,
        approvalMode: 'always-ask'
      }),
      snapshot: async (sessionId) =>
        snapshotFor(sessions.find((session) => session.id === sessionId) ?? sessions[0]),
      prompt: noop,
      setTodos: noop,
      abort: noop,
      modelPicker: async () => previewModelPicker,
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
    agents: {
      scan: async () => [
        { id: 'omp', installed: true, path: '/Users/preview/.local/bin/omp', version: '0.19.1', installCommand: 'curl -fsSL https://omp.sh/install | sh' },
        { id: 'pi', installed: false, installCommand: 'curl -fsSL https://pi.dev/install.sh | sh' }
      ],
      install: async (agent) => ({
        id: agent,
        ok: false,
        output: 'Preview mode does not install agents.',
        error: 'Preview mode'
      })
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
    plugins: {
      list: async () => [],
      preview: async () => { throw new Error('plugin installation is unavailable in preview') },
      previewLocal: async () => { throw new Error('plugin installation is unavailable in preview') },
      installPreview: async () => { throw new Error('plugin installation is unavailable in preview') },
      discardPreview: noop,
      update: async () => { throw new Error('plugin updates are unavailable in preview') },
      rollback: async () => { throw new Error('plugin rollback is unavailable in preview') },
      pickFolder: async () => null,
      setEnabled: noop,
      remove: noop,
      onChanged: noopOff
    },
    files: {
      resolveDocument: async (_cwd, path) => path,
      openDocument: async (path) => ({
        path,
        kind: 'text',
        name: path.split('/').pop() ?? path,
        type: 'file',
        size: 128,
        modifiedAt: now,
        createdAt: now,
        content: path.endsWith('refund.ts')
          ? 'export function refund(payment, ledger) {\n  const currency = ledger.currencyFor(payment.id)\n  return charge(payment.amount, currency)\n}\n'
          : 'export function charge(amount, currency) {\n  return ledger.post({ amount, currency })\n}\n'
      }),
      writeDocument: noop,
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
    },
    remote: {
      getInfo: async () => ({
        status: 'idle',
        protocolVersion: '1.0.0'
      }),
      start: async () => ({
        status: 'error',
        protocolVersion: '1.0.0',
        error: '预览模式不启动中继。'
      }),
      stop: async () => ({
        status: 'idle',
        protocolVersion: '1.0.0'
      }),
      onInfo: noopOff
    }
  }

  window.odela = api
}
