import { ipcMain } from 'electron'
import type { AppStatus, SessionSummary, SubagentMessagesResult } from '../shared/ipc'
import { IPC } from '../shared/ipc'
import type { WorkspaceSessionTree, WorkspaceSnapshot, WorkspaceUiAnswer } from '../shared/protocol'
import type { PromptImage } from '../shared/protocol'
import type { ModelPickerResult } from '../shared/chat'
import type { CoreService } from './core/service'

export function registerAppIpc(getStatus: () => AppStatus): void {
  ipcMain.handle(IPC.appGetStatus, () => getStatus())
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
      streamingBehavior?: 'steer' | 'followUp'
    ): Promise<void> => service().prompt(sessionId, text, images, streamingBehavior)
  )
  ipcMain.handle(IPC.coreAbort, (_event, sessionId: string, turnId?: string): Promise<void> =>
    service().abort(sessionId, turnId)
  )
  ipcMain.handle(
    IPC.coreModelPicker,
    (_event, sessionId: string, query?: string): Promise<ModelPickerResult> =>
      service().modelPicker(sessionId, query)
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
