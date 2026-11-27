import type { BrowserBounds, BrowserTab } from './browser'
import type { FileContent, FileEntry } from './files'
import type { TerminalData, TerminalExit } from './terminal'
import type { WorkspaceEvent, WorkspaceSession, WorkspaceSnapshot, WorkspaceUiAnswer } from './protocol'

export type CoreStatus = 'connecting' | 'connected' | 'unavailable'

export interface AppStatus {
  core: CoreStatus
  version: string
  error?: string
}

export type CoreEvent = WorkspaceEvent
export type SessionSummary = WorkspaceSession

export const IPC = {
  appGetStatus: 'app:get-status',
  appStatus: 'app:status',
  coreListSessions: 'core:list-sessions',
  coreOpenSession: 'core:open-session',
  coreSnapshot: 'core:snapshot',
  corePrompt: 'core:prompt',
  coreAbort: 'core:abort',
  coreUiResponse: 'core:ui-response',
  coreEvent: 'core:event'
} as const

export interface OmpApi {
  platform: string
  app: {
    getStatus: () => Promise<AppStatus>
    onStatus: (listener: (status: AppStatus) => void) => () => void
  }
  core: {
    listSessions: () => Promise<SessionSummary[]>
    openSession: (session: SessionSummary) => Promise<WorkspaceSnapshot>
    snapshot: (sessionId: string) => Promise<WorkspaceSnapshot>
    prompt: (sessionId: string, text: string) => Promise<void>
    abort: (sessionId: string, turnId?: string) => Promise<void>
    respondUi: (
      sessionId: string,
      requestId: string,
      action: 'submit' | 'cancel',
      answer?: WorkspaceUiAnswer,
      value?: Record<string, unknown>
    ) => Promise<void>
    onEvent: (listener: (event: CoreEvent) => void) => () => void
  }
  browser: {
    create: (url?: string) => Promise<BrowserTab[]>
    close: (id: string) => Promise<BrowserTab[]>
    select: (id: string) => Promise<BrowserTab[]>
    setBounds: (bounds: BrowserBounds) => Promise<void>
    setVisible: (visible: boolean) => Promise<void>
    navigate: (id: string, url: string) => Promise<void>
    back: (id: string) => Promise<void>
    forward: (id: string) => Promise<void>
    reload: (id: string) => Promise<void>
    onUpdated: (listener: (tabs: BrowserTab[]) => void) => () => void
  }
  files: {
    list: (root: string, path: string) => Promise<FileEntry[]>
    read: (root: string, path: string) => Promise<FileContent>
    write: (root: string, path: string, content: string) => Promise<void>
  }
  terminal: {
    create: (root: string, cols: number, rows: number) => Promise<string>
    input: (id: string, data: string) => Promise<void>
    resize: (id: string, cols: number, rows: number) => Promise<void>
    close: (id: string) => Promise<void>
    onData: (listener: (event: TerminalData) => void) => () => void
    onExit: (listener: (event: TerminalExit) => void) => () => void
  }
}
