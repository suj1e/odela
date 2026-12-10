import { app, BrowserWindow, dialog, ipcMain, Menu } from 'electron'
import { join } from 'node:path'
import { AGENTS_IPC, type AgentId } from '../shared/agents'
import {
  NOTIFICATION_IPC,
  type NotificationPreferences
} from '../shared/notifications'
import type { AppStatus, SessionExportResult, SessionSummary, SubagentMessagesResult } from '../shared/ipc'
import { IPC } from '../shared/ipc'
import type { WorkspaceSessionTree, WorkspaceSnapshot, WorkspaceUiAnswer } from '../shared/protocol'
import type { PromptImage } from '../shared/protocol'
import type { ModelPickerResult } from '../shared/chat'
import type { CoreService } from './core/service'
import { setMainLanguage } from './i18n'
import { refreshApplicationMenu } from './menu'
import { refreshTray } from './tray'
import { installAgent, scanAgents } from './agents'
import { sessionExportFilename } from './session-export'

export function registerAppIpc(
  getStatus: () => AppStatus,
  setTheme: (theme: 'light' | 'dark' | 'system') => void,
  setTitleBarDimmed: (dimmed: boolean) => void,
  setWindowControlsSide: (side: 'left' | 'right') => void,
  setNotifications: (preferences: NotificationPreferences) => void,
  isFullscreen: () => boolean
): void {
  ipcMain.handle(IPC.appGetStatus, () => getStatus())
  ipcMain.handle(IPC.appSetTheme, (_event, theme: 'light' | 'dark' | 'system') => setTheme(theme))
  ipcMain.handle(IPC.appSetTitleBarDimmed, (_event, dimmed: unknown) =>
    setTitleBarDimmed(dimmed === true)
  )
  ipcMain.handle(IPC.appSetWindowControlsSide, (_event, side: unknown) =>
    setWindowControlsSide(side === 'left' ? 'left' : 'right')
  )
  ipcMain.handle(IPC.appSetLanguage, (_event, language: unknown) => {
    setMainLanguage(language)
    refreshApplicationMenu()
    refreshTray()
  })
  ipcMain.handle(IPC.appPopupMenu, () => {
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    if (window) Menu.getApplicationMenu()?.popup({ window })
  })
  ipcMain.handle(IPC.appIsFullscreen, () => isFullscreen())
  ipcMain.handle(IPC.appToggleMaximize, () => {
    const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    if (!window) return
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  })
  ipcMain.handle(NOTIFICATION_IPC.setPreferences, (_event, preferences: NotificationPreferences) =>
    setNotifications({
      turnAlerts: preferences?.turnAlerts === true,
      approvalAlerts: preferences?.approvalAlerts === true
    })
  )
}

export function registerAgentsIpc(): void {
  ipcMain.handle(AGENTS_IPC.scan, () => scanAgents())
  ipcMain.handle(AGENTS_IPC.install, (_event, agent: AgentId) => {
    if (agent !== 'pi') throw new Error('unknown agent')
    return installAgent(agent)
  })
}

export function registerCoreIpc(
  getService: () => CoreService | null,
  onSessions?: (sessions: SessionSummary[]) => void
): void {
  const service = (): CoreService => {
    const current = getService()
    if (!current || current.status !== 'connected') throw new Error('core is not connected')
    return current
  }

  ipcMain.handle(IPC.coreListSessions, async (): Promise<SessionSummary[]> => {
    const current = getService()
    if (!current || current.status !== 'connected') return []
    const sessions = await current.listSessions()
    onSessions?.(sessions)
    return sessions
  })
  ipcMain.handle(
    IPC.coreOpenSession,
    (_event, session: SessionSummary): Promise<WorkspaceSnapshot> => service().openSession(session)
  )
  ipcMain.handle(
    IPC.coreSessionArchive,
    (_event, sessionId: string): Promise<void> => service().archiveSession(sessionId)
  )
  ipcMain.handle(
    IPC.coreSessionSeen,
    (_event, sessionId: string, completionSeq: number): Promise<void> =>
      service().markSeen(sessionId, completionSeq)
  )
  ipcMain.handle(
    IPC.coreSessionDelete,
    (_event, sessionId: string): Promise<void> => service().deleteSession(sessionId)
  )
  ipcMain.handle(
    IPC.coreCreateSession,
    (
      _event,
      harnessId: 'pi',
      cwd: string,
      model?: string,
      approvalMode?: string
    ): Promise<SessionSummary> => service().createSession(harnessId, cwd, model, approvalMode)
  )
  ipcMain.handle(IPC.coreSnapshot, (_event, sessionId: string): Promise<WorkspaceSnapshot> =>
    service().snapshot(sessionId)
  )
  ipcMain.handle(
    IPC.corePrompt,
    (
      _event,
      sessionId: string,
      text: string,
      images?: PromptImage[],
      streamingBehavior?: 'steer' | 'followUp',
      replace?: boolean
    ): Promise<void> => service().prompt(sessionId, text, images, streamingBehavior, replace)
  )
  ipcMain.handle(IPC.coreAbort, (_event, sessionId: string, turnId?: string): Promise<void> =>
    service().abort(sessionId, turnId)
  )
  ipcMain.handle(
    IPC.coreModelPicker,
    (_event, sessionId: string, query?: string, limit?: number): Promise<ModelPickerResult> =>
      service().modelPicker(sessionId, query, limit)
  )
  ipcMain.handle(IPC.coreSetModel, (_event, sessionId: string, model: string): Promise<void> =>
    service().setModel(sessionId, model)
  )
  ipcMain.handle(IPC.coreTree, (_event, sessionId: string): Promise<WorkspaceSessionTree> =>
    service().tree(sessionId)
  )
  ipcMain.handle(IPC.coreNavigate, (_event, sessionId: string, entryId: string): Promise<void> =>
    service().navigate(sessionId, entryId)
  )
  ipcMain.handle(IPC.coreBranch, (_event, sessionId: string, entryId: string): Promise<void> =>
    service().branch(sessionId, entryId)
  )
  ipcMain.handle(IPC.coreFork, (_event, sessionId: string, entryId: string): Promise<void> =>
    service().fork(sessionId, entryId)
  )
  ipcMain.handle(
    IPC.coreLabel,
    (_event, sessionId: string, entryId: string, label: string): Promise<void> =>
      service().label(sessionId, entryId, label)
  )
  ipcMain.handle(IPC.coreRename, (_event, sessionId: string, title: string): Promise<void> =>
    service().rename(sessionId, title)
  )
  ipcMain.handle(
    IPC.coreApproval,
    (_event, sessionId: string, mode: string): Promise<void> =>
      service().setApproval(sessionId, mode)
  )
  ipcMain.handle(
    IPC.coreSessionControl,
    (
      _event,
      sessionId: string,
      op: string,
      enabled?: boolean,
      mode?: string
    ): Promise<void> => service().sessionControl(sessionId, op, enabled, mode)
  )
  ipcMain.handle(
    IPC.coreSetTodos,
    (
      _event,
      sessionId: string,
      phases: Array<{
        name: string
        tasks: Array<{
          content: string
          status: 'pending' | 'in_progress' | 'completed' | 'abandoned'
          blocker?: string
        }>
      }>
    ): Promise<void> => service().setTodos(sessionId, phases)
  )
  ipcMain.handle(
    IPC.coreSessionShell,
    (
      _event,
      sessionId: string,
      op: 'run' | 'abort',
      command?: string,
      excludeFromContext?: boolean
    ): Promise<Record<string, unknown>> =>
      service().sessionShell(sessionId, op, command, excludeFromContext)
  )
  ipcMain.handle(
    IPC.coreSessionRefresh,
    (_event, sessionId: string): Promise<WorkspaceSnapshot> => service().refreshSession(sessionId)
  )
  ipcMain.handle(
    IPC.coreSessionQuery,
    (
      _event,
      sessionId: string,
      op: string,
      options?: Record<string, unknown>
    ): Promise<Record<string, unknown>> => service().sessionQuery(sessionId, op, options)
  )
  ipcMain.handle(
    IPC.coreSessionExport,
    async (event, sessionId: string, defaultName?: string): Promise<SessionExportResult> => {
      const current = service()
      const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const options = {
        defaultPath: join(app.getPath('downloads'), sessionExportFilename(defaultName)),
        filters: [{ name: 'HTML', extensions: ['html'] }]
      }
      const result = parent
        ? await dialog.showSaveDialog(parent, options)
        : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return { canceled: true }
      const data = await current.sessionQuery(sessionId, 'export', {
        outputPath: result.filePath
      })
      const exported = typeof data.path === 'string' && data.path ? data.path : result.filePath
      return { canceled: false, path: exported }
    }
  )
  ipcMain.handle(
    IPC.coreCompact,
    (_event, sessionId: string, customInstructions?: string): Promise<void> =>
      service().compact(sessionId, customInstructions)
  )
  ipcMain.handle(
    IPC.coreGoal,
    (
      _event,
      sessionId: string,
      op: 'get' | 'create' | 'resume' | 'pause' | 'drop',
      objective?: string,
      tokenBudget?: number
    ): Promise<void> => service().goal(sessionId, op, objective, tokenBudget)
  )
  ipcMain.handle(
    IPC.coreBtwAsk,
    (_event, sessionId: string, question: string, recordId?: string): Promise<void> =>
      service().btwAsk(sessionId, question, recordId)
  )
  ipcMain.handle(
    IPC.coreBtwCancel,
    (_event, sessionId: string, recordId?: string): Promise<void> =>
      service().btwCancel(sessionId, recordId)
  )
  ipcMain.handle(IPC.coreBtwHistory, (_event, sessionId: string) =>
    service().btwHistory(sessionId)
  )
  ipcMain.handle(IPC.coreAuthProviders, (_event, sessionId: string) =>
    service().authProviders(sessionId)
  )
  ipcMain.handle(
    IPC.coreAuthLogin,
    (_event, sessionId: string, providerId: string): Promise<void> =>
      service().authLogin(sessionId, providerId)
  )
  ipcMain.handle(
    IPC.coreAuthAccounts,
    (_event, sessionId: string, providerId?: string) =>
      service().authAccounts(sessionId, providerId)
  )
  ipcMain.handle(
    IPC.coreAuthLogout,
    (_event, sessionId: string, providerId: string, credentialId: number): Promise<void> =>
      service().authLogout(sessionId, providerId, credentialId)
  )
  ipcMain.handle(
    IPC.corePredictWord,
    (_event, sessionId: string, text: string, cursor: number): Promise<string> =>
      service().predictWord(sessionId, text, cursor)
  )
  ipcMain.handle(
    IPC.coreSubagentControl,
    (
      _event,
      sessionId: string,
      subagentId: string,
      op: 'cancel' | 'steer',
      message?: string
    ): Promise<void> => service().subagentControl(sessionId, subagentId, op, message)
  )
  ipcMain.handle(
    IPC.coreSubagentMessages,
    (
      _event,
      sessionId: string,
      subagentId: string,
      sessionFile?: string
    ): Promise<SubagentMessagesResult> =>
      service().subagentMessages(sessionId, subagentId, sessionFile)
  )
  ipcMain.handle(
    IPC.coreSetThinking,
    (_event, sessionId: string, level: string): Promise<void> =>
      service().setThinking(sessionId, level)
  )
  ipcMain.handle(
    IPC.coreQueue,
    (
      _event,
      action: 'remove' | 'promote' | 'clear',
      sessionId: string,
      queue?: 'steering' | 'followUp',
      message?: string
    ): Promise<void> => service().queue(action, sessionId, queue, message)
  )
  ipcMain.handle(
    IPC.coreUiResponse,
    (
      _event,
      sessionId: string,
      requestId: string,
      action: 'submit' | 'cancel',
      answer?: WorkspaceUiAnswer,
      value?: Record<string, unknown>
    ): Promise<void> => service().respondUi(sessionId, requestId, action, answer, value)
  )
}
