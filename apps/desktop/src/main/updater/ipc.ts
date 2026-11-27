import { ipcMain } from 'electron'
import type { UpdaterState } from '../../shared/updater'
import { UPDATER_IPC } from '../../shared/updater'
import type { UpdaterService } from './service'

export function registerUpdaterIpc(getService: () => UpdaterService | null): void {
  const service = (): UpdaterService => {
    const current = getService()
    if (!current) throw new Error('updater is not ready')
    return current
  }

  ipcMain.handle(UPDATER_IPC.getStatus, (): UpdaterState => service().getStatus())
  ipcMain.handle(UPDATER_IPC.check, (): Promise<void> => service().check())
  ipcMain.handle(UPDATER_IPC.download, (): Promise<void> => service().download())
  ipcMain.handle(UPDATER_IPC.install, (): void => service().install())
}
