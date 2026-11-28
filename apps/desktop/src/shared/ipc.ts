import type { ModelPickerResult } from './chat'
import type { BrowserApi } from './browser'
import type { FilesApi } from './files'
import type { PaneApi } from './pane'
import type { SpacesApi } from './spaces'
import type { TerminalApi } from './terminal'
import type { UpdaterApi } from './updater'
import type {
  PromptImage,
  WorkspaceEvent,
  WorkspaceMessage,
  WorkspaceSession,
  WorkspaceSessionTree,
  WorkspaceSnapshot,
  WorkspaceUiAnswer
} from './protocol'

export type CoreStatus = 'connecting' | 'connected' | 'unavailable'

export interface AppStatus {
  core: CoreStatus
  version: string
  error?: string
}

export type CoreEvent = WorkspaceEvent
export type SessionSummary = WorkspaceSession

export interface SubagentMessagesResult {
  messages: WorkspaceMessage[]
  nextByte: number
}

export const IPC = {
  appGetStatus: 'app:get-status',
  appStatus: 'app:status',
  coreListSessions: 'core:list-sessions',
  coreOpenSession: 'core:open-session',
  coreSnapshot: 'core:snapshot',
  corePrompt: 'core:prompt',
  coreAbort: 'core:abort',
  coreUiResponse: 'core:ui-response',
  coreModelPicker: 'core:model-picker',
  coreSetModel: 'core:set-model',
  coreSetThinking: 'core:set-thinking',
  coreTree: 'core:tree',
  coreNavigate: 'core:navigate',
  coreQueue: 'core:queue',
  coreSubagentMessages: 'core:subagent-messages',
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
    prompt: (
      sessionId: string,
      text: string,
      images?: PromptImage[],
      streamingBehavior?: 'steer' | 'followUp'
    ) => Promise<void>
    abort: (sessionId: string, turnId?: string) => Promise<void>
    modelPicker: (sessionId: string, query?: string) => Promise<ModelPickerResult>
    setModel: (sessionId: string, model: string) => Promise<void>
    setThinking: (sessionId: string, level: string) => Promise<void>
    tree: (sessionId: string) => Promise<WorkspaceSessionTree>
    navigate: (sessionId: string, entryId: string) => Promise<void>
    queueRemove: (sessionId: string, queue: 'steering' | 'followUp', message: string) => Promise<void>
    queuePromote: (sessionId: string, message: string) => Promise<void>
    queueClear: (sessionId: string) => Promise<void>
    subagentMessages: (
      sessionId: string,
      subagentId: string,
      sessionFile?: string
    ) => Promise<SubagentMessagesResult>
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
  updater: UpdaterApi
}
