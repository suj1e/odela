import { previewAttachments, previewPathForFile } from './attachments'
import { snapshotFor } from './snapshot'
import type { OmpApi } from '@shared/ipc'
import type { FileEntry } from '@shared/files'
import { DEFAULT_SETTINGS, type DesktopSettings } from '@shared/settings'
import { filesFor, previewImage, searchFiles } from './files'
import { sessionQueryMock } from './sessionQueryMock'
import { previewModelPicker } from './models'
import { sessions } from './sessions'

const now = Date.now()

const noop = async (): Promise<void> => {}
const noopOff = (): (() => void) => () => {}

export function installPreviewMock(): void {
  if (!import.meta.env.DEV || window.odela) return
  localStorage.setItem('odela.onboarded', '1')

  let previewSettings: DesktopSettings = { ...DEFAULT_SETTINGS }
  const api: OmpApi = {
    platform: 'darwin',
    settings: {
      get: async () => previewSettings,
      update: async (patch) => {
        previewSettings = { ...previewSettings, ...patch }
        return previewSettings
      }
    },
    background: {
      choose: async () => previewSettings,
      remove: async () => previewSettings,
      reset: async () => previewSettings
    },
    app: {
      getStatus: async () => ({ core: 'connected', version: '0.1.0' }),
      setTheme: async () => {},
      setLanguage: async () => {},
      setTitleBarDimmed: async () => {},
      setWindowControlsSide: async () => {},
      setNotifications: async () => {},
      toggleMaximize: noop,
      popupMenu: noop,
      isFullscreen: async () => false,
      onFullscreenChange: noopOff,
      onOpenSettings: noopOff,
      onNewSession: noopOff,
      onToggleSidebar: noopOff,
      onToggleRightPanel: noopOff,
      onOpenTab: noopOff,
      onStatus: noopOff,
      onNotificationClick: noopOff,
      onInboxNotification: noopOff
    },
    core: {
      listSessions: async () => sessions,
      openSession: async (session) => snapshotFor(session),
      refreshSession: async (sessionId) => snapshotFor(sessions.find((item) => item.id === sessionId) ?? sessions[0]),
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
      compact: noop,
      sessionControl: noop,
      sessionShell: async (_sessionId: string, op: string, command?: string) =>
        op === 'abort'
          ? {}
          : { output: `$ ${command ?? ''}\nok`, exitCode: 0, cancelled: false, truncated: false },
      sessionQuery: sessionQueryMock,
      exportSession: async () => ({ canceled: true }),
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
        { id: 'pi', installed: true, path: '/Users/preview/.local/bin/pi', version: '1.8.0', installCommand: 'curl -fsSL https://pi.dev/install.sh | sh' }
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
    attachments: previewAttachments,
    files: {
      getPathForFile: previewPathForFile,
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
      openPath: noop,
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
      revealPath: noop,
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
          harness: 'pi',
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
      getChangelog: async () => [{ version: '0.1.0', date: '2026-12-06', notes: ['Preview build.'] }],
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
