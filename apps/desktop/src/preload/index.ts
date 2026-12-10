import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppStatus,
  CoreEvent,
  OmpApi,
  SessionExportResult,
  SessionSummary,
  SubagentMessagesResult
} from '../shared/ipc'
import { AGENTS_IPC } from '../shared/agents'
import {
  NOTIFICATION_IPC,
  type InboxNotification,
  type NotificationClick,
  type NotificationPreferences
} from '../shared/notifications'
import { IPC } from '../shared/ipc'
import type { ModelPickerResult } from '../shared/chat'
import type {
  PromptImage,
  WorkspaceAuthAccount,
  WorkspaceAuthProvider,
  WorkspaceBtwRecord,
  WorkspaceSessionTree,
  WorkspaceSnapshot,
  WorkspaceUiAnswer
} from '../shared/protocol'
import { attachmentsApi } from './attachments'
import { browserApi } from './browser'
import { filesApi } from './files'
import { pluginsApi } from './plugins'
import { paneApi } from './pane'
import { remoteApi } from './remote'
import { settingsApi } from './settings'
import { spacesApi } from './spaces'
import { terminalApi } from './terminal'
import { updaterApi } from './updater'

const api: OmpApi = {
  platform: process.platform,
  settings: settingsApi,
  app: {
    getStatus: () => ipcRenderer.invoke(IPC.appGetStatus) as Promise<AppStatus>,
    setTheme: (theme: 'light' | 'dark' | 'system') =>
      ipcRenderer.invoke(IPC.appSetTheme, theme) as Promise<void>,
    setLanguage: (language: 'zh-CN' | 'en') =>
      ipcRenderer.invoke(IPC.appSetLanguage, language) as Promise<void>,
    setTitleBarDimmed: (dimmed: boolean) =>
      ipcRenderer.invoke(IPC.appSetTitleBarDimmed, dimmed) as Promise<void>,
    setWindowControlsSide: (side: 'left' | 'right') =>
      ipcRenderer.invoke(IPC.appSetWindowControlsSide, side) as Promise<void>,
    setNotifications: (preferences: NotificationPreferences) =>
      ipcRenderer.invoke(NOTIFICATION_IPC.setPreferences, preferences) as Promise<void>,
    toggleMaximize: () => ipcRenderer.invoke(IPC.appToggleMaximize) as Promise<void>,
    popupMenu: () => ipcRenderer.invoke(IPC.appPopupMenu) as Promise<void>,
    isFullscreen: () => ipcRenderer.invoke(IPC.appIsFullscreen) as Promise<boolean>,
    onFullscreenChange: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, fullscreen: boolean): void =>
        listener(fullscreen === true)
      ipcRenderer.on(IPC.appFullscreen, handler)
      return () => ipcRenderer.off(IPC.appFullscreen, handler)
    },
    onOpenSettings: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on(IPC.appOpenSettings, handler)
      return () => ipcRenderer.off(IPC.appOpenSettings, handler)
    },
    onNewSession: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on(IPC.appNewSession, handler)
      return () => ipcRenderer.off(IPC.appNewSession, handler)
    },
    onToggleSidebar: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on(IPC.appToggleSidebar, handler)
      return () => ipcRenderer.off(IPC.appToggleSidebar, handler)
    },
    onToggleRightPanel: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on(IPC.appToggleRightPanel, handler)
      return () => ipcRenderer.off(IPC.appToggleRightPanel, handler)
    },
    onOpenTab: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, tab: string): void => listener(tab)
      ipcRenderer.on(IPC.appOpenTab, handler)
      return () => ipcRenderer.off(IPC.appOpenTab, handler)
    },
    onStatus: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, status: AppStatus): void => listener(status)
      ipcRenderer.on(IPC.appStatus, handler)
      return () => ipcRenderer.off(IPC.appStatus, handler)
    },
    onNotificationClick: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: NotificationClick): void =>
        listener(payload)
      ipcRenderer.on(NOTIFICATION_IPC.clicked, handler)
      return () => ipcRenderer.off(NOTIFICATION_IPC.clicked, handler)
    },
    onInboxNotification: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: InboxNotification): void =>
        listener(payload)
      ipcRenderer.on(NOTIFICATION_IPC.inbox, handler)
      return () => ipcRenderer.off(NOTIFICATION_IPC.inbox, handler)
    }
  },
  agents: {
    scan: () => ipcRenderer.invoke(AGENTS_IPC.scan) as ReturnType<OmpApi['agents']['scan']>,
    install: (agent) =>
      ipcRenderer.invoke(AGENTS_IPC.install, agent) as ReturnType<OmpApi['agents']['install']>
  },
  core: {
    listSessions: () => ipcRenderer.invoke(IPC.coreListSessions) as Promise<SessionSummary[]>,
    openSession: (session: SessionSummary) =>
      ipcRenderer.invoke(IPC.coreOpenSession, session) as Promise<WorkspaceSnapshot>,
    deleteSession: (sessionId: string) =>
      ipcRenderer.invoke(IPC.coreSessionDelete, sessionId) as Promise<void>,
    archiveSession: (sessionId: string) =>
      ipcRenderer.invoke(IPC.coreSessionArchive, sessionId) as Promise<void>,
    markSeen: (sessionId: string, completionSeq: number) =>
      ipcRenderer.invoke(IPC.coreSessionSeen, sessionId, completionSeq) as Promise<void>,
    createSession: (
      harnessId: 'pi',
      cwd: string,
      model?: string,
      approvalMode?: string
    ) =>
      ipcRenderer.invoke(
        IPC.coreCreateSession,
        harnessId,
        cwd,
        model,
        approvalMode
      ) as Promise<SessionSummary>,
    snapshot: (sessionId: string) =>
      ipcRenderer.invoke(IPC.coreSnapshot, sessionId) as Promise<WorkspaceSnapshot>,
    refreshSession: (sessionId: string) =>
      ipcRenderer.invoke(IPC.coreSessionRefresh, sessionId) as Promise<WorkspaceSnapshot>,
    prompt: (
      sessionId: string,
      text: string,
      images?: PromptImage[],
      streamingBehavior?: 'steer' | 'followUp',
      replace?: boolean
    ) =>
      ipcRenderer.invoke(
        IPC.corePrompt,
        sessionId,
        text,
        images,
        streamingBehavior,
        replace
      ) as Promise<void>,
    setTodos: (sessionId: string, phases: unknown[]) =>
      ipcRenderer.invoke(IPC.coreSetTodos, sessionId, phases) as Promise<void>,
    abort: (sessionId: string, turnId?: string) =>
      ipcRenderer.invoke(IPC.coreAbort, sessionId, turnId) as Promise<void>,
    modelPicker: (sessionId: string, query?: string, limit?: number) =>
      ipcRenderer.invoke(IPC.coreModelPicker, sessionId, query, limit) as Promise<ModelPickerResult>,
    setModel: (sessionId: string, model: string) =>
      ipcRenderer.invoke(IPC.coreSetModel, sessionId, model) as Promise<void>,
    setThinking: (sessionId: string, level: string) =>
      ipcRenderer.invoke(IPC.coreSetThinking, sessionId, level) as Promise<void>,
    tree: (sessionId: string) =>
      ipcRenderer.invoke(IPC.coreTree, sessionId) as Promise<WorkspaceSessionTree>,
    navigate: (sessionId: string, entryId: string) =>
      ipcRenderer.invoke(IPC.coreNavigate, sessionId, entryId) as Promise<void>,
    branch: (sessionId: string, entryId: string) =>
      ipcRenderer.invoke(IPC.coreBranch, sessionId, entryId) as Promise<void>,
    fork: (sessionId: string, entryId: string) =>
      ipcRenderer.invoke(IPC.coreFork, sessionId, entryId) as Promise<void>,
    label: (sessionId: string, entryId: string, label: string) =>
      ipcRenderer.invoke(IPC.coreLabel, sessionId, entryId, label) as Promise<void>,
    rename: (sessionId: string, title: string) =>
      ipcRenderer.invoke(IPC.coreRename, sessionId, title) as Promise<void>,
    setApproval: (sessionId: string, mode: string) =>
      ipcRenderer.invoke(IPC.coreApproval, sessionId, mode) as Promise<void>,
    sessionControl: (sessionId: string, op: string, enabled?: boolean, mode?: string) =>
      ipcRenderer.invoke(IPC.coreSessionControl, sessionId, op, enabled, mode) as Promise<void>,
    sessionShell: (
      sessionId: string,
      op: 'run' | 'abort',
      command?: string,
      excludeFromContext?: boolean
    ) =>
      ipcRenderer.invoke(IPC.coreSessionShell, sessionId, op, command, excludeFromContext) as Promise<
        Record<string, unknown>
      >,
    sessionQuery: (sessionId: string, op: string, options?: Record<string, unknown>) =>
      ipcRenderer.invoke(IPC.coreSessionQuery, sessionId, op, options) as Promise<Record<string, unknown>>,
    exportSession: (sessionId: string, defaultName?: string) =>
      ipcRenderer.invoke(IPC.coreSessionExport, sessionId, defaultName) as Promise<SessionExportResult>,
    compact: (sessionId: string, customInstructions?: string) =>
      ipcRenderer.invoke(IPC.coreCompact, sessionId, customInstructions) as Promise<void>,
    goal: (
      sessionId: string,
      op: 'get' | 'create' | 'resume' | 'pause' | 'drop',
      objective?: string,
      tokenBudget?: number
    ) => ipcRenderer.invoke(IPC.coreGoal, sessionId, op, objective, tokenBudget) as Promise<void>,
    btwAsk: (sessionId: string, question: string, recordId?: string) =>
      ipcRenderer.invoke(IPC.coreBtwAsk, sessionId, question, recordId) as Promise<void>,
    btwCancel: (sessionId: string, recordId?: string) =>
      ipcRenderer.invoke(IPC.coreBtwCancel, sessionId, recordId) as Promise<void>,
    btwHistory: (sessionId: string) =>
      ipcRenderer.invoke(IPC.coreBtwHistory, sessionId) as Promise<WorkspaceBtwRecord[]>,
    authProviders: (sessionId: string) =>
      ipcRenderer.invoke(IPC.coreAuthProviders, sessionId) as Promise<WorkspaceAuthProvider[]>,
    authLogin: (sessionId: string, providerId: string) =>
      ipcRenderer.invoke(IPC.coreAuthLogin, sessionId, providerId) as Promise<void>,
    authAccounts: (sessionId: string, providerId?: string) =>
      ipcRenderer.invoke(IPC.coreAuthAccounts, sessionId, providerId) as Promise<WorkspaceAuthAccount[]>,
    authLogout: (sessionId: string, providerId: string, credentialId: number) =>
      ipcRenderer.invoke(IPC.coreAuthLogout, sessionId, providerId, credentialId) as Promise<void>,
    predictWord: (sessionId: string, text: string, cursor: number) =>
      ipcRenderer.invoke(IPC.corePredictWord, sessionId, text, cursor) as Promise<string>,
    subagentControl: (
      sessionId: string,
      subagentId: string,
      op: 'cancel' | 'steer',
      message?: string
    ) => ipcRenderer.invoke(IPC.coreSubagentControl, sessionId, subagentId, op, message) as Promise<void>,
    subagentMessages: (sessionId: string, subagentId: string, sessionFile?: string) =>
      ipcRenderer.invoke(
        IPC.coreSubagentMessages,
        sessionId,
        subagentId,
        sessionFile
      ) as Promise<SubagentMessagesResult>,
    queueRemove: (sessionId: string, queue: 'steering' | 'followUp', message: string) =>
      ipcRenderer.invoke(IPC.coreQueue, 'remove', sessionId, queue, message) as Promise<void>,
    queuePromote: (sessionId: string, message: string) =>
      ipcRenderer.invoke(IPC.coreQueue, 'promote', sessionId, undefined, message) as Promise<void>,
    queueClear: (sessionId: string) =>
      ipcRenderer.invoke(IPC.coreQueue, 'clear', sessionId) as Promise<void>,
    respondUi: (
      sessionId: string,
      requestId: string,
      action: 'submit' | 'cancel',
      answer?: WorkspaceUiAnswer,
      value?: Record<string, unknown>
    ) =>
      ipcRenderer.invoke(
        IPC.coreUiResponse,
        sessionId,
        requestId,
        action,
        answer,
        value
      ) as Promise<void>,
    onEvent: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: CoreEvent): void => listener(payload)
      ipcRenderer.on(IPC.coreEvent, handler)
      return () => ipcRenderer.off(IPC.coreEvent, handler)
    }
  },
  attachments: attachmentsApi,
  browser: browserApi,
  files: filesApi,
  plugins: pluginsApi,
  terminal: terminalApi,
  pane: paneApi,
  spaces: spacesApi,
  updater: updaterApi,
  remote: remoteApi
}

contextBridge.exposeInMainWorld('odela', api)
