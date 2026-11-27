import { ipcMain } from 'electron'
import type { AppStatus, SessionSummary } from '../shared/ipc'
import { IPC } from '../shared/ipc'
import type { CoreService } from './core/service'

export function registerAppIpc(getStatus: () => AppStatus): void {
  ipcMain.handle(IPC.appGetStatus, () => getStatus())
}

export function registerCoreIpc(getService: () => CoreService | null): void {
  ipcMain.handle(IPC.coreListSessions, async (): Promise<SessionSummary[]> => {
    const service = getService()
    if (!service || service.status !== 'connected') return []
    return service.listSessions()
  })
}
