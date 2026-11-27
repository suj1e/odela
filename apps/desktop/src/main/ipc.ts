import { ipcMain } from 'electron'
import type { AppStatus, SessionSummary } from '../shared/ipc'
import { IPC } from '../shared/ipc'
import type { WorkspaceSnapshot, WorkspaceUiAnswer } from '../shared/protocol'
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
  ipcMain.handle(IPC.corePrompt, (_event, sessionId: string, text: string): Promise<void> =>
    service().prompt(sessionId, text)
  )
  ipcMain.handle(IPC.coreAbort, (_event, sessionId: string, turnId?: string): Promise<void> =>
    service().abort(sessionId, turnId)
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
