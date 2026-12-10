import type { ModelPickerResult } from './chat'
import type { AttachmentsApi } from './attachments'
import type { AgentsApi } from './agents'
import type { BrowserApi } from './browser'
import type { FilesApi } from './files'
import type { PaneApi } from './pane'
import type { PluginsApi } from './plugins'
import type { RemoteApi } from './remote'
import type { SettingsApi } from './settings'
import type { SpacesApi } from './spaces'
import type { TerminalApi } from './terminal'
import type { UpdaterApi } from './updater'
import type { InboxNotification, NotificationClick, NotificationPreferences } from './notifications'
import type {
  PromptImage,
  WorkspaceAuthAccount,
  WorkspaceAuthProvider,
  WorkspaceBtwRecord,
  WorkspaceEvent,
  WorkspaceGoal,
  WorkspaceGoalState,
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

export interface SessionExportResult {
  canceled: boolean
  path?: string
}

export const IPC = {
  appGetStatus: 'app:get-status',
  appStatus: 'app:status',
  appSetTheme: 'app:set-theme',
  appSetLanguage: 'app:set-language',
  appSetTitleBarDimmed: 'app:set-titlebar-dimmed',
  appSetWindowControlsSide: 'app:set-window-controls-side',
  appOpenSettings: 'app:open-settings',
  appNewSession: 'app:new-session',
  appToggleSidebar: 'app:toggle-sidebar',
  appToggleRightPanel: 'app:toggle-right-panel',
  appOpenTab: 'app:open-tab',
  appToggleMaximize: 'app:toggle-maximize',
  appPopupMenu: 'app:popup-menu',
  appIsFullscreen: 'app:is-fullscreen',
  appFullscreen: 'app:fullscreen',
  coreListSessions: 'core:list-sessions',
  coreOpenSession: 'core:open-session',
  coreSessionDelete: 'core:delete-session',
  coreSessionArchive: 'core:archive-session',
  coreSessionSeen: 'core:session-seen',
  coreCreateSession: 'core:create-session',
  coreSnapshot: 'core:snapshot',
  coreSessionRefresh: 'core:session-refresh',
  corePrompt: 'core:prompt',
  coreAbort: 'core:abort',
  coreUiResponse: 'core:ui-response',
  coreModelPicker: 'core:model-picker',
  coreSetModel: 'core:set-model',
  coreSetThinking: 'core:set-thinking',
  coreTree: 'core:tree',
  coreNavigate: 'core:navigate',
  coreBranch: 'core:branch',
  coreFork: 'core:fork',
  coreLabel: 'core:label',
  coreRename: 'core:rename',
  coreApproval: 'core:approval',
  coreSessionControl: 'core:session-control',
  coreSessionQuery: 'core:session-query',
  coreSessionExport: 'core:session-export',
  coreSessionShell: 'core:session-shell',
  coreSetTodos: 'core:set-todos',
  coreCompact: 'core:compact',
  coreGoal: 'core:goal',
  coreBtwAsk: 'core:btw-ask',
  coreBtwCancel: 'core:btw-cancel',
  coreBtwHistory: 'core:btw-history',
  coreAuthProviders: 'core:auth-providers',
  coreAuthLogin: 'core:auth-login',
  coreAuthAccounts: 'core:auth-accounts',
  coreAuthLogout: 'core:auth-logout',
  corePredictWord: 'core:predict-word',
  coreQueue: 'core:queue',
  coreSubagentMessages: 'core:subagent-messages',
  coreSubagentControl: 'core:subagent-control',
  coreEvent: 'core:event'
} as const

export interface OmpApi {
  platform: string
  settings: SettingsApi
  app: {
    getStatus: () => Promise<AppStatus>
    setTheme: (theme: 'light' | 'dark' | 'system') => Promise<void>
    setLanguage: (language: 'zh-CN' | 'en') => Promise<void>
    setTitleBarDimmed: (dimmed: boolean) => Promise<void>
    setWindowControlsSide: (side: 'left' | 'right') => Promise<void>
    setNotifications: (preferences: NotificationPreferences) => Promise<void>
    toggleMaximize: () => Promise<void>
    popupMenu: () => Promise<void>
    isFullscreen: () => Promise<boolean>
    onFullscreenChange: (listener: (fullscreen: boolean) => void) => () => void
    onOpenSettings: (listener: () => void) => () => void
    onNewSession: (listener: () => void) => () => void
    onToggleSidebar: (listener: () => void) => () => void
    onToggleRightPanel: (listener: () => void) => () => void
    onOpenTab: (listener: (tab: string) => void) => () => void
    onStatus: (listener: (status: AppStatus) => void) => () => void
    onNotificationClick: (listener: (event: NotificationClick) => void) => () => void
    onInboxNotification: (listener: (event: InboxNotification) => void) => () => void
  }
  core: {
    listSessions: () => Promise<SessionSummary[]>
    openSession: (session: SessionSummary) => Promise<WorkspaceSnapshot>
    deleteSession: (sessionId: string) => Promise<void>
    archiveSession: (sessionId: string) => Promise<void>
    markSeen: (sessionId: string, completionSeq: number) => Promise<void>
    createSession: (
      harnessId: 'pi',
      cwd: string,
      model?: string,
      approvalMode?: string
    ) => Promise<SessionSummary>
    snapshot: (sessionId: string) => Promise<WorkspaceSnapshot>
    refreshSession: (sessionId: string) => Promise<WorkspaceSnapshot>
    prompt: (
      sessionId: string,
      text: string,
      images?: PromptImage[],
      streamingBehavior?: 'steer' | 'followUp',
      replace?: boolean
    ) => Promise<void>
    abort: (sessionId: string, turnId?: string) => Promise<void>
    modelPicker: (sessionId: string, query?: string, limit?: number) => Promise<ModelPickerResult>
    setModel: (sessionId: string, model: string) => Promise<void>
    setThinking: (sessionId: string, level: string) => Promise<void>
    tree: (sessionId: string) => Promise<WorkspaceSessionTree>
    navigate: (sessionId: string, entryId: string) => Promise<void>
    branch: (sessionId: string, entryId: string) => Promise<void>
    fork: (sessionId: string, entryId: string) => Promise<void>
    label: (sessionId: string, entryId: string, label: string) => Promise<void>
    rename: (sessionId: string, title: string) => Promise<void>
    setApproval: (sessionId: string, mode: string) => Promise<void>
    sessionControl: (
      sessionId: string,
      op: string,
      enabled?: boolean,
      mode?: string
    ) => Promise<void>
    setTodos: (
      sessionId: string,
      phases: Array<{ name: string; tasks: Array<{ content: string; status: 'pending' | 'in_progress' | 'completed' | 'abandoned'; blocker?: string }> }>
    ) => Promise<void>
    sessionShell: (
      sessionId: string,
      op: 'run' | 'abort',
      command?: string,
      excludeFromContext?: boolean
    ) => Promise<Record<string, unknown>>
    sessionQuery: (
      sessionId: string,
      op: 'stats' | 'context' | 'export' | 'handoff' | 'messages' | 'switch' | 'last-assistant-text' | 'branch-messages' | 'subagents',
      options?: {
        cursor?: string
        limit?: number
        outputPath?: string
        customInstructions?: string
        sessionPath?: string
      }
    ) => Promise<Record<string, unknown>>
    exportSession: (sessionId: string, defaultName?: string) => Promise<SessionExportResult>
    compact: (sessionId: string, customInstructions?: string) => Promise<void>
    goal: (
      sessionId: string,
      op: 'get' | 'create' | 'resume' | 'pause' | 'drop',
      objective?: string,
      tokenBudget?: number
    ) => Promise<void>
    btwAsk: (sessionId: string, question: string, recordId?: string) => Promise<void>
    btwCancel: (sessionId: string, recordId?: string) => Promise<void>
    btwHistory: (sessionId: string) => Promise<WorkspaceBtwRecord[]>
    authProviders: (sessionId: string) => Promise<WorkspaceAuthProvider[]>
    authLogin: (sessionId: string, providerId: string) => Promise<void>
    authAccounts: (sessionId: string, providerId?: string) => Promise<WorkspaceAuthAccount[]>
    authLogout: (sessionId: string, providerId: string, credentialId: number) => Promise<void>
    predictWord: (sessionId: string, text: string, cursor: number) => Promise<string>
    queueRemove: (sessionId: string, queue: 'steering' | 'followUp', message: string) => Promise<void>
    queuePromote: (sessionId: string, message: string) => Promise<void>
    queueClear: (sessionId: string) => Promise<void>
    subagentMessages: (
      sessionId: string,
      subagentId: string,
      sessionFile?: string
    ) => Promise<SubagentMessagesResult>
    subagentControl: (
      sessionId: string,
      subagentId: string,
      op: 'cancel' | 'steer',
      message?: string
    ) => Promise<void>
    respondUi: (
      sessionId: string,
      requestId: string,
      action: 'submit' | 'cancel',
      answer?: WorkspaceUiAnswer,
      value?: Record<string, unknown>
    ) => Promise<void>
    onEvent: (listener: (event: CoreEvent) => void) => () => void
  }
  agents: AgentsApi
  attachments: AttachmentsApi
  browser: BrowserApi
  files: FilesApi
  terminal: TerminalApi
  pane: PaneApi
  plugins: PluginsApi
  spaces: SpacesApi
  updater: UpdaterApi
  remote: RemoteApi
}
