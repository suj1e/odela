import type { BrowserApi } from './browser'
import type { FilesApi } from './files'
import type { PaneApi } from './pane'
import type { SpacesApi } from './spaces'
import type { TerminalApi } from './terminal'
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
  browser: BrowserApi
  files: FilesApi
  terminal: TerminalApi
  pane: PaneApi
  spaces: SpacesApi
}
